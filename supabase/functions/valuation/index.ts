// "Value your car": saves the shopper's details as a lead, then asks SpecScan to price the car.
//
// The page calls this function; this function calls SpecScan. The partner key is a secret of this
// function (SPECSCAN_PARTNER_KEY) and never reaches the browser. The page is given SpecScan's
// `customer` block and nothing else; everything meant for staff is saved on the lead.
//
// Whatever goes wrong after the lead is saved, the answer is "we will value it by hand".
import { createClient } from 'jsr:@supabase/supabase-js@2'

const SPECSCAN = 'https://specscan-backend.connord138.workers.dev/v1/partner/value'
const PLANS: Record<string, string> = { trade_in: 'Trade it in', sell: 'Sell it to us', consign: 'Consign it' }
const CONDITIONS = ['excellent', 'good', 'fair', 'poor']
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/
const BY_HAND = { show: false, message: 'We will value your car by hand and be in touch.' }

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

async function askSpecScan(key: string, body: unknown) {
  const res = await fetch(SPECSCAN, {
    method: 'POST',
    // No Origin header is sent from here; SpecScan refuses any call that carries one.
    headers: { 'Content-Type': 'application/json', 'X-Partner-Key': key },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60000),
  })
  return { status: res.status, value: await res.json().catch(() => null) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ saved: false, error: 'method_not_allowed' }, 405)

  const b = await req.json().catch(() => null)
  if (!b || typeof b !== 'object') return json({ saved: false, error: 'invalid_body' }, 400)

  const name = text(b.name, 120)
  const email = text(b.email, 200)
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ saved: false, error: 'contact_required' }, 400)
  const vin = text(b.vin, 17).toUpperCase()
  const hasVin = VIN.test(vin)
  const mileage = Number.parseInt(String(b.mileage ?? '').replace(/[^0-9]/g, ''), 10)
  const plan = b.plan in PLANS ? (b.plan as string) : 'sell'
  const condition = CONDITIONS.includes(b.condition) ? (b.condition as string) : 'good'
  const car = text(b.car, 120)
  const notes = text(b.notes, 2000)

  // 1. The lead is saved first, so nothing below can lose it.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: lead, error } = await db.from('inquiries').insert({
    name, email, phone: text(b.phone, 40) || null,
    vehicle: `Valuation: ${car || (hasVin ? vin : 'car not named')}`,
    message: [`${PLANS[plan]}.`, `VIN ${hasVin ? vin : 'not given'}.`, `${Number.isFinite(mileage) ? mileage.toLocaleString('en-US') : '?'} miles.`,
      `Condition: ${condition}.`, notes].filter(Boolean).join(' '),
  }).select('id').single()
  if (error) return json({ saved: false, error: 'lead_not_saved' }, 500)

  const finish = async (valuation: Record<string, unknown>, customer: unknown, vehicle?: string) => {
    await db.from('inquiries').update({ valuation, ...(vehicle ? { vehicle } : {}) }).eq('id', lead.id)
    return json({ saved: true, customer })
  }

  // 2. Price it, when there is enough to price and the key is in place.
  const key = Deno.env.get('SPECSCAN_PARTNER_KEY')
  if (!hasVin || !Number.isFinite(mileage) || mileage > 500000) return finish({ skipped: 'no_vin_or_mileage' }, BY_HAND)
  if (!key) return finish({ skipped: 'specscan_key_not_set' }, BY_HAND)

  try {
    const ask = { vin, mileage, plan, condition }
    const started = Date.now()
    let r = await askSpecScan(key, ask)
    // A 503 is worth one more try after a few seconds, as long as the first attempt failed fast.
    if (r.status === 503 && Date.now() - started < 20000) {
      await new Promise((ok) => setTimeout(ok, 4000))
      r = await askSpecScan(key, ask)
    }
    const v = r.value
    if (r.status !== 200 || !v?.ok || !v.customer) {
      return finish({ failed: v?.error ?? `http_${r.status}`, status: r.status, message: v?.message ?? null }, BY_HAND)
    }
    // 3. Staff detail goes on the lead; the page gets `customer` and nothing else.
    const named = v.vehicle ? [v.vehicle.year, v.vehicle.make, v.vehicle.model].filter(Boolean).join(' ') : ''
    return finish(
      { staff: v.staff, vehicle: v.vehicle, customer: v.customer, usage: v.usage, condition: v.condition, plan: v.plan },
      v.customer,
      !car && named ? `Valuation: ${named}` : undefined,
    )
  } catch (e) {
    return finish({ failed: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'request_failed' }, BY_HAND)
  }
})
