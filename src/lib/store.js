// One data layer, two backends.
//  - Supabase, when VITE_SUPABASE_URL and VITE_SUPABASE_KEY are set.
//  - Demo mode otherwise: inventory is seeded from seed.js and edits are kept
//    in this browser only (localStorage + IndexedDB), so the whole site,
//    including the staff tools, runs with no backend at all.

import { createClient } from '@supabase/supabase-js'
import { SEED as BASE_SEED } from './seed'
import { TEST_SCAN } from './scan'

// The hosted preview attaches the test model to one car so the walkthrough can be tried.
const SEED = import.meta.env.VITE_PREVIEW
  ? BASE_SEED.map((v, i) => (i === 0 ? { ...v, scan: { ...TEST_SCAN, note: 'Test model for trying the controls. Not this car.' } } : v))
  : BASE_SEED

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_KEY
export const supabase = URL_ && KEY ? createClient(URL_, KEY) : null
export const DEMO = !supabase

const slugify = (v) =>
  `${v.year}-${v.make}-${v.model}-${v.stock}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/* ---------- demo backend ---------- */

const LS = 'cdc.vehicles.v1'
const readLocal = () => {
  try {
    const raw = localStorage.getItem(LS)
    if (raw) return JSON.parse(raw)
  } catch { /* storage unavailable: fall through to seed */ }
  return SEED
}
const writeLocal = (list) => {
  try { localStorage.setItem(LS, JSON.stringify(list)) } catch { /* ignore */ }
}

const idb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open('cdc-files', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('files')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
const idbPut = async (key, blob) => {
  const db = await idb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').put(blob, key)
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
  })
}
const idbGet = async (key) => {
  const db = await idb()
  return new Promise((resolve, reject) => {
    const req = db.transaction('files').objectStore('files').get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

const blobUrls = new Map()
/** Turn a stored file reference into something an <img> or the viewer can load. */
export async function resolveFile(ref) {
  if (!ref || !ref.startsWith('local:')) return ref
  if (blobUrls.has(ref)) return blobUrls.get(ref)
  const blob = await idbGet(ref)
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  blobUrls.set(ref, url)
  return url
}

/* ---------- public API ---------- */

export async function listVehicles({ includeHidden = false } = {}) {
  if (DEMO) {
    const all = readLocal()
    return includeHidden ? all : all.filter((v) => v.status !== 'draft')
  }
  let q = supabase.from('vehicles').select('*').order('price', { ascending: false })
  if (!includeHidden) q = q.neq('status', 'draft')
  const { data, error } = await q
  if (error) throw error
  return data
}

export async function getVehicle(slugOrId) {
  if (DEMO) return readLocal().find((v) => v.slug === slugOrId || v.id === slugOrId) ?? null
  const { data, error } = await supabase
    // legacy_id is the car's id on the old site, so links shared before the move still open the car.
    .from('vehicles').select('*').or(`slug.eq.${slugOrId},id.eq.${slugOrId},legacy_id.eq.${slugOrId}`).maybeSingle()
  if (error) throw error
  return data
}

export async function saveVehicle(v) {
  const row = { ...v, slug: slugify(v), id: v.id || v.stock }
  if (DEMO) {
    const list = readLocal()
    const i = list.findIndex((x) => x.id === row.id)
    if (i >= 0) list[i] = row
    else list.unshift(row)
    writeLocal(list)
    return row
  }
  const { data, error } = await supabase.from('vehicles').upsert(row).select().single()
  if (error) throw error
  return data
}

export async function deleteVehicle(id) {
  if (DEMO) return writeLocal(readLocal().filter((v) => v.id !== id))
  const { error } = await supabase.from('vehicles').delete().eq('id', id)
  if (error) throw error
}

/** What a car cost the dealership. Staff only; never part of the public vehicle record. */
export async function getCost(vehicleId) {
  if (DEMO || !vehicleId) return null
  const { data } = await supabase.from('vehicle_costs').select('landed_cost').eq('vehicle_id', vehicleId).maybeSingle()
  return data?.landed_cost ?? null
}

export async function saveCost(vehicleId, landedCost) {
  if (DEMO) return
  const { error } = await supabase.from('vehicle_costs').upsert({ vehicle_id: vehicleId, landed_cost: landedCost })
  if (error) throw error
}

/** Reads a VIN in the public NHTSA decoder and returns only the fields it actually knows. */
export async function decodeVin(vin) {
  const res = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`)
  const r = (await res.json()).Results?.[0]
  if (!r?.ModelYear || !r?.Make) return null
  const has = (raw, ...words) => words.some((w) => String(raw ?? '').toLowerCase().includes(w))
  const drive = r.DriveType
  const fuel = r.FuelTypePrimary
  const out = {
    year: Number(r.ModelYear) || null,
    // The decoder shouts makes (MCLAREN). Title case, except short ones such as BMW and GMC.
    make: r.Make.length <= 3 ? r.Make : r.Make.toLowerCase().replace(/(^|[\s-])\S/g, (c) => c.toUpperCase()),
    model: r.Model,
    // The decoder often lists every trim the VIN could be. Only a single answer is used.
    trim: /[,/]/.test(r.Trim ?? '') ? '' : r.Trim,
    engine: [r.DisplacementL && `${Number(r.DisplacementL).toFixed(1)}L`, r.EngineConfiguration, r.EngineCylinders > 0 && `${r.EngineCylinders} cyl`].filter(Boolean).join(' '),
    transmission: r.TransmissionStyle,
    drivetrain: has(drive, 'awd', 'all') ? 'AWD' : has(drive, '4wd', '4x4', 'four') ? '4WD' : has(drive, 'rwd', 'rear') ? 'RWD' : has(drive, 'fwd', 'front') ? 'FWD' : '',
    fuel: has(fuel, 'electric') ? 'Electric' : has(fuel, 'hybrid') ? 'Hybrid' : has(fuel, 'diesel') ? 'Diesel' : has(fuel, 'flex', 'e85') ? 'Flex Fuel' : has(fuel, 'gas') ? 'Gasoline' : '',
    doors: Number(r.Doors) || null,
  }
  return Object.fromEntries(Object.entries(out).filter(([, val]) => val))
}

