import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import { Arrow, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { creditDocUrl, creditViews, DEMO, listCreditApps, revealCredit, submitCredit, updateCreditApp, uploadCreditDoc } from '../lib/store'
import { CreditDesk } from '../components/Agents'

const STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ')
const EMPLOYMENT = ['W2 Employment', '1099 Contractor', 'Self-Employed', 'Retired', 'Other']
const RATING = ['Excellent', 'Good', 'Fair', 'Poor', 'No Credit']
const RELATION = ['Family', 'Friend', 'Coworker', 'Other']
const BLANK = {
  first_name: '', middle_name: '', last_name: '', email: '', home_phone: '', dob: '', ssn: '', sales_rep: '',
  dl_number: '', dl_state: 'NC', dl_expiration: '',
  address: '', unit_number: '', city: '', state: 'NC', zip: '', rent_own: 'Rent', monthly_payment: '', years_at_address: '', months_at_address: '',
  prev_addresses: [],
  employment_type: 'W2 Employment', company_name: '', title_position: '', business_phone: '', employer_address: '', employer_city: '', employer_state: 'NC', employer_zip: '',
  gross_monthly_salary: '', years_employed: '', months_employed: '', hire_date: '',
  prev_employers: [],
  vehicle_of_interest: '', money_down: '', credit_rating: 'Good', bank_name: '', bank_account_types: [],
  has_trade: false, trade_vin: '', trade_mileage: '', trade_damage_notes: '',
  references: [{ name: '', phone: '', relationship: 'Family' }, { name: '', phone: '', relationship: 'Friend' }],
  has_co_applicant: false,
  co_applicant: { first_name: '', last_name: '', email: '', home_phone: '', dob: '', ssn: '', dl_number: '', dl_state: 'NC', address: '', city: '', state: 'NC', zip: '', employment_type: 'W2 Employment', company_name: '', title_position: '', gross_monthly_salary: '', years_employed: '' },
  agree_to_terms: false,
}
const ssnMask = (v) => { const d = v.replace(/\D/g, '').slice(0, 9); return [d.slice(0, 3), d.slice(3, 5), d.slice(5)].filter(Boolean).join('-') }

/* ---------- public form ---------- */

export function CreditApplication() {
  const [params] = useSearchParams()
  const [f, setF] = useState({ ...BLANK, vehicle_of_interest: params.get('vehicle') ?? '' })
  const [photos, setPhotos] = useState([])   // { path, name }
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [sent, setSent] = useState(false)
  const folder = useMemo(() => crypto.randomUUID(), [])
  useEffect(() => { document.title = 'Credit application | Coastal Dream Cars' }, [])

  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }))
  const setCo = (k, v) => setF((cur) => ({ ...cur, co_applicant: { ...cur.co_applicant, [k]: v } }))
  const setRow = (list, i, k, v) => setF((cur) => ({ ...cur, [list]: cur[list].map((r, n) => (n === i ? { ...r, [k]: v } : r)) }))
  const addRow = (list, row) => setF((cur) => ({ ...cur, [list]: [...cur[list], row] }))
  const dropRow = (list, i) => setF((cur) => ({ ...cur, [list]: cur[list].filter((_, n) => n !== i) }))
  // One text box bound to a key of the form, of the co-applicant, or of a row in a list.
  const box = (get, put) => (key, label, props = {}) => (
    <label className="field" key={key}>
      <span>{label}</span>
      <input value={get(key) ?? ''} onChange={(e) => put(key, e.target.value)} {...props} />
    </label>
  )
  const pick = (get, put) => (key, label, options) => (
    <label className="field" key={key}>
      <span>{label}</span>
      <select value={get(key)} onChange={(e) => put(key, e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </label>
  )
  const T = box((k) => f[k], set), S = pick((k) => f[k], set)
  const CT = box((k) => f.co_applicant[k], setCo), CS = pick((k) => f.co_applicant[k], setCo)
  const num = { inputMode: 'numeric' }

  const addPhotos = async (files) => {
    setBusy('Uploading')
    setError(null)
    try {
      const added = []
      for (const file of files) added.push({ path: await uploadCreditDoc(folder, file), name: file.name })
      setPhotos((cur) => [...cur, ...added].slice(0, 6))
    } catch {
      setError('That photo did not upload. Use a JPG, PNG or PDF under 10 MB.')
    }
    setBusy(null)
  }
  const submit = async (e) => {
    e.preventDefault()
    if (!photos.length) return setError('Add a photo of your licence before sending.')
    setBusy('Sending')
    setError(null)
    try {
      await submitCredit({
        ...f, dl_photos: photos.map((p) => p.path),
        references: f.references.filter((r) => r.name.trim()),
        co_applicant: f.has_co_applicant ? f.co_applicant : undefined,
      })
      setSent(true)
      window.scrollTo(0, 0)
    } catch (err) {
      setError(err.message)
    }
    setBusy(null)
  }

  if (sent) {
    return (
      <>
        <Header />
        <main className="page wrap pick">
          <p className="hud">Credit application</p>
          <h1>We have your application.</h1>
          <p>Thank you, {f.first_name}. Someone from the showroom will be in touch. If you need us sooner, call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</p>
          <div><TLink className="btn" to="/inventory">Browse inventory <Arrow /></TLink></div>
        </main>
        <Footer />
      </>
    )
  }

  return (
    <>
      <Header />
      <main className="page wrap credit">
        <Reveal className="credit-head">
          <h1>Credit application.</h1>
          <p className="quiet">Takes about ten minutes. Your Social Security number, date of birth and licence number are encrypted the moment they reach us and are only opened by our staff to arrange your financing.</p>
        </Reveal>
        {DEMO ? <p className="notice warn">The application needs the database.</p> : (
          <form className="credit-form" onSubmit={submit}>
            <section className="panel form">
              <h2>About you</h2>
              <div className="form-row">{T('first_name', 'First name', { required: true, autoComplete: 'given-name' })}{T('middle_name', 'Middle name', { autoComplete: 'additional-name' })}{T('last_name', 'Last name', { required: true, autoComplete: 'family-name' })}</div>
              <div className="form-row">{T('email', 'Email', { required: true, type: 'email', autoComplete: 'email' })}{T('home_phone', 'Phone', { required: true, type: 'tel', autoComplete: 'tel' })}</div>
              <div className="form-row">
                {T('dob', 'Date of birth', { required: true, type: 'date', max: new Date().toISOString().slice(0, 10) })}
                <label className="field">
                  <span>Social Security number</span>
                  <input required inputMode="numeric" autoComplete="off" type={show ? 'text' : 'password'} placeholder="000-00-0000" value={show ? ssnMask(f.ssn) : f.ssn} onChange={(e) => set('ssn', e.target.value.replace(/\D/g, '').slice(0, 9))} />
                  <small><button type="button" className="link share" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'} the number</button></small>
                </label>
              </div>
            </section>

            <section className="panel form">
              <h2>Driver's licence</h2>
              <div className="form-row">{T('dl_number', 'Licence number', { required: true, autoComplete: 'off' })}{S('dl_state', 'State', STATES)}{T('dl_expiration', 'Expires', { required: true, type: 'date' })}</div>
              <label className="drop">
                <input type="file" accept="image/*,application/pdf" multiple disabled={!!busy} onChange={(e) => { addPhotos([...e.target.files]); e.target.value = '' }} />
                <b>{busy === 'Uploading' ? 'Uploading' : 'Add a photo of your licence'}</b>
                <span className="small quiet">A clear photo of the front is needed to run credit. Take one with your phone or choose a file.</span>
              </label>
              {photos.length > 0 && (
                <ul className="files">{photos.map((p) => <li key={p.path}><span>{p.name}</span><button type="button" className="link share" onClick={() => setPhotos(photos.filter((x) => x !== p))}>Remove</button></li>)}</ul>
              )}
            </section>

            <section className="panel form">
              <h2>Where you live</h2>
              <div className="form-row">{T('address', 'Street address', { required: true, autoComplete: 'address-line1' })}{T('unit_number', 'Unit', { autoComplete: 'address-line2' })}</div>
              <div className="form-row">{T('city', 'City', { required: true, autoComplete: 'address-level2' })}{S('state', 'State', STATES)}{T('zip', 'Zip', { required: true, ...num, maxLength: 10, autoComplete: 'postal-code' })}</div>
              <div className="form-row">{S('rent_own', 'Rent or own', ['Rent', 'Own', 'Other'])}{T('monthly_payment', 'Monthly payment, dollars', { required: true, ...num })}{T('years_at_address', 'Years there', { required: true, ...num })}{T('months_at_address', 'Months', num)}</div>
              {f.prev_addresses.map((a, i) => {
                const R = box((k) => a[k], (k, v) => setRow('prev_addresses', i, k, v)), RS = pick((k) => a[k], (k, v) => setRow('prev_addresses', i, k, v))
                return (
                  <div className="sub" key={i}>
                    <p className="hud">Previous address {i + 1} <button type="button" className="link share" onClick={() => dropRow('prev_addresses', i)}>Remove</button></p>
                    <div className="form-row">{R('street', 'Street address')}{R('unit', 'Unit')}{R('when_lived', 'When you lived there')}</div>
                    <div className="form-row">{R('city', 'City')}{RS('state', 'State', STATES)}{R('zip', 'Zip', num)}</div>
                  </div>
                )
              })}
              {f.prev_addresses.length < 3 && <div><button type="button" className="btn sm ghost" onClick={() => addRow('prev_addresses', { street: '', unit: '', when_lived: '', city: '', state: 'NC', zip: '' })}>Add a previous address</button> <span className="small quiet">Needed if you have lived there under two years.</span></div>}
            </section>

            <section className="panel form">
              <h2>Your work</h2>
              <div className="form-row">{S('employment_type', 'Employment', EMPLOYMENT)}{T('company_name', 'Company', { required: true })}{T('title_position', 'Title or position', { required: true })}</div>
              <div className="form-row">{T('business_phone', 'Work phone', { type: 'tel' })}{T('gross_monthly_salary', 'Gross monthly income, dollars', { required: true, ...num })}</div>
              <div className="form-row">{T('employer_address', 'Employer address')}{T('employer_city', 'City')}{S('employer_state', 'State', STATES)}{T('employer_zip', 'Zip', num)}</div>
              <div className="form-row">{T('years_employed', 'Years there', { required: true, ...num })}{T('months_employed', 'Months', num)}{T('hire_date', 'Hire date', { type: 'date' })}</div>
              {f.prev_employers.map((p, i) => {
                const R = box((k) => p[k], (k, v) => setRow('prev_employers', i, k, v))
                return (
                  <div className="sub" key={i}>
                    <p className="hud">Previous employer {i + 1} <button type="button" className="link share" onClick={() => dropRow('prev_employers', i)}>Remove</button></p>
                    <div className="form-row">{R('company', 'Company')}{R('title', 'Title or position')}{R('phone', 'Phone', { type: 'tel' })}</div>
                    <div className="form-row">{R('salary', 'Gross monthly income', num)}{R('years', 'Years', num)}{R('months', 'Months', num)}</div>
                  </div>
                )
              })}
              {f.prev_employers.length < 3 && <div><button type="button" className="btn sm ghost" onClick={() => addRow('prev_employers', { company: '', title: '', phone: '', salary: '', years: '', months: '' })}>Add a previous employer</button> <span className="small quiet">Needed if you have worked there under two years.</span></div>}
            </section>

            <section className="panel form">
              <h2>The purchase</h2>
              <div className="form-row">{T('vehicle_of_interest', 'Car you are interested in')}{T('money_down', 'Money down, dollars', { required: true, ...num })}{S('credit_rating', 'How is your credit', RATING)}</div>
              <div className="form-row">
                {T('bank_name', 'Your bank')}
                <div className="field"><span>Accounts there</span>
                  <div className="ticks">{['Checking', 'Savings'].map((t) => (
                    <label className="agree" key={t}><input type="checkbox" checked={f.bank_account_types.includes(t)} onChange={(e) => set('bank_account_types', e.target.checked ? [...f.bank_account_types, t] : f.bank_account_types.filter((x) => x !== t))} /><span>{t}</span></label>
                  ))}</div>
                </div>
                {T('sales_rep', 'Salesperson you spoke with')}
              </div>
              <label className="agree"><input type="checkbox" checked={f.has_trade} onChange={(e) => set('has_trade', e.target.checked)} /><span>I have a car to trade in</span></label>
              {f.has_trade && (
                <>
                  <div className="form-row">{T('trade_vin', 'Trade VIN', { maxLength: 17 })}{T('trade_mileage', 'Mileage', num)}</div>
                  <label className="field"><span>Anything wrong with it</span><textarea rows="2" value={f.trade_damage_notes} onChange={(e) => set('trade_damage_notes', e.target.value)} /></label>
                </>
              )}
            </section>

            <section className="panel form">
              <h2>References</h2>
              <p className="small quiet">People who know you and do not live with you. One is required.</p>
              {f.references.map((r, i) => {
                const R = box((k) => r[k], (k, v) => setRow('references', i, k, v)), RS = pick((k) => r[k], (k, v) => setRow('references', i, k, v))
                return <div className="form-row" key={i}>{R('name', 'Name', { required: i === 0 })}{R('phone', 'Phone', { type: 'tel', required: i === 0 })}{RS('relationship', 'Relationship', RELATION)}</div>
              })}
              {f.references.length < 5 && <div><button type="button" className="btn sm ghost" onClick={() => addRow('references', { name: '', phone: '', relationship: 'Friend' })}>Add another reference</button></div>}
            </section>

            <section className="panel form">
              <h2>Co-applicant</h2>
              <label className="agree"><input type="checkbox" checked={f.has_co_applicant} onChange={(e) => set('has_co_applicant', e.target.checked)} /><span>Someone is applying with me</span></label>
              {f.has_co_applicant && (
                <>
                  <div className="form-row">{CT('first_name', 'First name', { required: true })}{CT('last_name', 'Last name', { required: true })}</div>
                  <div className="form-row">{CT('email', 'Email', { type: 'email' })}{CT('home_phone', 'Phone', { type: 'tel', required: true })}</div>
                  <div className="form-row">
                    {CT('dob', 'Date of birth', { required: true, type: 'date' })}
                    <label className="field"><span>Social Security number</span><input required inputMode="numeric" autoComplete="off" type="password" placeholder="000-00-0000" value={f.co_applicant.ssn} onChange={(e) => setCo('ssn', e.target.value.replace(/\D/g, '').slice(0, 9))} /></label>
                  </div>
                  <div className="form-row">{CT('dl_number', 'Licence number', { required: true, autoComplete: 'off' })}{CS('dl_state', 'State', STATES)}</div>
                  <div className="form-row">{CT('address', 'Street address')}{CT('city', 'City')}{CS('state', 'State', STATES)}{CT('zip', 'Zip', num)}</div>
                  <div className="form-row">{CS('employment_type', 'Employment', EMPLOYMENT)}{CT('company_name', 'Company')}{CT('title_position', 'Title or position')}</div>
                  <div className="form-row">{CT('gross_monthly_salary', 'Gross monthly income, dollars', num)}{CT('years_employed', 'Years there', num)}</div>
                </>
              )}
            </section>

            <section className="panel form">
              <label className="agree">
                <input type="checkbox" checked={f.agree_to_terms} onChange={(e) => set('agree_to_terms', e.target.checked)} />
                <span>I certify that the information provided is true and accurate. I authorize Coastal Dream Cars to obtain my credit report and verify the information provided.</span>
              </label>
              {error && <p className="notice err" role="alert">{error}</p>}
              <div><button className="btn" disabled={!!busy || !f.agree_to_terms}>{busy ?? <>Send my application <Arrow /></>}</button></div>
            </section>
          </form>
        )}
      </main>
      <Footer />
    </>
  )
}

/* ---------- staff ---------- */

const LABELS = {
  middle_name: 'Middle name', sales_rep: 'Salesperson', dl_state: 'Licence state', dl_expiration: 'Licence expires',
  address: 'Street', unit_number: 'Unit', city: 'City', state: 'State', zip: 'Zip', rent_own: 'Rent or own', monthly_payment: 'Monthly payment', years_at_address: 'Years at address', months_at_address: 'Months',
  employment_type: 'Employment', company_name: 'Company', title_position: 'Title', business_phone: 'Work phone', employer_address: 'Employer street', employer_city: 'Employer city', employer_state: 'Employer state', employer_zip: 'Employer zip',
  gross_monthly_salary: 'Gross monthly income', years_employed: 'Years employed', months_employed: 'Months', hire_date: 'Hire date',
  money_down: 'Money down', credit_rating: 'Credit, self rated', bank_name: 'Bank', bank_account_types: 'Accounts', has_trade: 'Has a trade', trade_vin: 'Trade VIN', trade_mileage: 'Trade mileage',
  trade_paint: 'Trade paint (1 to 10)', trade_tires: 'Trade tires', trade_brakes: 'Trade brakes', trade_interior: 'Trade interior', trade_damage_notes: 'Trade damage', trade_in_info: 'Trade notes',
  prev_addresses: 'Previous addresses', prev_employers: 'Previous employers', references: 'References', co_applicant: 'Co-applicant',
}
const SKIP = new Set(['id', 'created_date', 'updated_date', 'created_by_id', 'is_sample', 'status', 'admin_notes', 'agree_to_terms', 'dl_photos', 'has_co_applicant'])
const plain = (v) => (Array.isArray(v) ? v.join(', ') : v === true ? 'Yes' : v === false ? 'No' : String(v))
const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some((x) => !empty(x)))
const nice = (k) => LABELS[k] ?? k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

