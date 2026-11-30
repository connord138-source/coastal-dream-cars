// Fast Finish Detailing: prices, open times, bookings with a $25 deposit, and estimate requests.
// The rules are the old site's:
//   - 48 hours notice, half hour start times, inside opening hours (Mon to Fri 9 to 7, Sat 9 to 5).
//   - Drop-off work can run over into the next open day. Mobile work must fit in one day, within
//     15 miles of the showroom, with 45 minutes of travel blocked either side and a $75 fee.
//   - The $25 deposit comes off the bill. Cancel 48 hours or more ahead and it is refunded;
//     later than that it is kept and staff are told.
// A time is taken by a single SQL call (book_detailing), so two customers cannot hold the same
// hours. Confirmed work goes on the detailing Google Calendar, and anything staff put on that
// calendar by hand blocks those hours here too.
//
// Public: slots, book, status, cancel, estimate. Staff: refund, keep, complete, note. Timer: reconcile.
import { admin, cors, google, isStaff, json, mail, siteOf } from '../_shared/http.ts'
import { stripe } from '../_shared/stripe.ts'

const TZ = 'America/New_York'
const CALENDAR = Deno.env.get('DETAILING_CALENDAR_ID') ?? 'c_55dd91ce29cd098c4bb1cd05f14ac45a4ba4fe0778f2df5ed095cc4e7380a15b@group.calendar.google.com'
const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'
const TYPES = ['Coupe', 'Sedan', 'Midsize SUV', '7-Seat SUV', '2-Door Truck', '4-Door Truck']
const by = (list: number[]) => Object.fromEntries(TYPES.map((t, i) => [t, list[i]]))
const MINUTES: Record<string, Record<string, number>> = { Interior: by([120, 120, 120, 120, 120, 120]), Exterior: by([120, 120, 120, 120, 120, 120]), Full: by([180, 240, 300, 300, 240, 240]) }
const PRICE: Record<string, Record<string, number>> = { Interior: by([100, 150, 170, 200, 100, 150]), Exterior: by([100, 100, 120, 150, 150, 150]), Full: by([175, 225, 240, 300, 200, 250]) }
const ADD_ON: Record<string, Record<string, number>> = { 'Stain and/or Pet Hair Removal': by([30, 40, 50, 70, 30, 50]), Wax: by([25, 25, 50, 75, 50, 75]) }
const HOURS: Record<number, [number, number] | null> = { 0: null, 1: [9, 19], 2: [9, 19], 3: [9, 19], 4: [9, 19], 5: [9, 19], 6: [9, 17] }
const MOBILE_FEE = 75, DEPOSIT = 25, TRAVEL_MIN = 45, NOTICE_H = 48, STEP_MIN = 30, RADIUS_MILES = 15, DAYS_AHEAD = 30
const HOLD_MIN = 35   // a little longer than Stripe's shortest checkout (30 minutes), so a paid checkout always finds its slot held
const MIN = 60000

type Block = { start: string; end: string }
const usd = (n: number) => `$${Math.round(Number(n)).toLocaleString('en-US')}`
const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max)
const when = (iso: string) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/* ---------- the showroom's clock ---------- */

function ny(ts: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }).formatToParts(new Date(ts)).map((x) => [x.type, x.value]))
  return { y: +p.year, m: +p.month - 1, d: +p.day, h: +p.hour, min: +p.minute, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) }
}
/** A wall-clock time in Wilmington as an instant. Day overflow is fine (d + 1 on the 31st). */
function at(y: number, m: number, d: number, h: number, min: number) {
  const naive = Date.UTC(y, m, d, h, min)
  const seen = ny(naive)
  let off = (h - seen.h) * 60 + (min - seen.min)
  while (off > 720) off -= 1440
  while (off < -720) off += 1440
  return naive + off * MIN
}

