import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import { Arrow, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { appointment, DEMO, googleConnection, listAppointments } from '../lib/store'

// The showroom's clock, whatever the visitor's own time zone is.
const TZ = 'America/New_York'
const showTime = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16].map((h) => [`${String(h).padStart(2, '0')}:00`, `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? 'pm' : 'am'}`])
const dayOf = (offset) => { const d = new Date(Date.now() + offset * 864e5); return d.toLocaleDateString('en-CA', { timeZone: TZ }) }
const weekend = (date) => { const d = new Date(`${date}T12:00:00Z`).getUTCDay(); return d === 0 || d === 6 }

function WhenFields({ date, time, onChange }) {
  return (
    <div className="form-row">
      <label className="field"><span>Day</span><input type="date" required min={dayOf(1)} max={dayOf(90)} value={date} onChange={(e) => onChange(e.target.value, time)} /></label>
      <label className="field">
        <span>Time</span>
        <select value={time} onChange={(e) => onChange(date, e.target.value)}>{HOURS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
    </div>
  )
}

/* ---------- public: ask for a time ---------- */

export function VisitForm({ v }) {
  const [when, setWhen] = useState({ date: '', time: '10:00' })
  const [state, setState] = useState(null) // null | 'busy' | { when } | an error message
  const submit = async (e) => {
    e.preventDefault()
    if (weekend(when.date)) return setState('Appointments are on weekdays. Pick a day from Monday to Friday, or call us about a Saturday.')
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setState('busy')
    try {
      setState(await appointment('request', { ...f, ...when, vehicle_id: v?.id }))
    } catch (err) {
      setState(err.message)
    }
  }
  if (DEMO) return <p className="notice warn">Booking needs the database.</p>
  if (state?.when) return <p className="notice" role="status">Request sent for {state.when}. We will confirm it or offer another time by email.</p>
  return (
    <form className="form" onSubmit={submit}>
      <WhenFields {...when} onChange={(date, time) => setWhen({ date, time })} />
      <p className="small quiet">Weekdays, 8am to 4pm Eastern. Each visit is an hour.</p>
      <div className="form-row">
        <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
        <label className="field"><span>Phone</span><input name="phone" type="tel" required autoComplete="tel" /></label>
      </div>
      <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      <label className="field"><span>Anything we should know</span><textarea name="notes" rows="2" /></label>
      {typeof state === 'string' && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
      <button className="btn" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : <>Request this time <Arrow /></>}</button>
    </form>
  )
}

/* ---------- public: choose one of the times staff offered ---------- */

export function AppointmentPick() {
  const { token } = useParams()
  const [a, setA] = useState(undefined) // undefined loading | null not found | the appointment
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { document.title = 'Your appointment | Coastal Dream Cars' }, [])
  useEffect(() => { appointment('options', { token }).then(setA).catch(() => setA(null)) }, [token])
  const pick = async (time) => {
    setBusy(time)
    setError(null)
    try { setA(await appointment('pick', { token, time })) } catch (err) { setError(err.message) }
    setBusy(null)
  }
  const call = <>Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a> and we will sort it out.</>
  return (
    <>
      <Header />
      <main className="page wrap pick">
        {a === undefined && <p className="quiet">Loading.</p>}
        {a === null && (<><h1>We could not find that appointment.</h1><p>{call}</p></>)}
        {a && (
          <>
            <p className="hud">{a.vehicle_name || 'Showroom visit'}</p>
            {a.status === 'Confirmed' && (<><h1>You are booked.</h1><p className="pick-when">{showTime(a.confirmed_at)}</p><p>{SITE.street}, {SITE.city}. A confirmation is on its way to your email.</p></>)}
            {a.status === 'Times_Suggested' && (
              <>
                <h1>Pick a time, {a.customer_name.split(' ')[0]}.</h1>
                {a.proposed_times.length ? (
                  <div className="pick-list">
                    {a.proposed_times.map((t) => <button key={t} className="btn ghost" disabled={!!busy} onClick={() => pick(t)}>{busy === t ? 'Booking' : showTime(t)}</button>)}
                  </div>
                ) : <p>The times we offered have passed. {call}</p>}
                <p className="small quiet">Times are Eastern. None of these work? {call}</p>
              </>
            )}
            {a.status === 'New' && (<><h1>We have your request.</h1><p>You asked for {showTime(a.preferred_at)}. We will confirm it or offer another time by email.</p></>)}
            {(a.status === 'Declined' || a.status === 'Cancelled') && (<><h1>This appointment is not booked.</h1><p>{call}</p></>)}
            {error && <p className="notice err" role="alert">{error}</p>}
            <div><TLink className="link" to="/inventory">Browse inventory <Arrow /></TLink></div>
          </>
        )}
      </main>
      <Footer />
    </>
  )
}

