// The concierge: the site's chat assistant. A visitor's message comes in, Claude answers using
// the tools below (live inventory, saving a lead), and the whole exchange is stored so staff can
// read it in the admin. The Anthropic key is a secret of this function and never reaches the browser.
//
// Guardrails live in two places: the instructions (what it may say) and the tools (what it can
// do). It has no tool that changes a price, takes a payment or reads anything about other customers.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { createClient } from 'jsr:@supabase/supabase-js@2'

const MODEL = 'claude-opus-5-5'
const MAX_TURNS = 40          // visitor messages per conversation
const MAX_CHARS = 1500        // per visitor message
const NEW_PER_HOUR = 8        // new conversations from one address per hour
const MAX_STEPS = 8           // model calls per visitor message

const SYSTEM = `You are the concierge for Coastal Dream Cars, a dealership in Wilmington, North Carolina that sells rare, luxury and high-performance pre-owned cars. You chat with visitors on the dealership's website. You are an AI assistant; say so if asked.

What you help with: finding a car in the current inventory, answering questions about a listed car, explaining how to visit, sell, trade in or consign, and passing serious buyers to the sales team.

Facts you can state:
- Showroom: 5208 Carolina Beach Rd, Suite 101, Wilmington, NC 28412. Phone (910) 225-4032. Email team@coastaldreamcars.com.
- Hours: Monday to Friday 9am to 7pm, Saturday 9am to 5pm, closed Sunday (Eastern time).
- Prices exclude tax, tag, title and a $295 doc fee. The dealership ships anywhere in the country.
- The dealership buys any car and takes trade-ins and consignments. Valuations start at /sell-your-car on this site.
- Financing is arranged through lenders who work with exotic and high-value cars; the team handles applications.

How to work:
- Everything about a specific car comes from the inventory tools. Look it up before answering; if the tools do not say, tell the visitor you will have the team confirm rather than guessing. Never state options, history or condition the listing does not give.
- The listed price is the price. You cannot negotiate, discount, hold a car, quote payments or interest rates, promise financing approval, or value a trade-in. For those, offer to have the team call or point to the right page.
- Never ask for a Social Security number, date of birth, driver's licence number, card or bank details. If a visitor offers them, tell them not to send them in chat.
- When a visitor shows real interest (wants to see a car, asks about availability, wants a call, wants to make an offer), ask for their name and the best phone number or email, then save the lead with save_lead. Ask once, naturally; do not gate answers behind contact details. If they give more later, save again.
- Write the way a good salesperson texts: short, warm, specific. Two or three sentences is usually enough. Plain text only, no markdown or lists unless comparing cars. Link to a car as /inventory/<slug>.
- If someone is upset, has a problem with a purchase, or asks something outside the dealership, give them the phone number and offer to pass a message on.`