/** Draw an image at most `max` pixels wide and return it as a WebP file. Never enlarges. */
async function sized(bitmap, max, quality) {
  const w = Math.min(bitmap.width, max), h = Math.round(bitmap.height * (w / bitmap.width))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h)
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/webp', quality))
  return { blob, w }
}

/**
 * Upload a listing photo the way the migrated ones are stored: a standard copy (1536 wide), a
 * thumbnail (768) and, when the original is big enough, a high-resolution copy (up to 2560), with
 * the original's size recorded. That is what lets a photo be offered sharp on large screens and
 * chosen for the home banner. Falls back to uploading the file as it is if the browser cannot
 * read it (some phone formats).
 */
export async function uploadPhoto(stock, file) {
  if (DEMO) return uploadFile('photos', stock, file)
  let bitmap
  try { bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { return uploadFile('photos', stock, file) }
  const stem = `${Date.now()}-${file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-50)}`
  const put = async (name, blob) => {
    const path = `${stock}/${name}`
    const { error } = await supabase.storage.from('photos').upload(path, blob, { upsert: false, contentType: 'image/webp', cacheControl: '31536000' })
    if (error) throw error
    return supabase.storage.from('photos').getPublicUrl(path).data.publicUrl
  }
  const out = { w: bitmap.width, h: bitmap.height }
  out.url = await put(`${stem}.webp`, (await sized(bitmap, 1536, 0.84)).blob)
  out.thumb = await put(`${stem}-thumb.webp`, (await sized(bitmap, 768, 0.8)).blob)
  if (bitmap.width >= 1300) {
    const big = await sized(bitmap, 2560, 0.88)
    out.large = await put(`${stem}-large.webp`, big.blob)
    out.lw = big.w
  }
  bitmap.close?.()
  return out
}

/** Upload a file and return a reference to store on the vehicle. */
export async function uploadFile(bucket, vehicleId, file) {
  const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-')
  const path = `${vehicleId}/${Date.now()}-${safe}`
  if (DEMO) {
    const ref = `local:${bucket}/${path}`
    await idbPut(ref, file)
    return ref
  }
  const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: false })
  if (error) throw error
  // Walkaround source videos stay private; everything else is public.
  if (bucket === 'walkarounds') return `storage:${bucket}/${path}`
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl
}

export async function sendInquiry(inquiry) {
  if (DEMO) {
    try {
      const all = JSON.parse(localStorage.getItem('cdc.inquiries') || '[]')
      all.unshift({ ...inquiry, created_at: new Date().toISOString() })
      localStorage.setItem('cdc.inquiries', JSON.stringify(all))
    } catch { /* ignore */ }
    return
  }
  const { error } = await supabase.from('inquiries').insert(inquiry)
  if (error) throw error
}

