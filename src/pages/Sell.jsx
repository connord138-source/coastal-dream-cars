import { useState } from 'react'
import { Footer, Header } from '../components/Chrome'
import { SITE } from '../lib/site'
import { sendInquiry } from '../lib/store'

export default function Sell() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(null)
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setError(null)
    try {
      await sendInquiry({
        name: f.name, email: f.email, phone: f.phone, vehicle: `Selling: ${f.car}`,
        message: `VIN ${f.vin || 'not given'}, ${f.mileage || '?'} miles. ${f.notes || ''}`,
      })
      setSent(true)
    } catch {
      setError(`Your details were not sent. Call ${SITE.phone} or try again.`)
    }
  }
  return (
    <>
      <Header />
      <main className="wrap section" style={{ paddingTop: 'clamp(2rem, 4vw, 3.5rem)' }}>
        <div className="how" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)' }}>
          <div style={{ display: 'grid', gap: '1.25rem', alignContent: 'start' }}>
            <h1 style={{ fontSize: 'clamp(2.25rem, 5vw, 4.25rem)' }}>Sell or consign your car.</h1>
            <p>
              We buy any car, exotic or not. Tell us what you have and we will reply with an offer,
              or a consignment plan if you would rather we sell it for you.
            </p>
            <p className="quiet">Prefer to talk? Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</p>
          </div>
          <div className="panel">
            {sent ? (
              <p className="notice">Details sent. We will reply with an offer during business hours.</p>
            ) : (
              <form className="form" onSubmit={submit}>
                <label className="field"><span>Year, make and model</span><input name="car" required placeholder="2019 Porsche 911 GT3 RS" /></label>
                <div className="form-row">
                  <label className="field"><span>VIN</span><input name="vin" maxLength={17} /></label>
                  <label className="field"><span>Mileage</span><input name="mileage" inputMode="numeric" /></label>
                </div>
                <div className="form-row">
                  <label className="field"><span>Name</span><input name="name" required autoComplete="name" /></label>
                  <label className="field"><span>Phone</span><input name="phone" type="tel" autoComplete="tel" /></label>
                </div>
                <label className="field"><span>Email</span><input name="email" type="email" required autoComplete="email" /></label>
                <label className="field"><span>Anything we should know</span><textarea name="notes" placeholder="Options, service history, modifications, paintwork" /></label>
                {error && <p className="notice err">{error}</p>}
                <button className="btn">Send details</button>
              </form>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
