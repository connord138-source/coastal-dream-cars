import { useEffect, useState } from 'react'
import { stripeConnection } from '../../lib/store'

const NEEDS = ['Checkout Sessions', 'PaymentIntents', 'Refunds', 'Webhook Endpoints']

/** Whoever owns the Stripe account connects it here themselves. The key is never shown again. */
export default function Payments() {
  const [s, setS] = useState(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [sure, setSure] = useState(false)
  useEffect(() => { stripeConnection('status').then(setS).catch((e) => setError(e.message)) }, [])
  const run = async (action, payload) => {
    setBusy(true)
    setError(null)
    try {
      setS(await stripeConnection(action, payload))
      setKey('')
      setSure(false)
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }
  return (
    <>
      <div className="section-head"><h1>Payments</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>
        Deposits on the site (vehicle reservations, private offers, detailing) are taken through the dealership's Stripe account. Connect it here once. Money goes straight to that account; this site never holds it.
      </p>
      {!s && !error && <p className="quiet">Checking.</p>}

      {s?.connected && (
        <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
          <h2>Stripe is connected</h2>
          <dl className="appt-facts">
            <div><dt className="hud">Account</dt><dd>{s.name || 'Name not shared by this key'}</dd></div>
            <div><dt className="hud">Mode</dt><dd>{s.live ? 'Live' : 'Test'}</dd></div>
            <div><dt className="hud">Key ends</dt><dd>{s.ends}</dd></div>
          </dl>
          {!s.live && <p className="notice warn">This is a test key. No real cards will be charged until a live key is connected.</p>}
          {!s.restricted && <p className="notice warn">This is a full secret key. A restricted key is safer: it can only do what deposits need.</p>}
          <div>
            <button className="btn sm danger" disabled={busy} onClick={() => (sure ? run('disconnect') : setSure(true))}>{sure ? 'Press again to disconnect' : 'Disconnect'}</button>
          </div>
        </section>
      )}

      {s && !s.connected && (
        <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
          <h2>Connect Stripe</h2>
          <ol className="steps-list">
            <li>Sign in at <a className="link" href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">dashboard.stripe.com/apikeys</a>.</li>
            <li>Choose <b>Create restricted key</b>. Name it "Coastal Dream Cars site".</li>
            <li>Set these to <b>Write</b> and leave everything else at None: {NEEDS.join(', ')}.</li>
            <li>Create the key, copy it, and paste it below.</li>
          </ol>
          <label className="field">
            <span>Restricted key</span>
            <input type="password" autoComplete="off" spellCheck="false" placeholder="rk_live_..." value={key} onChange={(e) => setKey(e.target.value)} />
            <small>Stored on the server and never displayed again. To replace it later, disconnect and paste a new one.</small>
          </label>
          <div><button className="btn" disabled={busy || !key.trim()} onClick={() => run('connect', { key })}>{busy ? 'Checking with Stripe' : 'Connect'}</button></div>
        </section>
      )}
      {error && <p className="notice err" role="alert" style={{ maxWidth: '36rem', marginTop: '1rem' }}>{error}</p>}
    </>
  )
}
