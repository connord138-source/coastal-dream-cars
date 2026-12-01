import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import { ADD_ONS, DEPOSIT, hoursLabel, MOBILE_FEE, POLICY, PRICE, quote, SERVICES, VEHICLE_TYPES } from '../lib/detailing'
import { Arrow, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { DEMO, detailing, listDetailing, listDetailingEstimates, money, testMode, updateDetailingEstimate } from '../lib/store'

const TZ = 'America/New_York'
const dayKey = (iso) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ })
const dayLabel = (iso) => new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })
const timeLabel = (iso) => new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
const full = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function Seg({ value, options, onChange, label }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map(([v, text]) => <button type="button" role="tab" key={v} aria-selected={value === v} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}

/* ---------- book ---------- */

function Booking() {
  const [type, setType] = useState('Sedan')
  const [service, setService] = useState('Full')
  const [addOns, setAddOns] = useState([])
  const [where, setWhere] = useState('Drop-off')
  const [slots, setSlots] = useState(null)      // null not asked | 'busy' | [iso]
  const [day, setDay] = useState(null)
  const [slot, setSlot] = useState(null)
  const [agree, setAgree] = useState(false)
  const [state, setState] = useState(null)      // null | 'busy' | an error message
  const q = quote(service, type, addOns, where === 'Mobile')
  // Changing what is being booked changes how long it takes, so the open times must be asked for again.
  useEffect(() => { setSlots(null); setDay(null); setSlot(null) }, [type, service, where])
  const days = useMemo(() => {
    const map = new Map()
    for (const s of Array.isArray(slots) ? slots : []) { const k = dayKey(s); map.set(k, [...(map.get(k) ?? []), s]) }
    return [...map.entries()]
  }, [slots])
  const find = async () => {
    setSlots('busy')
    setState(null)
    try {
      const res = await detailing('slots', { vehicle_type: type, service_type: service, location: where })
      setSlots(res.slots)
      setDay(res.slots.length ? dayKey(res.slots[0]) : null)
    } catch (e) {
      setSlots(null)
      setState(e.message)
    }
  }
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setState('busy')
    try {
      const { url } = await detailing('book', { ...f, vehicle_type: type, service_type: service, add_ons: addOns, location: where, slot, policy_accepted: agree, test: testMode.on() })
      window.location.href = url
    } catch (err) {
      setState(err.message)
      if (/taken|no longer/.test(err.message)) { setSlot(null); find() }
    }
  }
  if (DEMO) return <p className="notice warn">Booking needs the database.</p>
  return (
    <form className="panel form detail-book" onSubmit={submit}>
      {testMode.on() && <p className="notice warn small">Test mode: the deposit goes through Stripe's test key. Use card 4242 4242 4242 4242.</p>}
      <div className="form-row">
        <label className="field"><span>Vehicle</span><select value={type} onChange={(e) => setType(e.target.value)}>{VEHICLE_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <div className="field"><span>Service</span><Seg label="Service" value={service} onChange={setService} options={SERVICES.map((s) => [s, s === 'Full' ? 'Full detail' : s])} /></div>
      </div>
      <div className="field"><span>Add to it</span>
        <div className="ticks wrap-ticks">{Object.keys(ADD_ONS).map((a) => (
          <label className="agree" key={a}><input type="checkbox" checked={addOns.includes(a)} onChange={(e) => setAddOns(e.target.checked ? [...addOns, a] : addOns.filter((x) => x !== a))} /><span>{a}, {money(ADD_ONS[a][type])}</span></label>
        ))}</div>
      </div>
      <div className="field"><span>Where</span><Seg label="Where" value={where} onChange={setWhere} options={[['Drop-off', 'Drop off at the showroom'], ['Mobile', `We come to you, ${money(MOBILE_FEE)}`]]} /></div>
      {where === 'Mobile' && <label className="field"><span>Address</span><input name="address" required autoComplete="street-address" placeholder="Street, city, state, zip" /><small>Within 15 miles of the showroom.</small></label>}

      <dl className="detail-sum">
        <div><dt className="hud">{service === 'Full' ? 'Full detail' : service}, {type}</dt><dd>{money(q.base)}</dd></div>
        {q.extras > 0 && <div><dt className="hud">Add-ons</dt><dd>{money(q.extras)}</dd></div>}
        {q.fee > 0 && <div><dt className="hud">Mobile service</dt><dd>{money(q.fee)}</dd></div>}
        <div className="detail-total"><dt className="hud">Starting at</dt><dd>{money(q.total)}</dd></div>
        <div><dt className="hud">Time</dt><dd>About {hoursLabel(q.minutes)}</dd></div>
      </dl>

      {!Array.isArray(slots) && <div><button type="button" className="btn" disabled={slots === 'busy'} onClick={find}>{slots === 'busy' ? 'Checking the calendar' : <>See open times <Arrow /></>}</button></div>}
      {Array.isArray(slots) && !slots.length && <p className="notice warn">Nothing is open in the next 30 days for that service. Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</p>}
      {days.length > 0 && (
        <>
          <div className="field"><span>Day</span><div className="chips">{days.map(([k, list]) => <button type="button" key={k} className={k === day ? 'on' : ''} onClick={() => { setDay(k); setSlot(null) }}>{dayLabel(list[0])}</button>)}</div></div>
          <div className="field"><span>Start time, Eastern</span><div className="chips times">{(days.find(([k]) => k === day)?.[1] ?? []).map((s) => <button type="button" key={s} className={s === slot ? 'on' : ''} onClick={() => setSlot(s)}>{timeLabel(s)}</button>)}</div></div>
        </>
      )}

      {slot && (
        <>
          <p className="notice">{full(slot)}{where === 'Mobile' ? ', at your address.' : ', at the showroom.'}</p>
          <div className="form-row">
            <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
            <label className="field"><span>Phone</span><input name="phone" type="tel" required autoComplete="tel" /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
            <label className="field"><span>Your car</span><input name="vehicle" placeholder="Year, make, model, colour" /></label>
          </div>
          <label className="field"><span>Anything we should know</span><textarea name="notes" rows="2" /></label>
          <p className="small quiet">{POLICY}</p>
          <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I have reviewed and agree to the appointment deposit and cancellation policy.</span></label>
        </>
      )}
      {state && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
      {slot && <div><button className="btn" disabled={state === 'busy' || !agree}>{state === 'busy' ? 'Opening secure payment' : <>Pay the {money(DEPOSIT)} deposit <Arrow /></>}</button></div>}
    </form>
  )
}

function Estimate() {
  const [state, setState] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    setState('busy')
    try { await detailing('estimate', Object.fromEntries(new FormData(e.currentTarget))); setState('sent') } catch (err) { setState(err.message) }
  }
  if (state === 'sent') return <p className="notice" role="status">Request sent. We will come back to you with a quote.</p>
  return (
    <form className="panel form" onSubmit={submit}>
      <div className="form-row">
        <label className="field"><span>What for</span><select name="request_type"><option>Paint Correction</option><option>Ceramic Coating</option></select></label>
        <label className="field"><span>Your car</span><input name="vehicle" placeholder="Year, make, model, colour" required /></label>
      </div>
      <div className="form-row">
        <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
        <label className="field"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" /></label>
        <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      </div>
      <label className="field"><span>How is the paint now</span><textarea name="paint_condition" rows="2" placeholder="Swirls, scratches, water spots, oxidation" /></label>
      <label className="field"><span>What you want it to look like</span><textarea name="desired_result" rows="2" /></label>
      <div className="form-row">
        <label className="field"><span>Is there a coating on it already</span><select name="has_existing_coating"><option>Unsure</option><option>Yes</option><option>No</option></select></label>
        <label className="field"><span>When would you like it done</span><input name="preferred_timeframe" /></label>
      </div>
      {state && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
      <div><button className="btn ghost" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : <>Ask for an estimate <Arrow /></>}</button></div>
    </form>
  )
}

export function DetailingPage() {
  useEffect(() => { document.title = 'Fast Finish Detailing | Coastal Dream Cars' }, [])
  return (
    <>
      <Header />
      <main className="page wrap detail">
        <Reveal className="credit-head">
          <p className="hud">Fast Finish Detailing</p>
          <h1>Book a detail.</h1>
          <p className="quiet">Detailing at Coastal Dream Cars is provided by Fast Finish Detailing, specializing in luxury, exotic and enthusiast vehicles. Drop the car at the showroom, or we come to you within 15 miles.</p>
        </Reveal>
        <Booking />

        <Reveal as="section" className="detail-section">
          <h2>Prices</h2>
          <p className="quiet small">Starting prices for a car dropped at the showroom. A full detail is interior and exterior together.</p>
          <div className="table-scroll">
            <table className="table prices">
              <thead><tr><th>Vehicle</th>{SERVICES.map((s) => <th key={s}>{s === 'Full' ? 'Full detail' : s}</th>)}{Object.keys(ADD_ONS).map((a) => <th key={a}>{a}</th>)}</tr></thead>
              <tbody>{VEHICLE_TYPES.map((t) => <tr key={t}><td>{t}</td>{SERVICES.map((s) => <td key={s}>{money(PRICE[s][t])}</td>)}{Object.keys(ADD_ONS).map((a) => <td key={a}>{money(ADD_ONS[a][t])}</td>)}</tr>)}</tbody>
            </table>
          </div>
          <p className="quiet small">Pricing is based on the vehicle type and normal condition. Heavy staining, pet hair, debris or contamination that needs extra labor may change the price; we will tell you before starting.</p>
        </Reveal>

        <Reveal as="section" className="detail-section">
          <h2>Paint correction and ceramic coating</h2>
          <p className="quiet">These are quoted per car. No deposit is needed to ask.</p>
          <Estimate />
        </Reveal>

        <Reveal as="section" className="detail-section">
          <h2>Deposit and cancellation</h2>
          <p className="quiet" style={{ maxWidth: '48rem' }}>{POLICY}</p>
          <dl className="contact-list">
            <div><dt className="hud">Drop off</dt><dd>{SITE.street}, {SITE.city}</dd></div>
            <div><dt className="hud">Hours</dt><dd>{SITE.hours.map(([d, h]) => <span key={d}>{d}: {h}</span>)}</dd></div>
            <div><dt className="hud">Notice</dt><dd>Bookings need 48 hours' notice. For anything sooner, call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</dd></div>
          </dl>
        </Reveal>
      </main>
      <Footer />
    </>
  )
}

/* ---------- the customer's booking ---------- */

export function DetailingBooking() {
  const { token } = useParams()
  const [b, setB] = useState(undefined)
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { document.title = 'Your detail | Coastal Dream Cars' }, [])
  useEffect(() => { detailing('status', { token }).then(setB).catch(() => setB(null)) }, [token])
  const run = async (action) => {
    setBusy(true)
    setError(null)
    try { setB(await detailing(action, { token })) } catch (e) { setError(e.message) }
    setSure(false)
    setBusy(false)
  }
  const call = <>Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</>
  const first = b?.customer_name?.split(' ')[0]
  return (
    <>
      <Header />
      <main className="page wrap pick">
        {b === undefined && <p className="quiet">Checking your booking.</p>}
        {b === null && (<><h1>We could not find that booking.</h1><p>{call}</p></>)}
        {b && (
          <>
            <p className="hud">Fast Finish Detailing{b.test && ' · test'}</p>
            {b.status === 'hold' && (<><h1>We have not received the deposit yet.</h1><p>If you just paid, give it a moment. The time is held for you for a short while.</p><div><button className="btn ghost" disabled={busy} onClick={() => run('status')}>Check again</button></div></>)}
            {b.status === 'expired' && (<><h1>That time was not held.</h1><p>The deposit was not paid in time, so the slot was released. Nothing was charged.</p><div><TLink className="btn" to="/detailing">Book again <Arrow /></TLink></div></>)}
            {b.status === 'confirmed' && (<><h1>You are booked, {first}.</h1><p className="pick-when">{full(b.service_start)}</p></>)}
            {b.status === 'cancel_requested' && (<><h1>We have your cancellation request.</h1><p>Because it is inside 48 hours of the appointment, the deposit is not refunded under the booking policy. We will be in touch.</p></>)}
            {b.status === 'cancelled' && (<><h1>This booking is cancelled.</h1><p>{call}</p></>)}
            {b.status === 'completed' && (<><h1>Thank you, {first}.</h1><p>This detail is done.</p></>)}
            {['confirmed', 'cancel_requested', 'completed'].includes(b.status) && (
              <dl className="detail-sum">
                <div><dt className="hud">Service</dt><dd>{[b.service_type === 'Full' ? 'Full detail' : b.service_type, ...(b.add_ons ?? [])].join(' + ')}</dd></div>
                <div><dt className="hud">Vehicle</dt><dd>{[b.vehicle_type, b.vehicle].filter(Boolean).join(', ')}</dd></div>
                <div><dt className="hud">Where</dt><dd>{b.location === 'Mobile' ? b.address : `Drop off at ${SITE.street}`}</dd></div>
                <div><dt className="hud">Ready by</dt><dd>{full(b.service_end)}</dd></div>
                <div><dt className="hud">Total</dt><dd>{money(b.total)}, with {money(b.deposit)} paid</dd></div>
              </dl>
            )}
            {b.status === 'confirmed' && (
              <div className="actions">
                <button className="btn sm danger" disabled={busy} onClick={() => (sure ? run('cancel') : setSure(true))}>{sure ? 'Press again to cancel' : 'Cancel this booking'}</button>
                <span className="small quiet">{b.refundable ? 'Cancelling now refunds your deposit.' : 'This is inside 48 hours, so the deposit would not be refunded.'}</span>
              </div>
            )}
            {error && <p className="notice err" role="alert">{error}</p>}
          </>
        )}
      </main>
      <Footer />
    </>
  )
}

/* ---------- staff ---------- */

const LABEL = { hold: 'Paying the deposit', confirmed: 'Booked', cancel_requested: 'Late cancellation asked for', cancelled: 'Cancelled', completed: 'Done', expired: 'Never paid' }
const TAG = { confirmed: 'ok', completed: 'ok', cancel_requested: 'wait' }

function Job({ b, onChange }) {
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(null)
  const [said, setSaid] = useState(null)
  const run = async (action, done) => {
    if (sure !== action && action !== 'complete') return setSure(action)
    setBusy(true)
    setSaid(null)
    try {
      const res = await detailing(action, { id: b.id })
      onChange(res.request)
      setSaid({ kind: res.emailed === false ? 'warn' : '', text: res.emailed === false ? `${done} No email went out; tell the customer yourself.` : done })
    } catch (e) { setSaid({ kind: 'err', text: e.message }) }
    setSure(null)
    setBusy(false)
  }
  const live = b.status === 'confirmed' || b.status === 'cancel_requested'
  return (
    <article className="panel appt">
      <header>
        <div><h2>{b.customer_name}</h2><p className="quiet">{[b.service_type === 'Full' ? 'Full detail' : b.service_type, ...(b.add_ons ?? [])].join(' + ')} · {[b.vehicle_type, b.vehicle].filter(Boolean).join(', ')}</p></div>
        <span className={`tag ${TAG[b.status] ?? ''}`}>{b.test && 'Test: '}{LABEL[b.status] ?? b.status}</span>
      </header>
      <dl className="appt-facts">
        <div><dt className="hud">Starts</dt><dd>{full(b.service_start)}</dd></div>
        <div><dt className="hud">Ready by</dt><dd>{full(b.service_end)}</dd></div>
        <div><dt className="hud">Where</dt><dd>{b.location === 'Mobile' ? `${b.address} (${b.distance_miles} mi)` : 'Drop-off'}</dd></div>
        <div><dt className="hud">Total / balance</dt><dd>{money(b.total)} / {money(b.total - b.deposit)}</dd></div>
        <div><dt className="hud">Phone</dt><dd><a href={`tel:${b.phone}`}>{b.phone}</a></dd></div>
        <div><dt className="hud">Email</dt><dd><a href={`mailto:${b.email}`}>{b.email}</a></dd></div>
      </dl>
      {b.notes && <p className="appt-note">{b.notes}</p>}
      {b.status === 'cancel_requested' && <p className="notice warn small">The customer asked to cancel inside 48 hours. The policy keeps the deposit; refunding it is your call.</p>}
      {live && (
        <div className="actions">
          <button className="btn sm" disabled={busy} onClick={() => run('complete', 'Marked done.')}>Mark done</button>
          <button className="btn sm ghost" disabled={busy} onClick={() => run('keep', 'Cancelled; deposit kept.')}>{sure === 'keep' ? 'Press again: cancel, keep deposit' : 'Cancel, keep the deposit'}</button>
          <button className="btn sm danger" disabled={busy} onClick={() => run('refund', 'Cancelled and refunded.')}>{sure === 'refund' ? `Press again: cancel, refund ${money(b.deposit)}` : 'Cancel and refund'}</button>
        </div>
      )}
      {said && <p className={`notice ${said.kind} small`} role="status">{said.text}</p>}
    </article>
  )
}

export function AdminDetailing() {
  const [jobs, setJobs] = useState(null)
  const [asks, setAsks] = useState(null)
  const [all, setAll] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => {
    listDetailing().then(setJobs).catch((e) => setError(e.message))
    listDetailingEstimates().then(setAsks).catch(() => setAsks([]))
  }, [])
  const quiet = ['expired', 'hold', 'cancelled']
  const shown = (jobs ?? []).filter((b) => all || !quiet.includes(b.status)).sort((x, y) => new Date(x.service_start) - new Date(y.service_start))
  const setAsk = async (a, patch) => { const next = await updateDetailingEstimate(a.id, patch); setAsks(asks.map((x) => (x.id === a.id ? next : x))) }
  return (
    <>
      <div className="section-head"><h1>Detailing</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Bookings taken on the site with a $25 deposit. Booked work is on the detailing Google Calendar, and anything you add to that calendar by hand blocks those hours on the site.</p>
      {error && <p className="notice err">{error}</p>}
      {jobs && <label className="agree" style={{ marginTop: '1rem' }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span>Show cancelled and unpaid too ({jobs.filter((b) => quiet.includes(b.status)).length})</span></label>}
      {jobs && !shown.length && <p className="quiet">No bookings yet.</p>}
      <div className="appts">{shown.map((b) => <Job key={b.id} b={b} onChange={(next) => setJobs(jobs.map((x) => (x.id === next.id ? next : x)))} />)}</div>

      <h2 style={{ marginTop: '3rem' }}>Estimate requests</h2>
      {asks && !asks.length && <p className="quiet">None yet.</p>}
      <div className="appts">
        {(asks ?? []).map((a) => (
          <article className="panel appt" key={a.id}>
            <header>
              <div><h2>{a.customer_name}</h2><p className="quiet">{a.request_type} · {a.vehicle}</p></div>
              <select value={a.status} onChange={(e) => setAsk(a, { status: e.target.value })} aria-label="Status">{['New', 'Contacted', 'Quoted', 'Closed'].map((s) => <option key={s}>{s}</option>)}</select>
            </header>
            <dl className="appt-facts">
              <div><dt className="hud">Phone</dt><dd>{a.phone ? <a href={`tel:${a.phone}`}>{a.phone}</a> : 'Not given'}</dd></div>
              <div><dt className="hud">Email</dt><dd><a href={`mailto:${a.email}`}>{a.email}</a></dd></div>
              <div><dt className="hud">Coating now</dt><dd>{a.has_existing_coating ?? 'Unsure'}</dd></div>
              <div><dt className="hud">When</dt><dd>{a.preferred_timeframe || 'Not said'}</dd></div>
            </dl>
            {a.paint_condition && <p className="appt-note"><b>Paint now:</b> {a.paint_condition}</p>}
            {a.desired_result && <p className="appt-note"><b>Wants:</b> {a.desired_result}</p>}
          </article>
        ))}
      </div>
    </>
  )
}
