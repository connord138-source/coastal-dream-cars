import { useEffect, useState } from 'react'
import { SITE } from '../../lib/site'
import { stripeConnection, testMode } from '../../lib/store'

const NEEDS = ['Checkout Sessions', 'PaymentIntents', 'Refunds', 'Webhook Endpoints']

function Slot({ title, k, test, busy, run }) {
  const [sure, setSure] = useState(false)
  if (!k) return null
  return (
    <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
      <h2>{title}</h2>
      <dl className="appt-facts">
        <div><dt className="hud">Account</dt><dd>{k.name || 'Name not shared by this key'}</dd></div>
        <div><dt className="hud">Key ends</dt><dd>{k.ends}</dd></div>
      </dl>
      {!k.restricted && <p className="notice warn">This is a full secret key. A restricted key is safer: it can only do what deposits need.</p>}
      <div>
        <button className="btn sm danger" disabled={busy} onClick={() => (sure ? run('disconnect', { test }) : setSure(true))}>{sure ? 'Press again to disconnect' : 'Disconnect'}</button>
      </div>
    </section>
  )
}

/** Whoever owns the Stripe account connects it here themselves. Keys are never shown again. */
export default function Payments() {
  const [s, setS] = useState(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [testing, setTesting] = useState(testMode.on())
  useEffect(() => { stripeConnection('status').then(setS).catch((e) => setError(e.message)) }, [])
  const run = async (action, payload) => {
    setBusy(true)
    setError(null)
    try {
      setS(await stripeConnection(action, payload))
      setKey('')
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }
  const flip = (on) => { testMode.set(on); setTesting(on) }
  return (
    <>
      <div className="section-head"><h1>Payments</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>
        Deposits on the site (vehicle reservations, private offers, detailing) are taken through the dealership's Stripe account. Connect it here once. Money goes straight to that account; this site never holds it.
      </p>
      {!s && !error && <p className="quiet">Checking.</p>}
      {s && !SITE.depositsLive && <p className="notice warn" style={{ maxWidth: '36rem', marginTop: '1rem' }}>Shoppers cannot reserve or make offers yet. The Reserve tab only shows in test mode until the flow has been checked.</p>}

      {s && <Slot title="Live key connected" k={s.live} test={false} busy={busy} run={run} />}
      {s && <Slot title="Test key connected" k={s.test} test busy={busy} run={run} />}

      {s?.test && (
        <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
          <h2>Test mode</h2>
          <label className="agree">
            <input type="checkbox" checked={testing} onChange={(e) => flip(e.target.checked)} />
            <span>Use the test key in this browser. Reservations and offers you start while signed in here go through Stripe's test mode: use card 4242 4242 4242 4242, any future date and any CVC. No real card is charged. A paid test deposit still marks the car pending, so refund it afterwards.</span>
          </label>
        </section>
      )}

      {s && (!s.live || !s.test) && (
        <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
          <h2>{s.live ? 'Add a test key' : s.test ? 'Add the live key' : 'Connect Stripe'}</h2>
          <ol className="steps-list">
            <li>Sign in at <a className="link" href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">dashboard.stripe.com/apikeys</a>.{s.live && ' Switch on Test mode (or open a sandbox) first.'}</li>
            <li>Choose <b>Create restricted key</b>, then "Powering an integration you built". Name it "Coastal Dream Cars site".</li>
            <li>Set these to <b>Write</b> and leave everything else at None: {NEEDS.join(', ')}.</li>
            <li>Create the key, copy it, and paste it below.</li>
          </ol>
          <label className="field">
            <span>Restricted key</span>
            <input type="password" autoComplete="off" spellCheck="false" placeholder={s.live ? 'rk_test_...' : 'rk_live_...'} value={key} onChange={(e) => setKey(e.target.value)} />
            <small>Stored on the server and never displayed again. A live key and a test key are kept separately; the site can tell which is which.</small>
          </label>
          <div><button className="btn" disabled={busy || !key.trim()} onClick={() => run('connect', { key })}>{busy ? 'Checking with Stripe' : 'Connect'}</button></div>
        </section>
      )}
      {error && <p className="notice err" role="alert" style={{ maxWidth: '36rem', marginTop: '1rem' }}>{error}</p>}
    </>
  )
}
