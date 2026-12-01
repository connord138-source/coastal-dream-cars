// The dealership's Google account (team@): sending mail through Gmail and writing to its calendar.
// Connected once from /admin/account. The refresh token is kept in public.integrations, which only
// the service role can read. With no connection, mail() and the calendar calls report that and do
// nothing, so the caller can tell staff to reach the customer themselves.

const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID')
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET')
export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'email',
].join(' ')
export const TIMEZONE = 'America/New_York'
const FROM_NAME = 'Coastal Dream Cars'

export const configured = () => !!(CLIENT_ID && CLIENT_SECRET)

export function authUrl(redirect: string, state: string) {
  const q = new URLSearchParams({
    client_id: CLIENT_ID!, redirect_uri: redirect, response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent', state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`
}

async function token(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID!, client_secret: CLIENT_SECRET!, ...params }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error_description || data.error || `Google sign-in failed (${res.status})`)
  return data
}

/** Finish the connection: swap the one-time code for a refresh token and note whose account it is. */
export async function connect(db: any, code: string, redirect: string) {
  const t = await token({ code, redirect_uri: redirect, grant_type: 'authorization_code' })
  if (!t.refresh_token) throw new Error('Google did not return a lasting token. Remove the app from the Google account and connect again.')
  const who = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${t.access_token}` } }).then((r) => r.json()).catch(() => ({}))
  await db.from('integrations').upsert({ name: 'google', data: { refresh_token: t.refresh_token, email: who.email ?? null, connected_at: new Date().toISOString() } })
  return who.email ?? null
}

export async function status(db: any) {
  const { data } = await db.from('integrations').select('data').eq('name', 'google').maybeSingle()
  return { configured: configured(), connected: !!data?.data?.refresh_token, email: data?.data?.email ?? null }
}

async function access(db: any): Promise<{ token: string; email: string } | null> {
  if (!configured()) return null
  const { data } = await db.from('integrations').select('data').eq('name', 'google').maybeSingle()
  const refresh = data?.data?.refresh_token
  if (!refresh) return null
  const t = await token({ refresh_token: refresh, grant_type: 'refresh_token' })
  return { token: t.access_token, email: data.data.email }
}

const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
const lines = (s: string) => s.replace(/(.{76})/g, '$1\r\n')
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Plain, readable mail: paragraphs, an optional table of details and one optional button. */
export function layout(m: { heading: string; paragraphs: string[]; rows?: [string, unknown][]; button?: { label: string; url: string } }) {
  const rows = (m.rows ?? []).filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;color:#667;vertical-align:top;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join('')
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#111;max-width:560px">
<h2 style="font-size:19px;margin:0 0 14px">${esc(m.heading)}</h2>
${m.paragraphs.map((p) => `<p style="margin:0 0 12px">${esc(p)}</p>`).join('\n')}
${rows ? `<table style="border-collapse:collapse;margin:6px 0 16px">${rows}</table>` : ''}
${m.button ? `<p style="margin:18px 0"><a href="${esc(m.button.url)}" style="background:#0068fc;color:#fff;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:bold">${esc(m.button.label)}</a></p>` : ''}
<p style="margin:22px 0 0;color:#667;font-size:13px">Coastal Dream Cars, 5208 Carolina Beach Rd, Suite 101, Wilmington, NC 28412. (910) 225-4032</p>
</div>`
  const text = [m.heading, '', ...m.paragraphs, '', ...(m.rows ?? []).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`), m.button ? `\n${m.button.label}: ${m.button.url}` : '', '', 'Coastal Dream Cars, (910) 225-4032'].join('\n')
  return { html, text }
}

/** Send one message from the connected account. Returns false when nothing is connected or Gmail refuses. */
export async function mail(db: any, to: string, subject: string, body: { html: string; text: string }): Promise<boolean> {
  try {
    const a = await access(db)
    if (!a) return false
    const boundary = `cdc_${crypto.randomUUID().replace(/-/g, '')}`
    const raw = [
      `From: ${FROM_NAME} <${a.email}>`, `To: ${to}`, `Subject: =?utf-8?B?${b64(subject)}?=`, 'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`, '',
      `--${boundary}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines(b64(body.text)), '',
      `--${boundary}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines(b64(body.html)), '',
      `--${boundary}--`,
    ].join('\r\n')
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: b64(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }),
    })
    if (!res.ok) console.error('gmail send failed', res.status, await res.text())
    return res.ok
  } catch (e) {
    console.error('mail failed', (e as Error).message)
    return false
  }
}

const cal = (id?: string) => `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id || 'primary')}/events`

/**
 * An event on the team calendar, or on another calendar the account can write to (`calendarId`).
 * One hour unless `endIso` is given. With `attendee`, Google sends that person the invitation.
 */
export async function addEvent(db: any, e: { summary: string; description: string; startIso: string; endIso?: string; attendee?: string; calendarId?: string; location?: string }) {
  try {
    const a = await access(db)
    if (!a) return null
    const start = new Date(e.startIso)
    const end = e.endIso ? new Date(e.endIso) : new Date(start.getTime() + 3600_000)
    const res = await fetch(`${cal(e.calendarId)}?sendUpdates=all`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${a.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: e.summary, description: e.description, location: e.location ?? 'Coastal Dream Cars, 5208 Carolina Beach Rd, Suite 101, Wilmington, NC 28412',
        start: { dateTime: start.toISOString(), timeZone: TIMEZONE },
        end: { dateTime: end.toISOString(), timeZone: TIMEZONE },
        ...(e.attendee ? { attendees: [{ email: e.attendee }], guestsCanModify: false, guestsCanInviteOthers: false } : {}),
      }),
    })
    if (!res.ok) { console.error('calendar add failed', res.status, await res.text()); return null }
    const ev = await res.json()
    return { id: ev.id as string, link: (ev.htmlLink ?? '') as string }
  } catch (err) {
    console.error('calendar add failed', (err as Error).message)
    return null
  }
}

export async function removeEvent(db: any, id: string, calendarId?: string) {
  try {
    const a = await access(db)
    if (!a || !id) return
    await fetch(`${cal(calendarId)}/${encodeURIComponent(id)}?sendUpdates=all`, { method: 'DELETE', headers: { Authorization: `Bearer ${a.token}` } })
  } catch { /* best effort */ }
}

/**
 * The times already taken on a calendar between two instants, as [{start,end}]. All-day and
 * "free" events are left out. Null when the calendar cannot be read, so the caller can tell
 * "nothing booked" from "could not look".
 */
export async function busyTimes(db: any, q: { calendarId?: string; timeMin: string; timeMax: string }) {
  try {
    const a = await access(db)
    if (!a) return null
    const out: { start: string; end: string }[] = []
    let page = ''
    do {
      const params = new URLSearchParams({ timeMin: q.timeMin, timeMax: q.timeMax, singleEvents: 'true', maxResults: '250', ...(page ? { pageToken: page } : {}) })
      const res = await fetch(`${cal(q.calendarId)}?${params}`, { headers: { Authorization: `Bearer ${a.token}` } })
      if (!res.ok) { console.error('calendar read failed', res.status, await res.text()); return null }
      const data = await res.json()
      for (const ev of data.items ?? []) {
        if (ev.status === 'cancelled' || ev.transparency === 'transparent' || !ev.start?.dateTime || !ev.end?.dateTime) continue
        out.push({ start: ev.start.dateTime, end: ev.end.dateTime })
      }
      page = data.nextPageToken ?? ''
    } while (page)
    return out
  } catch (err) {
    console.error('calendar read failed', (err as Error).message)
    return null
  }
}
