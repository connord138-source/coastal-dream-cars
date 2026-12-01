// The dealership's Instagram, for the strip of recent posts on the home page. Staff paste an access
// token on the Account page; it is checked against Instagram, then kept in public.integrations,
// which only the service role can read. The token is never sent back to a browser. Instagram
// tokens last 60 days, so a weekly timer renews it, and it only stops working if that fails for
// two months or the account's password or permissions change.
//   POST {action:'feed'}                                              anyone: the recent posts
//   POST {action:'status'} | {action:'connect', token} | {action:'disconnect'}   staff only
//   POST {action:'refresh'}                                           the weekly timer (x-cron-key)
import { admin, cors, isStaff, json, mail } from '../_shared/http.ts'

const API = 'https://graph.instagram.com'
const TEAM = Deno.env.get('DEALER_EMAIL') ?? 'team@coastaldreamcars.com'
const SHOWN = 8
const FRESH_MS = 20 * 60_000          // how long a fetched list of posts is reused
const STALE_MS = 36 * 3600_000        // Instagram's image addresses expire; older lists are dropped
const DAY = 86400_000

const ask = async (path: string, params: Record<string, string>) => {
  const res = await fetch(`${API}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(8000) })
  const body = await res.json().catch(() => null)
  return res.ok && body && !body.error ? body : null
}

// The account's recent posts, in the shape the page uses. A video is shown by its cover image.
async function posts(token: string) {
  const media = await ask('me/media', { fields: 'id,media_type,media_url,thumbnail_url,permalink,caption,timestamp', limit: '12', access_token: token })
  if (!media) return null
  return (media.data ?? []).map((p: any) => ({
    id: String(p.id), image: p.media_type === 'VIDEO' ? (p.thumbnail_url || null) : p.media_url, link: p.permalink,
    caption: String(p.caption ?? '').slice(0, 300), video: p.media_type === 'VIDEO', at: p.timestamp,
  })).filter((p: any) => p.image && p.link).slice(0, SHOWN)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Headers': `${cors['Access-Control-Allow-Headers']}, x-cron-key` } })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
  const b = await req.json().catch(() => ({}))
  const db = admin()
  const load = async () => (await db.from('integrations').select('data').eq('name', 'instagram').maybeSingle()).data?.data ?? null
  const save = (data: Record<string, unknown>) => db.from('integrations').upsert({ name: 'instagram', data })

  if (b.action === 'feed') {
    const s = await load()
    if (!s?.token) return json({ posts: [] })
    const age = s.feed_at ? Date.now() - new Date(s.feed_at).getTime() : Infinity
    let list = s.feed ?? []
    if (age > FRESH_MS) {
      const fresh = await posts(s.token)
      if (fresh) { list = fresh; await save({ ...s, feed: fresh, feed_at: new Date().toISOString() }) }
      else if (age > STALE_MS) list = []
    }
    return new Response(JSON.stringify({ username: s.username, profile: `https://www.instagram.com/${s.username}`, posts: list }), { headers: { ...cors, 'Content-Type': 'application/json' } })
  }

  if (b.action === 'refresh') {
    const { data: cron } = await db.from('integrations').select('data').eq('name', 'cron').maybeSingle()
    if (!cron?.data?.key || req.headers.get('x-cron-key') !== cron.data.key) return json({ error: 'forbidden' }, 403)
    const s = await load()
    if (!s?.token) return json({ refreshed: false, reason: 'not_connected' })
    // Instagram only renews a token that is at least a day old.
    if (Date.now() - new Date(s.token_at ?? s.connected_at).getTime() < DAY) return json({ refreshed: false, reason: 'too_new' })
    const out = await ask('refresh_access_token', { grant_type: 'ig_refresh_token', access_token: s.token })
    if (!out?.access_token) {
      await save({ ...s, refresh_failed_at: new Date().toISOString() })
      // Tell the team while there is still time to reconnect, once the end is inside three weeks.
      if (new Date(s.expires_at).getTime() - Date.now() < 21 * DAY) {
        await mail(TEAM, 'Instagram needs reconnecting on the website', {
          heading: 'Instagram needs reconnecting',
          paragraphs: [`The website could not renew its Instagram connection, which runs out on ${new Date(s.expires_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}. After that the posts on the home page disappear until it is connected again.`, 'Open Account in the admin, disconnect Instagram and paste a new token.'],
        })
      }
      return json({ refreshed: false, reason: 'refused' })
    }
    const now = new Date()
    await save({ ...s, token: out.access_token, token_at: now.toISOString(), expires_at: new Date(now.getTime() + Number(out.expires_in ?? 60 * 86400) * 1000).toISOString(), refresh_failed_at: null })
    return json({ refreshed: true })
  }

  if (!(await isStaff(req))) return json({ error: 'staff_only' }, 403)
  const status = async () => {
    const s = await load()
    return s?.token
      ? { connected: true, username: s.username, connected_at: s.connected_at, expires_at: s.expires_at, posts: (s.feed ?? []).length, renewal_failed: !!s.refresh_failed_at }
      : { connected: false }
  }

  if (b.action === 'status') return json(await status())

  if (b.action === 'connect') {
    const token = String(b.token ?? '').trim()
    if (token.length < 40 || token.length > 1000 || /\s/.test(token)) return json({ error: 'That does not look like an Instagram access token. Copy the whole token and paste it again.' }, 400)
    const me = await ask('me', { fields: 'user_id,username', access_token: token })
    const who = me?.data?.[0] ?? me
    if (!who?.username) return json({ error: 'Instagram did not accept that token. Generate a new one and paste it again.' }, 400)
    const feed = await posts(token)
    if (!feed) return json({ error: 'The token works but cannot read posts. Generate it from "API setup with Instagram login" so it carries the basic permission.' }, 400)
    const now = new Date()
    // A token made in the Meta dashboard lasts 60 days; the weekly timer replaces this date with the exact one.
    await save({ token, token_at: now.toISOString(), user_id: String(who.user_id ?? who.id ?? ''), username: who.username, connected_at: now.toISOString(), expires_at: new Date(now.getTime() + 60 * DAY).toISOString(), feed, feed_at: now.toISOString() })
    return json(await status())
  }

  if (b.action === 'disconnect') {
    await db.from('integrations').delete().eq('name', 'instagram')
    return json(await status())
  }
  return json({ error: 'unknown_action' }, 400)
})
