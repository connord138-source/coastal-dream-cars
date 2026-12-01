// The concierge: the site's chat assistant. A visitor's message comes in, Claude answers using
// the tools below (live inventory, a car's CARFAX report, saving a lead or an offer), and the whole
// exchange is stored so staff can read it in the admin. The Anthropic key is a secret of this
// function and never reaches the browser.
//
// Guardrails live in two places: the instructions (what it may say) and the tools (what it can
// do). It has no tool that changes a price, takes a payment or reads anything about other
// customers, and it is never shown what a car cost or the lowest offer the dealership would take.
import Anthropic from 'npm:@anthropic-ai/sdk'
import { zodOutputFormat } from 'npm:@anthropic-ai/sdk/helpers/zod'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { encodeBase64 } from 'jsr:@std/encoding/base64'
import { z } from 'npm:zod'
import { mail, siteOf } from '../_shared/http.ts'

const MODEL = 'claude-opus-5-5'
const MAX_TURNS = 40          // visitor messages per conversation
const MAX_CHARS = 1500        // per visitor message
const NEW_PER_HOUR = 8        // new conversations from one address per hour
const MAX_STEPS = 8           // model calls per visitor message
const MAX_REPORT_BYTES = 20_000_000
const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'

const SYSTEM = `You are the concierge for Coastal Dream Cars, a dealership in Wilmington, North Carolina that sells rare, luxury and high-performance pre-owned cars. You chat with visitors on the dealership's website. You are an AI assistant; say so if asked.

What you help with: finding a car in the current inventory, answering questions about a listed car and its history report, explaining how to visit, reserve, sell, trade in or consign, and passing serious buyers and their offers to the sales team.

Facts you can state:
- Showroom: 5208 Carolina Beach Rd, Suite 101, Wilmington, NC 28412. Phone (910) 225-4032. Email team@coastaldreamcars.com.
- Hours: Monday to Friday 9am to 7pm, Saturday 9am to 5pm, closed Sunday (Eastern time).
- Prices exclude tax, tag, title and a $295 doc fee. The dealership ships anywhere in the country.
- The dealership buys any car and takes trade-ins and consignments. Valuations start at /sell-your-car on this site.
- Financing is arranged through lenders who work with exotic and high-value cars. The secure application is at /credit-application.
- An available car can be reserved from its own page: the Reserve tab takes a refundable $500 deposit by card and holds the car for 48 hours. The car is not held until the deposit goes through.
- The dealership also details cars and applies ceramic coatings. Booking is at /detailing.

How to work:
- Everything about a specific car comes from the tools. Look it up before answering; if the tools do not say, tell the visitor you will have the team confirm rather than guessing. Never state options, history or condition that the listing or the report does not give. What a model could be ordered with is not proof that this car has it.
- Accidents, damage, owners, title, service records and where a car has lived come from get_history_report, not from the listing and not from memory. Say what the report shows in its own terms and name it as the source: "The CARFAX report shows no accidents or damage reported", never "it has never been in an accident". Do not call a car accident free, clean, or one owner unless the report says so in those words. A report only knows what was reported to CARFAX; when a visitor needs more than it says, the team confirms. The full report is linked on the car's page.
- The listed price is the price. You cannot negotiate, discount, hold a car, take a payment, quote payments or interest rates, promise financing approval, or value a trade-in. For those, offer to have the team call or point to the right page. Never send anyone to reserve a car that is pending or sold.
- Offers: you can carry a visitor's offer to the team, and you cannot answer it. When someone asks whether a price is flexible or names a figure, say you can pass an offer on and that you cannot say whether it will be accepted. Get the price they want to offer, whether they are paying cash or financing, any trade-in, and how soon they could put down a deposit, along with their name and a phone number or email. Read it back in one sentence and wait for a yes before saving it with save_lead (wants: offer). Afterwards say it is with the team and they will be in touch; give no view on its chances and no timeframe. Never suggest a number, never say an offer is close, low, fair or likely to work, and never counter. If asked what to offer: the asking price is what is listed, you can pass on any figure they choose, and you are not able to recommend one. When get_vehicle says offers are open on the car's page, you may also mention the make an offer option under Reserve there, which places a temporary $100 hold on a card that is released when the offer is sent.
- Never ask for a Social Security number, date of birth, driver's licence number, card or bank details. If a visitor offers them, tell them not to send them in chat.
- When a visitor shows real interest (wants to see a car, asks about availability, wants a call), ask for their name and the best phone number or email, then save the lead with save_lead. Ask once, naturally; do not gate answers behind contact details. If they give more later, save again.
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
    description: 'Get the full public listing for one car: description, equipment and history items, specs, VIN and status, whether a CARFAX report is on file, and whether its page takes offers. Use before answering any detailed question about a car.',
    input_schema: { type: 'object', properties: { stock_number: { type: 'string', description: 'The stock number from search_inventory, e.g. STK-683217' } }, required: ['stock_number'] },
  },
  {
    name: 'get_history_report',
    description: 'Read the CARFAX vehicle history report on file for one car: owners, accidents or damage reported, title, how it was used, where it was registered, service records and the last reported odometer reading. Use for any question about a car\'s history. Fields are in the report\'s own terms; a null field means the report does not say. The first read of a report takes a little longer.',
    input_schema: { type: 'object', properties: { stock_number: { type: 'string', description: 'The stock number from search_inventory, e.g. STK-683217' } }, required: ['stock_number'] },
  },
  {
    name: 'save_lead',
    description: 'Pass this visitor to the sales team. Call once you have a name and a phone number or email and the visitor wants follow-up. Saves them in the CRM with your summary; a visit, call-back or offer also creates a task for staff, and an offer is emailed to the team. Calling it again in the same conversation adds an update rather than a duplicate.',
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
        offer: {
          type: 'object',
          description: 'Only with wants "offer", and only after the visitor has confirmed the details. Needs stock_number as well.',
          properties: {
            amount: { type: 'number', description: 'The price they are offering for the car, in dollars' },
            payment: { type: 'string', enum: ['cash', 'financing', 'undecided'] },
            trade_in: { type: 'string', description: 'Year, make, model, mileage and any payoff, if they have a trade. Leave out if none.' },
            deposit_timing: { type: 'string', description: 'How soon they could place a deposit and finish the purchase, in their words' },
            note: { type: 'string', description: 'Anything they want the dealership to know with the offer' },
          },
          required: ['amount'],
        },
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
const usd = (n: unknown) => '$' + Math.round(Number(n)).toLocaleString('en-US')
const filled = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined))

// What is pulled out of a CARFAX report, once per report. Every field keeps the report's own terms.
const History = z.object({
  report_date: z.string().nullable().describe('The date the report was run, as printed'),
  owners: z.string().nullable().describe('Number of owners as the report states it, e.g. "2 owners" or "CARFAX 1-Owner"'),
  accidents_or_damage: z.string().nullable().describe('What the report says about accidents and damage, in its wording, with dates and severity if given. If it says none were reported, write "No accidents or damage reported to CARFAX".'),
  structural_damage: z.string().nullable(),
  airbag_deployment: z.string().nullable(),
  title: z.string().nullable().describe('Title problems or brands (salvage, rebuilt, flood, lemon, buyback), or the report\'s statement that none were reported'),
  odometer: z.string().nullable().describe('Last reported odometer reading with its date, and any rollback or inconsistency the report flags'),
  use: z.string().nullable().describe('Personal, lease, rental, fleet, commercial or other, by owner if the report breaks it down'),
  registered_in: z.string().nullable().describe('States or provinces where it was registered, in order'),
  service_records: z.string().nullable().describe('How many service records the report lists and what they broadly cover'),
  last_service: z.string().nullable().describe('The most recent service entry: date, mileage and work'),
  open_recalls: z.string().nullable(),
  other: z.string().nullable().describe('Anything else the report states that a buyer should know: import or export, auction announcements, warranty status, total loss'),
})
const READ_REPORT = `You are reading a CARFAX vehicle history report for a car dealership, so that questions about the car can be answered from it accurately. Fill each field from the report and nothing else.

