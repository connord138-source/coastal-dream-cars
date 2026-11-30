// Sends one email from team@ to a customer, at a staff member's click, and writes it to the
// customer's activity log. Nothing here sends on its own: an agent may draft a reply, but a
// signed-in person presses Send.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { admin, cors, json, mail } from '../_shared/http.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
  const { data: staff } = await caller.rpc('is_staff')
  if (staff !== true) return json({ error: 'staff_only' }, 403)
  const { data: me } = await caller.auth.getUser()

  const b = await req.json().catch(() => ({}))
  const subject = String(b.subject ?? '').trim().slice(0, 200)
  const body = String(b.body ?? '').trim().slice(0, 8000)
  if (!subject || !body) return json({ error: 'Write a subject and a message first.' }, 400)

  const db = admin()
  const { data: c } = await db.from('customers').select('id, first_name, primary_email, do_not_email').eq('id', String(b.customer_id ?? '')).maybeSingle()
  if (!c) return json({ error: 'Customer not found.' }, 404)
  if (!c.primary_email) return json({ error: 'This customer has no email address on file.' }, 400)
  if (c.do_not_email) return json({ error: 'This customer asked not to be emailed.' }, 400)

  // Blank lines separate paragraphs; the message goes out as written, with no heading.
  const sent = await mail(c.primary_email, subject, { heading: '', paragraphs: body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) })
  if (!sent) return json({ error: 'The email did not send. Check that Google is connected on the Account page.' }, 502)

  const who = me?.user?.email ?? 'Staff'
  await db.from('activities').insert({
    customer_id: c.id, opportunity_id: b.opportunity_id || null, activity_type: 'Outgoing Email',
    content: `Subject: ${subject}\n\n${body}`, admin_user: who, admin_user_id: me?.user?.id ?? null, actor: 'staff',
  })
  const now = new Date().toISOString()
  await db.from('customers').update({ last_contacted_date: now, last_activity_date: now }).eq('id', c.id)
  if (b.opportunity_id) await db.from('opportunities').update({ last_contacted_date: now }).eq('id', b.opportunity_id)
  return json({ ok: true, to: c.primary_email })
})
