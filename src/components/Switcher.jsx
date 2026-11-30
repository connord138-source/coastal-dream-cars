import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Arrow, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'

const SERVICES = [
  {
    id: 'sell', name: 'Sell or consign',
    line: 'We buy any car, exotic or not.',
    text: 'Send the VIN, mileage and a few photos and we will come back with a number, or a consignment plan if you would rather we sell it for you.',
    points: ['Outright purchase', 'Consignment', 'Any make'],
    cta: 'Get an estimate', to: '/sell-your-car',
  },
  {
    id: 'financing', name: 'Financing',
    line: 'Lenders who understand exotic and high-value cars.',
    text: 'Apply before you visit so the paperwork is done when you arrive.',
    points: ['Exotic and high-value lenders', 'Approval before you visit'],
    cta: 'Apply for financing', to: '/credit-application',
  },
  {
    id: 'detailing', name: 'Fast Finish Detailing',
    line: 'The detailers who prepare our inventory also work on customer cars.',
    text: 'Book online with a $25 deposit, at the showroom or at your address.',
    points: ['Interior and exterior details', 'Paint correction', 'Ceramic coating'],
    cta: 'Book a detail', to: '/detailing',
  },
]

/** The services, as a tab list on the left and one large panel on the right. */
export default function Switcher() {
  const [at, setAt] = useState(0)
  const tabs = useRef(null)
  const s = SERVICES[at]
  // The Financing and Detailing links in the menu land here with that tab open.
  const { hash } = useLocation()
  useEffect(() => {
    const i = SERVICES.findIndex((x) => `#${x.id}` === hash)
    if (i >= 0) setAt(i)
  }, [hash])
  const onKey = (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = (at + step + SERVICES.length) % SERVICES.length
    setAt(next)
    tabs.current.children[next].focus()
  }
  return (
    <section className="services" id="services">
      <div className="wrap services-grid">
        <Reveal className="services-lead">
          <h2>More than a showroom.</h2>
          <div className="tabs" role="tablist" aria-label="Services" aria-orientation="vertical" ref={tabs} onKeyDown={onKey}>
            {SERVICES.map((x, i) => (
              <button
                key={x.id} id={`tab-${x.id}`} role="tab" aria-selected={i === at} aria-controls="service-panel"
                tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}
              >
                <span>{x.name}</span><Arrow />
              </button>
            ))}
          </div>
        </Reveal>
        <Reveal className="service" delay={100} id="service-panel" role="tabpanel" aria-labelledby={`tab-${s.id}`}>
          {/* Keyed so each service plays its own entrance. */}
          <div className="service-in" key={s.id}>
            <p className="service-line">{s.line}</p>
            <p className="service-text">{s.text}</p>
            <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
            {s.to
              ? <TLink className="btn" to={s.to}>{s.cta} <Arrow /></TLink>
              : <a className="btn" href={s.href}>{s.cta} <Arrow /></a>}
          </div>
        </Reveal>
      </div>
      <span className="anchor" id="financing" /><span className="anchor" id="detailing" />
    </section>
  )
}