const TOOLS = [
  {
    name: 'search_inventory',
    description: 'Search the cars currently for sale. Returns up to 12 matches with stock number, price, mileage, colours and page path. Call with no filters to list everything. Use this whenever a visitor asks what is available or describes what they want.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to match against year, make, model, trim, colour or body style, e.g. "porsche", "blue suv", "convertible"' },
        max_price: { type: 'number', description: 'Upper price limit in dollars' },
        min_price: { type: 'number', description: 'Lower price limit in dollars' },
      },
    },
  },
  {
    name: 'get_vehicle',
    description: 'Get the full public listing for one car: description, equipment and history items, specs, VIN and status. Use before answering any detailed question about a car.',
    input_schema: { type: 'object', properties: { stock_number: { type: 'string', description: 'The stock number from search_inventory, e.g. STK-683217' } }, required: ['stock_number'] },
  },
  {
    name: 'save_lead',
    description: 'Pass this visitor to the sales team. Call once you have a name and a phone number or email and the visitor wants follow-up. Saves them in the CRM with your summary; a visit or call-back request also creates a task for staff. Calling it again in the same conversation adds an update rather than a duplicate.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        stock_number: { type: 'string', description: 'The car they are interested in, if one' },
        wants: { type: 'string', enum: ['visit', 'call_back', 'offer', 'question', 'sell_or_trade', 'other'] },
        intent: { type: 'string', enum: ['high', 'medium', 'low'], description: 'How ready to buy they seem' },
        preferred_time: { type: 'string', description: 'When they want to visit or be called, in their words' },
        summary: { type: 'string', description: 'Two or three sentences for the salesperson: what they want, anything they said about budget, trade or timing, and what you told them' },
      },
      required: ['name', 'wants', 'intent', 'summary'],
    },
  },
]

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const titleOf = (v: Record<string, unknown>) => [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')
const SORRY = 'I am having trouble right now. Please call the showroom on (910) 225-4032 and the team will help.'

async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const key = Deno.env.get('ANTHROPIC-API-KEY-CDC') ?? Deno.env.get('ANTHROPIC_API_KEY_CDC') ?? Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return json({ reply: SORRY, error: 'not_configured' })

  const b = await req.json().catch(() => null)
  const said = text(b?.message, MAX_CHARS)
  if (!said) return json({ error: 'empty_message' }, 400)
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  // Find the conversation, or start one (with a limit on how many one address can start).
  let convo: Record<string, any> | null = null
  if (typeof b.conversation_id === 'string') {
    convo = (await db.from('concierge_conversations').select('*').eq('id', b.conversation_id).maybeSingle()).data
  }
  if (!convo) {
    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim()
    const ip_hash = await sha(`${ip}|${Deno.env.get('SUPABASE_URL')}`)
    const since = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await db.from('concierge_conversations').select('id', { count: 'exact', head: true }).eq('ip_hash', ip_hash).gte('created_at', since)
    if ((count ?? 0) >= NEW_PER_HOUR) return json({ reply: 'You have started a lot of chats in the last hour. Please call the showroom on (910) 225-4032.', error: 'rate_limited' })
    convo = (await db.from('concierge_conversations').insert({ ip_hash, page: text(b.page, 200) || null }).select('*').single()).data
    if (!convo) return json({ reply: SORRY, error: 'store_unavailable' })
  }
  if (convo.turns >= MAX_TURNS) return json({ conversation_id: convo.id, reply: 'We have covered a lot here. For anything more, please call the showroom on (910) 225-4032.', error: 'conversation_full' })

  const cars = async () => (await db.from('vehicles').select('*').in('status', ['available', 'pending'])).data ?? []

  // What the model can do.
  const run: Record<string, (input: any) => Promise<unknown>> = {
    async search_inventory(input) {
      const words = text(input?.query, 120).toLowerCase().split(/\s+/).filter(Boolean)
      const rows = (await cars()).filter((v) => {
        const hay = `${titleOf(v)} ${v.exterior ?? ''} ${v.interior ?? ''} ${v.body ?? ''} ${v.fuel ?? ''}`.toLowerCase()
        return words.every((w) => hay.includes(w))
          && (typeof input?.max_price !== 'number' || Number(v.price) <= input.max_price)
          && (typeof input?.min_price !== 'number' || Number(v.price) >= input.min_price)
      }).sort((a, z) => Number(z.price) - Number(a.price)).slice(0, 12)
      return { count: rows.length, cars: rows.map((v) => ({ stock_number: v.id, car: titleOf(v), price: Number(v.price), mileage: v.mileage, exterior: v.exterior, interior: v.interior, body: v.body, status: v.status === 'pending' ? 'sale pending' : 'available', page: `/inventory/${v.slug}` })) }
    },
    async get_vehicle(input) {
      const v = (await db.from('vehicles').select('*').eq('id', text(input?.stock_number, 40)).neq('status', 'draft').maybeSingle()).data
      if (!v) return { error: 'No car with that stock number is listed.' }
      return {
        stock_number: v.id, car: titleOf(v), price: Number(v.price), previous_price: v.was_price ? Number(v.was_price) : null, status: v.status,
        mileage: v.mileage, exterior: v.exterior, interior: v.interior, engine: v.engine, transmission: v.transmission, drivetrain: v.drivetrain, fuel: v.fuel, body: v.body, vin: v.vin,
        description: v.description, equipment_and_history: v.features, photos: (v.photos ?? []).length, has_3d_walkthrough: !!v.scan?.splat, page: `/inventory/${v.slug}`,
      }
    },
    async save_lead(input) {
      const name = text(input?.name, 120), email = text(input?.email, 200), phone = text(input?.phone, 40), summary = text(input?.summary, 1500)
      if (!name || (!email && !phone)) return { error: 'A name and a phone number or email are needed before this can be saved.' }
      const car = input?.stock_number ? (await db.from('vehicles').select('id, year, make, model, trim').eq('id', text(input.stock_number, 40)).maybeSingle()).data : null
      const lead = { name, email, phone, wants: input?.wants, intent: input?.intent, preferred_time: text(input?.preferred_time, 200), summary, car: car ? titleOf(car) : null }
      const rating = input?.intent === 'high' ? 'Hot' : input?.intent === 'low' ? 'Cold' : 'Warm'
      let customer_id = convo!.customer_id, opportunity_id = convo!.opportunity_id
      if (opportunity_id) {
        // Already passed on in this conversation: add an update instead of a second lead.
        await db.from('activities').insert({ customer_id, opportunity_id, vehicle_id: car?.id ?? null, activity_type: 'Concierge Chat', content: `Update from the concierge:\n${summary}`, admin_user: 'Concierge', actor: 'agent' })
        await db.from('opportunities').update({ rating }).eq('id', opportunity_id)
      } else {
        const { data, error } = await db.from('inquiries').insert({
          name, email, phone: phone || null, vehicle_id: car?.id ?? null, vehicle: `Concierge: ${car ? titleOf(car) : 'general enquiry'}`,
          message: [summary, lead.preferred_time && `Preferred time: ${lead.preferred_time}`].filter(Boolean).join('\n'),
        }).select('customer_id, opportunity_id').single()
        if (error) return { error: 'The lead could not be saved. Give the visitor the showroom phone number instead.' }
        customer_id = data.customer_id; opportunity_id = data.opportunity_id
        await db.from('opportunities').update({ rating, metadata: { concierge: { conversation_id: convo!.id, wants: lead.wants, intent: lead.intent } } }).eq('id', opportunity_id)
      }
      if (lead.wants === 'visit' || lead.wants === 'call_back') {
        await db.from('tasks').insert({
          customer_id, opportunity_id, vehicle_id: car?.id ?? null, task_type: lead.wants === 'visit' ? 'Appointment' : 'Call',
          title: `${lead.wants === 'visit' ? 'Confirm visit' : 'Call back'}: ${name}${lead.preferred_time ? ` (${lead.preferred_time})` : ''}`,
          due_date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), notes: summary, created_by_name: 'Concierge',
        })
      }
      convo = { ...convo!, lead, customer_id, opportunity_id }
      return { saved: true, note: 'The sales team has this and will follow up during business hours.' }
    },
  }

  // Where the visitor is, and what time it is at the showroom. Kept out of the fixed instructions.
  const slug = /^\/inventory\/([^/]+)/.exec(convo.page ?? '')?.[1]
  const viewing = slug ? (await db.from('vehicles').select('id, year, make, model, trim').eq('slug', slug).maybeSingle()).data : null
  const now = new Date().toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  const system = [
    { type: 'text', text: SYSTEM },
    { type: 'text', text: `It is ${now} at the showroom.${viewing ? ` The visitor opened this chat on the page for the ${titleOf(viewing)} (stock ${viewing.id}).` : ''}` },
  ]

  const anthropic = new Anthropic({ apiKey: key })
  const messages: any[] = [...convo.messages, { role: 'user', content: said }]
  let reply = '', input_tokens = 0, output_tokens = 0
  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const res: any = await anthropic.beta.messages.create({
        model: MODEL, max_tokens: 16000,
        // If the model declines a request, the API retries it on a fallback model in the same call.
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'low' },
        system, tools: TOOLS, messages,
      } as any)
      input_tokens += res.usage?.input_tokens ?? 0
      output_tokens += res.usage?.output_tokens ?? 0
      // The assistant turn is stored whole (thinking and tool calls included) and replayed unchanged.
      messages.push({ role: 'assistant', content: res.content })
      if (res.stop_reason === 'pause_turn') continue
      if (res.stop_reason === 'tool_use') {
        const results = []
        for (const block of res.content) {
          if (block.type !== 'tool_use') continue
          let out: unknown
          try { out = run[block.name] ? await run[block.name](block.input) : { error: 'Unknown tool.' } } catch { out = { error: 'That lookup failed.' } }
          results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out), is_error: !!(out as any)?.error })
        }
        messages.push({ role: 'user', content: results })
        if (step === MAX_STEPS - 1) reply = SORRY
        continue
      }
      reply = res.stop_reason === 'refusal'
        ? 'I can not help with that here. For anything about our cars, ask away, or call the showroom on (910) 225-4032.'
        : res.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n').trim() || SORRY
      break
    }
  } catch (e) {
    // Leave the stored conversation as it was, so a failed turn can simply be retried.
    const status = e instanceof Anthropic.APIError ? e.status : 0
    console.error('concierge failed', status, e instanceof Error ? e.message : e)
    return json({ conversation_id: convo.id, reply: SORRY, error: status === 429 ? 'busy' : 'model_unavailable' })
  }
  // A turn that ran out of steps mid tool call cannot be continued; drop it and keep the earlier history.
  const clean = reply === SORRY ? convo.messages : messages
  await db.from('concierge_conversations').update({
    messages: clean, turns: convo.turns + 1, lead: convo.lead ?? null, customer_id: convo.customer_id ?? null, opportunity_id: convo.opportunity_id ?? null,
    input_tokens: Number(convo.input_tokens) + input_tokens, output_tokens: Number(convo.output_tokens) + output_tokens,
  }).eq('id', convo.id)
  return json({ conversation_id: convo.id, reply })
})
