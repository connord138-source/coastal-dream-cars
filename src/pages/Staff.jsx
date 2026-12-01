import { useEffect, useRef, useState } from 'react'
import mark from '../assets/logo-mark.webp'
import sign from '../assets/logo-sign.webp'
import { Link, Navigate, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { ConciergeLog, CustomerDetail, Customers, Leads, Pipeline, Tasks, Today } from './admin/Crm'
import { AdminAppointments, GoogleCard } from './Appointments'
import { InstagramCard } from '../components/Instagram'
import Payments from './admin/Payments'
import { AdminDeposits } from './Deposits'
import { AdminCreditApps } from './Credit'
import { AdminDetailing } from './Detailing'
import { AppraisalAnalytics, Duplicates, EmailTemplates, Imports, Reports } from './admin/CrmTools'
import Photo from '../components/Photo'
import Walkthrough from '../components/Walk3D'
import { DEFAULT_TRANSFORM, TEST_SCAN } from '../lib/scan'
import {
  changePassword, decodeVin, DEMO, deleteVehicle, runAgent, getCost, getSession, getVehicle, listInquiries, listVehicles, money, resetDemo,
  canBeBanner, saveCost, saveVehicle, signIn, signOut, title, uploadFile, uploadPhoto,
} from '../lib/store'

const today = () => new Date().toLocaleDateString('en-CA')
const SCAN_TYPES = '.ply,.spz,.splat,.ksplat,.sog'
const BLANK = {
  stock: '', vin: '', year: new Date().getFullYear(), make: '', model: '', trim: '', price: '', was_price: '',
  mileage: '', body: 'Coupe', transmission: '', fuel: 'Gasoline', engine: '', drivetrain: '', exterior: '',
  interior: '', description: '', features: [], photos: [], scan: null, status: 'draft', featured: false,
  doors: '', mpg_city: '', mpg_highway: '', carfax_url: '', sold_on: '',
}

/* ---------- sign in ---------- */

function Login({ onDone }) {
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    try {
      onDone(await signIn(f.get('email'), f.get('password')))
    } catch {
      setError('That email and password do not match a staff account.')
    }
    setBusy(false)
  }
  return (
    <div className="login">
      <img className="login-sign" src={sign} alt="Coastal Dream Cars" width="1320" height="440" />
      <form className="panel form" onSubmit={submit}>
        <h1 style={{ fontSize: '1.75rem' }}>Staff sign in</h1>
        {DEMO && <p className="notice warn small">Preview mode. Any email and password will sign you in, and changes stay in this browser.</p>}
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required={!DEMO} /></label>
        <label className="field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required={!DEMO} /></label>
        {error && <p className="notice err">{error}</p>}
        <button className="btn" disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button>
        <Link className="link small" to="/">Back to the site</Link>
      </form>
    </div>
  )
}

/* ---------- listings table ---------- */

function scanTag(v) {
  if (v.scan?.splat) return <span className="tag ok">Live</span>
  if (v.scan?.video) return <span className="tag wait">Video uploaded</span>
  return <span className="tag">Not scanned</span>
}

function Listings() {
  const [rows, setRows] = useState(null)
  const load = () => listVehicles({ includeHidden: true }).then(setRows)
  useEffect(() => { load() }, [])
  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>Listings</h1>
        <Link className="btn" to="/admin/inventory/new">Add a car</Link>
      </div>
      {rows === null ? <p className="quiet">Loading.</p> : rows.length === 0 ? (
        <p className="notice" style={{ marginTop: '1.5rem' }}>No cars yet. Add the first one to put it on the site.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Photo</th><th>Car</th><th>Stock</th><th>Price</th><th>Status</th><th>3D walkthrough</th><th /></tr></thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id}>
                  <td><Photo photo={v.photos?.[0]} size="thumb" alt="" /></td>
                  <td><Link to={`/admin/inventory/${v.id}/edit`}><b>{title(v)}</b></Link><div className="small quiet">{v.vin}</div></td>
                  <td>{v.stock}</td>
                  <td>{money(v.price)}</td>
                  <td style={{ textTransform: 'capitalize' }}>{v.status}</td>
                  <td>{scanTag(v)}</td>
                  <td><Link className="link" to={`/admin/inventory/${v.id}/edit`}>Edit</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {DEMO && (
        <p className="small quiet" style={{ marginTop: '2rem' }}>
          Preview mode keeps edits in this browser.{' '}
          <button className="link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => { resetDemo(); load() }}>
            Restore the original inventory
          </button>
        </p>
      )}
    </>
  )
}