const BY_HAND = { show: false, message: 'We will value your car by hand and be in touch.' }

/**
 * Save a "Value your car" lead and ask for a market estimate. The `valuation` edge function does
 * both, in that order, and answers with what the shopper may be shown. If the function cannot be
 * reached the lead is saved directly instead, so it is never lost.
 */
export async function requestValuation(lead) {
  if (!DEMO) {
    try {
      const { data, error } = await supabase.functions.invoke('valuation', { body: lead })
      if (!error && data?.saved) return data.customer ?? BY_HAND
    } catch { /* fall through to a direct save */ }
  }
  await sendInquiry({
    name: lead.name, email: lead.email, phone: lead.phone,
    vehicle: `Valuation: ${lead.car || lead.vin || 'car not named'}`,
    message: [`Plan: ${lead.plan}.`, `VIN ${lead.vin || 'not given'}.`, `${lead.mileage || '?'} miles.`, `Condition: ${lead.condition}.`, lead.notes].filter(Boolean).join(' '),
  })
  return BY_HAND
}

/** One turn with the site's concierge. The conversation itself is kept by the `concierge` edge function. */
export async function askConcierge(body) {
  const { data, error } = await supabase.functions.invoke('concierge', { body })
  if (error || !data?.reply) throw error ?? new Error('no reply')
  return data
}

const AGENT_ERRORS = {
  not_configured: 'The agents have no Anthropic key yet.', staff_only: 'Only signed-in staff can use the agents.',
  busy: 'The model is busy. Try again in a minute.', declined: 'The model declined that request.',
}
/** Ask one of the back-office agents (front_desk, inventory, manager, payments, credit_desk). Returns its result; it changes nothing by itself. */
export async function runAgent(agent, payload = {}) {
  const { data, error } = await supabase.functions.invoke('staff-agents', { body: { agent, ...payload } })
  if (error) {
    const code = await error.context?.json?.().then((b) => b?.error).catch(() => null)
    throw new Error(AGENT_ERRORS[code] ?? 'The agent could not answer. Try again.')
  }
  return data.result
}

/** Call one of our edge functions. Throws with the function's own message when it refuses. */
async function callFn(name, body) {
  if (DEMO) throw new Error('This needs the database.')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    const said = await error.context?.json?.().then((b) => b?.error).catch(() => null)
    throw new Error(said && /\s/.test(said) ? said : 'That did not go through. Try again or call us.')
  }
  return data
}
export const appointment = (action, payload = {}) => callFn('appointments', { action, ...payload })
export const googleConnection = (action) => callFn('google', { action })
/** Staff can switch this browser to Stripe's test mode from the Payments page. */
export const testMode = {
  on: () => { try { return localStorage.getItem('cdc.stripeTest') === '1' } catch { return false } },
  set: (on) => { try { on ? localStorage.setItem('cdc.stripeTest', '1') : localStorage.removeItem('cdc.stripeTest') } catch { /* private window */ } },
}
export const deposit = (action, payload = {}) => callFn('deposits', { action, ...payload })
export async function listDeposits() {
  const { data, error } = await supabase.from('deposits').select('*').order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  return data
}
export const stripeConnection = (action, payload = {}) => callFn('stripe', { action, ...payload })
export const instagram = (action, payload = {}) => callFn('instagram', { action, ...payload })
/** The home page's Instagram posts. Empty when Instagram is not connected or the lookup fails. */
export const instagramFeed = async () => (DEMO ? { posts: [] } : callFn('instagram', { action: 'feed' }))
export async function listAppointments() {
  const { data, error } = await supabase.from('appointment_requests').select('*').order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return data
}

/* ---------- detailing ---------- */

export const detailing = (action, payload = {}) => callFn('detailing', { action, ...payload })
export async function listDetailing() {
  const { data, error } = await supabase.from('detailing_bookings').select('*').order('service_start', { ascending: true }).limit(400)
  if (error) throw error
  return data
}
export async function listDetailingEstimates() {
  const { data, error } = await supabase.from('detailing_estimates').select('*').order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return data
}
export async function updateDetailingEstimate(id, patch) {
  const { data, error } = await supabase.from('detailing_estimates').update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}

/* ---------- credit applications ---------- */

