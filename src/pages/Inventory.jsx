import { useMemo, useState } from 'react'
import { Footer, Header } from '../components/Chrome'
import Tile from '../components/Tile'
import { useVehicles } from '../lib/useVehicles'

const SORTS = {
  'Price, high to low': (a, b) => b.price - a.price,
  'Price, low to high': (a, b) => a.price - b.price,
  'Newest model year': (a, b) => b.year - a.year,
  'Lowest mileage': (a, b) => a.mileage - b.mileage,
}

export default function Inventory() {
  const { vehicles, loading, error } = useVehicles()
  const [body, setBody] = useState('All')
  const [sort, setSort] = useState('Price, high to low')
  const [only3d, setOnly3d] = useState(false)

  const bodies = useMemo(() => ['All', ...new Set(vehicles.map((v) => v.body).filter(Boolean))], [vehicles])
  const shown = useMemo(
    () =>
      vehicles
        .filter((v) => body === 'All' || v.body === body)
        .filter((v) => !only3d || v.scan?.splat)
        .sort(SORTS[sort]),
    [vehicles, body, sort, only3d],
  )

  return (
    <>
      <Header />
      <main className="wrap section" style={{ paddingTop: 'clamp(2rem, 4vw, 3.5rem)' }}>
        <div className="section-head">
          <h1 style={{ fontSize: 'clamp(2.25rem, 5vw, 4.25rem)' }}>Inventory</h1>
          <label className="field" style={{ minWidth: '13rem' }}>
            <span>Sort by</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              {Object.keys(SORTS).map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <div className="filters" role="group" aria-label="Filter by body style" style={{ marginBottom: '2rem' }}>
          {bodies.map((b) => (
            <button key={b} className="chip" aria-pressed={body === b} onClick={() => setBody(b)}>{b}</button>
          ))}
          <button className="chip" aria-pressed={only3d} onClick={() => setOnly3d(!only3d)}>With 3D walkthrough</button>
        </div>
        {error && <p className="notice err">Inventory could not be loaded. Call us at (910) 225-4032 and we will tell you what is on the lot.</p>}
        {loading && <p className="quiet">Loading inventory.</p>}
        {!loading && !error && shown.length === 0 && (
          <p className="notice">No cars match those filters. Clear them to see the whole lot.</p>
        )}
        <div className="lot">
          {shown.map((v) => <Tile key={v.id} v={v} />)}
        </div>
      </main>
      <Footer />
    </>
  )
}
