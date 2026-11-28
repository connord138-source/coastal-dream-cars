import { Link, NavLink } from 'react-router-dom'
import { SITE } from '../lib/site'

export function Header({ over = false }) {
  return (
    <header className={`site-head ${over ? 'over' : ''}`}>
      <Link to="/" className="wordmark">
        Coastal Dream Cars
        <span>Wilmington, North Carolina</span>
      </Link>
      <nav className="site-nav" aria-label="Main">
        <NavLink to="/inventory" className="keep">Inventory</NavLink>
        <NavLink to="/sell">Sell your car</NavLink>
        <Link to="/#financing">Financing</Link>
        <Link to="/#detailing">Detailing</Link>
        <Link to="/#visit">Visit</Link>
        <a className="tel keep" href={`tel:${SITE.tel}`}>{SITE.phone}</a>
      </nav>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="site-foot" id="visit">
      <div className="foot-grid">
        <div>
          <h3>Coastal Dream Cars</h3>
          <p>Rare, luxury and high-performance cars. We buy any car and source any car.</p>
        </div>
        <div>
          <h3>Showroom</h3>
          <ul>
            <li>{SITE.street}</li>
            <li>{SITE.city}</li>
            <li><a href={`tel:${SITE.tel}`}>{SITE.phone}</a></li>
            <li><a href={`mailto:${SITE.email}`}>{SITE.email}</a></li>
          </ul>
        </div>
        <div>
          <h3>Hours</h3>
          <ul>{SITE.hours.map(([d, h]) => <li key={d}>{d}: {h}</li>)}</ul>
        </div>
        <div>
          <h3>Browse</h3>
          <ul>
            <li><Link to="/inventory">Inventory</Link></li>
            <li><Link to="/sell">Sell your car</Link></li>
            <li><a href={SITE.instagram}>Instagram</a></li>
            <li><Link to="/staff">Staff sign in</Link></li>
          </ul>
        </div>
      </div>
      <div className="foot-base">
        <span>© {new Date().getFullYear()} Coastal Dream Cars</span>
        <span>Prices exclude tax, tag, title and a ${SITE.docFee} doc fee.</span>
      </div>
    </footer>
  )
}