// Never '*': the sealed column is not readable, and asking for it fails the whole query.
const CREDIT_COLUMNS = 'id, legacy_id, status, first_name, last_name, email, phone, vehicle_of_interest, has_co_applicant, details, ssn_last4, dl_photos, staff_notes, desk_review, created_at'
export const submitCredit = (body) => callFn('credit', body)
/** Licence photos go to a private bucket: applicants can add a file but nobody outside staff can read one. */
export async function uploadCreditDoc(folder, file) {
  const path = `${folder}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-60)}`
  const { error } = await supabase.storage.from('credit-docs').upload(path, file, { upsert: false })
  if (error) throw error
  return path
}
export async function listCreditApps() {
  const { data, error } = await supabase.from('credit_applications').select(CREDIT_COLUMNS).order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  return data
}
export async function updateCreditApp(id, patch) {
  const { data, error } = await supabase.from('credit_applications').update(patch).eq('id', id).select(CREDIT_COLUMNS).single()
  if (error) throw error
  return data
}
/** Decrypts the sealed fields for a signed-in staff member. The database records each call. */
export async function revealCredit(id) {
  const { data, error } = await supabase.rpc('reveal_credit_application', { p_id: id })
  if (error) throw new Error('The sealed details could not be opened.')
  return data
}
export async function creditViews(id) {
  const { data } = await supabase.from('credit_application_views').select('viewed_by_email, viewed_at').eq('application_id', id).order('viewed_at', { ascending: false })
  return data ?? []
}
export async function creditDocUrl(path) {
  const { data, error } = await supabase.storage.from('credit-docs').createSignedUrl(path, 300)
  if (error) throw new Error('That file could not be opened.')
  return data.signedUrl
}

export async function latestBriefing() {
  const { data, error } = await supabase.from('briefings').select('*').eq('kind', 'manager').order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data
}
/** The payments agent's most recent check, if it is from the last day. Older ones describe a state that has moved on. */
export async function latestPaymentsCheck() {
  const since = new Date(Date.now() - 86400000).toISOString()
  const { data, error } = await supabase.from('briefings').select('*').eq('kind', 'payments').gte('created_at', since).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  return data
}

/** Concierge conversations, newest first. Staff only. */
export async function listConversations() {
  const { data, error } = await supabase.from('concierge_conversations').select('*').order('updated_at', { ascending: false }).limit(200)
  if (error) throw error
  return data
}

export async function listInquiries() {
  if (DEMO) {
    try { return JSON.parse(localStorage.getItem('cdc.inquiries') || '[]') } catch { return [] }
  }
  const { data, error } = await supabase.from('inquiries').select('*').order('created_at', { ascending: false })
  if (error) throw error
  return data
}

/* ---------- staff session ---------- */

export async function getSession() {
  if (DEMO) {
    try { return sessionStorage.getItem('cdc.staff') ? { email: 'demo@coastaldreamcars.com' } : null } catch { return null }
  }
  const { data } = await supabase.auth.getSession()
  return data.session ? { email: data.session.user.email, id: data.session.user.id } : null
}

export async function signIn(email, password) {
  if (DEMO) {
    try { sessionStorage.setItem('cdc.staff', '1') } catch { /* ignore */ }
    return { email: email || 'demo@coastaldreamcars.com' }
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return { email: data.user.email, id: data.user.id }
}

export async function changePassword(password) {
  if (DEMO) return
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}

export async function signOut() {
  if (DEMO) {
    try { sessionStorage.removeItem('cdc.staff') } catch { /* ignore */ }
    return
  }
  await supabase.auth.signOut()
}

export function resetDemo() {
  try { localStorage.removeItem(LS) } catch { /* ignore */ }
}

/** The sharpest copy of a photo that exists: the high-resolution one where there is one. */
export const sharpUrl = (p) => (typeof p === 'string' ? p : p?.large || p?.url)
/**
 * The photo of a car that can fill the home banner: landscape, from an original at least 1400
 * pixels wide. Null when the car has none, so it stays off the banner instead of showing soft.
 * (The banner is about 1900 pixels wide on a desktop; the 782 pixel portrait that prompted this was unusable.)
 */
const fitsBanner = (p) => !!p?.large && (p.lw ?? 0) >= 1400 && p.w > p.h
export const bannerPhoto = (v) => {
  const photos = v.photos ?? []
  // Staff can pick the banner photo in the listing editor; otherwise the first one that fits is used.
  return photos.find((p) => p?.banner && fitsBanner(p)) ?? photos.find(fitsBanner) ?? null
}
export const canBeBanner = fitsBanner

export const money = (n) =>
  n == null ? '' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n)
export const miles = (n) => (n == null ? '' : `${new Intl.NumberFormat('en-US').format(n)} mi`)
export const title = (v) => [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')
