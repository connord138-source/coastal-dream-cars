// Appointment requests. The rules are the old site's: weekdays, one hour, starting on the hour
// from 8am to 4pm Eastern. A customer asks for a time; staff confirm it or offer others; the
// customer picks one from a private link. A confirmed time goes on the team's Google Calendar
// with the customer invited. Every notice is mailed from team@ through Gmail; when Google is not
// connected the answer says no mail went out, so staff know to reach the customer themselves.
//
// Public actions: request, options, pick. Staff actions: approve, suggest, decline, cancel, note, contacted.
import { admin, cors, google, isStaff, json, mail, siteOf } from '../_shared/http.ts'

const TIMEZONE = 'America/New_York'

const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'

/** Minutes Eastern time is offset from UTC at that instant (-240 in summer, -300 in winter). */
function offset(at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at.getTime()) / 60000)
}
/** "2026-12-01" + "10:00" on the showroom's clock, as an ISO instant. Null if either is malformed. */
function eastern(date: unknown, time: unknown) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^\d{2}:\d{2}$/.test(String(time))) return null
  const [y, mo, d] = String(date).split('-').map(Number)
  const [h, mi] = String(time).split(':').map(Number)
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi))
  if (isNaN(guess.getTime())) return null
  return new Date(guess.getTime() - offset(guess) * 60000).toISOString()
}
function allowed(iso: string) {
  const d = new Date(iso)
  if (isNaN(d.getTime()) || d.getTime() < Date.now()) return false
  const day = new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, weekday: 'short' }).format(d)
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TIMEZONE, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, Number(x.value)]))
  return day !== 'Sat' && day !== 'Sun' && p.hour >= 8 && p.hour <= 16 && p.minute === 0
}
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: TIMEZONE, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max)

