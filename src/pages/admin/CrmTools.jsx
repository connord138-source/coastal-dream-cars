// CRM tools around the core screens: sending email, email templates, duplicate customers and reports.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CLOSED, fullName, listCustomers, listOpportunities, listTemplates, mergeCustomers, removeTemplate, saveTemplate, sendCustomerEmail } from '../../lib/crm'
import { money } from '../../lib/store'

/** {{first_name}} and {{vehicle}} in a template become this customer's details. With no car on the lead, {{vehicle}} reads "car", so write "the {{vehicle}}". */
const fill = (text, c, o) => String(text ?? '').replace(/\{\{\s*first_name\s*\}\}/gi, c.preferred_name || c.first_name || '').replace(/\{\{\s*vehicle\s*\}\}/gi, o?.vehicle_name || 'car')

/* ---------- email a customer ---------- */

export function EmailBox({ c, opportunity, done, start }) {
  const [templates, setTemplates] = useState([])
  const [subject, setSubject] = useState(start?.subject ?? '')
  const [body, setBody] = useState(start?.body ?? '')
  const [state, setState] = useState(null)   // null | 'busy' | 'sent' | an error message
  useEffect(() => { listTemplates().then(setTemplates).catch(() => {}) }, [])
  if (!c.primary_email) return <p className="quiet small">No email address on file for this customer.</p>
  if (c.do_not_email) return <p className="notice warn small">This customer asked not to be emailed.</p>
  const use = (id) => { const t = templates.find((x) => x.id === id); if (t) { setSubject(fill(t.subject, c, opportunity)); setBody(fill(t.body, c, opportunity)) } }
  const send = async (e) => {
    e.preventDefault()
    setState('busy')
    try {
      await sendCustomerEmail({ customer_id: c.id, opportunity_id: opportunity?.id ?? null, subject, body })
      setState('sent')
      setSubject('')
      setBody('')
      done?.()
    } catch (err) {
      setState(err.message)
    }
  }
  return (
    <form className="form email-box" onSubmit={send}>
      <p className="small quiet">Sent from team@coastaldreamcars.com to {c.primary_email}, and saved to the activity log.</p>
      {templates.length > 0 && (
        <label className="field"><span>Start from a template</span>
          <select value="" onChange={(e) => use(e.target.value)}><option value="">Choose one</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </label>
      )}
      <label className="field"><span>Subject</span><input value={subject} onChange={(e) => setSubject(e.target.value)} required maxLength={200} /></label>
      <label className="field"><span>Message</span><textarea rows="8" value={body} onChange={(e) => setBody(e.target.value)} required /></label>
      {state === 'sent' && <p className="notice small" role="status">Sent.</p>}
      {state && state !== 'busy' && state !== 'sent' && <p className="notice err small" role="alert">{state}</p>}
      <div><button className="btn sm" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : 'Send email'}</button></div>
    </form>
  )
}

/* ---------- templates ---------- */

export function EmailTemplates() {
  const [list, setList] = useState(null)
  const [edit, setEdit] = useState(null)   // the template being written
  const [error, setError] = useState(null)
  const load = () => listTemplates().then(setList).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  const save = async (e) => {
    e.preventDefault()
    try { await saveTemplate(edit); setEdit(null); load() } catch (err) { setError(err.message) }
  }
  return (
    <>
      <div className="section-head"><h1>Email templates</h1><button className="btn sm" onClick={() => setEdit({ name: '', subject: '', body: '' })}>New template</button></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Messages you send often. Write <code>{'{{first_name}}'}</code> or <code>{'{{vehicle}}'}</code> and the customer's details are filled in when you use it.</p>
      {error && <p className="notice err">{error}</p>}
      {edit && (
        <form className="panel form" style={{ maxWidth: '44rem', marginTop: '1.5rem' }} onSubmit={save}>
          <label className="field"><span>Name (only you see this)</span><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></label>
          <label className="field"><span>Subject</span><input value={edit.subject} onChange={(e) => setEdit({ ...edit, subject: e.target.value })} required /></label>
          <label className="field"><span>Message</span><textarea rows="8" value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} required /></label>
          <div className="actions"><button className="btn sm">Save template</button><button type="button" className="btn sm ghost" onClick={() => setEdit(null)}>Cancel</button></div>
        </form>
      )}
      {list && !list.length && !edit && <p className="quiet">No templates yet.</p>}
      <div className="appts">
        {(list ?? []).map((t) => (
          <article className="panel appt" key={t.id}>
            <header><div><h2>{t.name}</h2><p className="quiet">{t.subject}</p></div></header>
            <p className="appt-note" style={{ whiteSpace: 'pre-line' }}>{t.body}</p>
            <div className="actions">
              <button className="btn sm ghost" onClick={() => setEdit(t)}>Edit</button>
              <button className="btn sm danger" onClick={() => removeTemplate(t.id).then(load)}>Delete</button>
            </div>
          </article>
        ))}
      </div>
    </>
  )
}

/* ---------- duplicates ---------- */

