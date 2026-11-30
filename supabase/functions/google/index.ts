// Connects the dealership's Google account (Gmail sending and the calendar).
//   POST {action:'status'}  staff: is it set up, and which account
//   POST {action:'start'}   staff: returns the Google consent address to open
//   GET  ?code=&state=      Google sends the browser back here; the token is stored and the
//                           browser returns to /admin/account
// It is also the one place mail and calendar calls are made. Other functions reach it with the
// service key (see google() in _shared/http.ts):
//   POST {action:'mail', to, subject, message}   -> {sent}
//   POST {action:'add_event', ...}               -> {event} or {event:null}
//   POST {action:'remove_event', id, calendarId?}
//   POST {action:'busy', calendarId?, timeMin, timeMax} -> {busy: [{start,end}]} or {busy:null} if unreadable
import { admin, cors, isStaff, json, siteOf } from '../_shared/http.ts'
import { addEvent, authUrl, busyTimes, configured, connect, layout, mail, removeEvent, status } from './google.ts'

const REDIRECT = `${Deno.env.get('SUPABASE_URL')}/functions/v1/google`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const db = admin()

  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams
    const { data } = await db.from('integrations').select('data').eq('name', 'google_state').maybeSingle()
    const s = data?.data
    const back = (result: string) => Response.redirect(`${s?.site ?? 'https://coastaldreamcars.com'}/admin/account?google=${result}`, 302)
    // The state must be the one a signed-in staff member was just given, and recent.
    if (!s?.state || q.get('state') !== s.state || Date.now() > s.expires) return new Response('This link has expired. Start again from the admin Account page.', { status: 400 })
    await db.from('integrations').delete().eq('name', 'google_state')
    if (!q.get('code')) return back('cancelled')
    try {
      await connect(db, q.get('code')!, REDIRECT)
      return back('connected')
    } catch (e) {
      console.error('google connect failed', (e as Error).message)
      return back('failed')
    }
  }

  const body = await req.json().catch(() => ({}))
  // Calls from our own functions carry the service key, which never leaves the server.
  if (req.headers.get('Authorization') === `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) {
    if (body.action === 'mail') return json({ sent: await mail(db, body.to, body.subject, layout(body.message)) })
    if (body.action === 'add_event') return json({ event: await addEvent(db, body) })
    if (body.action === 'remove_event') { await removeEvent(db, body.id, body.calendarId); return json({ ok: true }) }
    if (body.action === 'busy') return json({ busy: await busyTimes(db, body) })
    return json({ error: 'unknown_action' }, 400)
  }

  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  if (body.action === 'status') return json({ ...(await status(db)), redirect: REDIRECT })
  if (body.action === 'start') {
    if (!configured()) return json({ error: 'not_configured' }, 400)
    const state = crypto.randomUUID() + crypto.randomUUID()
    await db.from('integrations').upsert({ name: 'google_state', data: { state, site: siteOf(req), expires: Date.now() + 10 * 60_000 } })
    return json({ url: authUrl(REDIRECT, state) })
  }
  if (body.action === 'disconnect') {
    await db.from('integrations').delete().eq('name', 'google')
    return json({ ok: true })
  }
  return json({ error: 'unknown_action' }, 400)
})