/* ---------- staff ---------- */

const TAG = { New: 'wait', Times_Suggested: 'wait', Confirmed: 'ok' }
const LABEL = { New: 'Needs an answer', Times_Suggested: 'Waiting on the customer', Confirmed: 'Confirmed', Declined: 'Declined', Cancelled: 'Cancelled' }

function Card({ a, onChange }) {
  const [mode, setMode] = useState(null) // null | 'suggest' | 'decline' | 'note'
  const [times, setTimes] = useState([{ date: '', time: '10:00' }, { date: '', time: '14:00' }])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState(null) // { kind, text, link }
  const run = async (action, payload = {}, done = 'Done.') => {
    setBusy(true)
    setSaid(null)
    try {
      const res = await appointment(action, { id: a.id, ...payload })
      onChange(res.request)
      setMode(null)
      setNote('')
      const mailed = res.emailed !== false
      setSaid({ kind: mailed ? '' : 'warn', text: mailed ? done : 'Saved, but no email went out. Contact the customer yourself.', link: res.link })
    } catch (err) {
      setSaid({ kind: 'err', text: err.message })
    }
    setBusy(false)
  }
  const filled = times.filter((t) => t.date)
  const open = a.status === 'New' || a.status === 'Times_Suggested'
  return (
    <article className="panel appt">
      <header>
        <div><h2>{a.customer_name}</h2><p className="quiet">{a.vehicle_name || 'Showroom visit'}</p></div>
        <span className={`tag ${TAG[a.status] ?? ''}`}>{LABEL[a.status]}</span>
      </header>
      <dl className="appt-facts">
        <div><dt className="hud">{a.status === 'Confirmed' ? 'Booked for' : 'Asked for'}</dt><dd>{showTime(a.confirmed_at ?? a.preferred_at)}</dd></div>
        <div><dt className="hud">Phone</dt><dd><a href={`tel:${a.phone}`}>{a.phone}</a></dd></div>
        <div><dt className="hud">Email</dt><dd><a href={`mailto:${a.email}`}>{a.email}</a></dd></div>
      </dl>
      {a.notes && <p className="appt-note">{a.notes}</p>}
      {a.status === 'Times_Suggested' && <p className="small quiet">Offered: {(a.proposed_times ?? []).map(showTime).join(' · ')}</p>}
      {a.staff_notes && <p className="small quiet" style={{ whiteSpace: 'pre-line' }}>{a.staff_notes}</p>}
      {a.calendar_event_link && <p className="small"><a className="link" href={a.calendar_event_link} target="_blank" rel="noreferrer">Open in Google Calendar</a></p>}

      {mode === 'suggest' && (
        <div className="form">
          {times.map((t, i) => <WhenFields key={i} {...t} onChange={(date, time) => setTimes(times.map((x, n) => (n === i ? { date, time } : x)))} />)}
          <div className="actions">
            <button className="btn sm" disabled={busy || !filled.length} onClick={() => run('suggest', { times: filled }, 'Times sent. The customer picks one from the link in their email.')}>Send these times</button>
            {times.length < 4 && <button className="btn sm ghost" onClick={() => setTimes([...times, { date: '', time: '11:00' }])}>Add another</button>}
            <button className="btn sm ghost" onClick={() => setMode(null)}>Back</button>
          </div>
        </div>
      )}
      {(mode === 'decline' || mode === 'note') && (
        <div className="form">
          <label className="field"><span>{mode === 'decline' ? 'Reason (sent to the customer, optional)' : 'Note (staff only)'}</span><textarea rows="2" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <div className="actions">
            {mode === 'decline'
              ? <button className="btn sm danger" disabled={busy} onClick={() => run('decline', { note }, 'Declined. The customer has been told.')}>Decline the request</button>
              : <button className="btn sm" disabled={busy || !note.trim()} onClick={() => run('note', { note }, 'Note saved.')}>Save note</button>}
            <button className="btn sm ghost" onClick={() => setMode(null)}>Back</button>
          </div>
        </div>
      )}
      {!mode && (
        <div className="actions">
          {a.status === 'New' && <button className="btn sm" disabled={busy} onClick={() => run('approve', {}, 'Confirmed. The customer has an email and a calendar invitation.')}>Confirm as asked</button>}
          {open && <button className="btn sm ghost" disabled={busy} onClick={() => setMode('suggest')}>Offer other times</button>}
          {a.status === 'New' && <button className="btn sm ghost" disabled={busy} onClick={() => setMode('decline')}>Decline</button>}
          {(a.status === 'Confirmed' || a.status === 'Times_Suggested') && <button className="btn sm danger" disabled={busy} onClick={() => run('cancel', {}, 'Cancelled. The customer has been told.')}>Cancel</button>}
          <button className="btn sm ghost" disabled={busy} onClick={() => setMode('note')}>Add a note</button>
        </div>
      )}
      {said && (
        <p className={`notice ${said.kind} small`} role="status">
          {said.text}
          {said.link && said.kind === 'warn' && <> Their link to choose a time: <code>{said.link}</code></>}
        </p>
      )}
    </article>
  )
}

