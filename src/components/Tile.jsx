import { Link } from 'react-router-dom'
import Photo from './Photo'
import { miles, money, title } from '../lib/store'

export default function Tile({ v, span = '' }) {
  const flag = v.status === 'sold' ? 'Sold' : v.status === 'pending' ? 'Sale pending' : v.scan?.splat ? '3D walkthrough' : null
  return (
    <Link to={`/inventory/${v.slug}`} className={`tile ${span}`}>
      <div className="tile-photo">
        <Photo photo={v.photos?.[0]} size={span === 'lead' ? 'url' : 'thumb'} alt={`${title(v)}, ${v.exterior}`} />
        {flag && <span className={`tile-flag ${v.status === 'sold' ? 'sold' : ''}`}>{flag}</span>}
      </div>
      <div className="tile-cap">
        <div>
          <h3>{title(v)}</h3>
          <div className="meta">{[miles(v.mileage), v.exterior, v.transmission].filter(Boolean).join(', ')}</div>
        </div>
        <div className="price">
          {money(v.price)}
          {v.was_price > v.price && <s>{money(v.was_price)}</s>}
        </div>
      </div>
    </Link>
  )
}
