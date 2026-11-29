import { useEffect, useMemo, useRef, useState } from 'react'
import HeroStage, { canStage } from './HeroStage'
import Photo from './Photo'
import Walkthrough from './Walk3D'
import { Arrow, Reveal, TLink } from '../lib/motion'
import { miles, money, title } from '../lib/store'

const PER_CAR = 4 // photos of each car the stage can show
const two = (n) => String(n).padStart(2, '0')
const urlOf = (p) => (typeof p === 'string' ? p : p?.url)

/**
 * The lot as a showroom: one stage, and every car listed beside it. Pointing at a car in the
 * list puts it on the stage. The stage shows photos, and for a car that has been scanned it
 * can switch to the live 3D walkthrough in the same frame.
 */
export default function Showroom({ vehicles }) {
  // Scanned cars lead the list. Cars without a usable photo are left to the inventory page.
  const cars = useMemo(
    () => vehicles
      .filter((v) => { const u = urlOf(v.photos?.[0]); return u && !u.startsWith('local:') })
      .sort((a, b) => !!b.scan?.splat - !!a.scan?.splat),
    [vehicles],
  )
  // Every stage photo in one flat list, so the WebGL stage can wipe between any two of them.
  const { flat, start } = useMemo(() => {
    const flat = []
    const start = cars.map((v) => {
      const at = flat.length
      v.photos.slice(0, PER_CAR).forEach((p) => { const u = urlOf(p); if (u && !u.startsWith('local:')) flat.push(u) })
      return at
    })
    return { flat, start }
  }, [cars])

  const [at, setAt] = useState(0)       // which car
  const [shot, setShot] = useState(0)   // which of its photos
  const [walk, setWalk] = useState(false)
  const [gl, setGl] = useState(canStage)
  const intent = useRef(0)
  const list = useRef(null)

  const pick = (i) => { setAt(i); setShot(0); setWalk(false) }
  // Hovering waits a beat, so sweeping the cursor down the list does not flick through every car.
  const hover = (i) => { clearTimeout(intent.current); intent.current = setTimeout(() => pick(i), 90) }
  useEffect(() => () => clearTimeout(intent.current), [])
  // On a phone the list is a strip; keep the chosen car in view within it.
  useEffect(() => {
    const el = list.current?.children[at]
    const box = list.current
    if (el && box && box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - 16, behavior: 'smooth' })
  }, [at])

  if (!cars.length) return null
  const v = cars[Math.min(at, cars.length - 1)]
  const count = Math.min(PER_CAR, v.photos.length)
  const has3d = !!v.scan?.splat
  const facts = [miles(v.mileage), v.engine, v.transmission, v.exterior].filter(Boolean)

  return (
    <section className="section wrap showroom" id="lot" aria-labelledby="lot-title">
      <Reveal className="section-head">
        <h2 id="lot-title">On the lot</h2>
        <TLink className="more" to="/inventory">All {vehicles.length} cars <Arrow /></TLink>
      </Reveal>

      <Reveal className="showroom-grid" delay={80}>
        <div className="showroom-main">
          <div className="showroom-stage" style={{ viewTransitionName: `car-${v.slug}` }}>
            {walk && has3d ? (
              <Walkthrough scan={v.scan} />
            ) : gl && flat.length ? (
              <HeroStage photos={flat} at={start[at] + shot} label={`${title(v)}, ${v.exterior}`} onFail={() => setGl(false)} />
            ) : (
              <Photo key={`${v.id}-${shot}`} photo={v.photos[shot]} alt={`${title(v)}, ${v.exterior}`} />
            )}

            {!walk && <div className="showroom-shade" />}
            <p className="hud showroom-count" aria-hidden="true"><b>{two(at + 1)}</b> / {two(cars.length)}</p>
            {has3d && (
              <div className="stage-tabs" role="tablist" aria-label="View">
                <button role="tab" aria-selected={!walk} onClick={() => setWalk(false)}>Photos</button>
                <button role="tab" aria-selected={walk} onClick={() => setWalk(true)}>Walk around in 3D</button>
              </div>
            )}
            {!walk && (
              <div className="showroom-name" key={v.id}>
                <div>
                  <p className="hud">{v.year} {v.make}</p>
                  <h3>{[v.model, v.trim].filter(Boolean).join(' ')}</h3>
                </div>
                <TLink className="btn light" to={`/inventory/${v.slug}`}>{money(v.price)} <Arrow /></TLink>
              </div>
            )}
          </div>

          <div className="showroom-foot">
            <p className="hud" key={v.id}>{facts.join('  ·  ')}</p>
            {walk ? (
              <TLink className="more" to={`/inventory/${v.slug}`}>{title(v)}, {money(v.price)} <Arrow /></TLink>
            ) : count > 1 && (
              <div className="showroom-shots" role="group" aria-label={`Photos of the ${title(v)}`}>
                {v.photos.slice(0, count).map((p, i) => (
                  <button key={i} className={i === shot ? 'on' : ''} aria-label={`Photo ${i + 1}`} aria-current={i === shot} onClick={() => setShot(i)}>
                    <Photo photo={p} size="thumb" alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <ol className="roster" ref={list} aria-label="Cars on the lot">
          {cars.map((c, i) => (
            <li key={c.id}>
              <button
                className={i === at ? 'on' : ''} aria-current={i === at}
                onPointerEnter={(e) => e.pointerType === 'mouse' && hover(i)}
                onPointerLeave={() => clearTimeout(intent.current)}
                onFocus={() => pick(i)} onClick={() => pick(i)}
              >
                <span className="hud">{two(i + 1)}</span>
                <span className="roster-name">{c.year} {c.make} <b>{[c.model, c.trim].filter(Boolean).join(' ')}</b></span>
                {c.scan?.splat && <span className="hud roster-3d">3D</span>}
                <span className="roster-price">{money(c.price)}</span>
              </button>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  )
}