/** Every stretch of time a job takes from a given start, or null if it cannot start then. */
function plan(start: number, minutes: number, mobile: boolean): { blocks: Block[]; end: number } | null {
  const s = ny(start), open = HOURS[s.dow]
  if (!open) return null
  const opens = at(s.y, s.m, s.d, open[0], 0), closes = at(s.y, s.m, s.d, open[1], 0)
  if (start < opens || start >= closes) return null
  if (mobile) {
    const end = start + minutes * MIN
    if (end > closes) return null
    return { blocks: [{ start: new Date(start - TRAVEL_MIN * MIN).toISOString(), end: new Date(end + TRAVEL_MIN * MIN).toISOString() }], end }
  }
  const blocks: Block[] = []
  let left = minutes, cursor = start, guard = 0
  while (left > 0 && guard++ < 14) {
    const c = ny(cursor), hours = HOURS[c.dow]
    const dayOpen = hours ? at(c.y, c.m, c.d, hours[0], 0) : 0, dayClose = hours ? at(c.y, c.m, c.d, hours[1], 0) : 0
    if (!hours || cursor >= dayClose) { cursor = at(c.y, c.m, c.d + 1, 9, 0); continue }
    if (cursor < dayOpen) cursor = dayOpen
    const take = Math.min((dayClose - cursor) / MIN, left)
    blocks.push({ start: new Date(cursor).toISOString(), end: new Date(cursor + take * MIN).toISOString() })
    left -= take
    cursor = left > 0 ? at(c.y, c.m, c.d + 1, 9, 0) : cursor + take * MIN
  }
  return left > 0 ? null : { blocks, end: new Date(blocks[blocks.length - 1].end).getTime() }
}
const clash = (a: Block[], busy: Block[]) => a.some((x) => busy.some((y) => new Date(x.start) < new Date(y.end) && new Date(y.start) < new Date(x.end)))

/** Hours already taken: our own bookings, and whatever is on the detailing calendar. */
async function taken(db: any, except?: string) {
  const { data } = await db.from('detailing_bookings').select('id, status, blocks, hold_expires_at').in('status', ['hold', 'confirmed', 'cancel_requested'])
  const ours: Block[] = (data ?? []).filter((b: any) => b.id !== except && (b.status !== 'hold' || new Date(b.hold_expires_at) > new Date())).flatMap((b: any) => b.blocks)
  const { busy } = await google('busy', { calendarId: CALENDAR, timeMin: new Date().toISOString(), timeMax: new Date(Date.now() + (DAYS_AHEAD + 7) * 86400000).toISOString() })
  return { busy: [...ours, ...(Array.isArray(busy) ? busy : [])] as Block[], calendarRead: Array.isArray(busy) }
}

function priced(service: string, type: string, addOns: unknown, mobile: boolean) {
  const base = PRICE[service]?.[type]
  if (base == null) return null
  const chosen = (Array.isArray(addOns) ? addOns : []).filter((a) => ADD_ON[a]).filter((a, i, all) => all.indexOf(a) === i)
  const extras = chosen.reduce((sum, a) => sum + ADD_ON[a][type], 0)
  const fee = mobile ? MOBILE_FEE : 0
  return { base, chosen, extras, fee, total: base + extras + fee, minutes: MINUTES[service][type] }
}

/** Miles from the showroom, worked out in the database (the lookup services refuse calls from here). */
async function distance(db: any, address: string) {
  const { data } = await db.rpc('detailing_miles', { p_address: address })
  return data == null ? null : Number(data)
}

/* ---------- records ---------- */

const log = (b: any, event: string, detail = '') => [...(b.audit ?? []), { at: new Date().toISOString(), event, detail }]
const save = async (db: any, b: any, patch: Record<string, unknown>) => (await db.from('detailing_bookings').update(patch).eq('id', b.id).select().single()).data
const view = (b: any) => ({
  status: b.status, test: b.test, customer_name: b.customer_name, vehicle_type: b.vehicle_type, vehicle: b.vehicle, service_type: b.service_type, add_ons: b.add_ons,
  location: b.location, address: b.address, total: b.total, deposit: b.deposit, service_start: b.service_start, service_end: b.service_end,
  refundable: new Date(b.service_start).getTime() - Date.now() >= NOTICE_H * 3600000,
})
const summary = (b: any): [string, unknown][] => [
  ['Customer', b.customer_name], ['Phone', b.phone], ['Email', b.email], ['Vehicle', [b.vehicle_type, b.vehicle].filter(Boolean).join(', ')],
  ['Service', [b.service_type, ...(b.add_ons ?? [])].join(' + ')], ['Where', b.location === 'Mobile' ? `Mobile: ${b.address}` : 'Drop-off at the showroom'],
  ['Starts', when(b.service_start)], ['Ready by', when(b.service_end)], ['Total', usd(b.total)], ['Deposit paid', usd(b.deposit)], ['Balance', usd(b.total - b.deposit)], ['Notes', b.notes],
]

