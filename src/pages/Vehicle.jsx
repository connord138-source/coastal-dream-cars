import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import Photo from '../components/Photo'
import Rail from '../components/Rail'
import Tile from '../components/Tile'
import Walkthrough from '../components/Walk3D'
import { Arrow, glideTo, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { miles, money, sendInquiry, testMode, title } from '../lib/store'
import { useVehicle, useVehicles } from '../lib/useVehicles'
import { VisitForm } from './Appointments'
import { ReserveForm } from './Deposits'

function Gallery({ photos, alt }) {
  const track = useRef(null)
  const thumbs = useRef(null)
  const [i, setI] = useState(0)
  const go = (n) => {
    const el = track.current
    const next = Math.max(0, Math.min(photos.length - 1, n))
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }
  const onScroll = () => {
    const el = track.current
    setI(Math.round(el.scrollLeft / el.clientWidth))
  }
  // Keep the current thumbnail in view without moving the page.
  useEffect(() => {
    const strip = thumbs.current
    const t = strip?.children[i]
    if (t) strip.scrollTo({ left: t.offsetLeft - strip.clientWidth / 2 + t.clientWidth / 2, behavior: 'smooth' })
  }, [i])

  if (!photos.length) return <div className="gallery"><div className="photo-missing"><span>Photos coming soon</span></div></div>
  return (
    <div className="gallery" onKeyDown={(e) => { if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1) }}>
      <div className="gallery-track" ref={track} onScroll={onScroll} tabIndex={0} aria-label="Photos">
        {photos.map((p, n) => (
          <figure key={n}>
            {/* A soft copy of the photo fills the frame behind it, so tall and wide shots both sit well. */}
            <Photo photo={p} size="thumb" alt="" className="backdrop" loading={n < 2 ? 'eager' : 'lazy'} />
            <Photo photo={p} alt={`${alt}, photo ${n + 1}`} loading={n < 2 ? 'eager' : 'lazy'} />
          </figure>
        ))}
      </div>
      <div className="gallery-nav">
        <span>{String(i + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</span>
        <button className="round" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Previous photo"><Arrow dir="left" /></button>
        <button className="round" onClick={() => go(i + 1)} disabled={i === photos.length - 1} aria-label="Next photo"><Arrow /></button>
      </div>
      <div className="thumbs" ref={thumbs}>
        {photos.map((p, n) => (
          <button key={n} className={n === i ? 'on' : ''} onClick={() => go(n)} aria-label={`Photo ${n + 1}`} aria-current={n === i}>
            <Photo photo={p} size="thumb" alt="" />
          </button>
        ))}
      </div>
    </div>
  )
}

function Inquiry({ v }) {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    setError(null)
    try {
      await sendInquiry({ ...f, vehicle_id: v.id, vehicle: title(v) })
      setSent(true)
    } catch {
      setError(`Your message was not sent. Call ${SITE.phone} or try again.`)
    }
    setBusy(false)
  }
  if (sent) return <p className="notice">Message sent. Someone from the showroom will reply during business hours.</p>
  return (
    <form className="form" onSubmit={submit}>
      <div className="form-row">
        <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
        <label className="field"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" /></label>
      </div>
      <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
      <label className="field">
        <span>Message</span>
        <textarea name="message" defaultValue={`Is the ${title(v)} still available?`} />
      </label>
      {error && <p className="notice err">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? 'Sending' : <>Send message <Arrow /></>}</button>
    </form>
  )
}

/** Monthly payment on a simple loan. An estimate for the shopper, not a quote. */
function Payment({ price, name }) {
  const [down, setDown] = useState(Math.round(price * 0.1))
  const [rate, setRate] = useState(6.9)
  const [term, setTerm] = useState(60)
  const principal = Math.max(price - (Number(down) || 0), 0)
  const r = (Number(rate) || 0) / 1200
  const monthly = r ? (principal * r * (1 + r) ** term) / ((1 + r) ** term - 1) : principal / term
  return (
    <Reveal as="section" className="payment">
      <h2>Estimate a payment</h2>
      <div className="payment-grid">
        <label className="field"><span>Down payment</span><input inputMode="numeric" value={down} onChange={(e) => setDown(e.target.value.replace(/[^0-9]/g, ''))} /></label>
        <label className="field"><span>Rate, percent</span><input inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ''))} /></label>
        <label className="field">
          <span>Term</span>
          <select value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {[24, 36, 48, 60, 72, 84].map((m) => <option key={m} value={m}>{m} months</option>)}
          </select>
        </label>
        <p className="payment-out" aria-live="polite"><span className="hud">Estimated monthly</span><strong>{money(Math.round(monthly))}</strong></p>
      </div>
      <p className="small quiet">An estimate on the listed price, before tax, tag and fees. The rate is yours to change; real terms depend on credit approval.</p>
      <div><TLink className="link" to={`/credit-application?vehicle=${encodeURIComponent(name)}`}>Apply for financing <Arrow /></TLink></div>
    </Reveal>
  )
}

