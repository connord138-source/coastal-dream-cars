// CRM tools around the core screens: sending email, email templates, duplicate customers and reports.
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CLOSED, fullName, insertCustomers, insertOpportunities, listAppraisals, listCustomers, listOpportunities, listTemplates, mergeCustomers, removeTemplate, saveTemplate, sendCustomerEmail } from '../../lib/crm'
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

/* ---------- import customers from a DealerCenter (or any) CSV ---------- */

function parseCsv(text) {
  const lines = []
  let cur = '', row = [], quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++ } else quoted = false } else cur += c }
    else if (c === '"') quoted = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\n') { row.push(cur); lines.push(row); row = []; cur = '' }
    else if (c !== '\r') cur += c
  }
  if (cur !== '' || row.length) { row.push(cur); lines.push(row) }
  const head = (lines[0] ?? []).map((h) => h.replace(/^\uFEFF/, '').trim())
  return { head, rows: lines.slice(1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()]))) }
}
// What we store, and the column names DealerCenter and similar exports use for it.
const FIELDS = [
  ['full_name', 'Full name', ['name', 'customer name', 'full name', 'contact name', 'customer']],
  ['first_name', 'First name', ['first name', 'first', 'firstname', 'customer first']],
  ['last_name', 'Last name', ['last name', 'lastname', 'customer last']],
  ['email', 'Email', ['email', 'emailaddress', 'email address', 'email 1']],
  ['phone', 'Phone', ['phone', 'phone number', 'mobile', 'cell', 'cell phone', 'home phone', 'primary phone']],
  ['street_address', 'Street address', ['address', 'street', 'street address', 'address 1', 'mailing address']],
  ['city', 'City', ['city']], ['state', 'State', ['state', 'st']], ['zip', 'Zip', ['zip', 'zip code', 'postal code']],
  ['dealercenter_id', 'DealerCenter customer number', ['customer id', 'dealercenter id', 'cust id', 'customer #', 'id']],
  ['source_detail', 'Lead source', ['lead source', 'source', 'lead origin']],
  ['year', 'Car year', ['year']], ['make', 'Car make', ['make']], ['model', 'Car model', ['model']],
]
const norm = (h) => h.toLowerCase().replace(/[\s_-]/g, '')
const guess = (head) => Object.fromEntries(FIELDS.map(([key, , names]) => [key, head.find((h) => names.some((n) => norm(n) === norm(h))) ?? '']))
const digits = (p) => String(p ?? '').replace(/\D/g, '').slice(-10)

