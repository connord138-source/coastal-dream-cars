import { Link, NavLink } from 'react-router-dom'
import mark from '../assets/logo-mark.webp'
import sign from '../assets/logo-sign.webp'
import { SITE } from '../lib/site'

export function Header({ over = false }) {
  return (
    <header className={`site-head ${over ? 'over' : ''}`}>
      <Link to="/" className="wordmark">
        <img src={mark} alt="" width="726" height="150" />
        <div>
          <b>Coastal Dream Cars</b>
          <span>Wilmington, North Carolina</span>
        </div>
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
      <Link to="/" className="foot-sign">
        <img src={sign} alt="Coastal Dream Cars Auto Sales, Wilmington, North Carolina" width="1320" height="440" loading="lazy" />
      </Link>
      <div className="foot-grid">
        <div>
          <h3>The showroom</h3>
          <p>Rare, luxury and high-performance cars. We buy any car and source any car.</p>
        </div>
        <div>
          <h3>Visit</h3>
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