function Facts({ data }) {
  const simple = Object.entries(data).filter(([k, v]) => !SKIP.has(k) && !empty(v) && (typeof v !== 'object' || (Array.isArray(v) && typeof v[0] !== 'object')))
  const nested = Object.entries(data).filter(([k, v]) => !SKIP.has(k) && !empty(v) && typeof v === 'object' && !(Array.isArray(v) && typeof v[0] !== 'object'))
  return (
    <>
      <dl className="appt-facts credit-facts">{simple.map(([k, v]) => <div key={k}><dt className="hud">{nice(k)}</dt><dd>{plain(v)}</dd></div>)}</dl>
      {nested.map(([k, v]) => (
        <div className="sub" key={k}>
          <p className="hud">{nice(k)}</p>
          {(Array.isArray(v) ? v : [v]).filter((row) => !empty(row)).map((row, i) => <Facts key={i} data={row} />)}
        </div>
      ))}
    </>
  )
}

function Application({ a, onChange }) {
  const [open, setOpen] = useState(false)
  const [sealed, setSealed] = useState(null)
  const [views, setViews] = useState(null)
  const [notes, setNotes] = useState(a.staff_notes ?? '')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open && !views) creditViews(a.id).then(setViews).catch(() => setViews([])) }, [open, views, a.id])
  const act = async (fn) => { setBusy(true); setError(null); try { await fn() } catch (e) { setError(e.message) } setBusy(false) }
  const reveal = () => act(async () => { setSealed(await revealCredit(a.id)); setViews(await creditViews(a.id)) })
  const patch = (p) => act(async () => onChange(await updateCreditApp(a.id, p)))
  const openDoc = (path) => act(async () => { window.open(await creditDocUrl(path), '_blank', 'noopener') })
  const when = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
  return (
    <article className="panel appt">
      <header>
        <div><h2>{a.first_name} {a.last_name}</h2><p className="quiet">{a.vehicle_of_interest || 'No car named'} · {when(a.created_at)}{a.legacy_id && ' · from the old site'}</p></div>
        <select value={a.status} disabled={busy} onChange={(e) => patch({ status: e.target.value })} aria-label="Status">{['New', 'In Review', 'Approved', 'Declined'].map((s) => <option key={s}>{s}</option>)}</select>
      </header>
      <dl className="appt-facts">
        <div><dt className="hud">Phone</dt><dd><a href={`tel:${a.phone}`}>{a.phone}</a></dd></div>
        <div><dt className="hud">Email</dt><dd><a href={`mailto:${a.email}`}>{a.email}</a></dd></div>
        <div><dt className="hud">SSN ends</dt><dd>{a.ssn_last4 ?? 'Not given'}</dd></div>
        <div><dt className="hud">Co-applicant</dt><dd>{a.has_co_applicant ? 'Yes' : 'No'}</dd></div>
      </dl>
      <div className="actions"><button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Open the application'}</button></div>
      {open && (
        <>
          <div className="sealed">
            <p className="hud">Sealed details</p>
            {sealed ? (
              <dl className="appt-facts">
                <div><dt className="hud">Social Security number</dt><dd>{ssnMask(sealed.ssn ?? '') || 'Not given'}</dd></div>
                <div><dt className="hud">Date of birth</dt><dd>{sealed.dob || 'Not given'}</dd></div>
                <div><dt className="hud">Licence number</dt><dd>{sealed.dl_number || 'Not given'}</dd></div>
                {sealed.co && <div><dt className="hud">Co-applicant SSN</dt><dd>{ssnMask(sealed.co.ssn ?? '') || 'Not given'}</dd></div>}
                {sealed.co && <div><dt className="hud">Co-applicant born</dt><dd>{sealed.co.dob || 'Not given'}</dd></div>}
                {sealed.co && <div><dt className="hud">Co-applicant licence</dt><dd>{sealed.co.dl_number || 'Not given'}</dd></div>}
              </dl>
            ) : (
              <div><button className="btn sm" disabled={busy} onClick={reveal}>Show Social Security number, date of birth and licence</button> <span className="small quiet">Each time this is opened it is recorded below.</span></div>
            )}
            {sealed && <div><button className="btn sm ghost" onClick={() => setSealed(null)}>Hide again</button></div>}
          </div>
          {a.dl_photos?.length > 0 && (
            <div className="actions">{a.dl_photos.map((p, i) => <button key={p} className="btn sm ghost" disabled={busy} onClick={() => openDoc(p)}>Licence photo {i + 1}</button>)}</div>
          )}
          <Facts data={a.details ?? {}} />
          {!DEMO && <CreditDesk a={a} onChange={onChange} />}
          <label className="field"><span>Staff notes</span><textarea rows="2" value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <div><button className="btn sm" disabled={busy || notes === (a.staff_notes ?? '')} onClick={() => patch({ staff_notes: notes })}>Save notes</button></div>
          <p className="small quiet">{views?.length ? `Sealed details opened ${views.length} ${views.length === 1 ? 'time' : 'times'}, last by ${views[0].viewed_by_email ?? 'staff'} on ${when(views[0].viewed_at)}.` : 'Sealed details have not been opened.'}</p>
        </>
      )}
      {error && <p className="notice err small" role="alert">{error}</p>}
    </article>
  )
}

export function AdminCreditApps() {
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { listCreditApps().then(setList).catch((e) => setError(e.message)) }, [])
  return (
    <>
      <div className="section-head"><h1>Credit applications</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Social Security numbers, dates of birth and licence numbers are encrypted. They are shown only when you ask, and each time is recorded against your sign-in.</p>
      {error && <p className="notice err">{error}</p>}
      {list && !list.length && <p className="quiet">No applications yet.</p>}
      <div className="appts">{(list ?? []).map((a) => <Application key={a.id} a={a} onChange={(next) => setList(list.map((x) => (x.id === next.id ? next : x)))} />)}</div>
    </>
  )
}
