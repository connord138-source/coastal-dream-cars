import { Link } from 'react-router-dom'
import { Footer, Header } from '../components/Chrome'
import Photo from '../components/Photo'
import Tile from '../components/Tile'
import Walkthrough from '../components/Walk3D'
import { money, title } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

export default function Home() {
  const { vehicles, loading } = useVehicles()
  const forSale = vehicles.filter((v) => v.status !== 'sold')
  // The hero is the best car on the lot that has a scan; failing that, the lead photo.
  const hero = forSale.find((v) => v.scan?.splat) ?? forSale.find((v) => v.featured) ?? forSale[0]
  const any3d = forSale.some((v) => v.scan?.splat)
  const rest = forSale.filter((v) => v !== hero).slice(0, 6)

  return (
    <>
      <section className="hero">
        <Header over />
        <div className="hero-media">
          {hero?.scan?.splat ? (
            <Walkthrough scan={hero.scan} />
          ) : (
            hero && <Photo photo={hero.photos?.[0]} alt={title(hero)} loading="eager" />
          )}
        </div>
        <div className="hero-shade" />
        <div className="hero-copy">
          <span className="ruled">Auto sales</span>
          <h1>Drive what defines you.</h1>
          <div className="hero-row">
            <div style={{ display: 'grid', gap: '1.25rem' }}>
              <p>
                Rare, luxury and high-performance cars in Wilmington, North Carolina.
                {any3d ? ' Walk around our scanned cars in 3D before you make the trip.' : ' We buy any car and source any car.'}
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <Link className="btn on-dark" to="/inventory">Browse inventory</Link>
                <Link className="btn ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,.5)' }} to="/sell">Sell your car</Link>
              </div>
            </div>
            {hero && (
              <Link className="hero-car" to={`/inventory/${hero.slug}`}>
                <span className="small">{hero.scan?.sample ? 'Sample 3D model shown for' : hero.scan?.splat ? 'You are looking at' : 'On the lot now'}</span>
                <b>{title(hero)}</b>
                <span>{money(hero.price)}</span>
              </Link>
            )}
          </div>
        </div>
      </section>

      <main>
        <section className="section wrap">
          <div className="section-head">
            <h2>On the lot</h2>
            <Link className="link" to="/inventory">See all {forSale.length || ''} cars</Link>
          </div>
          {loading ? (
            <p className="quiet">Loading inventory.</p>
          ) : (
            <div className="lot">
              {rest.map((v) => <Tile key={v.id} v={v} />)}
            </div>
          )}
        </section>

        {any3d && <section className="section band-dark">
          <div className="wrap how">
            <div style={{ display: 'grid', gap: '1.25rem' }}>
              <h2>See the actual car, not a brochure.</h2>
              <p className="quiet">
                Each walkthrough is built from a scan of the exact car on our lot. Nothing is rendered,
                retouched or borrowed from another listing.
              </p>
            </div>
            <dl>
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
            </dl>
          </div>
        </section>}

        <section className="section wrap">
          <div className="services">
            <div>
              <h3>Sell or consign your car</h3>
              <p>We buy any car. Send the VIN, mileage and a few photos and we will come back with a number.</p>
              <Link className="link" to="/sell">Get an offer</Link>
            </div>
            <div id="financing">
              <h3>Financing</h3>
              <p>Lenders who understand exotic and high-value cars. Apply before you visit so the paperwork is done when you arrive.</p>
              <a className="link" href="tel:+19102254032">Call to get pre-approved</a>
            </div>
            <div id="detailing">
              <h3>Fast Finish Detailing</h3>
              <p>The detailers who prepare our inventory also work on customer cars: paint correction, ceramic coating and paint protection film.</p>
              <a className="link" href="tel:+19102254032">Schedule a detail</a>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  )
}
