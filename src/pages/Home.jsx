import { useEffect, useState } from 'react'
import { Footer, Header, Visit } from '../components/Chrome'
import Photo from '../components/Photo'
import Rail from '../components/Rail'
import Tile from '../components/Tile'
import Walkthrough from '../components/Walk3D'
import { Arrow, reducedMotion, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { money, title } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

const HOLD = 6500 // ms each car stays on the hero

function Hero({ cars, any3d }) {
  const scanned = cars.find((v) => v.scan?.splat)
  const [at, setAt] = useState(0)
  const [paused, setPaused] = useState(false)
  const n = cars.length
  const car = scanned ?? cars[at % Math.max(n, 1)]

  useEffect(() => {
    if (scanned || n < 2 || paused || reducedMotion()) return
    const t = setTimeout(() => setAt((i) => (i + 1) % n), HOLD)
    return () => clearTimeout(t)
  }, [at, n, paused, scanned])

  return (
    <section className="hero" onPointerEnter={(e) => e.pointerType === 'mouse' && setPaused(true)} onPointerLeave={() => setPaused(false)}>
      <div className="hero-media">
        {scanned ? (
          <Walkthrough scan={scanned.scan} />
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
                      <i style={{ animationDuration: `${HOLD}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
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

export default function Home() {
  const { vehicles, loading } = useVehicles()
  const forSale = vehicles.filter((v) => v.status !== 'sold')
  const any3d = forSale.some((v) => v.scan?.splat)
  const featured = forSale.filter((v) => v.featured)
  const heroCars = (featured.length ? featured : forSale).slice(0, 5)

  useEffect(() => { document.title = 'Coastal Dream Cars | Wilmington, NC' }, [])

  return (
    <>
      <Header over />
      <Hero cars={heroCars} any3d={any3d} />

      <main>
        <section className="section lot-section">
          <Reveal className="section-head wrap">
            <h2>On the lot</h2>
            <TLink className="more" to="/inventory">All {forSale.length || ''} cars <Arrow /></TLink>
          </Reveal>
          {loading ? (
            <p className="quiet wrap">Loading inventory.</p>
          ) : (
            <Reveal delay={80}>
              <Rail label="Cars on the lot">
                {forSale.map((v) => <Tile key={v.id} v={v} />)}
              </Rail>
            </Reveal>
          )}
        </section>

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

        <section className="section wrap">
          <Reveal as="h2" className="rows-head">More than a showroom</Reveal>
          <div className="rows">
            <Reveal as={TLink} to="/sell" className="row">
              <h3>Sell or consign</h3>
              <p>We buy any car. Send the VIN, mileage and a few photos and we will come back with a number.</p>
              <span className="row-go">Get an offer <Arrow /></span>
            </Reveal>
            <Reveal as="a" id="financing" href={`tel:${SITE.tel}`} className="row" delay={60}>
              <h3>Financing</h3>
              <p>Lenders who understand exotic and high-value cars. Apply before you visit so the paperwork is done when you arrive.</p>
              <span className="row-go">Call to get pre-approved <Arrow /></span>
            </Reveal>
            <Reveal as="a" id="detailing" href={`tel:${SITE.tel}`} className="row" delay={120}>
              <h3>Fast Finish Detailing</h3>
              <p>The detailers who prepare our inventory also work on customer cars: paint correction, ceramic coating and paint protection film.</p>
              <span className="row-go">Schedule a detail <Arrow /></span>
            </Reveal>
          </div>
        </section>

        <Visit />
      </main>
      <Footer />
    </>
  )
}