/** Put a confirmed visit on the calendar and tell both sides. */
async function confirm(db: any, r: any, iso: string, how: string) {
  const { event: ev } = await google('add_event', {
    summary: `Appointment: ${r.vehicle_name || 'Showroom visit'}, ${r.customer_name}`,
    description: `Customer: ${r.customer_name}\nEmail: ${r.email}\nPhone: ${r.phone}\nCar: ${r.vehicle_name || 'General visit'}\n${r.notes ? `Notes: ${r.notes}\n` : ''}\n${how}`,
    startIso: iso, attendee: r.email,
  })
  const { data } = await db.from('appointment_requests').update({ status: 'Confirmed', confirmed_at: iso, calendar_event_id: ev?.id ?? null, calendar_event_link: ev?.link ?? null }).eq('id', r.id).select().single()
  const emailed = await mail(r.email, `Your appointment is confirmed for ${when(iso)}`, {
    heading: 'Your appointment is confirmed',
    paragraphs: [`Hi ${r.customer_name.split(' ')[0]}, we will see you ${when(iso)}${r.vehicle_name ? ` for the ${r.vehicle_name}` : ''}.`, ev ? 'A calendar invitation is on its way to this address as well.' : '', 'If anything changes, call us and we will move it.'].filter(Boolean),
  })
  await mail(TEAM, `Confirmed: ${r.customer_name}, ${when(iso)}`, { heading: 'Appointment confirmed', paragraphs: [how], rows: [['Customer', r.customer_name], ['Phone', r.phone], ['Email', r.email], ['Car', r.vehicle_name], ['When', when(iso)]] })
  return { request: data, emailed, on_calendar: !!ev }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const b = await req.json().catch(() => null)
  if (!b?.action) return json({ error: 'bad_request' }, 400)
  const db = admin()
  const site = siteOf(req)

  /* ---------- public ---------- */

  if (b.action === 'request') {
    const name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase(), phone = clean(b.phone, 40), notes = clean(b.notes, 1500)
    if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || phone.replace(/\D/g, '').length < 10) return json({ error: 'Enter your name, a working email and a phone number.' }, 400)
    const iso = eastern(b.date, b.time)
    if (!iso || !allowed(iso)) return json({ error: 'Choose a weekday time between 8am and 4pm Eastern that has not passed.' }, 400)
    // One address cannot flood the list.
    const { count } = await db.from('appointment_requests').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
    if ((count ?? 0) >= 3) return json({ error: 'We already have your requests. Call us if you need to change them.' }, 429)
    let vehicle_id = null, vehicle_name = null
    if (b.vehicle_id) {
      const { data: v } = await db.from('vehicles').select('id, year, make, model, trim').eq('id', String(b.vehicle_id)).neq('status', 'draft').maybeSingle()
      if (v) { vehicle_id = v.id; vehicle_name = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ') }
    }
    const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
    const { data: r, error } = await db.from('appointment_requests').insert({ token, customer_name: name, email, phone, vehicle_id, vehicle_name, preferred_at: iso, notes: notes || null }).select().single()
    if (error) return json({ error: 'Your request was not saved. Call us instead.' }, 500)
    // Into the CRM the same way every website message goes.
    await db.from('inquiries').insert({ vehicle_id, vehicle: vehicle_name ?? 'Showroom visit', name, email, phone, message: `Appointment request for ${when(iso)}.${notes ? `\n${notes}` : ''}` })
    await mail(TEAM, `Appointment request: ${name}, ${when(iso)}`, {
      heading: 'New appointment request', paragraphs: ['Confirm it or offer other times from the admin.'],
      rows: [['Customer', name], ['Phone', phone], ['Email', email], ['Car', vehicle_name ?? 'General visit'], ['Asked for', when(iso)], ['Notes', notes]],
      button: { label: 'Open appointments', url: `${site}/admin/appointments` },
    })
    return json({ ok: true, when: when(r.preferred_at) })
  }

  if (b.action === 'options' || b.action === 'pick') {
    const { data: r } = await db.from('appointment_requests').select('*').eq('token', clean(b.token, 80)).maybeSingle()
    if (!r) return json({ error: 'not_found' }, 404)
    const safe = (x: any) => ({ customer_name: x.customer_name, vehicle_name: x.vehicle_name, status: x.status, preferred_at: x.preferred_at, proposed_times: (x.proposed_times ?? []).filter(allowed), confirmed_at: x.confirmed_at })
    if (b.action === 'options') return json(safe(r))
    if (r.status !== 'Times_Suggested') return json({ error: 'This appointment is no longer waiting on a choice.' }, 400)
    if (!(r.proposed_times ?? []).includes(b.time) || !allowed(b.time)) return json({ error: 'That time is no longer on offer.' }, 400)
    const done = await confirm(db, r, b.time, 'The customer chose this time from the ones offered.')
    return json(safe(done.request))
  }

  /* ---------- staff ---------- */

  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  const { data: r } = await db.from('appointment_requests').select('*').eq('id', String(b.id ?? '')).maybeSingle()
  if (!r) return json({ error: 'Appointment not found.' }, 404)
  const stamp = (text: string) => `${r.staff_notes ? `${r.staff_notes}\n` : ''}${new Date().toLocaleDateString('en-US', { timeZone: TIMEZONE })}: ${text}`
  const save = async (patch: Record<string, unknown>) => (await db.from('appointment_requests').update(patch).eq('id', r.id).select().single()).data

  switch (b.action) {
    case 'approve': {
      if (r.status !== 'New') return json({ error: 'Only a new request can be confirmed as asked.' }, 400)
      if (!allowed(r.preferred_at)) return json({ error: 'The time asked for has passed or is outside appointment hours. Offer other times.' }, 400)
      return json(await confirm(db, r, r.preferred_at, 'Confirmed by staff at the time the customer asked for.'))
    }
    case 'suggest': {
      const times = [...new Set((Array.isArray(b.times) ? b.times : []).map((t: any) => eastern(t?.date, t?.time)))].filter((t): t is string => !!t && allowed(t as string))
      if (!times.length || times.length !== (b.times ?? []).length) return json({ error: 'Each time must be a different weekday hour from 8am to 4pm Eastern that has not passed.' }, 400)
      if (['Confirmed', 'Cancelled'].includes(r.status)) return json({ error: 'This appointment is already settled.' }, 400)
      const request = await save({ status: 'Times_Suggested', proposed_times: times })
      const link = `${site}/appointment/${r.token}/pick`
      const emailed = await mail(r.email, 'Pick a time for your Coastal Dream Cars appointment', {
        heading: 'Pick a time that works',
        paragraphs: [`Hi ${r.customer_name.split(' ')[0]}, we could not do ${when(r.preferred_at)}. These are open:`, ...times.map(when), 'Choose one and it is booked.'],
        button: { label: 'Choose a time', url: link },
      })
      return json({ request, emailed, link })
    }
    case 'decline': {
      const request = await save({ status: 'Declined', staff_notes: stamp(`Declined${b.note ? `: ${clean(b.note, 500)}` : ''}`) })
      const emailed = await mail(r.email, 'Your appointment request', { heading: 'About your appointment request', paragraphs: [`Hi ${r.customer_name.split(' ')[0]}, we are not able to book the time you asked for.`, clean(b.note, 500), 'Call us on (910) 225-4032 and we will find another.'].filter(Boolean) })
      return json({ request, emailed })
    }
    case 'cancel': {
      if (r.calendar_event_id) await google('remove_event', { id: r.calendar_event_id })
      const request = await save({ status: 'Cancelled', calendar_event_id: null, calendar_event_link: null, staff_notes: stamp('Cancelled') })
      const emailed = await mail(r.email, 'Your appointment has been cancelled', { heading: 'Appointment cancelled', paragraphs: [`Hi ${r.customer_name.split(' ')[0]}, your appointment${r.confirmed_at ? ` on ${when(r.confirmed_at)}` : ''} has been cancelled.`, 'Call us on (910) 225-4032 to set another time.'] })
      return json({ request, emailed })
    }
    case 'note':
      if (!clean(b.note, 1)) return json({ error: 'Write a note first.' }, 400)
      return json({ request: await save({ staff_notes: stamp(clean(b.note, 1000)) }) })
    case 'contacted':
      return json({ request: await save({ customer_contacted: true }) })
  }
  return json({ error: 'unknown_action' }, 400)
})
