import { useState } from 'react'
import Photo from './Photo'
import { TLink } from '../lib/motion'
import { miles, money, title } from '../lib/store'

const FLIP = 5 // how many photos a card flips through under the cursor

/** Placeholder with a card's shape, shown while inventory loads. */
export function TileGhost() {
  return (
    <div className="card ghost" aria-hidden="true">
      <div className="card-media" />
      <div className="ghost-line" /><div className="ghost-line short" />
    </div>
  )
}

export default function Tile({ v }) {
  const photos = (v.photos ?? []).slice(0, FLIP)
  const [armed, setArmed] = useState(false) // extra photos are only fetched once the card is hovered
  const [at, setAt] = useState(0)
  const flag = v.status === 'sold' ? 'Sold' : v.status === 'pending' ? 'Sale pending' : v.scan?.splat ? '3D walkthrough' : null

  const onMove = (e) => {
    if (e.pointerType !== 'mouse' || photos.length < 2) return
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.floor(((e.clientX - box.left) / box.width) * photos.length)
    setAt(Math.max(0, Math.min(photos.length - 1, i)))
  }

  return (
    <TLink to={`/inventory/${v.slug}`} className="card">
      <div
        className="card-media"
        style={{ viewTransitionName: `car-${v.slug}` }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setArmed(true)}
        onPointerMove={onMove}
        onPointerLeave={() => setAt(0)}
      >
        <Photo photo={photos[0]} size="thumb" alt={`${title(v)}, ${v.exterior}`} draggable={false} />
        {armed && photos.slice(1).map((p, i) => (
          <Photo key={i} photo={p} size="thumb" alt="" draggable={false} className={`flip ${at === i + 1 ? 'on' : ''}`} />
        ))}
        {photos.length > 1 && (
          <div className="card-ticks" aria-hidden="true">
            {photos.map((_, i) => <i key={i} className={at === i ? 'on' : ''} />)}
          </div>
        )}
        {flag && <span className={`card-flag ${v.status === 'sold' ? 'sold' : ''}`}>{flag}</span>}
      </div>
      <div className="card-cap">
        <div>
          <span className="card-make">{v.year} {v.make}</span>
          <h3>{[v.model, v.trim].filter(Boolean).join(' ')}</h3>
        </div>
        <div className="price">
          {money(v.price)}
          {v.was_price > v.price && <s>{money(v.was_price)}</s>}
        </div>
      </div>
      <div className="card-meta">{[miles(v.mileage), v.exterior, v.transmission].filter(Boolean).join('  ·  ')}</div>
    </TLink>
  )
}