function Share({ v }) {
  const [state, setState] = useState(null)
  const share = async () => {
    const url = window.location.href
    if (navigator.share) {
      try { return await navigator.share({ title: title(v), url }) } catch { return }
    }
    try { await navigator.clipboard.writeText(url); setState('Link copied') } catch { setState('Copy the address from the bar above') }
  }
  return <button className="link share" onClick={share}>{state ?? 'Share this car'}</button>
}

export default function Vehicle() {
  const { slug } = useParams()
  const nav = useNavigate()
  const { vehicle: v, loading } = useVehicle(slug)
  const { vehicles } = useVehicles()
  const has3d = !!v?.scan?.splat
  const [tab, setTab] = useState(null)
  const view = tab ?? (has3d ? 'walk' : 'photos')
  const ask = useRef(null)
  const head = useRef(null)
  const [pinned, setPinned] = useState(false)
  const [side, setSide] = useState('ask') // ask | visit | reserve

  useEffect(() => { setTab(null) }, [slug])
  useEffect(() => { if (v) document.title = `${title(v)} | Coastal Dream Cars` }, [v])
  // An old-site link (/inventory/<old id>) settles on the car's real address.
  useEffect(() => { if (v && v.slug !== slug) nav(`/inventory/${v.slug}`, { replace: true }) }, [v, slug, nav])
  // The price bar appears once the heading has scrolled away.
  useEffect(() => {
    const el = head.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setPinned(!e.isIntersecting && e.boundingClientRect.top < 0))
    io.observe(el)
    return () => io.disconnect()
  }, [v])

  if (loading) return (<><Header /><main className="page wrap"><p className="quiet">Loading.</p></main></>)
  if (!v) {
    return (
      <>
        <Header />
        <main className="page wrap gone">
          <h1>That car is no longer listed.</h1>
          <p>It may have sold. The rest of the lot is on the inventory page.</p>
          <div><TLink className="btn" to="/inventory">Browse inventory <Arrow /></TLink></div>
        </main>
        <Footer />
      </>
    )
  }

  const facts = [['Mileage', miles(v.mileage)], ['Engine', v.engine], ['Transmission', v.transmission], ['Drivetrain', v.drivetrain]].filter(([, val]) => val)
  const specs = [
    ['Exterior', v.exterior], ['Interior', v.interior], ['Fuel', v.fuel], ['Body', v.body],
    ['Doors', v.doors], ['Fuel economy', v.mpg_city && v.mpg_highway ? `${v.mpg_city} city, ${v.mpg_highway} highway` : null],
    ['VIN', v.vin], ['Stock number', v.stock],
  ].filter(([, val]) => val)
  const others = vehicles.filter((o) => o.id !== v.id && o.status !== 'sold')
  const canReserve = v.status === 'available' && (SITE.depositsLive || testMode.on())
  const state = v.status === 'sold' ? 'Sold' : v.status === 'pending' ? 'Sale pending' : null

  return (
    <>
      <Header />
      <main className="page vdp">
        <div className="wrap">
          <TLink className="back" to="/inventory"><Arrow dir="left" /> Inventory</TLink>
        </div>

        <section className="stage wrap" aria-label={`${title(v)} viewer`}>
          <div className="stage-frame" style={{ viewTransitionName: `car-${v.slug}` }}>
            {view === 'walk' && has3d ? <Walkthrough scan={v.scan} /> : <Gallery photos={v.photos ?? []} alt={title(v)} />}
            {has3d && (
              <div className="stage-tabs" role="tablist">
                <button role="tab" aria-selected={view === 'walk'} onClick={() => setTab('walk')}>3D walkthrough</button>
                <button role="tab" aria-selected={view === 'photos'} onClick={() => setTab('photos')}>Photos</button>
              </div>
            )}
          </div>
          {has3d && v.scan.note && <p className="stage-note">{v.scan.note}</p>}
        </section>

        <div className="wrap">
          <div className="vdp-head" ref={head}>
            <div>
              <p className="vdp-make">{v.year} {v.make}{state && <span className="state">{state}</span>}</p>
              <h1>{[v.model, v.trim].filter(Boolean).join(' ')}</h1>
            </div>
            <div className="vdp-price">
              {v.was_price > v.price && <s>{money(v.was_price)}</s>}
              <strong>{money(v.price)}</strong>
              <span className="quiet small">plus ${SITE.docFee} doc fee, tax, tag and title</span>
            </div>
          </div>

          {facts.length > 0 && (
            <Reveal as="dl" className="facts">
              {facts.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
            </Reveal>
          )}

          <div className="vdp-body">
            <div>
              {v.description && <Reveal as="p" className="vdp-lede">{v.description}</Reveal>}
              <Reveal as="section">
                <h2>Details</h2>
                <dl className="sticker">
                  {specs.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
                </dl>
                <p className="vdp-links">
                  {v.carfax_url && <a className="btn ghost sm" href={v.carfax_url} target="_blank" rel="noreferrer">View the CARFAX report <Arrow /></a>}
                  <Share v={v} />
                </p>
              </Reveal>
              {v.features?.length > 0 && (
                <Reveal as="section">
                  <h2>Equipment and history</h2>
                  <ul className="features">{v.features.map((f) => <li key={f}>{f}</li>)}</ul>
                </Reveal>
              )}
              {v.price > 0 && v.status !== 'sold' && <Payment price={v.price} name={title(v)} key={v.id} />}
            </div>
            <aside ref={ask}>
              <div className="panel sticky">
                <div className="seg" role="tablist">
                  <button role="tab" aria-selected={side === 'ask'} onClick={() => setSide('ask')}>Ask</button>
                  <button role="tab" aria-selected={side === 'visit'} onClick={() => setSide('visit')}>Visit</button>
                  {canReserve && <button role="tab" aria-selected={side === 'reserve'} onClick={() => setSide('reserve')}>Reserve</button>}
                </div>
                {side === 'reserve' && canReserve && <ReserveForm v={v} key={v.id} />}
                {side === 'visit' && (
                  <>
                    <p className="small quiet">Pick a time to see the {v.make} {v.model} at the showroom.</p>
                    <VisitForm v={v} key={v.id} />
                  </>
                )}
                {(side === 'ask' || (side === 'reserve' && !canReserve)) && (
                  <>
                    <p className="small quiet">
                      Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a> or send a note. We can ship anywhere in the country.
                    </p>
                    <Inquiry v={v} key={v.id} />
                  </>
                )}
              </div>
            </aside>
          </div>
        </div>

        {others.length > 0 && (
          <section className="section lot-section">
            <Reveal className="section-head wrap">
              <h2>Also on the lot</h2>
              <TLink className="more" to="/inventory">All cars <Arrow /></TLink>
            </Reveal>
            <Rail label="Other cars on the lot">
              {others.map((o) => <Tile key={o.id} v={o} />)}
            </Rail>
          </section>
        )}
      </main>

      <div className={`buybar ${pinned ? 'on' : ''}`} inert={!pinned}>
        <div>
          <b>{title(v)}</b>
          <span>{money(v.price)}</span>
        </div>
        <a className="btn ghost sm" href={`tel:${SITE.tel}`}>Call</a>
        <button className="btn sm" onClick={() => { if (canReserve) setSide('reserve'); glideTo(ask.current) }}>{canReserve ? 'Reserve or ask' : 'Ask about this car'}</button>
      </div>
      <Footer />
    </>
  )
}
