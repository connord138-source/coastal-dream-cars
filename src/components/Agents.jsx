import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { latestPaymentsCheck, runAgent, testMode } from '../lib/store'

const when = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** A button that runs an agent and shows its error next to itself if it cannot answer. */
export function AgentButton({ label, busyLabel, run, className = 'btn sm ghost' }) {
  const [state, setState] = useState(null) // null | 'busy' | an error message
  const go = async () => { setState('busy'); try { await run(); setState(null) } catch (e) { setState(e.message) } }
  return (
    <>
      <button type="button" className={className} disabled={state === 'busy'} onClick={go}>{state === 'busy' ? busyLabel : label}</button>
      {state && state !== 'busy' && <span className="small notice err" role="alert">{state}</span>}
    </>
  )
}

const URGENCY = { today: 'Today', soon: 'Soon', watch: 'Keep an eye on' }

/** The payments agent, on Deposits and offers. It reads what Stripe has taken and lists what needs a person. */
export function PaymentsDesk() {
  const [data, setData] = useState(null)
  useEffect(() => { latestPaymentsCheck().then(setData).catch(() => {}) }, [])
  const c = data?.content
  return (
    <section className="agent">
      <div className="agent-head">
        <span className="hud">Payments desk{data ? ` · ${when(data.created_at)}` : ''}</span>
        <AgentButton label={data ? 'Check again' : 'Check what needs a person'} busyLabel="Reading the deposits" run={async () => setData(await runAgent('payments', { include_tests: testMode.on() }))} />
      </div>
      {!c ? <p className="quiet small">Reads the deposits, offers and detailing bookings and lists what is waiting on a person. It cannot refund, release or change anything; you press the buttons.</p> : (
        <>
          <p className="agent-lede">{c.headline}</p>
          {c.actions.length > 0 && (
            <ol className="agent-list">
              {c.actions.map((x, i) => (
                <li key={i}>
                  <b>{x.title}</b>
                  <span className="small quiet">{URGENCY[x.urgency] ?? x.urgency}. {x.why}</span>
                  <span className="small">{x.screen === 'detailing' ? <Link className="link" to="/admin/detailing">On Detailing</Link> : 'On this page'}: {x.press}</span>
                </li>
              ))}
            </ol>
          )}
          {c.tests_included && <p className="small quiet">Test payments were included because test mode is on in this browser.</p>}
        </>
      )}
    </section>
  )
}

/** The credit desk agent's read of one application. It is never shown the sealed details. */
export function CreditDesk({ a, onChange }) {
  const r = a.desk_review
  const [copied, setCopied] = useState(false)
  const copy = async () => { try { await navigator.clipboard.writeText(`${r.message_subject}\n\n${r.message_body}`); setCopied(true); setTimeout(() => setCopied(false), 1600) } catch { /* the text is on screen to select */ } }
  return (
    <section className="agent">
      <div className="agent-head">
        <span className="hud">Credit desk{r ? ` · ${when(r.at)}` : ''}</span>
        <AgentButton label={r ? 'Check again' : 'Check this application'} busyLabel="Reading the application" run={async () => onChange({ ...a, desk_review: await runAgent('credit_desk', { application_id: a.id }) })} />
      </div>
      {!r ? <p className="quiet small">Checks whether the application is complete enough for a lender and drafts a note for anything missing. It is not shown the Social Security number, date of birth or licence number, and it does not approve or decline.</p> : (
        <>
          <p className="agent-lede">{r.read}</p>
          <p><span className={`tag ${r.ready_for_lender ? 'ok' : 'wait'}`}>{r.ready_for_lender ? 'Ready for a lender' : 'Not ready yet'}</span> <span className="small">{r.next_step}</span></p>
          {r.missing.length > 0 && <div><p className="hud">Missing</p><ul className="agent-cautions">{r.missing.map((m, i) => <li key={i}>{m}</li>)}</ul></div>}
          {r.checks.length > 0 && <div><p className="hud">Worth confirming</p><ul className="agent-cautions">{r.checks.map((m, i) => <li key={i}><b>{m.item}.</b> {m.note}</li>)}</ul></div>}
          <div>
            <p className="hud">Note to the applicant</p>
            <p className="small"><b>{r.message_subject}</b></p>
            <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{r.message_body}</p>
          </div>
          <div className="btn-row">
            <button type="button" className="btn sm ghost" onClick={copy}>{copied ? 'Copied' : 'Copy the note'}</button>
            {a.email && <a className="btn sm ghost" href={`mailto:${a.email}?subject=${encodeURIComponent(r.message_subject)}&body=${encodeURIComponent(r.message_body)}`}>Open it in email</a>}
          </div>
          <p className="small quiet">Read it before sending. Nothing is sent until you send it.</p>
        </>
      )}
    </section>
  )
}
