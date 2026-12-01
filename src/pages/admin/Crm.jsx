// The CRM screens: Today, Leads, Pipeline, Customers, one customer, Tasks.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  addActivity, CLOSED, createOpportunity, CUSTOMER_TYPES, finishTask, fullName, getCustomer, isDueToday, isOverdue,
  listCustomers, listOpportunities, listTasks, OPEN_STATUSES, OPP_TYPES, RATINGS, removeCustomerVehicle, saveCustomer,
  saveCustomerVehicle, saveTask, setStatus, SOURCES, STATUSES, TASK_TYPES, today, updateOpportunity,
} from '../../lib/crm'
import { latestBriefing, listConversations, money, runAgent } from '../../lib/store'
import { EmailBox } from './CrmTools'

const day = (d) => (d ? new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '')
const daysAhead = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA') }
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

/** Load something, show it, and reload it on demand. */
function useLoad(load, deps = []) {
  const [state, setState] = useState({ data: null, error: null })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => load().then((data) => setState({ data, error: null })).catch((error) => setState((s) => ({ ...s, error }))), deps)
  useEffect(() => { reload() }, [reload])
  return { ...state, reload }
}

const Problem = ({ error }) => error && <p className="notice err" role="alert">That could not be loaded or saved ({error.message}). Try again.</p>
const Status = ({ s }) => <span className={`pill-s s-${s.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{s}</span>
const Rating = ({ r }) => (r ? <span className={`pill-s r-${r.toLowerCase()}`}>{r}</span> : null)
const Pick = ({ value, onChange, options, any, label }) => (
  <select className="mini" aria-label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
    {any && <option value="">{any}</option>}
    {options.map((o) => <option key={o}>{o}</option>)}
  </select>
)

/* ---------- tasks, shared ---------- */

function TaskRow({ t, who, done }) {
  const act = async (status) => { await finishTask(t, status, who); done() }
  return (
    <li className={`task ${isOverdue(t) ? 'late' : ''} ${t.status !== 'Open' ? 'closed' : ''}`}>
      {t.status === 'Open'
        ? <button className="check" aria-label={`Complete: ${t.title}`} onClick={() => act('Completed')} />
        : <span className="check on" aria-hidden="true" />}
      <div>
        <b>{t.title}</b>
        <span className="small quiet">
          {[t.task_type, t.due_date && `${isOverdue(t) ? 'Overdue, was due' : 'Due'} ${day(t.due_date)}${t.due_time ? ` ${t.due_time.slice(0, 5)}` : ''}`, t.assigned_to_name, t.status !== 'Open' && t.status].filter(Boolean).join(' · ')}
        </span>
        {t.customer && <Link className="small link" to={`/admin/crm/customers/${t.customer.id}`}>{fullName(t.customer)}</Link>}
      </div>
      {t.status === 'Open' && <button className="btn sm ghost" onClick={() => act('Canceled')}>Cancel</button>}
    </li>
  )
}

function TaskForm({ who, customer_id = null, opportunity_id = null, done }) {
  const [t, setT] = useState({ title: '', task_type: 'Follow-Up', due_date: today(), due_time: '' })
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    try {
      await saveTask({ ...t, due_time: t.due_time || null, due_date: t.due_date || null, customer_id, opportunity_id }, who)
      setT({ ...t, title: '' })
      setError(null)
      done()
    } catch (err) { setError(err) }
  }
  return (
    <form className="inline-form" onSubmit={submit}>
      <input aria-label="Task" placeholder="Add a task" value={t.title} onChange={(e) => setT({ ...t, title: e.target.value })} required />
      <Pick label="Task type" value={t.task_type} onChange={(v) => setT({ ...t, task_type: v })} options={TASK_TYPES} />
      <input aria-label="Due date" type="date" value={t.due_date} onChange={(e) => setT({ ...t, due_date: e.target.value })} />
      <input aria-label="Due time" type="time" value={t.due_time} onChange={(e) => setT({ ...t, due_time: e.target.value })} />
      <button className="btn sm">Add</button>
      <Problem error={error} />
    </form>
  )
}

/* ---------- agents ---------- */

/** A button that runs an agent and reports failure in place. */
function AgentButton({ label, busyLabel, run, className = 'btn sm ghost' }) {
  const [state, setState] = useState(null) // null | 'busy' | an error message
  const go = async () => { setState('busy'); try { await run(); setState(null) } catch (e) { setState(e.message) } }
  return (
    <>
      <button type="button" className={className} disabled={state === 'busy'} onClick={go}>{state === 'busy' ? busyLabel : label}</button>
      {state && state !== 'busy' && <span className="small notice err" role="alert">{state}</span>}
    </>
  )
}

/** The manager agent's briefing at the top of Today. Written on request, never automatically. */
function Briefing() {
  const { data, reload } = useLoad(latestBriefing)
  const b = data?.content
  return (
    <section className="agent">
      <div className="agent-head">
        <span className="hud">Manager briefing{data ? ` · ${when(data.created_at)}` : ''}</span>
        <AgentButton label={data ? 'Write a fresh one' : 'Write today\u2019s briefing'} busyLabel="Reading the numbers" run={() => runAgent('manager').then(reload)} />
      </div>
      {!b ? <p className="quiet small">No briefing yet. The manager agent reads your leads, tasks, chats and inventory and says what matters today.</p> : (
        <>
          <p className="agent-lede">{b.headline}</p>
          {b.priorities.length > 0 && (
            <ol className="agent-list">
              {b.priorities.map((x, i) => (
                <li key={i}><b>{x.title}</b><span className="small quiet">{x.why}</span>{x.customer_id && <Link className="small link" to={`/admin/crm/customers/${x.customer_id}`}>Open customer</Link>}</li>
              ))}
            </ol>
          )}
          {b.watch.length > 0 && <p className="small quiet">Keep an eye on: {b.watch.join(' ')}</p>}
        </>
      )}
    </section>
  )
}

/** The front desk agent's read on one lead, with its suggestions as things staff can apply. */
function FrontDesk({ o, c, who, reload, run }) {
  const fd = o.metadata?.front_desk
  const [copied, setCopied] = useState(false)
  const [sending, setSending] = useState(false)
  const due = (n) => { const d = new Date(); d.setDate(d.getDate() + Math.max(0, Math.round(n))); return d.toLocaleDateString('en-CA') }
  return (
    <div className="agent">
      <div className="agent-head">
        <span className="hud">Front desk{fd ? ` · ${when(fd.at)}` : ''}</span>
        <AgentButton label={fd ? 'Ask again' : 'Ask the front desk'} busyLabel="Reading the lead" run={() => runAgent('front_desk', { opportunity_id: o.id }).then(reload)} />
      </div>
      {fd && (
        <>
          <p className="agent-lede">{fd.read}</p>
          <p className="small"><b>Next:</b> {fd.next_step}</p>
          {fd.cautions.length > 0 && <ul className="notice warn small agent-cautions">{fd.cautions.map((x) => <li key={x}>{x}</li>)}</ul>}
          <div className="btn-row">
            {fd.rating !== o.rating && <button className="btn sm ghost" onClick={() => run(() => updateOpportunity(o.id, { rating: fd.rating }))}>Rate it {fd.rating}</button>}
            <button className="btn sm ghost" onClick={() => run(() => saveTask({ title: fd.task_title, task_type: fd.task_type, due_date: due(fd.task_due_in_days), due_time: null, customer_id: o.customer_id, opportunity_id: o.id }, who))}>Add task: {fd.task_title}</button>
          </div>
          <div className="draft">
            <span className="hud">Draft reply</span>
            <b>{fd.reply_subject}</b>
            <p>{fd.reply_body}</p>
            <div className="btn-row">
              <button className="btn sm" onClick={() => navigator.clipboard.writeText(fd.reply_body).then(() => 'Copied', () => 'Select the text to copy it').then((msg) => { setCopied(msg); setTimeout(() => setCopied(false), 2500) })}>{copied || 'Copy reply'}</button>
              {c.primary_email && !c.do_not_email && <button className="btn sm ghost" onClick={() => setSending(!sending)}>{sending ? 'Close' : 'Edit and send'}</button>}
            </div>
            {/* The draft is only ever sent by a person, after they have read and can change it. */}
            {sending && <EmailBox c={c} opportunity={o} start={{ subject: fd.reply_subject, body: fd.reply_body }} done={() => { setSending(false); reload() }} />}
          </div>
        </>
      )}
    </div>
  )
}

/* ---------- today ---------- */

const LeadList = ({ rows, empty }) => (rows.length === 0 ? <p className="quiet small">{empty}</p> : (
  <ul className="rows">
    {rows.map((o) => (
      <li key={o.id}>
        <Link to={`/admin/crm/customers/${o.customer_id}`}><b>{fullName(o.customer)}</b></Link>
        <span className="small quiet">{[o.vehicle_name || o.opportunity_type, o.lead_source, when(o.date_received)].filter(Boolean).join(' · ')}</span>
        <Status s={o.status} /><Rating r={o.rating} />
      </li>
    ))}
  </ul>
))

export function Today({ who }) {
  const opps = useLoad(listOpportunities)
  const tasks = useLoad(listTasks)
  const reload = () => { opps.reload(); tasks.reload() }
  if (!opps.data || !tasks.data) return <><h1>Today</h1><Problem error={opps.error || tasks.error} /><p className="quiet">Loading.</p></>
  const open = opps.data.filter((o) => !CLOSED.includes(o.status))
  const fresh = open.filter((o) => o.status === 'New' || o.status === 'New Appraisal')
  const follow = open.filter((o) => o.next_follow_up_date && o.next_follow_up_date <= today())
  const mine = tasks.data.filter((t) => t.status === 'Open')
  const late = mine.filter(isOverdue)
  const now = mine.filter(isDueToday)
  const week = daysAhead(7)
  const soon = mine.filter((t) => t.due_date && t.due_date > today() && t.due_date <= week)
  return (
    <>
      <h1>Today</h1>
      <Briefing />
      <dl className="stats">
        <div><dt>New leads</dt><dd>{fresh.length}</dd></div>
        <div><dt>Follow-ups due</dt><dd>{follow.length}</dd></div>
        <div className={late.length ? 'warn' : ''}><dt>Overdue tasks</dt><dd>{late.length}</dd></div>
        <div><dt>Due today</dt><dd>{now.length}</dd></div>
        <div><dt>Open leads</dt><dd>{open.length}</dd></div>
      </dl>
      <div className="two">
        <section className="block"><h2>New leads</h2><LeadList rows={fresh} empty="No new leads waiting." /></section>
        <section className="block"><h2>Follow-ups due</h2><LeadList rows={follow} empty="No follow-ups due." /></section>
      </div>
      <section className="block">
        <h2>Tasks</h2>
        <TaskForm who={who} done={reload} />
        {late.length + now.length + soon.length === 0 && <p className="quiet small">Nothing due in the next seven days.</p>}
        <ul className="tasks">{[...late, ...now, ...soon].map((t) => <TaskRow key={t.id} t={t} who={who} done={reload} />)}</ul>
      </section>
    </>
  )
}

/* ---------- leads ---------- */

export function Leads({ who }) {
  const { data, error, reload } = useLoad(listOpportunities)
  const [f, setF] = useState({ status: '', type: '', source: '', rating: '', q: '', closed: false })
  const [note, setNote] = useState({})
  const [fail, setFail] = useState(null)
  const rows = useMemo(() => (data ?? []).filter((o) => {
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
    const hay = `${fullName(o.customer)} ${o.customer?.primary_email ?? ''} ${o.customer?.primary_phone ?? ''} ${o.vehicle_name ?? ''}`.toLowerCase()
    return (f.status ? o.status === f.status : f.closed || !CLOSED.includes(o.status))
      && (!f.type || o.opportunity_type === f.type) && (!f.source || o.lead_source === f.source) && (!f.rating || o.rating === f.rating)
      && words.every((w) => hay.includes(w))
  }), [data, f])
  const run = async (fn) => { try { await fn(); setFail(null); reload() } catch (e) { setFail(e) } }
  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}><h1>Leads</h1><p className="count">{data ? `${rows.length} shown` : ''}</p></div>
      <div className="filters">
        <input className="mini grow" type="search" aria-label="Search leads" placeholder="Search name, email, phone or car" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <Pick label="Status" value={f.status} onChange={(v) => setF({ ...f, status: v })} options={STATUSES} any="Open leads" />
        <Pick label="Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={OPP_TYPES} any="All types" />
        <Pick label="Source" value={f.source} onChange={(v) => setF({ ...f, source: v })} options={SOURCES} any="All sources" />
        <Pick label="Rating" value={f.rating} onChange={(v) => setF({ ...f, rating: v })} options={RATINGS} any="All ratings" />
        <label className="small"><input type="checkbox" checked={f.closed} onChange={(e) => setF({ ...f, closed: e.target.checked })} /> Include closed</label>
      </div>
      <Problem error={error || fail} />
      {!data ? <p className="quiet">Loading.</p> : rows.length === 0 ? <p className="notice" style={{ marginTop: '1.5rem' }}>No leads match. Leads arrive here from every form on the site.</p> : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Customer</th><th>Interest</th><th>Status</th><th>Rating</th><th>Follow up</th><th>Received</th><th>Quick note</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td><Link to={`/admin/crm/customers/${o.customer_id}`}><b>{fullName(o.customer)}</b></Link><div className="small quiet">{o.customer?.primary_phone || o.customer?.primary_email}</div></td>
                  <td>{o.vehicle_name || o.opportunity_type}<div className="small quiet">{[o.opportunity_type, o.lead_source].filter(Boolean).join(' · ')}</div></td>
                  <td><Pick label={`Status for ${fullName(o.customer)}`} value={o.status} options={STATUSES} onChange={(s) => run(() => setStatus(o, s, who, note[o.id]?.trim()).then(() => setNote({ ...note, [o.id]: '' })))} /></td>
                  <td><Pick label="Rating" value={o.rating} options={RATINGS} any="None" onChange={(r) => run(() => updateOpportunity(o.id, { rating: r || null }))} /></td>
                  <td><input className="mini" type="date" aria-label="Next follow up" value={o.next_follow_up_date ?? ''} onChange={(e) => run(() => updateOpportunity(o.id, { next_follow_up_date: e.target.value || null }))} /></td>
                  <td className="small">{when(o.date_received)}</td>
                  <td>
                    <form className="inline-form tight" onSubmit={(e) => { e.preventDefault(); const text = note[o.id]?.trim(); if (text) run(() => addActivity({ customer_id: o.customer_id, opportunity_id: o.id, vehicle_id: o.vehicle_id, content: text }, who).then(() => setNote({ ...note, [o.id]: '' }))) }}>
                      <input aria-label="Quick note" placeholder="Note, then Enter" value={note[o.id] ?? ''} onChange={(e) => setNote({ ...note, [o.id]: e.target.value })} />
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small quiet" style={{ marginTop: '1rem' }}>Type a note and then change the status to save both together.</p>
    </>
  )
}

/* ---------- pipeline ---------- */

export function Pipeline({ who }) {
  const { data, error, reload } = useLoad(listOpportunities)
  const [over, setOver] = useState(null)
  const [fail, setFail] = useState(null)
  const move = async (id, status) => {
    const o = data.find((x) => x.id === id)
    if (!o || o.status === status) return
    try { await setStatus(o, status, who); setFail(null); reload() } catch (e) { setFail(e) }
  }
  return (
    <>
      <h1>Pipeline</h1>
      <p className="small quiet" style={{ marginTop: '0.5rem' }}>Drag a card to another column, or use its menu.</p>
      <Problem error={error || fail} />
      {!data ? <p className="quiet">Loading.</p> : (
        <div className="board">
          {OPEN_STATUSES.map((s) => {
            const cards = data.filter((o) => o.status === s)
            return (
              <section
                key={s} className={`lane ${over === s ? 'over' : ''}`} aria-label={s}
                onDragOver={(e) => { e.preventDefault(); setOver(s) }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/plain'), s) }}
              >
                <h2>{s}<span>{cards.length}</span></h2>
                {cards.map((o) => (
                  <article key={o.id} className="deal" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', o.id)}>
                    <Link to={`/admin/crm/customers/${o.customer_id}`}><b>{fullName(o.customer)}</b></Link>
                    <span className="small quiet">{o.vehicle_name || o.opportunity_type}</span>
                    <div className="deal-foot">
                      <Rating r={o.rating} />
                      <Pick label={`Move ${fullName(o.customer)}`} value={o.status} options={STATUSES} onChange={(v) => move(o.id, v)} />
                    </div>
                  </article>
                ))}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

/* ---------- customers ---------- */

function CustomerForm({ start, onSaved, onCancel }) {
  const [c, setC] = useState(start)
  const [error, setError] = useState(null)
  const set = (k) => (e) => setC({ ...c, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    try {
      onSaved(await saveCustomer({ ...c, next_follow_up_date: c.next_follow_up_date || null, lead_source: c.lead_source || (c.id ? null : 'Manually Entered') }))
    } catch (err) { setError(err) }
  }
  const F = (k, label, props = {}) => <label className="field"><span>{label}</span><input value={c[k] ?? ''} onChange={set(k)} {...props} /></label>
  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">{F('first_name', 'First name', { required: true })}{F('last_name', 'Last name')}{F('preferred_name', 'Goes by')}</div>
      <div className="form-row">{F('primary_email', 'Email', { type: 'email' })}{F('primary_phone', 'Phone', { type: 'tel' })}</div>
      <div className="form-row">{F('street_address', 'Street address')}{F('city', 'City')}{F('state', 'State', { maxLength: 2 })}{F('zip', 'ZIP')}</div>
      <div className="form-row">
        <label className="field"><span>Type</span><Pick label="Type" value={c.customer_type} onChange={(v) => setC({ ...c, customer_type: v })} options={CUSTOMER_TYPES} /></label>
        <label className="field"><span>Lead source</span><Pick label="Lead source" value={c.lead_source} onChange={(v) => setC({ ...c, lead_source: v })} options={SOURCES} any="Not set" /></label>
        {F('next_follow_up_date', 'Next follow up', { type: 'date' })}
      </div>
      <div className="checks">
        {[['do_not_call', 'Do not call'], ['do_not_email', 'Do not email'], ['do_not_text', 'Do not text']].map(([k, label]) => (
          <label key={k}><input type="checkbox" checked={!!c[k]} onChange={set(k)} /> {label}</label>
        ))}
      </div>
      <label className="field"><span>Notes</span><textarea value={c.notes ?? ''} onChange={set('notes')} /></label>
      <Problem error={error} />
      <div className="btn-row"><button className="btn sm">Save customer</button>{onCancel && <button type="button" className="btn sm ghost" onClick={onCancel}>Cancel</button>}</div>
    </form>
  )
}

export function Customers() {
  const { data, error } = useLoad(listCustomers)
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const nav = useNavigate()
  const rows = (data ?? []).filter((c) => { const hay = `${fullName(c)} ${c.first_name} ${c.primary_email ?? ''} ${c.primary_phone ?? ''} ${c.normalized_phone ?? ''}`.toLowerCase(); return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w)) })
  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}><h1>Customers</h1><button className="btn sm" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add a customer'}</button></div>
      {adding && <div className="panel" style={{ marginTop: '1.5rem' }}><CustomerForm start={{ first_name: '', customer_type: 'New Lead' }} onSaved={(c) => nav(`/admin/crm/customers/${c.id}`)} onCancel={() => setAdding(false)} /></div>}
      <div className="filters"><input className="mini grow" type="search" aria-label="Search customers" placeholder="Search name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <Problem error={error} />
      {!data ? <p className="quiet">Loading.</p> : rows.length === 0 ? <p className="notice" style={{ marginTop: '1.5rem' }}>No customers match.</p> : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Name</th><th>Contact</th><th>Type</th><th>Source</th><th>Open leads</th><th>Last activity</th><th>Follow up</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link to={`/admin/crm/customers/${c.id}`}><b>{fullName(c)}</b></Link></td>
                  <td className="small">{c.primary_phone}<div>{c.primary_email}</div></td>
                  <td>{c.customer_type}</td><td>{c.lead_source}</td>
                  <td>{c.opportunities.filter((o) => !CLOSED.includes(o.status)).length || ''}</td>
                  <td className="small">{when(c.last_activity_date)}</td><td className="small">{day(c.next_follow_up_date)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** What SpecScan said about a valuation lead, in one line for the customer page. */
function ValuationLine({ v }) {
  const s = v?.staff
  if (!s) return v ? <p className="small quiet">SpecScan did not price this one ({v.skipped ?? v.failed ?? 'unknown'}).</p> : null
  return <p className="small">SpecScan market value <b>{money(s.market_value)}</b> ({s.confidence}, {s.listings} listings). {v.customer?.show ? `Customer was shown ${money(v.customer.amount)}.` : 'Customer was shown no figure.'} {s.specscan_url && <a className="link" href={s.specscan_url} target="_blank" rel="noreferrer">Open on SpecScan</a>}</p>
}

export function CustomerDetail({ who }) {
  const { id } = useParams()
  const { data, error, reload } = useLoad(() => getCustomer(id), [id])
  const [tab, setTab] = useState('activity')
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState('')
  const [kind, setKind] = useState('Note')
  const [opp, setOpp] = useState(null) // the new-opportunity form, when open
  const [car, setCar] = useState(null)
  const [fail, setFail] = useState(null)
  const run = async (fn) => { try { await fn(); setFail(null); reload() } catch (e) { setFail(e) } }
  if (data === null) return <><Problem error={error} /><p className="quiet">Loading.</p></>
  if (!data) return <><h1>Customer not found</h1><p><Link className="link" to="/admin/crm/customers">Back to customers</Link></p></>
  const { customer: c, opportunities, activities, tasks, vehicles, inquiries } = data
  const active = opportunities.find((o) => !CLOSED.includes(o.status))
  const log = (e) => {
    e.preventDefault()
    if (!note.trim()) return
    run(() => addActivity({ customer_id: c.id, opportunity_id: active?.id ?? null, vehicle_id: active?.vehicle_id ?? null, activity_type: kind, content: note.trim() }, who, { contacted: kind !== 'Note' }).then(() => setNote('')))
  }
  const TABS = [['activity', `Activity (${activities.length})`], ['opportunities', `Opportunities (${opportunities.length})`], ['tasks', `Tasks (${tasks.filter((t) => t.status === 'Open').length})`], ['vehicles', `Vehicles (${vehicles.length})`], ['email', 'Email']]
  return (
    <>
      <Link className="back" to="/admin/crm/customers">← Customers</Link>
      <div className="section-head" style={{ marginBottom: 0 }}>
        <div>
          <h1>{fullName(c)}</h1>
          <p className="quiet" style={{ marginTop: '0.4rem' }}>{[c.customer_type, c.lead_source, c.source_detail].filter(Boolean).join(' · ')}</p>
        </div>
        {active && <div className="head-status"><Status s={active.status} /><Rating r={active.rating} /></div>}
      </div>
      <Problem error={fail} />
      <div className="cust">
        <aside className="panel">
          {editing ? <CustomerForm start={c} onSaved={() => { setEditing(false); reload() }} onCancel={() => setEditing(false)} /> : (
            <>
              <dl className="sticker">
                {[['Phone', c.primary_phone && <a href={`tel:${c.primary_phone}`}>{c.primary_phone}</a>], ['Email', c.primary_email && <a href={`mailto:${c.primary_email}`}>{c.primary_email}</a>],
                  ['Address', [c.street_address, c.city, c.state, c.zip].filter(Boolean).join(', ')], ['Last contacted', when(c.last_contacted_date)], ['Next follow up', day(c.next_follow_up_date)], ['Customer since', day(c.created_at)]]
                  .filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
              </dl>
              {(c.do_not_call || c.do_not_email || c.do_not_text) && <p className="notice warn small" style={{ marginTop: '1rem' }}>{[c.do_not_call && 'Do not call', c.do_not_email && 'Do not email', c.do_not_text && 'Do not text'].filter(Boolean).join(' · ')}</p>}
              {c.notes && <p className="small" style={{ marginTop: '1rem', whiteSpace: 'pre-wrap' }}>{c.notes}</p>}
              <button className="btn sm ghost" style={{ marginTop: '1.25rem' }} onClick={() => setEditing(true)}>Edit details</button>
            </>
          )}
        </aside>
        <div>
          <form className="inline-form" onSubmit={log}>
            <Pick label="Kind" value={kind} onChange={setKind} options={['Note', 'Phone Call', 'Email', 'Text', 'Visit']} />
            <input aria-label="Activity" placeholder={kind === 'Note' ? 'Add a note' : `Log a ${kind.toLowerCase()}`} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="btn sm">Save</button>
          </form>
          <div className="tabs-row" role="tablist">
            {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
          </div>

          {tab === 'email' && <EmailBox c={c} opportunity={active} done={reload} />}
          {tab === 'activity' && (activities.length === 0 ? <p className="quiet small">Nothing logged yet.</p> : (
            <ol className="timeline">
              {activities.map((a) => (
                <li key={a.id} className={`a-${a.actor}`}>
                  <div><b>{a.activity_type}</b><span className="small quiet">{[a.admin_user, when(a.created_at)].filter(Boolean).join(' · ')}</span></div>
                  {a.content && <p>{a.content}</p>}
                </li>
              ))}
            </ol>
          ))}

          {tab === 'opportunities' && (
            <>
              {opportunities.map((o) => (
                <article key={o.id} className="opp">
                  <div className="opp-head">
                    <div><b>{o.vehicle_name || o.opportunity_type}</b><span className="small quiet">{[o.opportunity_type, o.lead_source, `received ${when(o.date_received)}`].filter(Boolean).join(' · ')}</span></div>
                    <Pick label="Status" value={o.status} options={STATUSES} onChange={(s) => run(() => setStatus(o, s, who))} />
                    <Pick label="Rating" value={o.rating} options={RATINGS} any="No rating" onChange={(r) => run(() => updateOpportunity(o.id, { rating: r || null }))} />
                  </div>
                  {o.original_message && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{o.original_message}</p>}
                  <ValuationLine v={inquiries.find((i) => i.opportunity_id === o.id)?.valuation} />
                  {o.status === 'Sold' && <p className="small">Sold {day(o.sale_date)}{o.sale_price ? ` for ${money(o.sale_price)}` : ''}</p>}
                  {!CLOSED.includes(o.status) && <FrontDesk o={o} c={c} who={who} reload={reload} run={run} />}
                </article>
              ))}
              {opp ? (
                <form className="form panel" onSubmit={(e) => { e.preventDefault(); run(() => createOpportunity({ ...opp, customer_id: c.id }, who).then(() => setOpp(null))) }}>
                  <div className="form-row">
                    <label className="field"><span>Type</span><Pick label="Type" value={opp.opportunity_type} onChange={(v) => setOpp({ ...opp, opportunity_type: v })} options={OPP_TYPES} /></label>
                    <label className="field"><span>Source</span><Pick label="Source" value={opp.lead_source} onChange={(v) => setOpp({ ...opp, lead_source: v })} options={SOURCES} /></label>
                  </div>
                  <label className="field"><span>Car or subject</span><input value={opp.vehicle_name} onChange={(e) => setOpp({ ...opp, vehicle_name: e.target.value })} placeholder="2021 Porsche 911 Carrera" /></label>
                  <div className="btn-row"><button className="btn sm">Create opportunity</button><button type="button" className="btn sm ghost" onClick={() => setOpp(null)}>Cancel</button></div>
                </form>
              ) : <button className="btn sm ghost" onClick={() => setOpp({ opportunity_type: 'Vehicle Purchase', lead_source: 'Manually Entered', vehicle_name: '' })}>New opportunity</button>}
            </>
          )}

          {tab === 'tasks' && (
            <>
              <TaskForm who={who} customer_id={c.id} opportunity_id={active?.id ?? null} done={reload} />
              {tasks.length === 0 ? <p className="quiet small">No tasks for this customer.</p> : <ul className="tasks">{tasks.map((t) => <TaskRow key={t.id} t={t} who={who} done={reload} />)}</ul>}
            </>
          )}

          {tab === 'vehicles' && (
            <>
              {vehicles.length === 0 && !car && <p className="quiet small">No vehicles recorded.</p>}
              <ul className="rows">
                {vehicles.map((v) => (
                  <li key={v.id}>
                    <b>{[v.year, v.make, v.model, v.trim].filter(Boolean).join(' ') || 'Vehicle'}</b>
                    <span className="small quiet">{[v.relationship, v.vin, v.mileage && `${v.mileage.toLocaleString('en-US')} mi`, v.color].filter(Boolean).join(' · ')}</span>
                    <button className="btn sm danger" onClick={() => run(() => removeCustomerVehicle(v.id))}>Remove</button>
                  </li>
                ))}
              </ul>
              {car ? (
                <form className="form panel" onSubmit={(e) => { e.preventDefault(); run(() => saveCustomerVehicle({ ...car, customer_id: c.id, year: car.year ? Number(car.year) : null, mileage: car.mileage ? Number(String(car.mileage).replace(/\D/g, '')) : null }).then(() => setCar(null))) }}>
                  <div className="form-row">
                    {[['year', 'Year'], ['make', 'Make'], ['model', 'Model'], ['trim', 'Trim']].map(([k, label]) => <label key={k} className="field"><span>{label}</span><input value={car[k] ?? ''} onChange={(e) => setCar({ ...car, [k]: e.target.value })} required={k === 'make'} /></label>)}
                  </div>
                  <div className="form-row">
                    {[['vin', 'VIN'], ['mileage', 'Mileage'], ['color', 'Color']].map(([k, label]) => <label key={k} className="field"><span>{label}</span><input value={car[k] ?? ''} onChange={(e) => setCar({ ...car, [k]: e.target.value })} /></label>)}
                    <label className="field"><span>Relationship</span><Pick label="Relationship" value={car.relationship} onChange={(v) => setCar({ ...car, relationship: v })} options={['Owns', 'Trade-In', 'Sold To Us', 'Bought From Us']} /></label>
                  </div>
                  <div className="btn-row"><button className="btn sm">Add vehicle</button><button type="button" className="btn sm ghost" onClick={() => setCar(null)}>Cancel</button></div>
                </form>
              ) : <button className="btn sm ghost" onClick={() => setCar({ relationship: 'Owns' })}>Add a vehicle</button>}
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ---------- concierge ---------- */

// A stored conversation holds everything exchanged with the model. Staff read the words only.
const spoken = (messages) => messages.flatMap((m) => {
  const text = typeof m.content === 'string' ? m.content : m.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n')
  return text.trim() ? [{ from: m.role === 'user' ? 'Visitor' : 'Concierge', text }] : []
})

export function ConciergeLog() {
  const { data, error } = useLoad(listConversations)
  const [open, setOpen] = useState(null)
  const [only, setOnly] = useState(false)
  const rows = (data ?? []).filter((c) => c.turns > 0 && (!only || c.lead))
  const c = rows.find((x) => x.id === open)
  if (c) {
    return (
      <>
        <button className="back link" onClick={() => setOpen(null)}>← Concierge</button>
        <h1>{c.lead?.name ?? 'Visitor'}</h1>
        <p className="quiet" style={{ marginTop: '0.4rem' }}>{[when(c.created_at), c.page && `started on ${c.page}`, `${c.turns} messages`].filter(Boolean).join(' · ')}</p>
        {c.lead && (
          <div className="panel" style={{ marginTop: '1.25rem' }}>
            <dl className="sticker">
              {[['Wants', c.lead.wants?.replace(/_/g, ' ')], ['Intent', c.lead.intent], ['Car', c.lead.car], ['Offer', c.lead.offer?.amount && '$' + Number(c.lead.offer.amount).toLocaleString('en-US')], ['Paying', c.lead.offer?.payment], ['Trade-in', c.lead.offer?.trade_in], ['Deposit timing', c.lead.offer?.deposit_timing], ['Phone', c.lead.phone], ['Email', c.lead.email], ['Preferred time', c.lead.preferred_time]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
            <p style={{ marginTop: '1rem' }}>{c.lead.summary}</p>
            {c.customer_id && <p style={{ marginTop: '1rem' }}><Link className="link" to={`/admin/crm/customers/${c.customer_id}`}>Open this customer</Link></p>}
          </div>
        )}
        <h2 className="block" style={{ fontSize: '1.05rem' }}>Conversation</h2>
        <ol className="timeline">
          {spoken(c.messages).map((m, i) => <li key={i} className={m.from === 'Concierge' ? 'a-agent' : ''}><div><b>{m.from}</b></div><p>{m.text}</p></li>)}
        </ol>
      </>
    )
  }
  return (
    <>
      <div className="section-head" style={{ marginBottom: 0 }}><h1>Concierge</h1><p className="count">{data ? `${rows.length} chats` : ''}</p></div>
      <div className="filters"><label className="small"><input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} /> Only chats that became a lead</label></div>
      <Problem error={error} />
      {!data ? <p className="quiet">Loading.</p> : rows.length === 0 ? <p className="notice" style={{ marginTop: '1rem' }}>No chats yet. Conversations with the site's concierge appear here.</p> : (
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>Visitor</th><th>Wants</th><th>Intent</th><th>Summary</th><th>Messages</th><th>Last message</th></tr></thead>
            <tbody>
              {rows.map((x) => (
                <tr key={x.id}>
                  <td><button className="link" onClick={() => setOpen(x.id)}><b>{x.lead?.name ?? 'Visitor'}</b></button><div className="small quiet">{x.lead?.phone || x.lead?.email || 'no contact left'}</div></td>
                  <td>{x.lead?.wants?.replace(/_/g, ' ')}</td>
                  <td>{x.lead?.intent && <Rating r={{ high: 'Hot', medium: 'Warm', low: 'Cold' }[x.lead.intent]} />}</td>
                  <td className="small">{x.lead?.summary ?? spoken(x.messages)[0]?.text.slice(0, 140)}</td>
                  <td>{x.turns}</td><td className="small">{when(x.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/* ---------- tasks ---------- */

export function Tasks({ who }) {
  const { data, error, reload } = useLoad(listTasks)
  const [f, setF] = useState({ status: 'Open', type: '', mine: false })
  const rows = (data ?? []).filter((t) => (!f.status || t.status === f.status) && (!f.type || t.task_type === f.type) && (!f.mine || t.assigned_to === who.id))
  return (
    <>
      <h1>Tasks</h1>
      <div style={{ marginTop: '1.5rem' }}><TaskForm who={who} done={reload} /></div>
      <div className="filters">
        <Pick label="Status" value={f.status} onChange={(v) => setF({ ...f, status: v })} options={['Open', 'Completed', 'Canceled']} any="All statuses" />
        <Pick label="Type" value={f.type} onChange={(v) => setF({ ...f, type: v })} options={TASK_TYPES} any="All types" />
        <label className="small"><input type="checkbox" checked={f.mine} onChange={(e) => setF({ ...f, mine: e.target.checked })} /> Assigned to me</label>
      </div>
      <Problem error={error} />
      {!data ? <p className="quiet">Loading.</p> : rows.length === 0 ? <p className="quiet small" style={{ marginTop: '1rem' }}>No tasks.</p> : <ul className="tasks">{rows.map((t) => <TaskRow key={t.id} t={t} who={who} done={reload} />)}</ul>}
    </>
  )
}
