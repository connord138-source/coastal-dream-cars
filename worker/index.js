// Link previews for cars. The site is a single page app, so every address serves the same HTML
// and a link pasted into iMessage, Facebook or Slack would show no car. This runs in front of the
// static files for /inventory/<car> only: when the visitor is a link-preview or search crawler it
// looks the car up and writes its name, price and photo into the page's head. People get the
// page untouched, with no lookup and no delay.
const SUPABASE = 'https://hfcxjunrvhkcdspfmnpp.supabase.co'
const KEY = 'sb_publishable_DbvFitJmxse9Uz80uVKSkg_yIzM6Quy' // the public browser key, already in every page
const CRAWLER = /facebookexternalhit|facebot|twitterbot|slackbot|linkedinbot|whatsapp|telegrambot|discordbot|pinterest|skypeuripreview|redditbot|applebot|googlebot|bingbot|duckduckbot|embedly|vkshare|iframely/i
const CAR_PAGE = /^\/inventory\/([^/]+)\/?$/
const SAFE_REF = /^[A-Za-z0-9._-]{1,120}$/
const KEEP = 300 // seconds a looked-up car is reused, where the address has a cache (not on workers.dev)

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const dollars = (n) => '$' + Number(n).toLocaleString('en-US')

// Returns { car } or { why } when there is nothing to show. The lookup is tried twice: now and
// then the first call from a cold start is slow, and a crawler only asks once.
async function find(ref, ctx) {
  if (!SAFE_REF.test(ref)) return { why: 'bad-ref' }
  const kept = new Request('https://link-preview.invalid/car/' + ref)
  const hit = await caches.default.match(kept).catch(() => null)
  if (hit) return { car: await hit.json() }
  const q = 'or=(slug.eq.' + ref + ',id.eq.' + ref + ',legacy_id.eq.' + ref + ')&status=neq.draft&select=slug,year,make,model,trim,price,mileage,exterior,description,photos,status&limit=1'
  let why = 'lookup-failed'
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(SUPABASE + '/rest/v1/vehicles?' + q, { headers: { apikey: KEY }, signal: AbortSignal.timeout(3000) })
      if (!res.ok) { why = 'lookup-' + res.status; continue }
      const car = (await res.json())[0] ?? null
      if (!car) return { why: 'not-listed' }
      ctx.waitUntil(caches.default.put(kept, new Response(JSON.stringify(car), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + KEEP } })).catch(() => {}))
      return { car }
    } catch (e) {
      why = 'lookup-' + (e?.name ?? 'error')
    }
  }
  return { why }
}

// A crawler's answer says what happened in a header, so a missing preview can be traced.
const marked = (response, note) => {
  const out = new Response(response.body, response)
  out.headers.set('x-link-preview', note)
  return out
}

export default {
  async fetch(request, env, ctx) {
    const page = await env.ASSETS.fetch(request)
    const url = new URL(request.url)
    const ref = (url.pathname.match(CAR_PAGE) ?? [])[1]
    const html = (page.headers.get('content-type') ?? '').includes('text/html')
    if (!ref || request.method !== 'GET' || !html || !CRAWLER.test(request.headers.get('user-agent') ?? '')) return page
    let found
    try { found = await find(decodeURIComponent(ref), ctx) } catch (e) { found = { why: 'error-' + (e?.name ?? 'unknown') } }
    const v = found.car
    if (!v) return marked(page, found.why) // the plain page is a fine fallback

    const name = [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ')
    const price = v.status === 'sold' ? 'Sold' : v.price ? dollars(v.price) : ''
    const title = [name, price].filter(Boolean).join(', ')
    const facts = [v.mileage && Number(v.mileage).toLocaleString('en-US') + ' miles', v.exterior].filter(Boolean).join(', ')
    const fallback = name + ' at Coastal Dream Cars, Wilmington, North Carolina.' + (facts ? ' ' + facts + '.' : '')
    const about = (v.description || fallback).replace(/\s+/g, ' ').slice(0, 200)
    const first = (v.photos ?? [])[0]
    const image = typeof first === 'string' ? first : first?.url // the standard copy: big enough for a card, quick to load
    const here = url.origin + '/inventory/' + v.slug
    const meta = (attr, key, value) => '<meta ' + attr + '="' + key + '" content="' + esc(value) + '" />'
    const tags = [
      '<link rel="canonical" href="' + esc(here) + '" />',
      meta('property', 'og:type', 'website'), meta('property', 'og:site_name', 'Coastal Dream Cars'), meta('property', 'og:url', here),
      meta('property', 'og:title', title), meta('property', 'og:description', about), meta('name', 'twitter:title', title), meta('name', 'twitter:description', about),
      ...(image
        ? [meta('property', 'og:image', image), meta('property', 'og:image:alt', name), meta('name', 'twitter:card', 'summary_large_image'), meta('name', 'twitter:image', image)]
        : [meta('name', 'twitter:card', 'summary')]),
    ].join('\n    ')
    return marked(new HTMLRewriter()
      .on('title', { element(el) { el.setInnerContent(title + ' | Coastal Dream Cars') } })
      .on('meta[name="description"]', { element(el) { el.setAttribute('content', about) } })
      .on('head', { element(el) { el.append('\n    ' + tags + '\n  ', { html: true }) } })
      .transform(page), 'car')
  },
}
