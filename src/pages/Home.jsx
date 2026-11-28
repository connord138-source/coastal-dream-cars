import { useEffect, useMemo, useRef, useState } from 'react'
import { Footer, Header, Visit } from '../components/Chrome'
import HeroStage, { canStage } from '../components/HeroStage'
import Photo from '../components/Photo'
import Rail from '../components/Rail'
import SideNav from '../components/SideNav'
import Switcher from '../components/Switcher'
import Tile, { TileGhost } from '../components/Tile'
import Walkthrough from '../components/Walk3D'
import { Arrow, reducedMotion, Reveal, TLink, useScrollVar } from '../lib/motion'
import { miles, money, title } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

const HOLD = 7000 // ms each car stays on the hero

function Hero({ cars, any3d }) {
  const scanned = cars.find((v) => v.scan?.splat)
  const [at, setAt] = useState(0)
  const [gl, setGl] = useState(canStage)
  const [away, setAway] = useState(false)
  const n = cars.length
  const car = scanned ?? cars[at % Math.max(n, 1)]
  const photos = useMemo(() => cars.map((v) => v.photos?.[0]?.url ?? v.photos?.[0]).filter((u) => typeof u === 'string' && !u.startsWith('local:')), [cars])
  const stage = gl && !scanned && photos.length === n && n > 0

  // The slideshow rests while the tab is in the background.
  useEffect(() => {
    const on = () => setAway(document.hidden)
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  useEffect(() => {
    if (scanned || n < 2 || away || reducedMotion()) return
    const t = setTimeout(() => setAt((i) => (i + 1) % n), HOLD)
    return () => clearTimeout(t)
  }, [at, n, away, scanned])

  return (
    <section className="hero">
      <div className="hero-media">
        {scanned ? (
          <Walkthrough scan={scanned.scan} />
        ) : stage ? (
          <HeroStage photos={photos} at={at % n} label={car ? title(car) : ''} onFail={() => setGl(false)} />
        ) : (
          cars.map((v, i) => (
            <div key={v.id} className={`hero-slide ${i === at ? 'on' : ''}`}>
              <Photo photo={v.photos?.[0]} alt={i === at ? title(v) : ''} loading={i === 0 ? 'eager' : 'lazy'} />
            </div>
          ))
        )}
      </div>
      <div className="hero-shade" />
      <div className="hero-copy">
        <h1 aria-label="Drive what defines you.">
          <span><i>Drive what</i></span>
          <span><i>defines you.</i></span>
        </h1>
        <div className="hero-row">
          <div className="hero-pitch">
            <p>
              Rare, luxury and high-performance cars in Wilmington, North Carolina.
              {any3d ? ' Walk around our scanned cars in 3D before you make the trip.' : ' We buy any car and source any car.'}
            </p>
            <div className="btn-row">
              <TLink className="btn light" to="/inventory">Browse inventory <Arrow /></TLink>
              <TLink className="btn glass" to="/sell">Sell your car</TLink>
            </div>
          </div>
          {car && (
            <div className="hero-now">
              <TLink className="hero-car" to={`/inventory/${car.slug}`} key={car.id}>
                <span className="small">{car.scan?.sample ? 'Sample 3D model shown for' : car.scan?.splat ? 'You are looking at' : 'On the lot now'}</span>
                <b>{title(car)}</b>
                <span className="hero-price">{money(car.price)} <Arrow /></span>
              </TLink>
              {!scanned && n > 1 && (
                <div className="hero-ticks" role="group" aria-label="Featured cars">
                  {cars.map((v, i) => (
                    <button key={v.id} className={i === at ? 'on' : i < at ? 'done' : ''} aria-label={`Show ${title(v)}`} aria-current={i === at} onClick={() => setAt(i)}>
                      <i style={{ animationDuration: `${HOLD}ms`, animationPlayState: away ? 'paused' : 'running' }} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/** The makes on the lot, in the sign's lettering. It slides sideways as the page scrolls. */
function Makes({ vehicles }) {
  const ref = useRef(null)
  useScrollVar(ref)
  const makes = [...new Set(vehicles.map((v) => v.make))]
  if (makes.length < 3) return null
  const run = makes.map((m) => <span key={m}>{m}</span>)
  return (
    <div className="makes" ref={ref} aria-hidden="true">
      <div className="makes-run">{run}{run}</div>
    </div>
  )
}

/** One car given the whole screen. The frame opens out to full width as it scrolls into place. */
function Spotlight({ v }) {
  const ref = useRef(null)
  useScrollVar(ref)
  const facts = [miles(v.mileage), v.engine, v.exterior].filter(Boolean)
  return (
    <section className="spot" id="featured" ref={ref}>
      <TLink className="spot-frame" to={`/inventory/${v.slug}`}>
        <Photo photo={v.photos?.[1] ?? v.photos?.[0]} alt={`${title(v)}, ${v.exterior}`} />
        <div className="spot-shade" />
        <div className="spot-copy">
          <div>
            <p className="spot-make">{v.year} {v.make}</p>
            <h2>{[v.model, v.trim].filter(Boolean).join(' ')}</h2>
          </div>
          <div className="spot-side">
            <ul>{facts.map((f) => <li key={f}>{f}</li>)}</ul>
            <span className="btn light">{money(v.price)} <Arrow /></span>
          </div>
        </div>
      </TLink>
    </section>
  )
}

export default function Home() {
  const { vehicles, loading } = useVehicles()
  const forSale = vehicles.filter((v) => v.status !== 'sold')
  const any3d = forSale.some((v) => v.scan?.splat)
  const featured = forSale.filter((v) => v.featured)
  const heroCars = useMemo(() => (featured.length ? featured : forSale).slice(0, 5), [vehicles]) // eslint-disable-line react-hooks/exhaustive-deps
  // The spotlight takes a car the hero does not open on.
  const spot = heroCars[1] ?? forSale[1]

  useEffect(() => { document.title = 'Coastal Dream Cars | Wilmington, NC' }, [])

  return (
    <>
      <Header over />
      <Hero cars={heroCars} any3d={any3d} />
      <SideNav items={[['lot', 'On the lot'], ...(spot ? [['featured', 'Featured']] : []), ['services', 'Services'], ['visit', 'Visit']]} />

      <main>
        <Makes vehicles={forSale} />

        <section className="section lot-section" id="lot">
          <Reveal className="section-head wrap">
            <h2>On the lot</h2>
            <TLink className="more" to="/inventory">All {forSale.length || ''} cars <Arrow /></TLink>
          </Reveal>
          <Reveal delay={80}>
            <Rail label="Cars on the lot">
              {loading
                ? [0, 1, 2, 3].map((i) => <TileGhost key={i} />)
                : forSale.map((v) => <Tile key={v.id} v={v} />)}
            </Rail>
          </Reveal>
        </section>

        {spot && <Spotlight v={spot} />}

        {any3d && (
          <section className="section wrap how">
            <Reveal>
              <h2>See the actual car, not a brochure.</h2>
              <p className="quiet">
                Each walkthrough is built from a scan of the exact car on our lot. Nothing is rendered,
                retouched or borrowed from another listing.
              </p>
            </Reveal>
            <Reveal as="dl" delay={90}>
              <div>
                <dt>Walk the whole car</dt>
                <dd>Circle it, crouch at the wheels, lean in on the paint. Stone chips and curb rash show up the way they would in person.</dd>
              </div>
              <div>
                <dt>Sit inside</dt>
                <dd>Jump to the driver's seat and look around the cabin: bolsters, steering wheel, headliner, screens.</dd>
              </div>
              <div>
                <dt>Works on your phone</dt>
                <dd>No app and no headset. Drag with a finger, pinch to move closer.</dd>
              </div>
            </Reveal>
          </section>
        )}

        <Switcher />
        <Visit />
      </main>
      <Footer />
    </>
  )
}
