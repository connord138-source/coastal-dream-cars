// Stripe over plain HTTPS, with the key staff connected on the Payments page. `test` picks the
// test key. The key never leaves the server.
export async function stripe(db: any, test: boolean, method: string, path: string, params?: Record<string, string | number>, idem?: string) {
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
