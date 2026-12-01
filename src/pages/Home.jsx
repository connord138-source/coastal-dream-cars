import { useEffect, useMemo, useState } from 'react'
import { Footer, Header, Visit } from '../components/Chrome'
import HeroStage, { canStage } from '../components/HeroStage'
import { InstagramFeed } from '../components/Instagram'
import Photo from '../components/Photo'
import Showroom from '../components/Showroom'
import Switcher from '../components/Switcher'
import Walkthrough from '../components/Walk3D'
import { Arrow, reducedMotion, Reveal, TLink } from '../lib/motion'
import { money, title, bannerPhoto, sharpUrl } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

const HOLD = 7000 // ms each car stays on the hero

function Hero({ cars }) {
  const scanned = cars.find((v) => v.scan?.splat)
  const [at, setAt] = useState(0)
  const [gl, setGl] = useState(canStage)
  const [away, setAway] = useState(false)
  const n = cars.length
  const car = scanned ?? cars[at % Math.max(n, 1)]
  const photos = useMemo(() => cars.map((v) => sharpUrl(bannerPhoto(v) ?? v.photos?.[0])).filter((u) => typeof u === 'string' && !u.startsWith('local:')), [cars])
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
              <Photo photo={bannerPhoto(v) ?? v.photos?.[0]} sizes="100vw" alt={i === at ? title(v) : ''} loading={i === 0 ? 'eager' : 'lazy'} />
            </div>
          ))
        )}
      </div>
      <div className="hero-shade" />
      <div className="hero-copy">
        <div className="hero-pitch">
          <h1 aria-label="Drive what defines you.">
            <span><i>Drive what</i></span>
            <span><i>defines you.</i></span>
          </h1>
          <div className="btn-row">
            <TLink className="btn light" to="/inventory">Browse inventory <Arrow /></TLink>
            <TLink className="btn glass" to="/sell-your-car">Value your car</TLink>
          </div>
        </div>
        {car && (
          <div className="hero-now">
            <TLink className="hero-car" to={`/inventory/${car.slug}`} key={car.id}>
              <span className="hud">{car.scan?.sample ? 'Sample 3D model shown for' : car.scan?.splat ? 'You are looking at' : 'On the lot now'}</span>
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
    </section>
  )
}

/** The makes on the lot, as one quiet line under the hero. */
function Makes({ vehicles }) {
  const makes = [...new Set(vehicles.map((v) => v.make))]
  if (makes.length < 3) return null
  return <ul className="makes" aria-label="Makes on the lot">{makes.map((m) => <li key={m}>{m}</li>)}</ul>
}

export default function Home() {
  const { vehicles } = useVehicles()
  const forSale = vehicles.filter((v) => v.status !== 'sold')
  const any3d = forSale.some((v) => v.scan?.splat)
  const featured = forSale.filter((v) => v.featured)
  // The banner is as wide as the screen, so it only takes cars with a photo sharp enough to fill it.
  // Staff choose the cars with "Feature on the home page"; a featured car with only small photos is
  // left out instead of shown soft. With nothing featured, the sharpest of the lot stand in.
  const heroCars = useMemo(() => {
    const sharp = featured.filter(bannerPhoto)
    return (sharp.length ? sharp : forSale.filter(bannerPhoto).length ? forSale.filter(bannerPhoto) : forSale).slice(0, 5)
  }, [vehicles]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = 'Coastal Dream Cars | Wilmington, NC' }, [])

  return (
    <>
      <Header />
      <Hero cars={heroCars} />

      <main>
        <Makes vehicles={forSale} />

        <Showroom vehicles={forSale} />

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
        <InstagramFeed />
        <Visit />
      </main>
      <Footer />
    </>
  )
}