export function Duplicates() {
  const [customers, setCustomers] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = () => listCustomers().then(setCustomers).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])
  // Two records are the same person when they share an email address or the last ten digits of a phone number.
  const groups = useMemo(() => {
    const by = new Map()
    for (const c of customers ?? []) for (const key of [c.normalized_email && `Email ${c.normalized_email}`, c.normalized_phone && `Phone ${c.normalized_phone}`]) {
      if (key) by.set(key, [...(by.get(key) ?? []), c])
    }
    const seen = new Set()
    return [...by.entries()].filter(([, list]) => list.length > 1).filter(([, list]) => { const id = list.map((c) => c.id).sort().join(); if (seen.has(id)) return false; seen.add(id); return true })
  }, [customers])
  const merge = async (keep, drop) => {
    setBusy(true)
    setError(null)
    try { await mergeCustomers(keep.id, drop.id); await load() } catch (e) { setError(e.message) }
    setBusy(false)
  }
  return (
    <>
      <div className="section-head"><h1>Duplicates</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Customers who share an email address or phone number. Keeping one moves the other's leads, activity, tasks and vehicles onto it, fills any blanks, and removes the duplicate. It cannot be undone.</p>
      {error && <p className="notice err">{error}</p>}
      {customers && !groups.length && <p className="quiet">No duplicates found.</p>}
      <div className="appts">
        {groups.map(([key, list]) => (
          <article className="panel appt" key={key}>
            <p className="hud">{key}</p>
            {list.map((c) => (
              <div className="dupe" key={c.id}>
                <div>
                  <Link className="link" to={`/admin/crm/customers/${c.id}`}>{fullName(c)}</Link>
                  <p className="small quiet">{[c.primary_email, c.primary_phone, c.lead_source, `${c.opportunities?.length ?? 0} leads`, `added ${new Date(c.created_at).toLocaleDateString('en-US')}`].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="actions">
                  {list.filter((x) => x.id !== c.id).map((other) => (
                    <button key={other.id} className="btn sm ghost" disabled={busy} onClick={() => merge(c, other)}>Keep this, merge in {list.length > 2 ? fullName(other) : 'the other'}</button>
                  ))}
                </div>
              </div>
            ))}
          </article>
        ))}
      </div>
    </>
  )
}

/* ---------- reports ---------- */

const tally = (rows, key) => Object.entries(rows.reduce((m, r) => ({ ...m, [key(r) || 'Not set']: (m[key(r) || 'Not set'] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1])

function Bars({ title, rows }) {
  const max = Math.max(1, ...rows.map(([, n]) => n))
  return (
    <section className="panel report">
      <h2>{title}</h2>
      {rows.length === 0 && <p className="quiet small">Nothing in this period.</p>}
      <dl>{rows.map(([label, n]) => <div key={label}><dt>{label}</dt><dd><span style={{ width: `${(n / max) * 100}%` }} /><b>{n}</b></dd></div>)}</dl>
    </section>
  )
}

export function Reports() {
  const [opps, setOpps] = useState(null)
  const [days, setDays] = useState(90)
  const [error, setError] = useState(null)
  useEffect(() => { listOpportunities().then(setOpps).catch((e) => setError(e.message)) }, [])
  const since = Date.now() - days * 86400000
  const inRange = (opps ?? []).filter((o) => days === 0 || new Date(o.date_received ?? o.created_at).getTime() >= since)
  const sold = inRange.filter((o) => o.status === 'Sold')
  const open = inRange.filter((o) => !CLOSED.includes(o.status))
  const months = tally(inRange, (o) => new Date(o.date_received ?? o.created_at).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })).sort((a, b) => new Date(`1 ${a[0]}`) - new Date(`1 ${b[0]}`))
  return (
    <>
      <div className="section-head">
        <h1>Reports</h1>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Period">
          <option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option><option value={0}>All time</option>
        </select>
      </div>
      {error && <p className="notice err">{error}</p>}
      {opps && (
        <>
          <dl className="report-top">
            <div><dt className="hud">Leads</dt><dd>{inRange.length}</dd></div>
            <div><dt className="hud">Still open</dt><dd>{open.length}</dd></div>
            <div><dt className="hud">Sold</dt><dd>{sold.length}</dd></div>
            <div><dt className="hud">Close rate</dt><dd>{inRange.length ? `${Math.round((sold.length / inRange.length) * 100)}%` : 'n/a'}</dd></div>
            <div><dt className="hud">Sales recorded</dt><dd>{money(sold.reduce((sum, o) => sum + (Number(o.sale_price) || 0), 0))}</dd></div>
          </dl>
          <div className="report-grid">
            <Bars title="Where leads came from" rows={tally(inRange, (o) => o.lead_source)} />
            <Bars title="Where they stand" rows={tally(inRange, (o) => o.status)} />
            <Bars title="What they wanted" rows={tally(inRange, (o) => o.opportunity_type)} />
            <Bars title="Leads by month" rows={months} />
            <Bars title="Cars asked about most" rows={tally(inRange.filter((o) => o.vehicle_id), (o) => o.vehicle_name).slice(0, 8)} />
            <Bars title="Why leads were lost" rows={tally(inRange.filter((o) => o.status === 'Lost'), (o) => o.lost_reason)} />
          </div>
        </>
      )}
    </>
  )
}
