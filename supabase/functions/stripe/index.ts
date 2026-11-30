// Connects the dealership's Stripe account. Staff paste a key on /admin/payments; it is checked
// against Stripe, then kept in public.integrations, which only the service role can read. The key
// is never sent back to a browser: status answers with the account name and the key's last four.
//   POST {action:'status'} | {action:'connect', key} | {action:'disconnect'}     staff only
import { admin, cors, isStaff, json } from '../_shared/http.ts'

const SHAPE = /^(rk|sk)_(live|test)_[A-Za-z0-9]{16,}$/
const ask = (key: string, path: string) => fetch(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${key}` } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  const b = await req.json().catch(() => ({}))
  const db = admin()

  if (b.action === 'status') {
    const { data } = await db.from('integrations').select('data').eq('name', 'stripe').maybeSingle()
    const s = data?.data
    return json(s?.key ? { connected: true, name: s.name, live: s.live, restricted: s.restricted, ends: s.key.slice(-4), connected_at: s.connected_at } : { connected: false })
  }

  if (b.action === 'connect') {
    const key = String(b.key ?? '').trim()
    if (key.startsWith('pk_')) return json({ error: 'That is the publishable key. Use a restricted key, which starts with rk_.' }, 400)
    if (!SHAPE.test(key)) return json({ error: 'That does not look like a Stripe key. A restricted key starts with rk_live_.' }, 400)
    // The key must be real and able to do what deposits need: make a checkout and read a payment.
    const [checkout, payments] = await Promise.all([ask(key, 'checkout/sessions?limit=1'), ask(key, 'payment_intents?limit=1')])
    if (checkout.status === 401) return json({ error: 'Stripe did not accept that key. Copy it again from the Stripe dashboard.' }, 400)
    if (!checkout.ok || !payments.ok) return json({ error: 'The key works but is missing a permission. Give it Write on Checkout Sessions, PaymentIntents and Refunds, then paste it again.' }, 400)
    const account = await ask(key, 'account').then((r) => (r.ok ? r.json() : null)).catch(() => null)
    const name = account?.settings?.dashboard?.display_name || account?.business_profile?.name || null
    const live = key.includes('_live_')
    await db.from('integrations').upsert({ name: 'stripe', data: { key, name, live, restricted: key.startsWith('rk_'), account_id: account?.id ?? null, connected_at: new Date().toISOString() } })
    return json({ connected: true, name, live, restricted: key.startsWith('rk_'), ends: key.slice(-4) })
  }

  if (b.action === 'disconnect') {
    await db.from('integrations').delete().eq('name', 'stripe')
    return json({ connected: false })
  }
  return json({ error: 'unknown_action' }, 400)
})
