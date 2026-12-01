import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import { Arrow, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { deposit, DEMO, listDeposits, money, testMode } from '../lib/store'
import { PaymentsDesk } from '../components/Agents'

const TZ = 'America/New_York'
const at = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/* ---------- car page: reserve, or make an offer ---------- */

export function ReserveForm({ v }) {
  const [offers, setOffers] = useState(false)   // does this car take offers at all
  const [mode, setMode] = useState('reserve')
  const [consent, setConsent] = useState(false)
  const [state, setState] = useState(null)      // null | 'busy' | an error message
  useEffect(() => { deposit('offer_open', { vehicle_id: v.id }).then((r) => setOffers(r.open)).catch(() => {}) }, [v.id])
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setState('busy')
    try {
      const { url } = await deposit(mode === 'offer' ? 'offer_start' : 'reserve', { ...f, vehicle_id: v.id, consent, test: testMode.on() })
      window.location.href = url   // Stripe's own card page
    } catch (err) {
      setState(err.message)
    }
  }
  if (DEMO) return <p className="notice warn">Deposits need the database.</p>
  const offer = mode === 'offer'
  return (
    <form className="form" onSubmit={submit}>
      {testMode.on() && <p className="notice warn small">Test mode: this goes through Stripe's test key. Use card 4242 4242 4242 4242.</p>}
      <p className="small quiet">
        {offer
          ? 'Name your price. We first place a $100 hold on your card to keep offers serious. It is not a charge and is released as soon as you send your offer.'
          : 'A $500 deposit holds this car for you for 48 hours. It is refundable.'}
      </p>
      <div className="form-row">
        <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
        <label className="field"><span>Phone</span><input name="phone" type="tel" required autoComplete="tel" /></label>
      </div>
      <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      {offer && (
        <label className="agree">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I agree to a temporary $100 hold on my card. If my offer is accepted I will be asked for a refundable $500 deposit.</span>
        </label>
      )}
      {state && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
      <button className="btn" disabled={state === 'busy' || (offer && !consent)}>
        {state === 'busy' ? 'Opening secure payment' : offer ? <>Continue to the card hold <Arrow /></> : <>Reserve with a $500 deposit <Arrow /></>}
      </button>
      <p className="small quiet">Card details are entered on Stripe's secure page, not here.</p>
      {offers && (
        <button type="button" className="link share" onClick={() => { setMode(offer ? 'reserve' : 'offer'); setState(null) }}>
          {offer ? 'Reserve at the listed price instead' : 'Or make an offer'}
        </button>
      )}
    </form>
  )
}

/* ---------- where Stripe sends the shopper back ---------- */

export function DepositPage() {
  const { token } = useParams()
  const [d, setD] = useState(undefined)   // undefined loading | null not found | the record
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { document.title = 'Your deposit | Coastal Dream Cars' }, [])
  useEffect(() => { deposit('status', { token }).then(setD).catch(() => setD(null)) }, [token])
  const run = async (action, payload = {}) => {
    setBusy(true)
    setError(null)
    try {
      const res = await deposit(action, { token, ...payload })
      if (res.url) return void (window.location.href = res.url)
      setD(res)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }
  const call = <>Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a> and we will sort it out.</>
  const first = d?.customer_name?.split(' ')[0]
  const s = d?.status
  return (
    <>
      <Header />
      <main className="page wrap pick">
        {d === undefined && <p className="quiet">Checking with the bank.</p>}
        {d === null && (<><h1>We could not find that deposit.</h1><p>{call}</p></>)}
        {d && (
          <>
            <p className="hud">{d.vehicle_name}{d.test && ' · test'}</p>

            {s === 'paid' && (<><h1>It is held for you, {first}.</h1><p className="pick-when">Until {at(d.pending_until)}</p><p>We have your $500 deposit{d.kind === 'offer' ? ` and your offer of ${money(d.offer_amount)}` : ''}. We will call you to finish the purchase. The deposit is refundable.</p></>)}
            {s === 'paid_conflict' && (<><h1>Your payment went through, but the car was just taken.</h1><p>Someone completed a deposit moments before you. We will refund your $500 in full and call you.</p></>)}
            {s === 'refunded' && (<><h1>Your deposit has been refunded.</h1><p>It can take a few days to show on your statement. {call}</p></>)}
            {s === 'completed' && (<><h1>Congratulations, {first}.</h1><p>The sale is complete.</p></>)}

            {(s === 'awaiting_payment' || s === 'confirming') && (<><h1>We have not received the deposit yet.</h1><p>If you just paid, give it a moment and check again. Nothing is held until the payment completes.</p><div><button className="btn ghost" disabled={busy} onClick={() => run('status')}>Check again</button></div></>)}
            {s === 'awaiting_auth' && (<><h1>The card hold was not completed.</h1><p>Go back to the car and start again when you are ready. Nothing has been charged.</p></>)}

            {s === 'active' && (
              <>
                <h1>What is your offer, {first}?</h1>
                <form className="form offer-form" onSubmit={(e) => { e.preventDefault(); run('offer_submit', { amount }) }}>
                  <label className="field"><span>Your offer, in dollars</span><input inputMode="numeric" required value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} placeholder="0" /></label>
                  {amount && <p className="pick-when">{money(Number(amount))}</p>}
                  <div className="actions">
                    <button className="btn" disabled={busy || !amount}>{busy ? 'Sending' : <>Send my offer <Arrow /></>}</button>
                    <button type="button" className="btn ghost" disabled={busy} onClick={() => run('offer_end')}>Cancel and release the hold</button>
                  </div>
                </form>
                <p className="small quiet">Your $100 hold is active until {at(d.session_expires_at)} and is released when you send your offer or cancel. You can send one offer.</p>
              </>
            )}
            {s === 'sent_to_team' && (<><h1>We are sending your offer to our team.</h1><p>Your offer of {money(d.offer_amount)} is with us and someone will be in touch. The $100 hold on your card has been released; nothing was charged.</p></>)}
            {s === 'eligible' && (
              <>
                <h1>Your offer is within an acceptable range.</h1>
                <p>Your offer of {money(d.offer_amount)} has gone to our team and the $100 hold has been released. To hold the car for 48 hours while we finalise it, place a refundable $500 deposit. The car is not held until the deposit is paid.</p>
                <div><button className="btn" disabled={busy} onClick={() => run('offer_deposit')}>{busy ? 'Opening secure payment' : <>Place the $500 deposit <Arrow /></>}</button></div>
              </>
            )}
            {(s === 'ended' || s === 'expired') && (<><h1>This {d.kind === 'offer' ? 'offer session' : 'checkout'} has ended.</h1><p>Nothing was charged{d.kind === 'offer' ? ' and any card hold has been released' : ''}. {call}</p></>)}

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

const LABEL = {
  awaiting_payment: 'Checkout open', confirming: 'Confirming payment', awaiting_auth: 'Card hold open', active: 'Entering an offer', sent_to_team: 'Offer to follow up',
  eligible: 'In range, deposit not paid', paid: 'Deposit paid, car held', paid_conflict: 'Paid, car was taken: refund', refunded: 'Refunded',
  completed: 'Sold', ended: 'Ended', expired: 'Expired',
}
const TAG = { paid: 'ok', completed: 'ok', paid_conflict: 'wait', sent_to_team: 'wait', eligible: 'wait' }

function Row({ d, onChange }) {
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [said, setSaid] = useState(null)
  const [open, setOpen] = useState(false)
  const run = async (action, done) => {
    setBusy(true)
    setSaid(null)
    try {
      const res = await deposit(action, { id: d.id })
      onChange(res.request)
      setSaid({ kind: res.emailed === false ? 'warn' : '', text: res.emailed === false ? `${done} No email went out; tell the customer yourself.` : done })
    } catch (err) {
      setSaid({ kind: 'err', text: err.message })
    }
    setSure(false)
    setBusy(false)
  }
  const held = d.status === 'paid'
  const over = held && new Date(d.pending_until) < new Date()
  return (
    <article className="panel appt">
      <header>
        <div><h2>{d.customer_name}</h2><p className="quiet">{d.kind === 'offer' ? 'Private offer' : 'Reservation'} · {d.vehicle_name}</p></div>
        <span className={`tag ${TAG[d.status] ?? ''}`}>{d.test && 'Test: '}{LABEL[d.status] ?? d.status}</span>
      </header>
      <dl className="appt-facts">
        {d.kind === 'offer' && <div><dt className="hud">Offer</dt><dd>{d.offer_amount ? money(d.offer_amount) : 'Not entered'}</dd></div>}
        {d.kind === 'offer' && <div><dt className="hud">Floor (staff only)</dt><dd>{money(d.floor)}</dd></div>}
        {d.amount && <div><dt className="hud">Deposit</dt><dd>{money(d.amount)}</dd></div>}
        {held && <div><dt className="hud">{over ? 'Hold ended' : 'Held until'}</dt><dd>{at(d.pending_until)}</dd></div>}
        <div><dt className="hud">Phone</dt><dd><a href={`tel:${d.phone}`}>{d.phone}</a></dd></div>
        <div><dt className="hud">Email</dt><dd><a href={`mailto:${d.email}`}>{d.email}</a></dd></div>
        <div><dt className="hud">Started</dt><dd>{at(d.created_at)}</dd></div>
      </dl>
      {over && d.kind === 'reservation' && <p className="notice warn small">The 48 hours are up. Mark it sold, or refund the deposit to put the car back on sale.</p>}
      <div className="actions">
        {held && <button className="btn sm" disabled={busy} onClick={() => run('complete', 'Marked sold.')}>Mark sold</button>}
        {(held || d.status === 'paid_conflict') && (
          <button className="btn sm danger" disabled={busy} onClick={() => (sure ? run('refund', held ? 'Refunded and the car is back on sale.' : 'Refunded.') : setSure(true))}>
            {sure ? `Press again to refund ${money(d.amount)}` : 'Refund the deposit'}
          </button>
        )}
        <button className="btn sm ghost" onClick={() => setOpen(!open)}>{open ? 'Hide history' : 'History'}</button>
      </div>
      {open && <ol className="history">{(d.audit ?? []).map((a, i) => <li key={i}><span className="hud">{at(a.at)}</span> {a.event.replace(/_/g, ' ')}{a.detail && `: ${a.detail}`}</li>)}</ol>}
      {said && <p className={`notice ${said.kind} small`} role="status">{said.text}</p>}
    </article>
  )
}

export function AdminDeposits() {
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  const [all, setAll] = useState(false)
  useEffect(() => { listDeposits().then(setList).catch((e) => setError(e.message)) }, [])
  const quiet = ['ended', 'expired', 'awaiting_payment', 'awaiting_auth']
  const shown = (list ?? []).filter((d) => all || !quiet.includes(d.status))
  return (
    <>
      <div className="section-head"><h1>Deposits and offers</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Reservation deposits and private offers taken through Stripe. A paid deposit marks the car pending for 48 hours. Refunds go back through Stripe when you press the button here.</p>
      {error && <p className="notice err">{error}</p>}
      {!DEMO && <PaymentsDesk />}
      {list && <label className="agree" style={{ marginTop: '1rem' }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span>Show abandoned and expired too ({list.length - (list.filter((d) => !quiet.includes(d.status)).length)})</span></label>}
      {list && !shown.length && <p className="quiet">Nothing here yet.</p>}
      <div className="appts">
        {shown.map((d) => <Row key={d.id} d={d} onChange={(next) => setList(list.map((x) => (x.id === next.id ? next : x)))} />)}
      </div>
    </>
  )
}