export function Imports({ who }) {
  const [file, setFile] = useState(null)       // { name, head, rows }
  const [map, setMap] = useState({})
  const [leads, setLeads] = useState(false)
  const [state, setState] = useState(null)     // null | 'busy' | { added, skipped, empty, leads } | an error message
  const read = async (f) => {
    if (!f) return
    const parsed = parseCsv(await f.text())
    setFile({ name: f.name, ...parsed })
    setMap(guess(parsed.head))
    setState(null)
  }
  const cell = (row, key) => (map[key] ? row[map[key]] ?? '' : '')
  const run = async () => {
    setState('busy')
    try {
      const existing = await listCustomers()
      const emails = new Set(existing.map((c) => c.normalized_email).filter(Boolean))
      const phones = new Set(existing.map((c) => c.normalized_phone).filter(Boolean))
      const ids = new Set(existing.map((c) => c.dealercenter_id).filter(Boolean))
      const fresh = []
      let skipped = 0, empty = 0
      for (const row of file.rows) {
        const full = cell(row, 'full_name')
        const first = cell(row, 'first_name') || full.split(/\s+/)[0] || ''
        const last = cell(row, 'last_name') || full.split(/\s+/).slice(1).join(' ')
        const email = cell(row, 'email').toLowerCase(), phone = cell(row, 'phone'), dc = cell(row, 'dealercenter_id')
        if (!first && !last && !email && !phone) { empty++; continue }
        // The same person is anyone already here, or earlier in this file, with the same email, phone or DealerCenter number.
        if ((email && emails.has(email)) || (digits(phone).length === 10 && phones.has(digits(phone))) || (dc && ids.has(dc))) { skipped++; continue }
        if (email) emails.add(email)
        if (digits(phone).length === 10) phones.add(digits(phone))
        if (dc) ids.add(dc)
        fresh.push({
          customer: { first_name: first || 'Unknown', last_name: last || null, primary_email: email || null, primary_phone: phone || null, street_address: cell(row, 'street_address') || null, city: cell(row, 'city') || null, state: cell(row, 'state') || null, zip: cell(row, 'zip') || null, dealercenter_id: dc || null, lead_source: 'DealerCenter Import', source_detail: cell(row, 'source_detail') || file.name },
          car: [cell(row, 'year'), cell(row, 'make'), cell(row, 'model')].filter(Boolean).join(' '),
        })
      }
      let made = 0
      for (let i = 0; i < fresh.length; i += 100) {
        const batch = fresh.slice(i, i + 100)
        const saved = await insertCustomers(batch.map((f) => f.customer))
        if (leads) {
          await insertOpportunities(saved.map((c, n) => ({ customer_id: c.id, opportunity_type: 'Vehicle Purchase', lead_source: 'DealerCenter Import', source_detail: batch[n].customer.source_detail, vehicle_name: batch[n].car || null, original_message: `Imported from ${file.name} by ${who?.name ?? 'staff'}.` })))
          made += saved.length
        }
      }
      setState({ added: fresh.length, skipped, empty, leads: made })
    } catch (e) {
      setState(e.message)
    }
  }
  return (
    <>
      <div className="section-head"><h1>Import customers</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Bring customers in from a DealerCenter export, or any spreadsheet saved as CSV. Anyone already in the CRM with the same email, phone or DealerCenter number is skipped, so a file can be imported twice without making duplicates. The file is read in your browser.</p>
      <label className="drop" style={{ maxWidth: '44rem', marginTop: '1.5rem' }}>
        <input type="file" accept=".csv,text/csv" onChange={(e) => read(e.target.files[0])} />
        <b>{file ? file.name : 'Choose a CSV file'}</b>
        <span className="small quiet">{file ? `${file.rows.length} rows, ${file.head.length} columns` : 'The first row must be the column names.'}</span>
      </label>
      {file && file.rows.length > 0 && (
        <section className="panel form" style={{ maxWidth: '56rem', marginTop: '1.5rem' }}>
          <h2>Match the columns</h2>
          <p className="small quiet">We matched what we could by name. Check each one; leave a field on "Not in this file" to skip it.</p>
          <div className="import-map">
            {FIELDS.map(([key, label]) => (
              <label className="field" key={key}><span>{label}</span>
                <select value={map[key] ?? ''} onChange={(e) => setMap({ ...map, [key]: e.target.value })}><option value="">Not in this file</option>{file.head.map((h) => <option key={h}>{h}</option>)}</select>
                <small>{map[key] ? `e.g. ${file.rows.find((r) => r[map[key]])?.[map[key]] ?? 'empty'}` : ' '}</small>
              </label>
            ))}
          </div>
          <label className="agree"><input type="checkbox" checked={leads} onChange={(e) => setLeads(e.target.checked)} /><span>Also open a lead for each new customer, so they show in Leads and the Pipeline</span></label>
          {state && typeof state === 'object' && <p className="notice" role="status">{state.added} added, {state.skipped} already here, {state.empty} rows with no name or contact{state.leads ? `, ${state.leads} leads opened` : ''}.</p>}
          {typeof state === 'string' && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
          <div><button className="btn" disabled={state === 'busy' || (!map.full_name && !map.first_name && !map.email && !map.phone)} onClick={run}>{state === 'busy' ? 'Importing' : `Import ${file.rows.length} rows`}</button></div>
        </section>
      )}
    </>
  )
}

/* ---------- appraisal analytics ---------- */

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)