/* ---------- inquiries ---------- */

/** What SpecScan said about a "Value your car" lead. Staff detail only; the shopper saw one figure or none. */
function Valuation({ v }) {
  if (!v) return null
  const s = v.staff
  if (!s) {
    const why = {
      specscan_key_not_set: 'SpecScan is not connected yet (no partner key set).',
      no_vin_or_mileage: 'No VIN or mileage was given, so it was not priced.',
      daily_cap: 'Today\'s SpecScan valuations are used up.', monthly_cap: 'This month\'s SpecScan valuations are used up.',
      timeout: 'SpecScan did not answer in time.',
    }[v.skipped ?? v.failed] ?? `SpecScan could not price it (${v.failed ?? v.skipped ?? 'unknown'}).`
    return <div className="valuation"><span className="hud">SpecScan</span>{why} Value this one by hand.</div>
  }
  const e = s.estimates ?? {}
  const row = (label, x) => x && <span>{label}: <b>{x.amount != null ? money(x.amount) : 'no estimate'}</b>{x.reason ? ` (${x.reason})` : ''}</span>
  return (
    <div className="valuation">
      <span className="hud">SpecScan{s.reused ? ', reused' : ''}</span>
      <span>Market value: <b>{money(s.market_value)}</b>, {money(s.range_low)} to {money(s.range_high)} ({s.confidence} confidence, {s.listings} listings)</span>
      {row('Trade in', e.trade_in)}{row('Buy', e.sell)}{row('Consign', e.consign)}
      <span>{v.customer?.show ? <>Customer was shown <b>{money(v.customer.amount)}</b> ({v.customer.label}).</> : <>Customer was shown no figure{s.withheld?.length ? `: ${s.withheld.join(', ')}` : ''}.</>}</span>
      {[...(s.notes ?? []), ...(s.cautions ?? [])].map((n) => <span key={n} className="quiet">{n}</span>)}
      {s.specscan_url && <a className="link" href={s.specscan_url} target="_blank" rel="noreferrer">Open on SpecScan</a>}
    </div>
  )
}


