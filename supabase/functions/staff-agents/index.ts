// The back-office agents staff call from the admin: front desk, inventory and manager.
// Each is one request to Claude that returns a fixed shape; none of them sends, publishes or
// changes a record on its own. Staff apply what they agree with. Signed-in staff only.
//
// Standing rules: nothing here is given a Social Security number, date of birth or licence
// number, and nothing here can move money.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod'

const MODEL = 'claude-opus-5-5'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const titleOf = (v: any) => (v ? [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ') : '')

const HOUSE = `Coastal Dream Cars sells rare, luxury and high-performance pre-owned cars from 5208 Carolina Beach Rd, Suite 101, Wilmington, NC 28412. Phone (910) 225-4032, email team@coastaldreamcars.com. Open Monday to Friday 9am to 7pm, Saturday 9am to 5pm, closed Sunday. Prices exclude tax, tag, title and a $295 doc fee. The dealership ships nationwide, buys any car, and takes trade-ins and consignments.`

const VOICE = `Write the way the owner would: plain, direct, warm, specific to this person. Short sentences. No hyphens or dashes used as punctuation, no exclamation marks, no sales cliches, nothing that sounds machine written. State only what the records below confirm; if something is not in them, say the team will check rather than inventing it.`

/* ---------- front desk ---------- */

const FrontDesk = z.object({
  read: z.string().describe('One or two sentences: who this is, what they want, how serious they look'),
  rating: z.enum(['Hot', 'Warm', 'Cold']),
  next_step: z.string().describe('The single best next action for a salesperson, in one sentence'),
  task_title: z.string().describe('A task that would carry out the next step, written as a to-do'),
  task_type: z.enum(['Call', 'Email', 'Appointment', 'Follow-Up', 'Document', 'Appraisal', 'Other']),
  task_due_in_days: z.number().describe('0 for today, 1 for tomorrow, and so on'),
  reply_subject: z.string(),
  reply_body: z.string().describe('A reply the salesperson can send as is. Plain text. Signed "Coastal Dream Cars".'),
  cautions: z.array(z.string()).describe('Anything staff must check or be careful about before replying. Empty if nothing.'),
})

async function frontDesk(db: any, body: any) {
  const { data: opp } = await db.from('opportunities').select('*').eq('id', body.opportunity_id).maybeSingle()
  if (!opp) return { error: 'opportunity_not_found' }
  const [{ data: c }, { data: acts }, { data: car }, { data: inq }] = await Promise.all([
    // Only the columns a reply needs. Date of birth is deliberately left out.
    db.from('customers').select('first_name, last_name, preferred_name, primary_email, primary_phone, customer_type, lead_source, preferred_contact_method, do_not_call, do_not_email, do_not_text, notes, last_contacted_date').eq('id', opp.customer_id).single(),
    db.from('activities').select('activity_type, content, admin_user, created_at').eq('customer_id', opp.customer_id).order('created_at', { ascending: false }).limit(15),
    opp.vehicle_id ? db.from('vehicles').select('*').eq('id', opp.vehicle_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('inquiries').select('valuation').eq('opportunity_id', opp.id).not('valuation', 'is', null).maybeSingle(),
  ])
  const listing = car && { car: titleOf(car), status: car.status, price: Number(car.price), mileage: car.mileage, exterior: car.exterior, interior: car.interior, engine: car.engine, transmission: car.transmission, drivetrain: car.drivetrain, description: car.description, equipment_and_history: car.features, page: `/inventory/${car.slug}` }
  const v = inq?.valuation
  const valuation = v?.staff
    ? { note: 'From SpecScan. Staff figures are internal; only the figure the customer was shown may be repeated to them.', market_value: v.staff.market_value, confidence: v.staff.confidence, listings: v.staff.listings, customer_was_shown: v.customer?.show ? v.customer.amount : 'no figure' }
    : v ? { note: 'SpecScan did not price this car; it needs valuing by hand.' } : null
  const system = `You are the front desk for Coastal Dream Cars. A lead has come in and a salesperson wants your read on it and a first reply drafted. You advise; the salesperson decides and sends.

${HOUSE}

For the reply: ${VOICE} Never negotiate, discount, quote payments or rates, promise financing, or state a trade-in value the customer has not already been shown. Answer what they asked, then make the next step easy (a call, a visit, or the one thing you need from them). Keep it under 120 words.

Respect the contact flags: if the customer is marked do not email, call or text, say so in cautions and shape the next step around a channel that is allowed.`
  const user = `Lead:\n${JSON.stringify({ type: opp.opportunity_type, status: opp.status, source: opp.lead_source, about: opp.vehicle_name, received: opp.date_received, their_message: opp.original_message }, null, 1)}\n\nCustomer:\n${JSON.stringify(c, null, 1)}\n\nListing they asked about:\n${JSON.stringify(listing, null, 1)}\n\nValuation:\n${JSON.stringify(valuation, null, 1)}\n\nHistory, newest first:\n${JSON.stringify(acts, null, 1)}`
  const out = await ask(system, user, FrontDesk)
  if (out.error) return out
  const result = { ...out.value, at: new Date().toISOString(), by: body.who ?? 'staff' }
  await db.from('opportunities').update({ metadata: { ...(opp.metadata ?? {}), front_desk: result } }).eq('id', opp.id)
  await db.from('activities').insert({
    customer_id: opp.customer_id, opportunity_id: opp.id, vehicle_id: opp.vehicle_id, activity_type: 'Front Desk', actor: 'agent', admin_user: 'Front desk',
    content: `${result.read}\nSuggested: ${result.next_step}`,
  })
  return { result }
}

/* ---------- inventory ---------- */

const Inventory = z.object({
  issues: z.array(z.object({ field: z.string(), problem: z.string() })).describe('Things to fix before or after publishing, most important first. Empty if the listing is in good shape.'),
  suggested_description: z.string().describe('A description built only from the facts in the record'),
  left_out: z.array(z.string()).describe('Useful facts a buyer would want that the record does not contain, for staff to add if true'),
})

async function inventory(db: any, body: any) {
  const v = body.vehicle
  if (!v || typeof v !== 'object') return { error: 'vehicle_required' }
  const record = { car: titleOf(v), stock: v.stock, vin: v.vin, price: v.price, previous_price: v.was_price, mileage: v.mileage, body: v.body, exterior: v.exterior, interior: v.interior, engine: v.engine, transmission: v.transmission, drivetrain: v.drivetrain, fuel: v.fuel, description: v.description, equipment_and_history: v.features, photos: (v.photos ?? []).length, has_3d_scan: !!v.scan?.splat, status: v.status }
  const system = `You check listings for Coastal Dream Cars before they go on the site, and draft the description. Staff apply your suggestions themselves.

Listing rules: confirmed details only. Never add an option, feature, service item, ownership fact or condition claim that is not in the record, however typical it is for the model. No assumed factory equipment. ${VOICE} One to three sentences, leading with what makes this particular car worth a look.

Check for: missing or implausible specs (a VIN that is not 17 characters, a model year and mileage that do not fit, a drivetrain or engine that contradicts the model), a price above the previous price, fewer than 8 photos, an empty or generic description, equipment items that repeat each other or read as marketing rather than fact, and anything in the description that the rest of the record does not support.`
  const out = await ask(system, `The listing record:\n${JSON.stringify(record, null, 1)}`, Inventory)
  return out.error ? out : { result: out.value }
}

/* ---------- manager ---------- */

const Manager = z.object({
  headline: z.string().describe('One sentence on the state of the business today'),
  priorities: z.array(z.object({
    title: z.string().describe('What to do, as an instruction'),
    why: z.string().describe('One sentence of reason, with the fact behind it'),
    customer_id: z.string().nullable().describe('The id of the customer this concerns, exactly as given, or null'),
  })).describe('At most six, the most valuable first'),
  watch: z.array(z.string()).describe('Things that are not urgent but should not be forgotten. Empty if nothing.'),
})

async function manager(db: any, body: any) {
  const [{ data: opps }, { data: tasks }, { data: chats }, { data: cars }] = await Promise.all([
    db.from('opportunities').select('id, customer_id, vehicle_name, opportunity_type, status, rating, lead_source, date_received, last_contacted_date, next_follow_up_date, customer:customers(first_name, last_name)').eq('archived', false).not('status', 'in', '("Sold","Lost","Bad Lead/Spam")').order('date_received', { ascending: false }).limit(80),
    db.from('tasks').select('title, task_type, due_date, customer_id, assigned_to_name').eq('status', 'Open').order('due_date', { ascending: true }).limit(60),
    db.from('concierge_conversations').select('lead, turns, updated_at, customer_id').gte('updated_at', new Date(Date.now() - 48 * 3600_000).toISOString()).gt('turns', 0).limit(40),
    db.from('vehicles').select('id, year, make, model, trim, price, status, photos, description, scan, created_at').neq('status', 'sold'),
  ])
  const now = new Date()
  const snapshot = {
    now: now.toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
    today: now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }),
    open_leads: (opps ?? []).map((o: any) => ({ customer_id: o.customer_id, customer: [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(' '), about: o.vehicle_name, type: o.opportunity_type, status: o.status, rating: o.rating, source: o.lead_source, received: o.date_received, last_contacted: o.last_contacted_date, follow_up_due: o.next_follow_up_date })),
    open_tasks: tasks ?? [],
    concierge_last_48h: { chats: (chats ?? []).length, leads: (chats ?? []).filter((c: any) => c.lead).map((c: any) => ({ customer_id: c.customer_id, name: c.lead.name, wants: c.lead.wants, intent: c.lead.intent, summary: c.lead.summary })) },
    inventory: { for_sale: (cars ?? []).filter((c: any) => c.status !== 'draft').length, drafts: (cars ?? []).filter((c: any) => c.status === 'draft').length, with_3d_scan: (cars ?? []).filter((c: any) => c.scan?.splat).length, thin_listings: (cars ?? []).filter((c: any) => (c.photos ?? []).length < 8 || !c.description).map(titleOf) },
  }
  const system = `You are the manager's morning briefing for Coastal Dream Cars. You read the numbers and say what matters today. You do not act on anything.

${HOUSE}

Be concrete: name the customer, the car and the fact. A lead nobody has contacted is more urgent the hotter and newer it is. An overdue task beats a new one. If the day is quiet, say so plainly and keep the list short instead of padding it. Use only what is in the snapshot.`
  const out = await ask(system, `Snapshot:\n${JSON.stringify(snapshot, null, 1)}`, Manager)
  if (out.error) return out
  const content = { ...out.value, counts: { open_leads: snapshot.open_leads.length, open_tasks: snapshot.open_tasks.length, concierge_chats: snapshot.concierge_last_48h.chats } }
  const { data } = await db.from('briefings').insert({ content, requested_by: body.who ?? null }).select('*').single()
  return { result: data }
}

/* ---------- the model call ---------- */

async function ask(system: string, user: string, shape: any): Promise<{ value?: any; error?: string }> {
  const key = Deno.env.get('ANTHROPIC-KEY') ?? Deno.env.get('ANTHROPIC_KEY') ?? Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return { error: 'not_configured' }
  try {
    const res: any = await new Anthropic({ apiKey: key }).beta.messages.create({
      model: MODEL, max_tokens: 16000,
      // If the model declines a request, the API retries it on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: zodOutputFormat(shape) },
      system, messages: [{ role: 'user', content: user }],
    } as any)
    if (res.stop_reason === 'refusal') return { error: 'declined' }
    if (res.stop_reason === 'max_tokens') return { error: 'too_long' }
    const text = res.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
    const parsed = shape.safeParse(JSON.parse(text))
    return parsed.success ? { value: parsed.data } : { error: 'bad_shape' }
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : 0
    console.error('staff agent failed', status, e instanceof Error ? e.message : e)
    return { error: status === 429 ? 'busy' : 'model_unavailable' }
  }
}

const AGENTS: Record<string, (db: any, body: any) => Promise<any>> = { front_desk: frontDesk, inventory, manager }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  // Staff only: check the caller's own sign-in against the staff list before doing anything.
  const auth = req.headers.get('Authorization') ?? ''
  const caller = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: isStaff } = await caller.rpc('is_staff')
  if (isStaff !== true) return json({ error: 'staff_only' }, 403)
  const { data: me } = await caller.auth.getUser()

  const body = await req.json().catch(() => null)
  const run = body && AGENTS[body.agent]
  if (!run) return json({ error: 'unknown_agent' }, 400)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const out = await run(db, { ...body, who: me?.user?.email ?? 'staff' })
  return json(out, out.error ? 502 : 200)
})