export function AdminAppointments() {
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { listAppointments().then(setList).catch((e) => setError(e.message)) }, [])
  const order = ['New', 'Times_Suggested', 'Confirmed', 'Declined', 'Cancelled']
  const sorted = [...(list ?? [])].sort((x, y) => order.indexOf(x.status) - order.indexOf(y.status) || new Date(x.preferred_at) - new Date(y.preferred_at))
  return (
    <>
      <div className="section-head"><h1>Appointments</h1></div>
      {error && <p className="notice err">{error}</p>}
      {list && !list.length && <p className="quiet">No appointment requests yet. They arrive from the "Book a visit" form on each car and on the contact page.</p>}
      <div className="appts">
        {sorted.map((a) => <Card key={a.id} a={a} onChange={(next) => setList(list.map((x) => (x.id === next.id ? next : x)))} />)}
      </div>
    </>
  )
}

/** Account page: connect the Google account the site sends mail from and books the calendar on. */
export function GoogleCard() {
  const [s, setS] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const came = new URLSearchParams(window.location.search).get('google')
  useEffect(() => { googleConnection('status').then(setS).catch((e) => setError(e.message)) }, [])
  const start = async () => {
    setBusy(true)
    try { window.location.href = (await googleConnection('start')).url } catch (e) { setError(e.message); setBusy(false) }
  }
  const stop = async () => {
    setBusy(true)
    try { await googleConnection('disconnect'); setS({ ...s, connected: false, email: null }) } catch (e) { setError(e.message) }
    setBusy(false)
  }
  return (
    <section className="panel form" style={{ maxWidth: '28rem', marginTop: '1.5rem' }}>
      <h2>Google</h2>
      <p className="small quiet">The site sends its email through this Gmail account and puts confirmed appointments on its calendar.</p>
      {came === 'failed' && <p className="notice err" role="alert">Google did not complete the connection. Try again.</p>}
      {came === 'cancelled' && <p className="notice warn">The connection was cancelled.</p>}
      {error && <p className="notice err" role="alert">{error}</p>}
      {!s && !error && <p className="quiet small">Checking.</p>}
      {s && !s.configured && <p className="notice warn">The Google client ID and secret are not set in Supabase yet.</p>}
      {s?.configured && (s.connected ? (
        <>
          <p className="notice" role="status">Connected as {s.email}.</p>
          <div><button className="btn sm ghost" disabled={busy} onClick={stop}>Disconnect</button></div>
        </>
      ) : (
        <>
          <p className="notice warn">Not connected. Until it is, the site saves everything but sends no email.</p>
          <div><button className="btn" disabled={busy} onClick={start}>{busy ? 'Opening Google' : 'Connect Google'}</button></div>
          <p className="small quiet">Sign in as the team address when Google asks.</p>
        </>
      ))}
    </section>
  )
}
