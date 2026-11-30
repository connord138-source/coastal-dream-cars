import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import mark from '../assets/logo-mark.webp'
import sign from '../assets/logo-sign.webp'
import { Arrow, lockScroll, Reveal, TLink } from '../lib/motion'
import { showroomNow, SITE } from '../lib/site'

const NAV = [
  ['/inventory', 'Inventory'],
  ['/sell-your-car', 'Value your car'],
  ['/#financing', 'Financing'],
  ['/#detailing', 'Detailing'],
  ['/#visit', 'Visit'],
]

let lit = false // the sign in the header flickers on once per visit, not on every page

export function Header({ over = false }) {
  const [lighting] = useState(() => { const first = !lit; lit = true; return first })
  const [open, setOpen] = useState(false)
  const [solid, setSolid] = useState(false)
  const [away, setAway] = useState(false)
  const last = useRef(0)
  const { pathname, hash } = useLocation()

  // Clear over the hero, glass once the page moves, out of the way while reading down.
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY
      setSolid(y > 24)
      if (Math.abs(y - last.current) > 6) setAway(y > last.current && y > 320)
      last.current = y
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => { setOpen(false) }, [pathname, hash])
  useEffect(() => {
    lockScroll(open)
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey); lockScroll(false) }
  }, [open])

  return (
    <>
      <header className={`site-head ${over && !solid ? 'clear' : ''} ${solid ? 'solid' : ''} ${away && !open ? 'away' : ''} ${open ? 'menu-on' : ''}`}>
        <TLink to="/" className="wordmark" aria-label="Coastal Dream Cars, home">
          <img src={mark} alt="" width="726" height="150" className={lighting ? 'lighting' : ''} />
          <div>
            <b>Coastal Dream Cars</b>
            <span>Wilmington, North Carolina</span>
          </div>
        </TLink>
        <nav className="site-nav" aria-label="Main">
          {NAV.map(([to, label]) => (to.startsWith('/#')
            ? <TLink key={to} to={to}>{label}</TLink>
            : <NavLink key={to} to={to}>{label}</NavLink>))}
        </nav>
        <div className="head-end">
          <a className="tel" href={`tel:${SITE.tel}`}>{SITE.phone}</a>
          <button className="menu-btn" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>
            <span className="sr">{open ? 'Close menu' : 'Open menu'}</span>
            <i /><i />
          </button>
        </div>
      </header>
      <div id="menu" className={`menu ${open ? 'on' : ''}`} inert={!open}>
        <nav aria-label="Menu">
          {NAV.map(([to, label], i) => (
            <TLink key={to} to={to} style={{ '--i': i }} onClick={() => setOpen(false)}>{label}</TLink>
          ))}
        </nav>
        <div className="menu-foot">
          <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>
          <a href={SITE.map} target="_blank" rel="noreferrer">{SITE.street}, {SITE.city}</a>
        </div>
      </div>
    </>
  )
}

const wilmingtonTime = () => new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })

export function Visit() {
  const [now, setNow] = useState(showroomNow)
  const [clock, setClock] = useState(wilmingtonTime)
  // The showroom's clock, and whether it is open, kept current while the page stays open.
  useEffect(() => {
    const t = setInterval(() => { setClock(wilmingtonTime()); setNow(showroomNow()) }, 30_000)
    return () => clearInterval(t)
  }, [])
  return (
    <section className="visit wrap" id="visit">
      <Reveal className="visit-lead">
        <h2>The cars are better in person.</h2>
        <p className="visit-addr">{SITE.street}<br />{SITE.city}</p>
        <div className="btn-row">
          <a className="btn" href={SITE.map} target="_blank" rel="noreferrer">Get directions <Arrow /></a>
          <a className="btn ghost" href={`tel:${SITE.tel}`}>Call {SITE.phone}</a>
        </div>
      </Reveal>
      <Reveal className="visit-hours" delay={90}>
        <p className={`status ${now.open ? 'open' : ''}`}><i />{now.label}<span className="hud">{clock} in Wilmington</span></p>
        <dl>
          {SITE.hours.map(([d, h], i) => (
            <div key={d} className={i === now.row ? 'today' : ''}><dt>{d}</dt><dd>{h}</dd></div>
          ))}
        </dl>
      </Reveal>
    </section>
  )
}

export function Footer() {
  const [year] = useState(() => new Date().getFullYear())
  return (
    <footer className="site-foot">
      <div className="foot-top">
        <Reveal as={TLink} to="/" className="foot-sign">
          <img src={sign} alt="Coastal Dream Cars Auto Sales, Wilmington, North Carolina" width="1320" height="440" loading="lazy" />
        </Reveal>
        <div className="foot-cols">
          <ul>
            <li><TLink to="/inventory">Inventory</TLink></li>
            <li><TLink to="/sell-your-car">Value your car</TLink></li>
            <li><TLink to="/previously-sold">Previously sold</TLink></li>
            <li><TLink to="/about">About</TLink></li>
            <li><TLink to="/contact">Contact</TLink></li>
            <li><TLink to="/credit-application">Credit application</TLink></li>
            <li><TLink to="/#detailing">Detailing</TLink></li>
          </ul>
          <ul>
            <li><a href={`tel:${SITE.tel}`}>{SITE.phone}</a></li>
            <li><a href={`mailto:${SITE.email}`}>{SITE.email}</a></li>
            <li><a href={SITE.instagram} target="_blank" rel="noreferrer">Instagram</a></li>
            <li><a href={SITE.map} target="_blank" rel="noreferrer">{SITE.street}</a></li>
          </ul>
        </div>
      </div>
      <div className="foot-base">
        <span>© {year} Coastal Dream Cars</span>
        <span>Prices exclude tax, tag, title and a ${SITE.docFee} doc fee.</span>
        <TLink to="/admin">Staff</TLink>
      </div>
    </footer>
  )
}