function Inquiries() {
  const [rows, setRows] = useState(null)
  useEffect(() => { listInquiries().then(setRows) }, [])
  return (
    <>
      <h1>Website messages</h1>
      {rows === null ? <p className="quiet">Loading.</p> : rows.length === 0 ? (
        <p className="notice" style={{ marginTop: '1.5rem' }}>No messages yet. Questions sent from a car's page and the sell form land here.</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Received</th><th>From</th><th>About</th><th>Message</th></tr></thead>
            <tbody>
              {rows.map((m, i) => (
                <tr key={m.id ?? i}>
                  <td className="small">{new Date(m.created_at).toLocaleString()}</td>
                  <td><b>{m.name}</b><div className="small">{m.email}</div><div className="small">{m.phone}</div></td>
                  <td>{m.vehicle}</td>
                  <td>{m.message}<Valuation v={m.valuation} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/* ---------- editor ---------- */

function Slider({ label, value, min, max, step, unit = '', onChange }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{value}{unit}</output>
    </label>
  )
}

function ScanEditor({ v, set, busy, setBusy, setError }) {
  const viewer = useRef(null)
  const [viewName, setViewName] = useState('')
  const [inside, setInside] = useState(false)
  const scan = v.scan ?? {}
  const t = scan.transform ?? DEFAULT_TRANSFORM
  const patch = (p) => set({ ...v, scan: { ...scan, ...p } })
  const needId = () => {
    if (v.stock) return true
    setError('Enter a stock number before uploading files, so they are filed under the right car.')
    return false
  }
  const upload = async (file, kind) => {
    if (!file || !needId()) return
    setBusy(kind === 'splat' ? 'Uploading the scan' : 'Uploading the video')
    setError(null)
    try {
      const ref = await uploadFile(kind === 'splat' ? 'scans' : 'walkarounds', v.stock, file)
      if (kind === 'splat') patch({ splat: ref, transform: DEFAULT_TRANSFORM, views: [], note: '', sample: false })
      else patch({ video: ref, video_name: file.name, video_uploaded_at: new Date().toISOString() })
    } catch (e) {
      setError(`The file did not upload (${e.message}). Check your connection and try again.`)
    }
    setBusy(null)
  }
  const saveView = () => {
    const cam = viewer.current?.getView()
    if (!cam || !viewName.trim()) return
    patch({ views: [...(scan.views ?? []), { name: viewName.trim(), inside, ...cam }] })
    setViewName('')
  }

  return (
    <fieldset>
      <legend>3D walkthrough</legend>
      <div className="form-row">
        <div>
          <h3>How to capture a car</h3>
          <ol className="steps small" style={{ marginTop: '0.6rem' }}>
            <li>Park it with at least six feet of clear space all around, out of direct sun if you can. Overcast is ideal.</li>
            <li>Open a scanning app on a recent phone (Scaniverse is free; Polycam and KIRI Engine also work) and choose a splat capture.</li>
            <li>Walk three slow laps: one at waist height, one held high looking down, one low at wheel height.</li>
            <li>Open the driver's door and sweep the cabin slowly: dash, seats, headliner, rear seats.</li>
            <li>Let the app process, export as .spz or .ply, and upload the file here.</li>
          </ol>
        </div>
        <div style={{ display: 'grid', gap: '0.75rem', alignContent: 'start' }}>
          <label className="drop">
            <input type="file" accept={SCAN_TYPES} disabled={!!busy} onChange={(e) => upload(e.target.files[0], 'splat')} />
            <b>{scan.splat ? 'Replace the scan file' : 'Upload a scan file'}</b>
            <span className="small quiet">.spz, .ply, .splat, .ksplat or .sog</span>
          </label>
          <label className="drop">
            <input type="file" accept="video/*" disabled={!!busy} onChange={(e) => upload(e.target.files[0], 'video')} />
            <b>{scan.video ? 'Replace the walkaround video' : 'Or upload a walkaround video'}</b>
            <span className="small quiet">
              {scan.video ? `On file: ${scan.video_name}` : 'Kept with the listing so it can be turned into a scan later'}
            </span>
          </label>
        </div>
      </div>

      {scan.splat ? (
        <div className="scan-grid">
          <div className="scan-view"><Walkthrough ref={viewer} scan={scan} staff /></div>
          <div style={{ display: 'grid', gap: '1.25rem', alignContent: 'start' }}>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <h3>Straighten and place</h3>
              <p className="small quiet">Scans often arrive tilted or upside down. Adjust until the car sits level on the floor.</p>
              <Slider label="Flip" value={t.rx} min={-180} max={180} step={1} unit="°" onChange={(rx) => patch({ transform: { ...t, rx } })} />
              <Slider label="Turn" value={t.ry} min={-180} max={180} step={1} unit="°" onChange={(ry) => patch({ transform: { ...t, ry } })} />
              <Slider label="Roll" value={t.rz} min={-180} max={180} step={1} unit="°" onChange={(rz) => patch({ transform: { ...t, rz } })} />
              <Slider label="Size" value={t.scale} min={0.1} max={5} step={0.05} unit="×" onChange={(scale) => patch({ transform: { ...t, scale } })} />
              <Slider label="Height" value={t.y} min={-3} max={3} step={0.02} onChange={(y) => patch({ transform: { ...t, y } })} />
              <Slider label="Left / right" value={t.x} min={-5} max={5} step={0.05} onChange={(x) => patch({ transform: { ...t, x } })} />
              <Slider label="Forward / back" value={t.z} min={-5} max={5} step={0.05} onChange={(z) => patch({ transform: { ...t, z } })} />
            </div>
            <div>
              <h3>Saved views</h3>
              <p className="small quiet">Move the camera where you want it, name the spot, and shoppers get a button that flies them there. The first view is where the walkthrough opens.</p>
              <div className="form" style={{ marginTop: '0.75rem' }}>
                <label className="field"><span>View name</span><input value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="Driver's seat" /></label>
                <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <input type="checkbox" checked={inside} onChange={(e) => setInside(e.target.checked)} />
                  <span className="small">This view is inside the cabin (look around from a fixed seat)</span>
                </label>
                <div><button type="button" className="btn sm" onClick={saveView} disabled={!viewName.trim()}>Save current view</button></div>
              </div>
              <ul className="view-list">
                {(scan.views ?? []).map((view, i) => (
                  <li key={view.name + i}>
                    <button type="button" className="link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => viewer.current?.goTo(view)}>
                      {view.name}{view.inside ? ' (inside)' : ''}
                    </button>
                    <button type="button" className="btn sm danger" onClick={() => patch({ views: scan.views.filter((_, n) => n !== i) })}>Remove</button>
                  </li>
                ))}
              </ul>
            </div>
            <label className="field">
              <span>Note shown under the viewer</span>
              <input value={scan.note ?? ''} onChange={(e) => patch({ note: e.target.value })} placeholder="Scanned on the lot, November 2026" />
            </label>
            <div><button type="button" className="btn sm danger" onClick={() => set({ ...v, scan: scan.video ? { video: scan.video, video_name: scan.video_name } : null })}>Remove the scan from this listing</button></div>
          </div>
        </div>
      ) : (
        <p className="notice" style={{ marginTop: '1.25rem' }}>
          {scan.video
            ? 'The walkaround video is on file. Once it has been processed into a scan file, upload that file here and the walkthrough goes live.'
            : 'This car has no walkthrough yet. Its page shows the photo gallery until a scan is uploaded.'}{' '}
          <button type="button" className="link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => patch(TEST_SCAN)}>
            Try the tools with a test model
          </button>
        </p>
      )}
    </fieldset>
  )
}

function Editor() {
  const { id } = useParams()
  const nav = useNavigate()
  const isNew = !id // /admin/inventory/new has no id; /admin/inventory/:id/edit does
  const [v, set] = useState(isNew ? BLANK : null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [cost, setCost] = useState('')
  const [decoded, setDecoded] = useState(null) // null | 'busy' | a message
  useEffect(() => { if (!isNew) getVehicle(id).then((found) => set(found ?? BLANK)) }, [id, isNew])
  useEffect(() => { if (!isNew) getCost(id).then((c) => setCost(c ?? '')) }, [id, isNew])
  if (!v) return <p className="quiet">Loading.</p>

  const vin = String(v.vin ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  // Fills only the boxes that are still empty, so nothing staff typed is overwritten.
  const decode = async () => {
    setDecoded('busy')
    try {
      const found = await decodeVin(vin)
      if (!found) return setDecoded('The decoder does not know that VIN. Check it against the car.')
      const fill = Object.fromEntries(Object.entries(found).filter(([k]) => v[k] === '' || v[k] == null || (isNew && (k === 'year' || k === 'fuel'))))
      setSaved(false)
      set({ ...v, vin, ...fill })
      const n = Object.keys(fill).length
      setDecoded(n ? `Filled ${n} empty ${n === 1 ? 'box' : 'boxes'} from the VIN. Check them against the car before saving.` : 'Nothing to fill: every box the decoder knows is already entered.')
    } catch {
      setDecoded('The decoder could not be reached. Enter the details by hand.')
    }
  }
  const addCarfax = async (file) => {
    if (!file) return
    if (!v.stock) return setError('Enter a stock number before uploading the CARFAX, so it is filed under the right car.')
    setBusy('Uploading CARFAX')
    setError(null)
    try {
      const url = await uploadFile('photos', v.stock, file)
      setSaved(false)
      set((cur) => ({ ...cur, carfax_url: url }))
    } catch (e) {
      setError(`The CARFAX did not upload (${e.message}).`)
    }
    setBusy(null)
  }

  const field = (key, label, props = {}) => (
    <label className="field">
      <span>{label}</span>
      <input value={v[key] ?? ''} onChange={(e) => { setSaved(false); set({ ...v, [key]: e.target.value }) }} {...props} />
    </label>
  )
  const addPhotos = async (files) => {
    if (!files.length) return
    if (!v.stock) return setError('Enter a stock number before uploading photos, so they are filed under the right car.')
    setBusy(`Uploading ${files.length} photo${files.length > 1 ? 's' : ''}`)
    setError(null)
    try {
      const refs = []
      for (const f of files) refs.push(await uploadPhoto(v.stock, f))
      set((cur) => ({ ...cur, photos: [...(cur.photos ?? []), ...refs] }))
    } catch (e) {
      setError(`Some photos did not upload (${e.message}). Try those again.`)
    }
    setBusy(null)
  }
  const movePhoto = (i, d) => {
    const photos = [...v.photos]
    const [p] = photos.splice(i, 1)
    photos.splice(i + d, 0, p)
    set({ ...v, photos })
  }
  const save = async (e) => {
    e.preventDefault()
    setBusy('Saving')
    setError(null)
    try {
      const num = (x) => (x === '' || x == null ? null : Number(String(x).replace(/[^0-9.]/g, '')))
      const row = await saveVehicle({
        ...v, year: num(v.year), price: num(v.price), was_price: num(v.was_price), mileage: num(v.mileage),
        doors: num(v.doors), mpg_city: num(v.mpg_city), mpg_highway: num(v.mpg_highway),
        carfax_url: v.carfax_url || null, sold_on: v.sold_on || (v.status === 'sold' ? today() : null),
      })
      await saveCost(row.id, num(cost))
      set(row)
      setSaved(true)
      if (isNew) nav(`/admin/inventory/${row.id}/edit`, { replace: true })
    } catch (err) {
      setError(`The listing was not saved (${err.message}). Your changes are still on this page.`)
    }
    setBusy(null)
  }
  const remove = async () => {
    if (!confirmDelete) return setConfirmDelete(true)
    await deleteVehicle(v.id)
    nav('/admin/inventory')
  }

  return (
    <form onSubmit={save}>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <h1>{isNew ? 'Add a car' : title(v)}</h1>
        {!isNew && v.status !== 'draft' && <Link className="link" to={`/inventory/${v.slug}`} target="_blank">View on the site</Link>}
      </div>
      <div className="editor">
        <fieldset>
          <legend>Details</legend>
          <div className="form">
            <div className="form-row">
              {field('stock', 'Stock number', { required: true, disabled: !isNew })}
              {field('vin', 'VIN', { maxLength: 17 })}
              {field('year', 'Year', { inputMode: 'numeric', required: true })}
            </div>
            <div className="decode">
              <button type="button" className="btn sm ghost" disabled={vin.length !== 17 || decoded === 'busy'} onClick={decode}>{decoded === 'busy' ? 'Reading VIN' : 'Fill details from VIN'}</button>
              <span className="small quiet" role="status">{decoded && decoded !== 'busy' ? decoded : 'Looks the VIN up in the federal decoder and fills the empty boxes.'}</span>
            </div>
            <div className="form-row">
              {field('make', 'Make', { required: true })}
              {field('model', 'Model', { required: true })}
              {field('trim', 'Trim')}
            </div>
            <div className="form-row">
              {field('price', 'Price', { inputMode: 'numeric', required: true })}
              {field('was_price', 'Previous price (shows as reduced)', { inputMode: 'numeric' })}
              {field('mileage', 'Mileage', { inputMode: 'numeric' })}
            </div>
            <div className="form-row">
              {field('exterior', 'Exterior color')}
              {field('interior', 'Interior color')}
              <label className="field">
                <span>Body style</span>
                <select value={v.body} onChange={(e) => set({ ...v, body: e.target.value })}>
                  {['Coupe', 'Convertible', 'Sedan', 'SUV', 'Truck', 'Wagon', 'Motorcycle', 'RV'].map((b) => <option key={b}>{b}</option>)}
                </select>
              </label>
            </div>
            <div className="form-row">
              {field('engine', 'Engine')}
              {field('transmission', 'Transmission')}
              {field('drivetrain', 'Drivetrain')}
              {field('fuel', 'Fuel')}
            </div>
            <div className="form-row">
              {field('doors', 'Doors', { inputMode: 'numeric' })}
              {field('mpg_city', 'MPG city', { inputMode: 'numeric' })}
              {field('mpg_highway', 'MPG highway', { inputMode: 'numeric' })}
            </div>
            <label className="field">
              <span>Description</span>
              <textarea value={v.description ?? ''} onChange={(e) => set({ ...v, description: e.target.value })} />
              <small>Confirmed details only. This is the first thing shoppers read under the price.</small>
            </label>
            {!DEMO && <ListingCheck v={v} use={(description) => { setSaved(false); set({ ...v, description }) }} />}
            <label className="field">
              <span>Equipment and history, one item per line</span>
              <textarea
                value={(v.features ?? []).join('\n')}
                onChange={(e) => set({ ...v, features: e.target.value.split('\n') })}
                onBlur={() => set({ ...v, features: (v.features ?? []).map((f) => f.trim()).filter(Boolean) })}
              />
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Photos</legend>
          <label className="drop">
            <input type="file" accept="image/*" multiple disabled={!!busy} onChange={(e) => addPhotos([...e.target.files])} />
            <b>Add photos</b>
            <span className="small quiet">Choose as many as you like. The first photo is the cover. Upload the full-size originals: wide photos at least 1400 pixels across can be picked for the home banner.</span>
          </label>
          <div className="photo-grid">
            {(v.photos ?? []).map((p, i) => (
              <figure key={typeof p === 'string' ? p : p.url}>
                <Photo photo={p} size="thumb" alt={`Photo ${i + 1}`} />
                {i === 0 && <span className="cover">Cover</span>}
                {p?.banner && <span className="cover banner">Banner</span>}
                <figcaption>
                  {canBeBanner(p) && !p.banner && <button type="button" className="btn sm ghost" onClick={() => set({ ...v, photos: v.photos.map((x, n) => (typeof x === 'object' ? { ...x, banner: n === i } : x)) })} aria-label={`Use photo ${i + 1} on the home banner`}>Banner</button>}
                  <button type="button" className="btn sm ghost" disabled={i === 0} onClick={() => movePhoto(i, -1)} aria-label={`Move photo ${i + 1} earlier`}>Earlier</button>
                  <button type="button" className="btn sm ghost" disabled={i === v.photos.length - 1} onClick={() => movePhoto(i, 1)} aria-label={`Move photo ${i + 1} later`}>Later</button>
                  <button type="button" className="btn sm danger" onClick={() => set({ ...v, photos: v.photos.filter((_, n) => n !== i) })} aria-label={`Remove photo ${i + 1}`}>Remove</button>
                </figcaption>
              </figure>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend>CARFAX</legend>
          {v.carfax_url ? (
            <p className="filed">
              <a className="link" href={v.carfax_url} target="_blank" rel="noreferrer">Open the uploaded report</a>
              <button type="button" className="btn sm danger" onClick={() => { setSaved(false); set({ ...v, carfax_url: '' }) }}>Remove</button>
            </p>
          ) : (
            <label className="drop">
              <input type="file" accept="application/pdf" disabled={!!busy} onChange={(e) => addCarfax(e.target.files[0])} />
              <b>Add the CARFAX PDF</b>
              <span className="small quiet">Shoppers get a button on the car's page that opens it.</span>
            </label>
          )}
        </fieldset>

        <ScanEditor v={v} set={(next) => { setSaved(false); set(next) }} busy={busy} setBusy={setBusy} setError={setError} />

        <fieldset>
          <legend>Visibility</legend>
          <div className="form-row">
            <label className="field">
              <span>Status</span>
              <select value={v.status} onChange={(e) => set({ ...v, status: e.target.value })}>
                <option value="draft">Draft (hidden from the site)</option>
                <option value="available">Available</option>
                <option value="pending">Sale pending</option>
                <option value="sold">Sold</option>
              </select>
            </label>
            <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', alignSelf: 'end', minHeight: '2.75rem' }}>
              <input type="checkbox" checked={!!v.featured} onChange={(e) => set({ ...v, featured: e.target.checked })} />
              <span>Feature on the home page</span>
            </label>
          </div>
          {v.status === 'sold' && <div className="form-row">{field('sold_on', 'Date sold', { type: 'date' })}</div>}
        </fieldset>

        {!DEMO && (
          <fieldset>
            <legend>Cost (staff only)</legend>
            <div className="form-row">
              <label className="field">
                <span>Landed cost</span>
                <input value={cost} inputMode="numeric" onChange={(e) => { setSaved(false); setCost(e.target.value) }} />
                <small>What the car cost with transport and reconditioning. Never shown on the site.</small>
              </label>
            </div>
          </fieldset>
        )}
      </div>

      <div className="savebar">
        <button className="btn" disabled={!!busy}>{busy ?? 'Save listing'}</button>
        {saved && !busy && <span className="tag ok" role="status">Saved</span>}
        {error && <span className="notice err small" role="alert">{error}</span>}
        {!isNew && <button type="button" className="btn danger sm" style={{ marginLeft: 'auto' }} onClick={remove}>{confirmDelete ? 'Press again to delete for good' : 'Delete listing'}</button>}
      </div>
    </form>
  )
}

/* ---------- feeds ---------- */

const FEEDS = [
  ['cargurus', 'CarGurus', 'XML'],
  ['carscom', 'Cars.com', 'CSV'],
]

function Feeds() {
  const [copied, setCopied] = useState(null)
  const base = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/feeds`
  const copy = async (url, key) => {
    try { await navigator.clipboard.writeText(url); setCopied(key) } catch { setCopied(`${key}-failed`) }
  }
  return (
    <>
      <div className="section-head"><h1>Inventory feeds</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>
        Give each listing site its address below. They read it on their own schedule and pick up every car marked Available, with the photos and details from the listing. Drafts, pending and sold cars are left out.
      </p>
      {DEMO ? <p className="notice warn">Feeds need the database.</p> : (
        <div className="feeds">
          {FEEDS.map(([key, name, format]) => {
            const url = `${base}?type=${key}`
            return (
              <div className="panel" key={key}>
                <h2>{name} <span className="tag">{format}</span></h2>
                <code>{url}</code>
                <div className="actions">
                  <button className="btn sm" onClick={() => copy(url, key)}>{copied === key ? 'Copied' : 'Copy address'}</button>
                  <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer">Open feed</a>
                  {copied === `${key}-failed` && <span className="small quiet">Select the address to copy it.</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

/* ---------- shell ---------- */

/* ---------- listing check ---------- */

/** The inventory agent's check of the listing as it stands in the editor, saved or not. */
function ListingCheck({ v, use }) {
  const [state, setState] = useState(null) // null | 'busy' | { result } | { error }
  const check = async () => {
    setState('busy')
    try { setState({ result: await runAgent('inventory', { vehicle: v }) }) } catch (e) { setState({ error: e.message }) }
  }
  const r = state?.result
  return (
    <div className="agent">
      <div className="agent-head">
        <span className="hud">Inventory agent</span>
        <button type="button" className="btn sm ghost" disabled={state === 'busy'} onClick={check}>{state === 'busy' ? 'Checking the listing' : r ? 'Check again' : 'Check this listing'}</button>
      </div>
      {state?.error && <p className="notice err small" role="alert">{state.error}</p>}
      {!state && <p className="quiet small">Checks the details for gaps and contradictions and drafts a description from what is entered. It adds nothing that is not in the listing.</p>}
      {r && (
        <>
          {r.issues.length === 0 ? <p className="small">Nothing to fix.</p> : (
            <ul className="agent-list">{r.issues.map((x, i) => <li key={i}><b>{x.field.replace(/_/g, ' ')}</b><span className="small quiet">{x.problem}</span></li>)}</ul>
          )}
          <div className="draft">
            <span className="hud">Suggested description</span>
            <p>{r.suggested_description}</p>
            <div className="btn-row"><button type="button" className="btn sm" onClick={() => use(r.suggested_description)}>Use this description</button></div>
          </div>
          {r.left_out.length > 0 && <p className="small quiet">Worth adding if true: {r.left_out.join('; ')}.</p>}
        </>
      )}
    </div>
  )
}

/* ---------- account ---------- */

function Account({ email }) {
  const [state, setState] = useState(null) // null | 'busy' | 'done' | an error message
  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    if (f.get('password') !== f.get('again')) return setState('The two passwords do not match.')
    setState('busy')
    try {
      await changePassword(f.get('password'))
      form.reset()
      setState('done')
    } catch (err) {
      setState(err.message || 'The password was not changed. Try again.')
    }
  }
  return (
    <>
      <h1>Account</h1>
      <form className="panel form" style={{ maxWidth: '28rem', marginTop: '1.5rem' }} onSubmit={submit}>
        <p className="small quiet">Signed in as {email}</p>
        <label className="field"><span>New password</span><input name="password" type="password" autoComplete="new-password" minLength={8} required /><small>At least 8 characters.</small></label>
        <label className="field"><span>New password again</span><input name="again" type="password" autoComplete="new-password" minLength={8} required /></label>
        {state === 'done' && <p className="notice" role="status">Password changed. Use it the next time you sign in.</p>}
        {state && state !== 'done' && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
        <div><button className="btn" disabled={state === 'busy'}>{state === 'busy' ? 'Saving' : 'Change password'}</button></div>
      </form>
      {!DEMO && <GoogleCard />}
      {!DEMO && <InstagramCard />}
    </>
  )
}

export default function Staff() {
  const [session, setSession] = useState(undefined)
  useEffect(() => { getSession().then(setSession) }, [])
  if (session === undefined) return null
  if (!session) return <Login onDone={setSession} />
  const who = { id: session.id ?? null, name: session.email }
  const crm = (screen) => (DEMO ? <p className="notice warn">The CRM needs the database. Connect Supabase to use it.</p> : screen)
  const item = ({ isActive }) => (isActive ? 'on' : '')
  return (
    <div className="staff">
      {DEMO && <div className="demo-flag">Preview mode: changes are saved in this browser only until the database is connected.</div>}
      <div className="staff-shell">
        <aside className="staff-side">
          <Link to="/admin" className="wordmark"><img src={mark} alt="" width="726" height="150" /><div><b>Coastal Dream Cars</b><span>Admin</span></div></Link>
          {/* Addresses match the old site's admin, so staff bookmarks keep working. */}
          <nav aria-label="Admin">
            <span className="hud">CRM</span>
            <NavLink className={item} to="/admin/crm/today">Today</NavLink>
            <NavLink className={item} to="/admin/crm/leads">Leads</NavLink>
            <NavLink className={item} to="/admin/crm/pipeline">Pipeline</NavLink>
            <NavLink className={item} to="/admin/crm/customers">Customers</NavLink>
            <NavLink className={item} to="/admin/crm/tasks">Tasks</NavLink>
            <NavLink className={item} to="/admin/crm/reports">Reports</NavLink>
            <NavLink className={item} to="/admin/crm/appraisals">Appraisals</NavLink>
            <NavLink className={item} to="/admin/crm/email-templates">Email templates</NavLink>
            <NavLink className={item} to="/admin/crm/duplicates">Duplicates</NavLink>
            <NavLink className={item} to="/admin/crm/imports">Import</NavLink>
            <NavLink className={item} to="/admin/appointments">Appointments</NavLink>
            <NavLink className={item} to="/admin/deposits">Deposits and offers</NavLink>
            <NavLink className={item} to="/admin/credit-apps">Credit applications</NavLink>
            <NavLink className={item} to="/admin/detailing">Detailing</NavLink>
            <NavLink className={item} to="/admin/concierge">Concierge</NavLink>
            <span className="hud">Site</span>
            <NavLink className={item} to="/admin/inventory">Inventory</NavLink>
            <NavLink className={item} to="/admin/feeds">Feeds</NavLink>
            <NavLink className={item} to="/admin/payments">Payments</NavLink>
            <NavLink className={item} to="/admin/leads">Website messages</NavLink>
            <span className="hud">You</span>
            <NavLink className={item} to="/admin/account">Account</NavLink>
            <Link to="/">View site</Link>
            <button onClick={async () => { await signOut(); setSession(null) }}>Sign out</button>
          </nav>
        </aside>
        <div className="staff-main">
          <Routes>
            <Route index element={<Navigate to="/admin/crm/today" replace />} />
            <Route path="crm/today" element={crm(<Today who={who} />)} />
            <Route path="crm/leads" element={crm(<Leads who={who} />)} />
            <Route path="crm/pipeline" element={crm(<Pipeline who={who} />)} />
            <Route path="crm/customers" element={crm(<Customers />)} />
            <Route path="crm/customers/:id" element={crm(<CustomerDetail who={who} />)} />
            <Route path="crm/tasks" element={crm(<Tasks who={who} />)} />
            <Route path="crm/reports" element={crm(<Reports />)} />
            <Route path="crm/appraisals" element={crm(<AppraisalAnalytics />)} />
            <Route path="crm/imports" element={crm(<Imports who={who} />)} />
            <Route path="crm/email-templates" element={crm(<EmailTemplates />)} />
            <Route path="crm/duplicates" element={crm(<Duplicates />)} />
            <Route path="detailing" element={crm(<AdminDetailing />)} />
            <Route path="credit-apps" element={crm(<AdminCreditApps />)} />
            <Route path="deposits" element={crm(<AdminDeposits />)} />
            <Route path="appointments" element={crm(<AdminAppointments />)} />
            <Route path="concierge" element={crm(<ConciergeLog />)} />
            <Route path="inventory" element={<Listings />} />
            <Route path="inventory/new" element={<Editor />} />
            <Route path="inventory/:id/edit" element={<Editor />} />
            <Route path="feeds" element={<Feeds />} />
            <Route path="payments" element={crm(<Payments />)} />
            <Route path="leads" element={<Inquiries />} />
            <Route path="account" element={<Account email={session.email} />} />
            <Route path="*" element={<Navigate to="/admin/crm/today" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  )
}
