// CRM data: customers, opportunities (leads), the activity log and tasks. Staff only; every call
// goes through Supabase row level security. Field names and option lists follow the old CRM.
import { supabase } from './store'

export const STATUSES = ['New', 'New Appraisal', 'Attempted Contact', 'Contacted', 'Follow-Up', 'Appointment Scheduled', 'Test Drive Completed', 'Negotiating', 'Sold', 'Lost', 'Bad Lead/Spam']
export const CLOSED = ['Sold', 'Lost', 'Bad Lead/Spam']
export const OPEN_STATUSES = STATUSES.filter((s) => !CLOSED.includes(s))
// Moving a lead to one of these means someone actually spoke with the customer.
const CONTACT_STATUSES = ['Contacted', 'Follow-Up', 'Appointment Scheduled', 'Test Drive Completed', 'Negotiating']
export const SOURCES = ['Vehicle Inquiry', 'Contact Form', 'Vehicle Appraisal', 'Website Popup', 'Make an Offer', 'Reserve Vehicle', 'Concierge Chat', 'Credit Application', 'Appointment Request', 'Detailing', 'Phone Call', 'Walk-In', 'Referral', 'DealerCenter Import', 'Manually Entered', 'Other']
export const OPP_TYPES = ['Vehicle Purchase', 'Vehicle Appraisal', 'Sell Us a Car', 'Trade-In', 'Make an Offer', 'Reservation', 'General Inquiry', 'Other']
export const CUSTOMER_TYPES = ['New Lead', 'Prospect', 'Buyer', 'Seller', 'Previous Customer', 'Service', 'Other']
export const RATINGS = ['Hot', 'Warm', 'Cold']
export const TASK_TYPES = ['Call', 'Email', 'Appointment', 'Follow-Up', 'Document', 'Appraisal', 'Other']

export const fullName = (c) => (c ? [c.preferred_name || c.first_name, c.last_name].filter(Boolean).join(' ') : 'Unknown')
export const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD in local time
export const isOverdue = (t) => t.status === 'Open' && t.due_date && t.due_date < today()
export const isDueToday = (t) => t.status === 'Open' && t.due_date === today()

const ok = ({ data, error }) => { if (error) throw error; return data }
const CUSTOMER_BRIEF = 'customer:customers(id, first_name, last_name, preferred_name, primary_email, primary_phone, do_not_call, do_not_email, do_not_text)'

export const listOpportunities = async () =>
  ok(await supabase.from('opportunities').select(`*, ${CUSTOMER_BRIEF}`).eq('archived', false).order('date_received', { ascending: false }))

export const listCustomers = async () =>
  ok(await supabase.from('customers').select('*, opportunities(id, status)').eq('archived', false).order('last_activity_date', { ascending: false, nullsFirst: false }))

export const listTasks = async () =>
  ok(await supabase.from('tasks').select(`*, ${CUSTOMER_BRIEF}`).order('due_date', { ascending: true, nullsFirst: false }))

export async function getCustomer(id) {
  const [customer, opportunities, activities, tasks, vehicles, inquiries] = await Promise.all([
    supabase.from('customers').select('*').eq('id', id).maybeSingle(),
    supabase.from('opportunities').select('*').eq('customer_id', id).order('date_received', { ascending: false }),
    supabase.from('activities').select('*').eq('customer_id', id).order('created_at', { ascending: false }),
    supabase.from('tasks').select('*').eq('customer_id', id).order('due_date', { ascending: true, nullsFirst: false }),
    supabase.from('customer_vehicles').select('*').eq('customer_id', id).order('created_at', { ascending: false }),
    supabase.from('inquiries').select('opportunity_id, valuation').eq('customer_id', id).not('valuation', 'is', null),
  ].map(async (q) => ok(await q)))
  return customer && { customer, opportunities, activities, tasks, vehicles, inquiries }
}

export async function saveCustomer(c) {
  const { opportunities: _o, normalized_email: _e, normalized_phone: _p, ...row } = c
  return ok(await (c.id
    ? supabase.from('customers').update(row).eq('id', c.id).select().single()
    : supabase.from('customers').insert(row).select().single()))
}

/** One line in a customer's activity log. `who` is the signed-in staff member. */
export async function addActivity({ customer_id, opportunity_id = null, vehicle_id = null, activity_type = 'Note', content, metadata = {} }, who, { contacted = false } = {}) {
  const now = new Date().toISOString()
  ok(await supabase.from('activities').insert({ customer_id, opportunity_id, vehicle_id, activity_type, content, metadata, admin_user: who.name, admin_user_id: who.id }))
  ok(await supabase.from('customers').update({ last_activity_date: now, ...(contacted ? { last_contacted_date: now } : {}) }).eq('id', customer_id))
}

