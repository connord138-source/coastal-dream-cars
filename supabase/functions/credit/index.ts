// Receives the public credit application. The Social Security number, date of birth and licence
// number (the applicant's and any co-applicant's) are split off and sealed in the database; they
// are never logged, never emailed and never sent back. The team is told an application arrived,
// and reads it in the admin.
import { admin, cors, json, mail, siteOf } from '../_shared/http.ts'

const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'
const SEALED = ['ssn', 'dob', 'dl_number']
const TOP = ['first_name', 'last_name', 'email', 'home_phone', 'vehicle_of_interest', 'dl_photos', 'agree_to_terms', 'co_applicant', 'has_co_applicant']
const text = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max)
const digits = (v: unknown) => String(v ?? '').replace(/[^0-9]/g, '')
const without = (o: Record<string, unknown>, keys: string[]) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => !keys.includes(k)))
const sealedOf = (o: Record<string, unknown>) => Object.fromEntries(SEALED.map((k) => [k, text(o?.[k], 40)]))
const EMAIL = /^[^@ ]+@[^@ ]+[.][^@ ]+$/
const PHOTO = /^[0-9a-f-]{36}[/][A-Za-z0-9._-]{1,80}$/

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const raw = await req.text()
  if (raw.length > 60000) return json({ error: 'That application is too large to send. Call us instead.' }, 413)
  let b: any
  try { b = JSON.parse(raw) } catch { return json({ error: 'bad_request' }, 400) }

  const first = text(b.first_name, 80), last = text(b.last_name, 80), email = text(b.email).toLowerCase(), phone = text(b.home_phone, 40)
  if (!first || !last || !EMAIL.test(email) || digits(phone).length < 10) return json({ error: 'Enter your name, a working email and a phone number.' }, 400)
  if (digits(b.ssn).length !== 9) return json({ error: 'Enter your full nine digit Social Security number.' }, 400)
  if (!text(b.dob) || !text(b.dl_number)) return json({ error: 'Enter your date of birth and licence number.' }, 400)
  if (b.agree_to_terms !== true) return json({ error: 'Tick the box to authorise the credit check.' }, 400)
  const photos = (Array.isArray(b.dl_photos) ? b.dl_photos : []).map((p: unknown) => String(p)).filter((p: string) => PHOTO.test(p)).slice(0, 6)
  if (!photos.length) return json({ error: 'Add a photo of your licence.' }, 400)
  const co = b.has_co_applicant === true && b.co_applicant && typeof b.co_applicant === 'object' ? b.co_applicant : null
  if (co && digits(co.ssn).length !== 9) return json({ error: 'Enter the full Social Security number of the co-applicant.' }, 400)

  const db = admin()
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count } = await db.from('credit_applications').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', dayAgo)
  if ((count ?? 0) >= 3) return json({ error: 'We already have your application. Call us on (910) 225-4032 to change it.' }, 429)

  const details = { ...without(b, [...TOP, ...SEALED]), ...(co ? { co_applicant: without(co, SEALED) } : {}) }
  const { error } = await db.rpc('store_credit_application', {
    p_app: { first_name: first, last_name: last, email, phone, vehicle_of_interest: text(b.vehicle_of_interest), has_co_applicant: !!co, details, dl_photos: photos },
    p_secret: { ...sealedOf(b), ...(co ? { co: sealedOf(co) } : {}) },
  })
  if (error) {
    console.error('credit store failed', error.code) // the code only: the message could echo what was sent
    return json({ error: 'Your application was not saved. Call us on (910) 225-4032.' }, 500)
  }

  const site = siteOf(req)
  const car = text(b.vehicle_of_interest) || null
  const about = car ? ` for the ${car}` : ''
  await db.from('inquiries').insert({ vehicle: car ?? 'Credit application', name: `${first} ${last}`, email, phone, message: `Credit application submitted${about}. Read it under Credit applications in the admin.` })
  await mail(TEAM, `Credit application: ${first} ${last}`, {
    heading: 'New credit application',
    paragraphs: ['The full application is in the admin. Sensitive details are sealed there and are not included in this email.'],
    rows: [['Applicant', `${first} ${last}`], ['Phone', phone], ['Email', email], ['Vehicle of interest', car], ['Money down', b.money_down ? `$${text(b.money_down, 20)}` : null], ['Co-applicant', co ? 'Yes' : 'No']],
    button: { label: 'Open credit applications', url: `${site}/admin/credit-apps` },
  })
  await mail(email, 'We have your credit application', {
    heading: 'We have your application',
    paragraphs: [`Hi ${first}, thank you. Your credit application${about} has reached us and someone from the showroom will be in touch.`, 'If you did not send this, call us on (910) 225-4032.'],
  })
  return json({ ok: true })
})