async function dropEvents(b: any) {
  for (const id of b.calendar_event_ids ?? []) await google('remove_event', { id, calendarId: CALENDAR })
}

/** The deposit is in: put the work on the calendar and tell both sides. Runs once per booking. */
async function confirm(db: any, b: any, intent: string, site: string) {
  const { data: mine } = await db.from('detailing_bookings').update({ status: 'confirmed', payment_intent_id: intent }).eq('id', b.id).eq('status', 'hold').select().maybeSingle()
  if (!mine) return (await db.from('detailing_bookings').select('*').eq('id', b.id).single()).data
  const ids: string[] = []
  for (const block of mine.blocks as Block[]) {
    const { event } = await google('add_event', {
      calendarId: CALENDAR, startIso: block.start, endIso: block.end,
      summary: `${mine.location === 'Mobile' ? 'MOBILE detail' : 'Detail'}: ${mine.service_type}, ${mine.vehicle_type}, ${mine.customer_name}`,
      description: summary(mine).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n'),
      ...(mine.location === 'Mobile' ? { location: mine.address } : {}),
    })
    if (event?.id) ids.push(event.id)
  }
  const next = await save(db, mine, { calendar_event_ids: ids, audit: log(mine, 'confirmed', `Deposit paid${ids.length ? '; on the calendar' : '; NOT on the calendar'}`) })
  if (!mine.test) await db.from('inquiries').insert({ vehicle: 'Detailing booking', name: mine.customer_name, email: mine.email, phone: mine.phone, message: `Booked a ${mine.service_type} detail (${mine.vehicle_type}) for ${when(mine.service_start)}. Deposit paid.` })
  await mail(TEAM, `Detailing booked: ${mine.customer_name}, ${when(mine.service_start)}`, {
    heading: 'New detailing booking', paragraphs: [ids.length ? 'The deposit is paid and the work is on the detailing calendar.' : 'The deposit is paid, but the calendar could not be written. Add it by hand.'],
    rows: summary(mine), button: { label: 'Open detailing', url: `${site}/admin/detailing` },
  })
  await mail(mine.email, `Your detail is booked for ${when(mine.service_start)}`, {
    heading: 'Your detail is booked',
    paragraphs: [`Hi ${mine.customer_name.split(' ')[0]}, we have your ${usd(mine.deposit)} deposit and your ${mine.service_type.toLowerCase()} detail is booked.`,
      mine.location === 'Mobile' ? `We will come to ${mine.address}.` : 'Bring the car to the showroom at the start time.',
      `The deposit comes off the total. You can cancel from the link below; cancelling at least ${NOTICE_H} hours ahead refunds the deposit.`],
    rows: summary(mine).filter(([k]) => !['Customer', 'Phone', 'Email'].includes(k)), button: { label: 'View or cancel your booking', url: `${site}/detailing/booking/${mine.token}` },
  })
  return next
}

/** Bring a held booking up to date with Stripe. */
async function sync(db: any, b: any, site: string) {
  if (b.status !== 'hold') return b
  try {
    if (b.checkout_session_id) {
      const s = await stripe(db, b.test, 'GET', `checkout/sessions/${b.checkout_session_id}`)
      if (s.status === 'complete' && s.payment_status === 'paid') return await confirm(db, b, s.payment_intent, site)
    }
    if (new Date(b.hold_expires_at) < new Date()) return await save(db, b, { status: 'expired', audit: log(b, 'expired', 'The deposit was not paid in time') })
  } catch (e) { console.error('detailing sync', b.id, (e as Error).message) }
  return b
}

