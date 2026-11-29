import { useEffect, useMemo, useState } from 'react'
import { Footer, Header } from '../components/Chrome'
import Tile, { TileGhost } from '../components/Tile'
import { withTransition } from '../lib/motion'
import { SITE } from '../lib/site'
import { title } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

const SORTS = {
  'Price, high to low': (a, b) => b.price - a.price,
  'Price, low to high': (a, b) => a.price - b.price,
  'Newest model year': (a, b) => b.year - a.year,
  'Lowest mileage': (a, b) => a.mileage - b.mileage,
}

export default function Inventory() {
  const all = useVehicles()
  const { loading, error } = all
  // Sold cars have their own page.
  const vehicles = useMemo(() => all.vehicles.filter((v) => v.status !== 'sold'), [all.vehicles])
  const [body, setBody] = useState('All')
  const [sort, setSort] = useState('Price, high to low')
  const [only3d, setOnly3d] = useState(false)
  const [find, setFind] = useState('')

  useEffect(() => { document.title = 'Inventory | Coastal Dream Cars' }, [])

  const bodies = useMemo(() => ['All', ...new Set(vehicles.map((v) => v.body).filter(Boolean))], [vehicles])
  const any3d = vehicles.some((v) => v.scan?.splat)
  const shown = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean)
    return vehicles
      .filter((v) => body === 'All' || v.body === body)
      .filter((v) => !only3d || v.scan?.splat)
      .filter((v) => { const t = `${title(v)} ${v.exterior ?? ''}`.toLowerCase(); return words.every((w) => t.includes(w)) })
      .sort(SORTS[sort])
  }, [vehicles, body, sort, only3d, find])

  const clear = () => withTransition(() => { setBody('All'); setOnly3d(false); setFind('') })

  return (
    <>
      <Header />
      <main className="page wrap">
        <div className="page-head">
          <h1>Inventory</h1>
          {!loading && !error && <p className="count">{shown.length} {shown.length === 1 ? 'car' : 'cars'}</p>}
        </div>
        <div className="toolbar">
          <div className="pills" role="group" aria-label="Filter by body style">
            {bodies.map((b) => (
              <button key={b} className="pill" aria-pressed={body === b} onClick={() => withTransition(() => setBody(b))}>{b}</button>
            ))}
            {any3d && <button className="pill" aria-pressed={only3d} onClick={() => withTransition(() => setOnly3d(!only3d))}>3D walkthrough</button>}
          </div>
          <div className="tools">
            <input className="search" type="search" aria-label="Search by make or model" placeholder="Search make or model" value={find} onChange={(e) => setFind(e.target.value)} />
            <select className="sort" aria-label="Sort by" value={sort} onChange={(e) => { const s = e.target.value; withTransition(() => setSort(s)) }}>
              {Object.keys(SORTS).map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {error && <p className="notice err">Inventory could not be loaded. Call us at {SITE.phone} and we will tell you what is on the lot.</p>}
        {!loading && !error && shown.length === 0 && (
          <p className="notice">No cars match. <button className="link" onClick={clear}>Show the whole lot</button></p>
        )}
        <div className="grid" aria-busy={loading}>
          {loading && [0, 1, 2, 3, 4, 5].map((i) => <TileGhost key={i} />)}
          {shown.map((v) => <Tile key={v.id} v={v} />)}
        </div>
      </main>
      <Footer />
    </>
  )
}