export function AppraisalAnalytics() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => { listAppraisals().then(setData).catch((e) => setError(e.message)) }, [])
  const reqs = data?.requests ?? []
  const priced = reqs.filter((r) => r.valuation?.customer?.show)
  const market = reqs.map((r) => Number(r.valuation?.staff?.market_value)).filter((n) => n > 0)
  const shown = priced.map((r) => Number(r.valuation.customer.amount)).filter((n) => n > 0)
  const plan = { trade_in: 'Trade in', sell: 'Sell to us', consign: 'Consign' }
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  return (
    <>
      <div className="section-head"><h1>Appraisals</h1></div>
      <p className="quiet" style={{ maxWidth: '44rem' }}>Every "Value your car" request on this site and what SpecScan answered, followed by the appraisal requests carried over from the old site.</p>
      {error && <p className="notice err">{error}</p>}
      {data && (
        <>
          <dl className="report-top">
            <div><dt className="hud">Requests</dt><dd>{reqs.length}</dd></div>
            <div><dt className="hud">Given an estimate</dt><dd>{priced.length}</dd></div>
            <div><dt className="hud">Valued by hand</dt><dd>{reqs.length - priced.length}</dd></div>
            <div><dt className="hud">Average estimate shown</dt><dd>{shown.length ? money(Math.round(mean(shown))) : 'n/a'}</dd></div>
            <div><dt className="hud">Average market value</dt><dd>{market.length ? money(Math.round(mean(market))) : 'n/a'}</dd></div>
          </dl>
          <div className="report-grid">
            <Bars title="What they wanted to do" rows={tally(reqs, (r) => plan[r.valuation?.plan] ?? r.valuation?.plan)} />
            <Bars title="Condition they reported" rows={tally(reqs, (r) => r.valuation?.condition)} />
            <Bars title="Makes" rows={tally(reqs.filter((r) => r.valuation?.vehicle?.make), (r) => r.valuation.vehicle.make).slice(0, 8)} />
            <Bars title="Why no estimate was shown" rows={tally(reqs.filter((r) => !r.valuation?.customer?.show), (r) => r.valuation?.reason ?? r.valuation?.staff?.estimates?.[r.valuation?.plan]?.reason ?? 'Not recorded')} />
          </div>
          <h2 style={{ marginTop: '2.5rem' }}>Requests</h2>
          {!reqs.length && <p className="quiet">None yet.</p>}
          {reqs.length > 0 && (
            <div className="table-scroll"><table className="table">
              <thead><tr><th>Date</th><th>Customer</th><th>Car</th><th>Plan</th><th>Estimate shown</th><th>Market value</th></tr></thead>
              <tbody>{reqs.map((r) => (
                <tr key={r.id}>
                  <td>{day(r.created_at)}</td>
                  <td>{r.customer_id ? <Link to={`/admin/crm/customers/${r.customer_id}`}>{r.name}</Link> : r.name}</td>
                  <td>{[r.valuation?.vehicle?.year, r.valuation?.vehicle?.make, r.valuation?.vehicle?.model].filter(Boolean).join(' ') || r.vehicle}</td>
                  <td>{plan[r.valuation?.plan] ?? ''}</td>
                  <td>{r.valuation?.customer?.show ? money(r.valuation.customer.amount) : 'By hand'}</td>
                  <td>{r.valuation?.staff?.market_value ? money(r.valuation.staff.market_value) : ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <h2 style={{ marginTop: '2.5rem' }}>From the old site ({data.legacy.length})</h2>
          {data.legacy.length > 0 && (
            <div className="table-scroll"><table className="table">
              <thead><tr><th>Date</th><th>Customer</th><th>Car</th><th>Mileage</th><th>Condition</th><th>Wants to sell</th><th>Status</th></tr></thead>
              <tbody>{data.legacy.map(({ legacy_id, created_at, data: d }) => (
                <tr key={legacy_id}>
                  <td>{day(created_at)}</td><td>{[d.first_name, d.last_name].filter(Boolean).join(' ')}</td><td>{[d.year, d.make, d.model, d.trim].filter(Boolean).join(' ')}</td>
                  <td>{d.mileage ? Number(d.mileage).toLocaleString('en-US') : ''}</td><td>{d.condition ?? ''}</td><td>{d.selling_timeframe ?? ''}</td><td>{d.appraisal_status ?? d.status ?? ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </>
  )
}