async function refund(db: any, b: any) {
  const r = await stripe(db, b.test, 'POST', 'refunds', { payment_intent: b.payment_intent_id }, `detail_refund_${b.id}`)
  return r.id as string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': `${cors['Access-Control-Allow-Headers']}, x-cron-key` } })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const b = await req.json().catch(() => null)
  if (!b?.action) return json({ error: 'bad_request' }, 400)
  const db = admin()
  const site = siteOf(req)

  if (b.action === 'reconcile') {
    const { data: cron } = await db.from('integrations').select('data').eq('name', 'cron').maybeSingle()
    if (!cron?.data?.key || req.headers.get('x-cron-key') !== cron.data.key) return json({ error: 'forbidden' }, 403)
    const { data: held } = await db.from('detailing_bookings').select('*').eq('status', 'hold')
    let changed = 0
    for (const h of held ?? []) if ((await sync(db, h, 'https://coastaldreamcars.com')).status !== 'hold') changed++
    return json({ changed })
  }

  /* ---------- public ---------- */

  if (b.action === 'slots' || b.action === 'book') {
    const mobile = b.location === 'Mobile'
    const p = priced(clean(b.service_type, 20), clean(b.vehicle_type, 20), b.add_ons, mobile)
    if (!p) return json({ error: 'Choose a vehicle type and a service.' }, 400)

    if (b.action === 'slots') {
      const { busy, calendarRead } = await taken(db)
      const first = Date.now() + NOTICE_H * 3600000, last = Date.now() + DAYS_AHEAD * 86400000
      const today = ny(Date.now()), slots: string[] = []
      for (let d = 0; d <= DAYS_AHEAD; d++) {
        const day = ny(at(today.y, today.m, today.d + d, 12, 0)), hours = HOURS[day.dow]
        if (!hours) continue
        for (let mins = hours[0] * 60; mins < hours[1] * 60; mins += STEP_MIN) {
          const start = at(day.y, day.m, day.d, Math.floor(mins / 60), mins % 60)
          if (start < first || start > last) continue
          const job = plan(start, p.minutes, mobile)
          if (job && !clash(job.blocks, busy)) slots.push(new Date(start).toISOString())
        }
      }
      return json({ slots, price: p, calendar_read: calendarRead })
    }

    const name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase(), phone = clean(b.phone, 40)
    if (!name || !/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email) || phone.replace(/[^0-9]/g, '').length < 10) return json({ error: 'Enter your name, a working email and a phone number.' }, 400)
    if (b.policy_accepted !== true) return json({ error: 'Agree to the deposit and cancellation policy to continue.' }, 400)
    const test = b.test === true
    if (test && !(await isStaff(req))) return json({ error: 'Sign in to the admin to use test mode.' }, 403)
    const start = new Date(String(b.slot)).getTime()
    if (!Number.isFinite(start) || start < Date.now() + NOTICE_H * 3600000 || ny(start).min % STEP_MIN !== 0) return json({ error: 'That time is no longer available. Pick another.' }, 409)
    const job = plan(start, p.minutes, mobile)
    if (!job) return json({ error: 'That time is outside opening hours. Pick another.' }, 409)
    let miles: number | null = null
    const address = clean(b.address, 300)
    if (mobile) {
      if (address.length < 8) return json({ error: 'Enter the full address for mobile service.' }, 400)
      miles = await distance(db, address)
      if (miles == null) return json({ error: 'We could not find that address. Check it, or choose drop-off.' }, 400)
      if (miles > RADIUS_MILES) return json({ error: `That address is about ${Math.round(miles)} miles away. Mobile service covers ${RADIUS_MILES} miles from the showroom; drop-off is still open to you.` }, 400)
    }
    const { busy } = await taken(db)
    if (clash(job.blocks, busy)) return json({ error: 'That time was just taken. Pick another.' }, 409)
    const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')
    const { data: id, error } = await db.rpc('book_detailing', { p: {
      token, test, customer_name: name, email, phone, vehicle_type: b.vehicle_type, vehicle: clean(b.vehicle, 160), service_type: b.service_type, add_ons: p.chosen,
      location: mobile ? 'Mobile' : 'Drop-off', address: mobile ? address : '', distance_miles: miles == null ? null : Math.round(miles * 10) / 10,
      base_price: p.base, add_on_total: p.extras, mobile_fee: p.fee, total: p.total, deposit: DEPOSIT, duration_min: p.minutes,
      service_start: new Date(start).toISOString(), service_end: new Date(job.end).toISOString(), blocks: job.blocks, notes: clean(b.notes, 1000),
      hold_expires_at: new Date(Date.now() + HOLD_MIN * MIN).toISOString(),
    } })
    if (error) return json({ error: 'Your booking was not saved. Call us on (910) 225-4032.' }, 500)
    if (!id) return json({ error: 'That time was just taken. Pick another.' }, 409)
    try {
      const label = `Detailing deposit: ${b.service_type} (${b.vehicle_type}), ${when(new Date(start).toISOString())}`
      const s = await stripe(db, test, 'POST', 'checkout/sessions', {
        mode: 'payment', 'payment_method_types[0]': 'card', 'line_items[0][quantity]': 1, 'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': DEPOSIT * 100, 'line_items[0][price_data][product_data][name]': label,
        customer_email: email, success_url: `${site}/detailing/booking/${token}`, cancel_url: `${site}/detailing`,
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60, 'metadata[detailing_id]': id, 'payment_intent_data[metadata][detailing_id]': id, 'payment_intent_data[description]': label,
      }, `detail_checkout_${id}`)
      await db.from('detailing_bookings').update({ checkout_session_id: s.id }).eq('id', id)
      return json({ url: s.url })
    } catch (e) {
      await db.from('detailing_bookings').update({ status: 'expired' }).eq('id', id)
      const m = (e as Error).message
      return json({ error: m === 'not_connected' ? 'Online booking is not switched on yet. Call us on (910) 225-4032.' : m === 'no_test_key' ? 'No Stripe test key is connected.' : 'The payment page could not be opened. Call us on (910) 225-4032.' }, 500)
    }
  }

  if (b.action === 'status' || b.action === 'cancel') {
    const { data: found } = await db.from('detailing_bookings').select('*').eq('token', clean(b.token, 80)).maybeSingle()
    if (!found) return json({ error: 'not_found' }, 404)
    let d = await sync(db, found, site)
    if (b.action === 'status') return json(view(d))
    if (d.status !== 'confirmed') return json({ error: 'This booking cannot be cancelled from here.', ...view(d) }, 409)
    const hours = (new Date(d.service_start).getTime() - Date.now()) / 3600000
    const reason = clean(b.reason, 400)
    if (hours >= NOTICE_H) {
      let refundId: string | null = null
      try { refundId = await refund(db, d) } catch (e) { console.error('detailing refund', d.id, (e as Error).message) }
      await dropEvents(d)
      d = await save(db, d, { status: 'cancelled', refund_id: refundId, calendar_event_ids: [], cancel_reason: reason || 'Cancelled by the customer', audit: log(d, 'cancelled_by_customer', refundId ? 'Deposit refunded' : 'REFUND FAILED: refund by hand') })
      await mail(TEAM, `Detailing cancelled: ${d.customer_name}`, { heading: 'Detailing cancelled by the customer', paragraphs: [refundId ? 'The deposit was refunded and the calendar cleared.' : 'The refund did not go through. Refund the deposit in Stripe.'], rows: summary(d) })
      await mail(d.email, 'Your detailing booking is cancelled', { heading: 'Booking cancelled', paragraphs: [`Hi ${d.customer_name.split(' ')[0]}, your detail on ${when(d.service_start)} is cancelled.`, refundId ? `Your ${usd(d.deposit)} deposit has been refunded. Allow three to five business days for it to show.` : 'We will refund your deposit by hand and confirm by email.'] })
    } else {
      d = await save(db, d, { status: 'cancel_requested', cancel_reason: reason || 'Cancellation asked for inside 48 hours', audit: log(d, 'cancel_requested', `${hours.toFixed(1)} hours before the start`) })
      await mail(TEAM, `Late cancellation request: ${d.customer_name}, ${when(d.service_start)}`, { heading: 'Cancellation asked for inside 48 hours', paragraphs: ['Under the policy the deposit is kept. Decide in the admin: keep it and cancel, or refund it.'], rows: summary(d), button: { label: 'Open detailing', url: `${site}/admin/detailing` } })
    }
    return json(view(d))
  }

  if (b.action === 'estimate') {
    const name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase()
    if (!name || !/^[^@ ]+@[^@ ]+[.][^@ ]+$/.test(email)) return json({ error: 'Enter your name and a working email.' }, 400)
    const type = b.request_type === 'Ceramic Coating' ? 'Ceramic Coating' : 'Paint Correction'
    const row = { request_type: type, customer_name: name, email, phone: clean(b.phone, 40), vehicle: clean(b.vehicle, 160), paint_condition: clean(b.paint_condition, 500), desired_result: clean(b.desired_result, 500),
      has_existing_coating: ['Yes', 'No', 'Unsure'].includes(b.has_existing_coating) ? b.has_existing_coating : null, preferred_timeframe: clean(b.preferred_timeframe, 120), comments: clean(b.comments, 1500) }
    const { error } = await db.from('detailing_estimates').insert(row)
    if (error) return json({ error: 'Your request was not saved. Call us on (910) 225-4032.' }, 500)
    await db.from('inquiries').insert({ vehicle: `${type} estimate`, name, email, phone: row.phone, message: `${type} estimate requested for ${row.vehicle || 'a car'}. ${row.desired_result}`.trim() })
    await mail(TEAM, `${type} estimate request: ${name}`, { heading: `${type} estimate request`, paragraphs: ['No deposit was taken. Reply with a quote.'], rows: [['Customer', name], ['Phone', row.phone], ['Email', email], ['Vehicle', row.vehicle], ['Paint now', row.paint_condition], ['Wants', row.desired_result], ['Existing coating', row.has_existing_coating], ['When', row.preferred_timeframe], ['Comments', row.comments]], button: { label: 'Open detailing', url: `${site}/admin/detailing` } })
    return json({ ok: true })
  }

  /* ---------- staff ---------- */

  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  const { data: d } = await db.from('detailing_bookings').select('*').eq('id', String(b.id ?? '')).maybeSingle()
  if (!d) return json({ error: 'Booking not found.' }, 404)
  const live = ['confirmed', 'cancel_requested'].includes(d.status)

  if (b.action === 'refund' || b.action === 'keep') {
    if (!live) return json({ error: 'Only a booked job can be cancelled.' }, 400)
    let refundId: string | null = null
    if (b.action === 'refund') {
      try { refundId = await refund(db, d) } catch (e) { return json({ error: `Stripe did not refund it: ${(e as Error).message}` }, 502) }
    }
    await dropEvents(d)
    const request = await save(db, d, { status: 'cancelled', refund_id: refundId, calendar_event_ids: [], audit: log(d, refundId ? 'cancelled_refunded_by_staff' : 'cancelled_deposit_kept', '') })
    const emailed = await mail(d.email, 'Your detailing booking is cancelled', { heading: 'Booking cancelled', paragraphs: [`Hi ${d.customer_name.split(' ')[0]}, your detail on ${when(d.service_start)} is cancelled.`, refundId ? `Your ${usd(d.deposit)} deposit has been refunded. Allow three to five business days for it to show.` : `Because this was inside ${NOTICE_H} hours of the appointment, the ${usd(d.deposit)} deposit is not refunded, as set out in the booking policy.`] })
    return json({ request, emailed })
  }
  if (b.action === 'complete') {
    if (!live) return json({ error: 'Only a booked job can be marked done.' }, 400)
    return json({ request: await save(db, d, { status: 'completed', audit: log(d, 'completed', '') }) })
  }
  if (b.action === 'note') {
    if (!clean(b.note, 1)) return json({ error: 'Write a note first.' }, 400)
    return json({ request: await save(db, d, { staff_notes: `${d.staff_notes ? `${d.staff_notes}\n` : ''}${new Date().toLocaleDateString('en-US', { timeZone: TZ })}: ${clean(b.note, 1000)}` }) })
  }
  return json({ error: 'unknown_action' }, 400)
})