export async function createOpportunity(o, who) {
  const row = ok(await supabase.from('opportunities').insert(o).select().single())
  await addActivity({ customer_id: row.customer_id, opportunity_id: row.id, vehicle_id: row.vehicle_id, activity_type: 'Opportunity Created', content: `${row.opportunity_type}${row.vehicle_name ? `: ${row.vehicle_name}` : ''}` }, who)
  return row
}

export const updateOpportunity = async (id, patch) => ok(await supabase.from('opportunities').update(patch).eq('id', id).select().single())

/** Change a lead's status and record it, with an optional note, in the activity log. */
export async function setStatus(opp, status, who, note = '') {
  if (status === opp.status && !note) return
  const now = new Date().toISOString()
  const contacted = CONTACT_STATUSES.includes(status)
  await updateOpportunity(opp.id, {
    status,
    date_closed: CLOSED.includes(status) ? now : null,
    ...(contacted ? { last_contacted_date: now } : {}),
    ...(status === 'Sold' && !opp.sale_date ? { sale_date: today() } : {}),
  })
  await addActivity({
    customer_id: opp.customer_id, opportunity_id: opp.id, vehicle_id: opp.vehicle_id, activity_type: 'Status Change',
    content: `Status changed from "${opp.status}" to "${status}"${note ? `. ${note}` : ''}`,
    metadata: { old_status: opp.status, new_status: status },
  }, who, { contacted })
}

export async function saveTask(t, who) {
  const { customer: _c, ...row } = t
  if (row.id) return ok(await supabase.from('tasks').update(row).eq('id', row.id).select().single())
  return ok(await supabase.from('tasks').insert({ ...row, created_by_name: who.name, assigned_to: row.assigned_to ?? who.id, assigned_to_name: row.assigned_to_name ?? who.name }).select().single())
}

export async function finishTask(task, status, who) {
  ok(await supabase.from('tasks').update({ status, completion_date: status === 'Completed' ? new Date().toISOString() : null }).eq('id', task.id))
  if (status === 'Completed' && task.customer_id) {
    await addActivity({ customer_id: task.customer_id, opportunity_id: task.opportunity_id, activity_type: 'Task Completed', content: `Task completed: ${task.title}` }, who)
  }
}

export const saveCustomerVehicle = async (v) => ok(await supabase.from('customer_vehicles').insert(v).select().single())
export const removeCustomerVehicle = async (id) => ok(await supabase.from('customer_vehicles').delete().eq('id', id))

/* ---------- email, templates, duplicates ---------- */

/** Send one email to a customer from team@. The `crm-mail` function sends it and logs it. */
export async function sendCustomerEmail(payload) {
  const { data, error } = await supabase.functions.invoke('crm-mail', { body: payload })
  if (error) {
    const said = await error.context?.json?.().then((b) => b?.error).catch(() => null)
    throw new Error(said ?? 'The email did not send.')
  }
  return data
}
export const listTemplates = async () => ok(await supabase.from('email_templates').select('*').order('name'))
export const saveTemplate = async ({ id, name, subject, body }) =>
  ok(id ? await supabase.from('email_templates').update({ name, subject, body }).eq('id', id).select().single() : await supabase.from('email_templates').insert({ name, subject, body }).select().single())
export const removeTemplate = async (id) => ok(await supabase.from('email_templates').delete().eq('id', id))
/** Fold `dropId` into `keepId`. Leads, activity, tasks and vehicles move across; the duplicate is removed. */
export const mergeCustomers = async (keepId, dropId) => ok(await supabase.rpc('merge_customers', { p_keep: keepId, p_drop: dropId }))

/* ---------- imports and appraisal analytics ---------- */

export const insertCustomers = async (rows) => ok(await supabase.from('customers').insert(rows).select('id, first_name, last_name'))
export const insertOpportunities = async (rows) => ok(await supabase.from('opportunities').insert(rows).select('id'))
/** Every valuation request made on this site, with what SpecScan answered, plus the old site's appraisal requests. */
export async function listAppraisals() {
  const [mine, old] = await Promise.all([
    supabase.from('inquiries').select('id, created_at, name, vehicle, valuation, customer_id').not('valuation', 'is', null).order('created_at', { ascending: false }).limit(500),
    supabase.from('legacy_records').select('legacy_id, created_at, data').eq('kind', 'AppraisalRequest').order('created_at', { ascending: false }),
  ])
  return { requests: ok(mine), legacy: ok(old) }
}
