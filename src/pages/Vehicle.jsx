import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import Photo from '../components/Photo'
import Walkthrough from '../components/Walk3D'
import { SITE } from '../lib/site'
import { miles, money, sendInquiry, title } from '../lib/store'
import { useVehicle } from '../lib/useVehicles'

function Gallery({ photos, alt }) {
  const track = useRef(null)
  const [i, setI] = useState(0)
  const go = (n) => {
    const next = Math.max(0, Math.min(photos.length - 1, n))
    track.current.children[next]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }
  const onScroll = () => {
    const el = track.current
    setI(Math.round(el.scrollLeft / el.clientWidth))
  }
  return (
    <div
      className="gallery"
      onKeyDown={(e) => { if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1) }}
    >
      <div className="gallery-track" ref={track} onScroll={onScroll} tabIndex={0} aria-label="Photos">
        {photos.map((p, n) => (
          <figure key={n}><Photo photo={p} alt={`${alt}, photo ${n + 1}`} loading={n < 2 ? 'eager' : 'lazy'} /></figure>
        ))}
      </div>
      <div className="gallery-nav">
        <span>{i + 1} of {photos.length}</span>
        <button className="walk-full" style={{ position: 'static' }} onClick={() => go(i - 1)} disabled={i === 0}>Previous</button>
        <button className="walk-full" style={{ position: 'static' }} onClick={() => go(i + 1)} disabled={i === photos.length - 1}>Next</button>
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
      <button className="btn" disabled={busy}>{busy ? 'Sending' : 'Send message'}</button>
    </form>
  )
}

export default function Vehicle() {
  const { slug } = useParams()
  const { vehicle: v, loading } = useVehicle(slug)
  const has3d = !!v?.scan?.splat
  const [tab, setTab] = useState('walk')
  useEffect(() => { setTab(has3d ? 'walk' : 'photos') }, [has3d, slug])

  if (loading) return (<><Header /><main className="wrap section"><p className="quiet">Loading.</p></main></>)
  if (!v) {
    return (
      <>
        <Header />
        <main className="wrap section" style={{ display: 'grid', gap: '1.25rem' }}>
          <h1 style={{ fontSize: 'clamp(2rem, 4vw, 3rem)' }}>That car is no longer listed.</h1>
          <p>It may have sold. The rest of the lot is on the inventory page.</p>
          <div><Link className="btn" to="/inventory">Browse inventory</Link></div>
        </main>
        <Footer />
      </>
    )
  }

  const specs = [
    ['Mileage', miles(v.mileage)], ['Exterior', v.exterior], ['Interior', v.interior], ['Engine', v.engine],
    ['Transmission', v.transmission], ['Drivetrain', v.drivetrain], ['Fuel', v.fuel], ['Body', v.body],
    ['VIN', v.vin], ['Stock number', v.stock],
  ].filter(([, val]) => val)

  return (
    <>
      <Header />
      <section className="stage" aria-label={`${title(v)} viewer`}>
        <div className="stage-frame">
          {tab === 'walk' && has3d ? <Walkthrough scan={v.scan} /> : <Gallery photos={v.photos ?? []} alt={title(v)} />}
        </div>
        <div className="stage-tabs" role="tablist">
          {has3d && <button role="tab" aria-selected={tab === 'walk'} onClick={() => setTab('walk')}>3D walkthrough</button>}
          <button role="tab" aria-selected={tab === 'photos'} onClick={() => setTab('photos')}>Photos ({v.photos?.length ?? 0})</button>
          {has3d && v.scan.note && <span className="stage-note">{v.scan.note}</span>}
        </div>
      </section>

      <main className="wrap">
        <div className="vdp-head">
          <div>
            <p className="quiet">{[v.status === 'sold' ? 'Sold' : v.status === 'pending' ? 'Sale pending' : null, v.exterior && `${v.exterior} over ${v.interior}`].filter(Boolean).join(', ')}</p>
            <h1>{title(v)}</h1>
          </div>
          <div className="vdp-price">
            {v.was_price > v.price && <s className="quiet">{money(v.was_price)}</s>}
            <strong>{money(v.price)}</strong>
            <span className="quiet small">plus ${SITE.docFee} doc fee, tax, tag and title</span>
          </div>
        </div>

        <div className="vdp-body">
          <div>
            {v.description && (
              <section>
                <p style={{ fontSize: '1.1875rem' }}>{v.description}</p>
              </section>
            )}
            <section>
              <h2>Specifications</h2>
              <dl className="sticker">
                {specs.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
              </dl>
            </section>
            {v.features?.length > 0 && (
              <section>
                <h2>Equipment and history</h2>
                <ul className="features">{v.features.map((f) => <li key={f}>{f}</li>)}</ul>
              </section>
            )}
          </div>
          <aside>
            <div className="panel sticky" style={{ display: 'grid', gap: '1.25rem' }}>
              <h2 style={{ margin: 0 }}>Ask about this car</h2>
              <p className="small quiet">
                Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a> or send a note. We can ship anywhere in the country.
              </p>
              <Inquiry v={v} />
            </div>
          </aside>
        </div>
      </main>
      <Footer />
    </>
  )
}
