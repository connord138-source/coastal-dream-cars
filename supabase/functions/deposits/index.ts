// Reservation deposits and private offers. Money moves only inside Stripe, on the dealership's
// own account; this function creates the checkouts, reads their outcome and records it.
//
// Reservation: $500 refundable deposit. Once Stripe confirms it, the car is pending for 48 hours.
// Offer: a $100 card hold first (not a charge), then the shopper names a price. The floor is
//   landed cost plus 5% and never leaves the server. Under it: "sent to our team", the hold is
//   released and the offer goes to the CRM. At or over it: the hold is released and the shopper
//   is asked for the $500 deposit; the car goes pending when that is paid.
// One SQL statement (claim_vehicle) decides who gets a car, so two payments cannot both win it.
//
// A record marked `test` runs on the Stripe test key (staff only), so the whole flow can be
// tried with Stripe's test cards. It still holds the car it is made on.
//
// Public: reserve, offer_open, offer_start, status, offer_submit, offer_deposit, offer_end.
// Staff: refund, complete, note. Database timer: reconcile.
import { admin, cors, isStaff, json, mail, siteOf } from '../_shared/http.ts'

const DEPOSIT = 500, HOLD = 100, MARKUP = 0.05
const SESSION_MIN = 30
const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'
const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`
const clean = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max)

/* ---------- Stripe, over plain HTTPS ---------- */

async function stripe(db: any, test: boolean, method: string, path: string, params?: Record<string, string | number>, idem?: string) {
  const { data } = await db.from('integrations').select('data').eq('name', test ? 'stripe_test' : 'stripe').maybeSingle()
  const key = data?.data?.key
  if (!key) throw new Error(test ? 'no_test_key' : 'not_connected')
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', ...(idem ? { 'Idempotency-Key': idem } : {}) },
    body: params ? new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])) : undefined,
  })
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(out?.error?.message ?? `Stripe answered ${res.status}`)
  return out
}

/** A Stripe-hosted card page. `hold` authorises the amount without charging it. */
function checkout(db: any, d: any, site: string, dollars: number, label: string, hold: boolean, backTo: string) {
  return stripe(db, d.test, 'POST', 'checkout/sessions', {
    mode: 'payment',
    'payment_method_types[0]': 'card',   // cards only: a hold cannot be placed on pay-later or bank methods
    'line_items[0][quantity]': 1,
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': dollars * 100,
    'line_items[0][price_data][product_data][name]': label,
    customer_email: d.email,
    success_url: `${site}/deposit/${d.token}`,
    cancel_url: backTo,
    expires_at: Math.floor(Date.now() / 1000) + (SESSION_MIN + 1) * 60,
    'metadata[deposit_id]': d.id,
    'payment_intent_data[metadata][deposit_id]': d.id,
    'payment_intent_data[description]': label,
    ...(hold ? { 'payment_intent_data[capture_method]': 'manual' } : {}),
  }, `checkout_${d.id}_${hold ? 'hold' : 'deposit'}`)
}

/* ---------- records ---------- */

const log = (d: any, event: string, detail = '') => [...(d.audit ?? []), { at: new Date().toISOString(), event, detail }]
const save = async (db: any, d: any, patch: Record<string, unknown>) =>
  (await db.from('deposits').update(patch).eq('id', d.id).select().single()).data
const lead = (db: any, d: any, message: string) =>
  db.from('inquiries').insert({ vehicle_id: d.vehicle_id, vehicle: d.vehicle_name, name: d.customer_name, email: d.email, phone: d.phone, message })
const rows = (d: any, extra: [string, unknown][] = []): [string, unknown][] =>
  [['Customer', d.customer_name], ['Phone', d.phone], ['Email', d.email], ['Car', d.vehicle_name], ...extra]

/** What the shopper's page may know. Never the floor. */
const view = (d: any) => ({
  kind: d.kind, test: d.test, status: d.status, vehicle_name: d.vehicle_name, customer_name: d.customer_name,
  offer_amount: d.offer_amount, session_expires_at: d.session_expires_at, pending_until: d.pending_until,
})

async function car(db: any, id: unknown) {
  const { data } = await db.from('vehicles').select('id, slug, year, make, model, trim, status').eq('id', String(id ?? '')).maybeSingle()
  return data
}
async function floorOf(db: any, vehicleId: string) {
  const { data } = await db.from('vehicle_costs').select('landed_cost, markup_percent').eq('vehicle_id', vehicleId).maybeSingle()
  const cost = Number(data?.landed_cost)
  return cost > 0 ? Math.ceil(cost * (1 + MARKUP)) : null   // a car with no cost on file takes no offers
}
function contact(b: any) {
  const name = clean(b.name, 120), email = clean(b.email, 200).toLowerCase(), phone = clean(b.phone, 40)
  return name && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && phone.replace(/\D/g, '').length >= 10 ? { customer_name: name, email, phone } : null
}
const token = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '')

/** Release a card hold if it is still held. */
async function dropHold(db: any, d: any) {
  if (!d.auth_intent_id) return
  try {
    const pi = await stripe(db, d.test, 'GET', `payment_intents/${d.auth_intent_id}`)
    if (pi.status === 'requires_capture') await stripe(db, d.test, 'POST', `payment_intents/${d.auth_intent_id}/cancel`)
  } catch (e) { console.error('drop hold', d.id, (e as Error).message) }
}

/** A $500 deposit has been paid: try to take the car, and tell the team either way. */
async function paid(db: any, d: any, intent: string, site: string) {
  // Two requests can see the same paid checkout at once (the shopper's return page and the timer).
  // Only the one that moves the record to `confirming` may act on it; the other waits and reads the result.
  const { data: mine } = await db.from('deposits').update({ status: 'confirming' }).eq('id', d.id).in('status', ['awaiting_payment', 'eligible']).select().maybeSingle()
  if (!mine) {
    await new Promise((r) => setTimeout(r, 2500))
    return (await db.from('deposits').select('*').eq('id', d.id).single()).data
  }
  d = mine
  const { data: won } = await db.rpc('claim_vehicle', { p_vehicle: d.vehicle_id, p_reason: d.kind, p_ref: d.id })
  const until = new Date(Date.now() + 48 * 3600_000).toISOString()
  const next = await save(db, d, {
    status: won ? 'paid' : 'paid_conflict', deposit_intent_id: intent, amount: DEPOSIT, pending_until: won ? until : null,
    audit: log(d, won ? 'deposit_paid' : 'deposit_paid_car_taken', won ? 'Car marked pending for 48 hours' : 'The car was no longer available when the payment landed'),
  })
  if (won) {
    // The car is spoken for: release every other open card hold on it.
    const { data: others } = await db.from('deposits').select('*').eq('vehicle_id', d.vehicle_id).in('status', ['awaiting_auth', 'active', 'eligible']).neq('id', d.id)
    for (const o of others ?? []) { await dropHold(db, o); await save(db, o, { status: 'ended', audit: log(o, 'ended_car_taken', 'Another deposit took the car') }) }
  }
  const what = d.kind === 'offer' ? `Offer deposit paid: ${usd(d.offer_amount)} offered` : 'Reservation deposit paid'
  await mail(TEAM, `${what}, ${d.vehicle_name}`, {
    heading: what,
    paragraphs: [won ? 'The car is marked pending for 48 hours. Contact the customer to complete the sale.' : 'The car was already pending or sold when this payment landed. Refund this deposit from the admin.'],
    rows: rows(d, [['Deposit', usd(DEPOSIT)], ...(d.kind === 'offer' ? [['Offer', usd(d.offer_amount)] as [string, unknown]] : [])]),
    button: { label: 'Open deposits', url: `${site}/admin/deposits` },
  })
  await mail(d.email, won ? `Your deposit is in: ${d.vehicle_name}` : `About your deposit on the ${d.vehicle_name}`, {
    heading: won ? 'Your deposit is in' : 'About your deposit',
    paragraphs: won
      ? [`Hi ${d.customer_name.split(' ')[0]}, we have your ${usd(DEPOSIT)} deposit and the ${d.vehicle_name} is held for you for 48 hours. We will call you to finish the purchase.`, 'The deposit is refundable.']
      : [`Hi ${d.customer_name.split(' ')[0]}, your ${usd(DEPOSIT)} payment went through, but the ${d.vehicle_name} was taken moments before. We will refund it in full and call you.`],
  })
  return next
}

/** Bring one record up to date with what Stripe says happened. */
async function sync(db: any, d: any, site: string) {
  try {
    if (d.status === 'awaiting_auth' && d.auth_session_id) {
      const s = await stripe(db, d.test, 'GET', `checkout/sessions/${d.auth_session_id}`)
      if (s.status === 'complete') return await save(db, d, { status: 'active', auth_intent_id: s.payment_intent, session_expires_at: new Date(Date.now() + SESSION_MIN * 60_000).toISOString(), audit: log(d, 'card_hold_placed', `${usd(HOLD)} authorised, not charged`) })
      if (s.status === 'expired') return await save(db, d, { status: 'expired', audit: log(d, 'expired', 'Card page was never completed') })
    }
    if ((d.status === 'awaiting_payment' || d.status === 'eligible') && d.deposit_session_id) {
      const s = await stripe(db, d.test, 'GET', `checkout/sessions/${d.deposit_session_id}`)
      if (s.status === 'complete' && s.payment_status === 'paid') return await paid(db, d, s.payment_intent, site)
      if (s.status === 'expired' && d.status === 'awaiting_payment') return await save(db, d, { status: 'expired', audit: log(d, 'expired', 'Checkout was never completed') })
    }
  } catch (e) { console.error('sync', d.id, (e as Error).message) }
  return d
}

const WORDS: Record<string, string> = {
  not_connected: 'Online deposits are not switched on yet. Call us on (910) 225-4032.',
  no_test_key: 'No Stripe test key is connected. Add one on the Payments page.',
}
const fail = (e: unknown, status = 500) => json({ error: WORDS[(e as Error).message] ?? 'That did not go through. Call us on (910) 225-4032.' }, status)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': `${cors['Access-Control-Allow-Headers']}, x-cron-key` } })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const b = await req.json().catch(() => null)
  if (!b?.action) return json({ error: 'bad_request' }, 400)
  const db = admin()
  const site = siteOf(req)

  /* ---------- the database's five-minute timer ---------- */

  if (b.action === 'reconcile') {
    const { data: cron } = await db.from('integrations').select('data').eq('name', 'cron').maybeSingle()
    if (!cron?.data?.key || req.headers.get('x-cron-key') !== cron.data.key) return json({ error: 'forbidden' }, 403)
    const { data: open } = await db.from('deposits').select('*').in('status', ['awaiting_auth', 'awaiting_payment', 'active', 'eligible', 'paid', 'confirming'])
    const done = { synced: 0, expired: 0, refunded: 0 }
    const now = Date.now()
    for (let d of open ?? []) {
      const before = d.status
      // A payment whose confirmation was cut short is picked up again; claiming a car twice for the same deposit is harmless.
      if (d.status === 'confirming' && new Date(d.updated_at).getTime() < now - 120_000) d = await save(db, d, { status: d.kind === 'offer' ? 'eligible' : 'awaiting_payment', audit: log(d, 'retry_confirm', 'Picking up a payment that was not finished') })
      d = await sync(db, d, 'https://coastaldreamcars.com')
      if (d.status !== before) done.synced++
      // An offer session lasts 30 minutes; after that the card hold goes back.
      if (['active', 'eligible'].includes(d.status) && d.session_expires_at && new Date(d.session_expires_at).getTime() < now) {
        await dropHold(db, d)
        await save(db, d, { status: 'expired', audit: log(d, 'expired', 'Offer session ran out') })
        done.expired++
      }
      // An offer deposit holds the car for 48 hours. After that it is refunded and the car relisted, as on the old site.
      if (d.kind === 'offer' && d.status === 'paid' && d.pending_until && new Date(d.pending_until).getTime() < now) {
        try {
          const r = await stripe(db, d.test, 'POST', 'refunds', { payment_intent: d.deposit_intent_id }, `refund_${d.id}`)
          await db.rpc('release_vehicle', { p_ref: d.id })
          await save(db, d, { status: 'refunded', refund_id: r.id, audit: log(d, 'auto_refund', '48 hour hold ended; deposit refunded and car relisted') })
          await mail(d.email, `Your deposit on the ${d.vehicle_name} has been refunded`, { heading: 'Deposit refunded', paragraphs: [`Hi ${d.customer_name.split(' ')[0]}, the 48 hour hold on the ${d.vehicle_name} has ended and your ${usd(DEPOSIT)} deposit has been refunded in full. Call us if you still want the car.`] })
          done.refunded++
        } catch (e) { await save(db, d, { audit: log(d, 'auto_refund_failed', (e as Error).message) }) }
      }
    }
    return json(done)
  }

  /* ---------- public ---------- */

  if (b.action === 'offer_open') {
    const v = await car(db, b.vehicle_id)
    return json({ open: !!v && v.status === 'available' && (await floorOf(db, v.id)) !== null })
  }

  if (b.action === 'reserve' || b.action === 'offer_start') {
    const who = contact(b)
    if (!who) return json({ error: 'Enter your name, a working email and a phone number.' }, 400)
    const v = await car(db, b.vehicle_id)
    if (!v || v.status !== 'available') return json({ error: 'This car is no longer available.' }, 409)
    const offer = b.action === 'offer_start'
    // Test mode uses Stripe's test key and test cards. Only signed-in staff can ask for it.
    const test = b.test === true
    if (test && !(await isStaff(req))) return json({ error: 'Sign in to the admin to use test mode.' }, 403)
    const floor = offer ? await floorOf(db, v.id) : null
    if (offer && floor === null) return json({ error: 'Offers are not open on this car. Call us instead.' }, 409)
    if (offer && b.consent !== true) return json({ error: 'Agree to the card hold to continue.' }, 400)
    // A shopper cannot keep opening sessions to feel for the floor.
    const { count } = await db.from('deposits').select('id', { count: 'exact', head: true }).eq('email', who.email).eq('vehicle_id', v.id).gte('created_at', new Date(Date.now() - 24 * 3600_000).toISOString())
    if ((count ?? 0) >= 3) return json({ error: 'We already have your requests on this car. Call us on (910) 225-4032.' }, 429)
    const name = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')
    const { data: d, error } = await db.from('deposits').insert({
      kind: offer ? 'offer' : 'reservation', token: token(), vehicle_id: v.id, vehicle_name: name, ...who, floor, test,
      status: offer ? 'awaiting_auth' : 'awaiting_payment', audit: [{ at: new Date().toISOString(), event: 'started', detail: '' }],
    }).select().single()
    if (error) return fail(error)
    try {
      const back = `${site}/inventory/${v.slug}`
      const s = offer
        ? await checkout(db, d, site, HOLD, `Card hold to make an offer, ${name}. Not a charge.`, true, back)
        : await checkout(db, d, site, DEPOSIT, `Refundable reservation deposit, ${name}`, false, back)
      await save(db, d, offer ? { auth_session_id: s.id } : { deposit_session_id: s.id })
      if (!offer && !test) await lead(db, d, `Started a ${usd(DEPOSIT)} reservation deposit on the ${name}.`)
      return json({ url: s.url })
    } catch (e) {
      await save(db, d, { status: 'expired', audit: log(d, 'failed', (e as Error).message) })
      return fail(e)
    }
  }

  if (['status', 'offer_submit', 'offer_deposit', 'offer_end'].includes(b.action)) {
    const { data: found } = await db.from('deposits').select('*').eq('token', clean(b.token, 80)).maybeSingle()
    if (!found) return json({ error: 'not_found' }, 404)
    let d = await sync(db, found, site)
    if (b.action === 'status') return json(view(d))
    if (d.kind !== 'offer') return json({ error: 'bad_request' }, 400)

    if (b.action === 'offer_end') {
      if (['awaiting_auth', 'active', 'eligible'].includes(d.status)) {
        await dropHold(db, d)
        d = await save(db, d, { status: 'ended', audit: log(d, 'ended', 'Ended by the customer') })
      }
      return json(view(d))
    }

    if (b.action === 'offer_submit') {
      if (d.status !== 'active') return json({ error: 'This offer session is no longer open.', ...view(d) }, 409)
      if (new Date(d.session_expires_at).getTime() < Date.now()) {
        await dropHold(db, d)
        return json(view(await save(db, d, { status: 'expired', audit: log(d, 'expired', 'Offer session ran out') })))
      }
      const amount = Number(String(b.amount ?? '').replace(/[^0-9.]/g, ''))
      if (!Number.isFinite(amount) || amount < 100 || amount % 1 !== 0) return json({ error: 'Enter your offer as a whole dollar amount.' }, 400)
      const v = await car(db, d.vehicle_id)
      if (!v || v.status !== 'available') {
        await dropHold(db, d)
        return json({ error: 'This car is no longer available. Your card hold has been released.', ...view(await save(db, d, { status: 'ended', audit: log(d, 'ended_car_taken') })) }, 409)
      }
      // Either way the $100 hold has done its job and goes back now.
      await dropHold(db, d)
      const good = amount >= Number(d.floor)
      d = await save(db, d, { offer_amount: amount, status: good ? 'eligible' : 'sent_to_team', audit: log(d, good ? 'offer_in_range' : 'offer_under_floor', `${usd(amount)} offered; card hold released`) })
      if (!d.test) await lead(db, d, `Private offer of ${usd(amount)} on the ${d.vehicle_name}. ${good ? 'In range: asked for the $500 deposit.' : 'Under the floor: told it was sent to the team.'}`)
      await mail(TEAM, `Offer of ${usd(amount)}: ${d.vehicle_name}`, {
        heading: good ? 'Offer in range' : 'Offer under the floor',
        paragraphs: [good ? 'The customer has been asked for the $500 deposit. The car goes pending when it is paid.' : 'The customer was told the offer was sent to the team. Nothing is held. Follow up if you want to counter.'],
        rows: rows(d, [['Offer', usd(amount)], ['Floor', usd(Number(d.floor))]]),
        button: { label: 'Open deposits', url: `${site}/admin/deposits` },
      })
      return json(view(d))
    }

    if (b.action === 'offer_deposit') {
      if (d.status !== 'eligible') return json({ error: 'This offer is not waiting on a deposit.', ...view(d) }, 409)
      const v = await car(db, d.vehicle_id)
      if (!v || v.status !== 'available') return json({ error: 'This car is no longer available.' }, 409)
      try {
        const s = await checkout(db, d, site, DEPOSIT, `Refundable deposit with your offer, ${d.vehicle_name}`, false, `${site}/deposit/${d.token}`)
        await save(db, d, { deposit_session_id: s.id })
        return json({ url: s.url })
      } catch (e) { return fail(e) }
    }
  }

  /* ---------- staff ---------- */

  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  const { data: d } = await db.from('deposits').select('*').eq('id', String(b.id ?? '')).maybeSingle()
  if (!d) return json({ error: 'Deposit not found.' }, 404)

  if (b.action === 'refund') {
    if (!['paid', 'paid_conflict'].includes(d.status) || !d.deposit_intent_id) return json({ error: 'There is no paid deposit to refund on this record.' }, 400)
    try {
      const r = await stripe(db, d.test, 'POST', 'refunds', { payment_intent: d.deposit_intent_id }, `refund_${d.id}`)
      await db.rpc('release_vehicle', { p_ref: d.id })
      const request = await save(db, d, { status: 'refunded', refund_id: r.id, audit: log(d, 'refunded_by_staff', `${usd(DEPOSIT)} refunded${d.status === 'paid' ? '; car relisted' : ''}`) })
      const emailed = await mail(d.email, `Your deposit on the ${d.vehicle_name} has been refunded`, { heading: 'Deposit refunded', paragraphs: [`Hi ${d.customer_name.split(' ')[0]}, your ${usd(DEPOSIT)} deposit on the ${d.vehicle_name} has been refunded in full. It can take a few days to show on your statement.`] })
      return json({ request, emailed })
    } catch (e) { return json({ error: `Stripe did not refund it: ${(e as Error).message}` }, 502) }
  }
  if (b.action === 'complete') {
    if (d.status !== 'paid') return json({ error: 'Only a held car can be marked sold from here.' }, 400)
    await db.from('vehicles').update({ status: 'sold', sold_on: new Date().toISOString().slice(0, 10), pending_reason: null, pending_until: null, pending_ref: null }).eq('pending_ref', d.id)
    return json({ request: await save(db, d, { status: 'completed', audit: log(d, 'completed', 'Sale completed; car marked sold') }) })
  }
  if (b.action === 'note') {
    if (!clean(b.note, 1)) return json({ error: 'Write a note first.' }, 400)
    return json({ request: await save(db, d, { staff_notes: `${d.staff_notes ? `${d.staff_notes}\n` : ''}${new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York' })}: ${clean(b.note, 1000)}` }) })
  }
  return json({ error: 'unknown_action' }, 400)
})