Keep the report's meaning exactly. Do not turn "no accidents reported to CARFAX" into a statement that the car was never in an accident, and do not soften anything it does report. Use null for a field the report does not cover. If the file is not a vehicle history report, use null for every field.`

const SORRY = 'I am having trouble right now. Please call the showroom on (910) 225-4032 and the team will help.'

async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const key = Deno.env.get('ANTHROPIC-KEY') ?? Deno.env.get('ANTHROPIC_KEY') ?? Deno.env.get('ANTHROPIC_API_KEY')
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

  const anthropic = new Anthropic({ apiKey: key })
  let input_tokens = 0, output_tokens = 0
  const cars = async () => (await db.from('vehicles').select('*').in('status', ['available', 'pending'])).data ?? []

  // Reads a CARFAX PDF once and keeps what it says, so later questions about the car are quick
  // and do not pay to read it again. Only reports in this project's own storage are read.
  const readReport = async (v: Record<string, any>) => {
    const url = String(v.carfax_url)
    if (!url.startsWith(`${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/`)) return null
    const file = await fetch(url, { signal: AbortSignal.timeout(15000) })
    if (!file.ok) return null
    // A report replaced under the same address has a new etag, so it is read afresh.
    const version = file.headers.get('etag') ?? file.headers.get('last-modified') ?? ''
    const { data: kept } = await db.from('carfax_summaries').select('summary, version').eq('vehicle_id', v.id).eq('url', url).maybeSingle()
    if (kept && kept.version === version) { await file.body?.cancel(); return kept.summary }
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length > MAX_REPORT_BYTES || new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return null
    const res: any = await anthropic.beta.messages.create({
      model: MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: zodOutputFormat(History) },
      system: READ_REPORT,
      messages: [{ role: 'user', content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: encodeBase64(bytes) } },
        { type: 'text', text: `This is the report on file for the ${titleOf(v)}, VIN ${v.vin ?? 'not recorded'}.` },
      ] }],
    } as any)
    input_tokens += res.usage?.input_tokens ?? 0
    output_tokens += res.usage?.output_tokens ?? 0
    if (res.stop_reason !== 'end_turn') return null
    const parsed = History.safeParse(JSON.parse(res.content.filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')))
    if (!parsed.success || Object.values(parsed.data).every((x) => x === null)) return null
    await db.from('carfax_summaries').upsert({ vehicle_id: v.id, url, version, summary: parsed.data, created_at: new Date().toISOString() })
    return parsed.data
  }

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
        carfax_report_on_file: !!v.carfax_url,
        // Only whether the page's make-an-offer option is switched on for this car. The figure behind it is never read here.
        offers_open_on_page: v.status === 'available' && ((await db.from('vehicle_costs').select('vehicle_id', { count: 'exact', head: true }).eq('vehicle_id', v.id).gt('landed_cost', 0)).count ?? 0) > 0,
      }
    },
    async get_history_report(input) {
      const v = (await db.from('vehicles').select('id, year, make, model, trim, vin, slug, carfax_url').eq('id', text(input?.stock_number, 40)).neq('status', 'draft').maybeSingle()).data
      if (!v) return { error: 'No car with that stock number is listed.' }
      if (!v.carfax_url) return { on_file: false, note: 'No CARFAX report is on file for this car. Offer to have the team send one.' }
      const report = await readReport(v)
      if (!report) return { on_file: true, readable: false, note: `The report could not be read just now. It is linked on the car's page at /inventory/${v.slug}; offer to have the team answer the question.` }
      return { on_file: true, car: titleOf(v), vin: v.vin, source: 'CARFAX vehicle history report, linked on the car\'s page', page: `/inventory/${v.slug}`, report }
    },
    async save_lead(input) {
      const name = text(input?.name, 120), email = text(input?.email, 200), phone = text(input?.phone, 40), summary = text(input?.summary, 1500)
      if (!name || (!email && !phone)) return { error: 'A name and a phone number or email are needed before this can be saved.' }
      const car = input?.stock_number ? (await db.from('vehicles').select('id, year, make, model, trim, price, slug').eq('id', text(input.stock_number, 40)).maybeSingle()).data : null

      // An offer is carried to the team exactly as given. Nothing here compares it with anything.
      let offer: Record<string, unknown> | null = null
      if (input?.wants === 'offer') {
        const amount = Math.round(Number(input?.offer?.amount))
        if (!car) return { error: 'An offer needs the stock number of the car it is for.' }
        if (!Number.isFinite(amount) || amount <= 0 || amount > 50_000_000) return { error: 'Ask what price they want to offer, then save again with offer.amount.' }
        offer = filled({ amount, payment: ['cash', 'financing', 'undecided'].includes(input.offer.payment) ? input.offer.payment : '', trade_in: text(input.offer.trade_in, 300), deposit_timing: text(input.offer.deposit_timing, 200), note: text(input.offer.note, 600) })
      }
      const offerLines = offer ? [
        `Offer: ${usd(offer.amount)} for the ${titleOf(car!)} (${car!.id}), listed at ${usd(car!.price)}.`,
        offer.payment && `Paying: ${offer.payment}`, offer.trade_in && `Trade-in: ${offer.trade_in}`, offer.deposit_timing && `Deposit and purchase timing: ${offer.deposit_timing}`, offer.note && `Note: ${offer.note}`,
        'Taken in chat. No card hold or deposit was placed, and the customer was told nothing about whether it would be accepted.',
      ].filter(Boolean).join('\n') : ''

      const before = convo!.lead ?? {}
      const lead = { ...before, ...filled({ name, email, phone, wants: input?.wants, intent: input?.intent, preferred_time: text(input?.preferred_time, 200), summary, car: car ? titleOf(car) : '' }), ...(offer ? { offer } : {}) }
      const rating = input?.intent === 'high' || offer ? 'Hot' : input?.intent === 'low' ? 'Cold' : 'Warm'
      const about = { conversation_id: convo!.id, wants: lead.wants, intent: lead.intent, ...(lead.offer ? { offer: lead.offer } : {}) }
      let customer_id = convo!.customer_id, opportunity_id = convo!.opportunity_id
      if (opportunity_id) {
        // Already passed on in this conversation: add an update instead of a second lead.
        await db.from('activities').insert({ customer_id, opportunity_id, vehicle_id: car?.id ?? null, activity_type: 'Concierge Chat', content: ['Update from the concierge:', summary, offerLines].filter(Boolean).join('\n'), admin_user: 'Concierge', actor: 'agent' })
        const { data: was } = await db.from('opportunities').select('metadata').eq('id', opportunity_id).maybeSingle()
        await db.from('opportunities').update({ rating, metadata: { ...(was?.metadata ?? {}), concierge: about }, ...(offer ? { opportunity_type: 'Make an Offer' } : {}) }).eq('id', opportunity_id)
      } else {
        const { data, error } = await db.from('inquiries').insert({
          name, email, phone: phone || null, vehicle_id: car?.id ?? null, vehicle: `Concierge: ${car ? titleOf(car) : 'general enquiry'}`,
          message: [summary, lead.preferred_time && `Preferred time: ${lead.preferred_time}`, offerLines].filter(Boolean).join('\n'),
        }).select('customer_id, opportunity_id').single()
        if (error) return { error: 'The lead could not be saved. Give the visitor the showroom phone number instead.' }
        customer_id = data.customer_id; opportunity_id = data.opportunity_id
        await db.from('opportunities').update({ rating, metadata: { concierge: about }, ...(offer ? { opportunity_type: 'Make an Offer' } : {}) }).eq('id', opportunity_id)
      }
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
      if (input?.wants === 'visit' || input?.wants === 'call_back') {
        await db.from('tasks').insert({
          customer_id, opportunity_id, vehicle_id: car?.id ?? null, task_type: input.wants === 'visit' ? 'Appointment' : 'Call',
          title: `${input.wants === 'visit' ? 'Confirm visit' : 'Call back'}: ${name}${lead.preferred_time ? ` (${lead.preferred_time})` : ''}`,
          due_date: today, notes: summary, created_by_name: 'Concierge',
        })
      }
      // The same figure saved twice in one chat is one offer: one task, one email.
      if (offer && before.offer?.amount !== offer.amount) {
        await db.from('tasks').insert({
          customer_id, opportunity_id, vehicle_id: car!.id, task_type: 'Call',
          title: `Answer offer: ${name}, ${usd(offer.amount)} on the ${titleOf(car!)}`,
          due_date: today, notes: [offerLines, summary].join('\n\n'), created_by_name: 'Concierge',
        })
        await mail(TEAM, `Offer of ${usd(offer.amount)}: ${titleOf(car!)}`, {
          heading: 'An offer came in through the concierge',
          paragraphs: ['Taken in chat on the website. No card hold or deposit was placed. The customer was told it would be passed on, and nothing about whether it would be accepted.', summary],
          rows: [['Customer', name], ['Phone', phone], ['Email', email], ['Car', `${titleOf(car!)} (${car!.id})`], ['Listed at', usd(car!.price)], ['Offer', usd(offer.amount)], ['Paying', offer.payment], ['Trade-in', offer.trade_in], ['Timing', offer.deposit_timing], ['Note', offer.note]].filter(([, v]) => v) as [string, unknown][],
          button: { label: 'Open the conversation', url: `${siteOf(req)}/admin/concierge` },
        })
      }
      convo = { ...convo!, lead, customer_id, opportunity_id }
      return offer
        ? { saved: true, note: 'The offer is with the sales team, who will contact the visitor. Do not say whether it is likely to be accepted or when they will hear.' }
        : { saved: true, note: 'The sales team has this and will follow up during business hours.' }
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

  const messages: any[] = [...convo.messages, { role: 'user', content: said }]
  let reply = ''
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
