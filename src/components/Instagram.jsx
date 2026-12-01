import { useEffect, useState } from 'react'
import { Arrow, Reveal } from '../lib/motion'
import { SITE } from '../lib/site'
import { instagram, instagramFeed } from '../lib/store'

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

/**
 * The dealership's latest Instagram posts, on the home page. It appears only when Instagram is
 * connected and there are posts to show; otherwise the page simply ends without it.
 */
export function InstagramFeed() {
  const [feed, setFeed] = useState(null)
  useEffect(() => { instagramFeed().then(setFeed).catch(() => {}) }, [])
  if (!feed?.posts?.length) return null
  return (
    <section className="section wrap insta">
      <Reveal className="section-head">
        <div>
          <p className="hud">Instagram</p>
          <h2>@{feed.username}</h2>
        </div>
        <a className="btn sm ghost" href={feed.profile} target="_blank" rel="noreferrer">Follow along <Arrow /></a>
      </Reveal>
      <Reveal as="ul" className="insta-grid" delay={90}>
        {feed.posts.map((p) => (
          <li key={p.id}>
            <a href={p.link} target="_blank" rel="noreferrer" aria-label={p.caption ? `Instagram post: ${p.caption.slice(0, 90)}` : 'Open this post on Instagram'}>
              {/* A post whose picture has gone is dropped from the row, not shown broken. */}
              <img src={p.image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.closest('li')?.remove()} />
              <span className="insta-cap">
                <span className="hud">{p.video ? 'Reel' : 'Post'} · {day(p.at)}</span>
                {p.caption && <span className="insta-text">{p.caption}</span>}
              </span>
            </a>
          </li>
        ))}
      </Reveal>
    </section>
  )
}

/** Account page: whoever runs the Instagram account connects it here themselves. */
export function InstagramCard() {
  const [s, setS] = useState(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [error, setError] = useState(null)
  useEffect(() => { instagram('status').then(setS).catch((e) => setError(e.message)) }, [])
  const run = async (action, payload) => {
    setBusy(true)
    setError(null)
    try {
      setS(await instagram(action, payload))
      setToken('')
      setSure(false)
    } catch (e) {
      setError(e.message)
    }
    setBusy(false)
  }
  const until = s?.expires_at && new Date(s.expires_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  return (
    <section className="panel form" style={{ maxWidth: '36rem', marginTop: '1.5rem' }}>
      <h2>Instagram</h2>
      <p className="small quiet">Shows the dealership's latest posts on the home page. The site only reads posts; it cannot post, message or change anything on the account.</p>
      {!s && !error && <p className="quiet small">Checking.</p>}
      {s?.connected && (
        <>
          <p className="notice" role="status">Connected as @{s.username}. {s.posts} recent {s.posts === 1 ? 'post is' : 'posts are'} showing on the home page.</p>
          {s.renewal_failed
            ? <p className="notice warn">The connection could not be renewed and runs out on {until}. Disconnect and paste a new token before then.</p>
            : <p className="small quiet">The connection renews itself every week. Nothing to do here unless the Instagram password changes.</p>}
          <div><button className="btn sm danger" disabled={busy} onClick={() => (sure ? run('disconnect') : setSure(true))}>{sure ? 'Press again to disconnect' : 'Disconnect'}</button></div>
        </>
      )}
      {s && !s.connected && (
        <>
          <ol className="steps-list">
            <li>The Instagram account must be public and a professional one (Business or Creator). In the Instagram app: Settings, Account type and tools.</li>
            <li>Sign in at <a className="link" href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">developers.facebook.com/apps</a> and choose <b>Create App</b>. If it asks to connect a business, any option works; press Next.</li>
            <li>For the use case choose <b>Other</b>, for the app type choose <b>Business</b>, and name it "Coastal Dream Cars site".</li>
            <li>On the app's page find <b>Instagram</b> and press <b>Set up</b>. That opens <b>API setup with Instagram login</b>.</li>
            <li>Under <b>Generate access tokens</b>, add the account {SITE.instagram.replace('https://www.instagram.com/', '@')}, sign in to Instagram when asked, and press <b>Generate token</b>.</li>
            <li>Copy the token and paste it below. Meta rearranges these screens now and then; the token is the only thing needed from them.</li>
          </ol>
          <label className="field">
            <span>Access token</span>
            <input type="password" autoComplete="off" spellCheck="false" value={token} onChange={(e) => setToken(e.target.value)} />
            <small>Stored on the server and never displayed again.</small>
          </label>
          <div><button className="btn" disabled={busy || !token.trim()} onClick={() => run('connect', { token })}>{busy ? 'Checking with Instagram' : 'Connect Instagram'}</button></div>
        </>
      )}
      {error && <p className="notice err" role="alert">{error}</p>}
    </section>
  )
}
