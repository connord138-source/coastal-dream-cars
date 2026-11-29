// The quieter public pages: About, Contact and Previously Sold.
import { VisitForm } from './Appointments'
import { useEffect, useState } from 'react'
import { Footer, Header, Visit } from '../components/Chrome'
import Tile, { TileGhost } from '../components/Tile'
import { Arrow, Reveal, TLink } from '../lib/motion'
import { SITE } from '../lib/site'
import { sendInquiry } from '../lib/store'
import { useVehicles } from '../lib/useVehicles'

const useTitle = (t) => useEffect(() => { document.title = `${t} | Coastal Dream Cars` }, [t])

// The three promises the old site made on its About page, in plainer words.
const WHY = [
  ['Inspected', 'Every car is inspected before it goes on the floor: mechanical, electrical and cosmetic.'],
  ['Hand picked', 'Rare trims, low miles and clean history. We choose each car ourselves.'],
  ['Straight dealing', 'Clear pricing and honest descriptions, from a team that treats every client with respect.'],
]

export function About() {
  useTitle('About')
  return (
    <>
      <Header />
      <main className="page">
        <div className="wrap split">
          <Reveal className="split-lead">
            <h1>Who we are.</h1>
          </Reveal>
          <Reveal className="prose" delay={90}>
            <p className="lede">
              Coastal Dream Cars started from a simple idea: buying a special car should feel as good as the car does.
            </p>
            <p>
              What began as a love of fine automobiles is now a showroom of luxury and exotic pre-owned cars in
              Wilmington, serving the Cape Fear region and shipping anywhere in the country.
            </p>
            <p>
              Whether this is your first luxury car or one more for the collection, we are here to make it easy.
            </p>
            <div className="btn-row">
              <TLink className="btn" to="/inventory">Browse inventory <Arrow /></TLink>
              <TLink className="btn ghost" to="/contact">Get in touch</TLink>
            </div>
          </Reveal>
        </div>
        <section className="wrap why">
          {WHY.map(([name, text], i) => (
            <Reveal key={name} delay={i * 70}>
              <h2>{name}</h2>
              <p>{text}</p>
            </Reveal>
          ))}
        </section>
        <Visit />
      </main>
      <Footer />
    </>
  )
}

export function Contact() {
  useTitle('Contact')
  const [state, setState] = useState(null) // null | 'busy' | 'sent' | an error message
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setState('busy')
    try {
      await sendInquiry({ name: f.name, email: f.email, phone: f.phone || null, vehicle: 'Contact form', message: f.message })
      setState('sent')
    } catch {
      setState(`Your message was not sent. Call ${SITE.phone} or try again.`)
    }
  }
  return (
    <>
      <Header />
      <main className="page wrap">
        <div className="split">
          <Reveal className="split-lead">
            <h1>Contact us.</h1>
            <dl className="contact-list">
              <div><dt className="hud">Call</dt><dd><a href={`tel:${SITE.tel}`}>{SITE.phone}</a></dd></div>
              <div><dt className="hud">Email</dt><dd><a href={`mailto:${SITE.email}`}>{SITE.email}</a></dd></div>
              <div><dt className="hud">Visit</dt><dd><a href={SITE.map} target="_blank" rel="noreferrer">{SITE.street}<br />{SITE.city}</a></dd></div>
              <div><dt className="hud">Hours</dt><dd>{SITE.hours.map(([d, h]) => <span key={d}>{d}: {h}</span>)}</dd></div>
            </dl>
          </Reveal>
          <Reveal className="panel" delay={90}>
            {state === 'sent' ? (
              <p className="notice" role="status">Message sent. We will get back to you during business hours.</p>
            ) : (
              <form className="form" onSubmit={submit}>
                <div className="form-row">
                  <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
                  <label className="field"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" /></label>
                </div>
                <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
                <label className="field"><span>Message</span><textarea name="message" required /></label>
                {state && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
                <button className="btn" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : <>Send message <Arrow /></>}</button>
              </form>
            )}
          </Reveal>
        </div>
        <div className="split" style={{ marginTop: 'clamp(3rem, 7vw, 6rem)' }}>
          <Reveal className="split-lead">
            <h2>Book a visit.</h2>
            <p className="quiet">Ask for a time and we will have the car out and ready. We confirm by email.</p>
          </Reveal>
          <Reveal className="panel" delay={90}><VisitForm /></Reveal>
        </div>
      </main>
      <Footer />
    </>
  )
}

export function PreviouslySold() {
  useTitle('Previously sold')
  const { vehicles, loading, error } = useVehicles()
  const sold = vehicles.filter((v) => v.status === 'sold')
  return (
    <>
      <Header />
      <main className="page wrap">
        <div className="page-head">
          <h1>Previously sold</h1>
          {!loading && !error && sold.length > 0 && <p className="count">{sold.length} {sold.length === 1 ? 'car' : 'cars'}</p>}
        </div>
        {!loading && sold.length === 0 && (
          <div className="empty">
            <p>{error ? `This page could not be loaded. Call ${SITE.phone}.` : 'Cars we have sold will be shown here.'}</p>
            <TLink className="btn" to="/inventory">Browse inventory <Arrow /></TLink>
          </div>
        )}
        <div className="grid" style={{ marginTop: 'clamp(1.5rem, 3vw, 2.5rem)' }} aria-busy={loading}>
          {loading && [0, 1, 2].map((i) => <TileGhost key={i} />)}
          {sold.map((v) => <Tile key={v.id} v={v} />)}
        </div>
      </main>
      <Footer />
    </>
  )
}
