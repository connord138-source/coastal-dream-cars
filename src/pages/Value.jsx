import { useEffect, useRef, useState } from 'react'
import { Footer, Header } from '../components/Chrome'
import specscan from '../assets/specscan-logo.png'
import { Arrow, Reveal } from '../lib/motion'
import { SITE } from '../lib/site'
import { money, requestValuation } from '../lib/store'

// SpecScan opens straight onto a car when its VIN is in the address.
const specscanFor = (vin) => `https://specscan.net/VIN?vin=${encodeURIComponent(vin)}`
const VIN = /^[A-HJ-NPR-Z0-9]{17}$/ // a VIN never has I, O or Q

// Plan and condition values are SpecScan's own words for them.
const PLANS = [
  ['trade_in', 'Trade it in', 'Put its value toward a car on our lot.'],
  ['sell', 'Sell it to us', 'We buy it outright. Any make, exotic or not.'],
  ['consign', 'Consign it', 'We sell it for you from the showroom.'],
]
const CONDITIONS = [
  ['excellent', 'Excellent', 'Front-line ready. Needs nothing.'],
  ['good', 'Good', 'Clean, with the wear its age and miles explain.'],
  ['fair', 'Fair', 'Needs some work: paint, tires or a service.'],
  ['poor', 'Poor', 'Needs significant work.'],
]

/** Looks a VIN up in the public NHTSA decoder so the shopper can see we have the right car. */
function useDecoded(vin) {
  const [car, setCar] = useState(null)
  useEffect(() => {
    if (!VIN.test(vin)) return
    let live = true
    fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${vin}?format=json`)
      .then((r) => r.json())
      .then((d) => {
        const r = d.Results?.[0]
        if (!live || !r?.ModelYear || !r?.Make) return
        // The decoder returns makes in capitals (MCLAREN, BMW). Left as given rather than guess the casing.
        setCar({ vin, label: [r.ModelYear, r.Make, r.Model, r.Trim].filter(Boolean).join(' ') })
      })
      .catch(() => {}) // the decoder is a convenience; the form works without it
    return () => { live = false }
  }, [vin])
  return car?.vin === vin ? car.label : null
}

export default function Value() {
  const [step, setStep] = useState(0)
  const [f, setF] = useState({ vin: '', car: '', mileage: '', plan: 'sell', condition: 'good', notes: '', name: '', email: '', phone: '' })
  const [state, setState] = useState(null) // null | 'busy' | 'sent' | an error message
  const [result, setResult] = useState(null) // what SpecScan lets the shopper see, once sent
  const panel = useRef(null)
  const vin = f.vin.toUpperCase().replace(/[^A-Z0-9]/g, '')
  const vinOk = VIN.test(vin)
  const decoded = useDecoded(vin)
  const label = decoded || f.car.trim()
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  useEffect(() => { document.title = 'Value your car | Coastal Dream Cars' }, [])

  const go = (n) => {
    setStep(n)
    // Bring the new step's first control into focus for keyboard and screen reader users.
    requestAnimationFrame(() => panel.current?.querySelector('.step-in input, .step-in button, .step-in textarea')?.focus({ preventScroll: true }))
  }
  const next = (e) => { e.preventDefault(); go(step + 1) }
  const submit = async (e) => {
    e.preventDefault()
    setState('busy')
    try {
      setResult(await requestValuation({
        name: f.name, email: f.email, phone: f.phone, car: label, notes: f.notes,
        vin: vinOk ? vin : '', mileage: f.mileage, plan: f.plan, condition: f.condition,
      }))
      setState('sent')
    } catch {
      setState(`Your details were not sent. Call ${SITE.phone} or try again.`)
    }
  }

  const steps = ['Your car', 'Your plan', 'Your estimate']

  return (
    <>
      <Header />
      <main className="page wrap">
        <div className="split value">
          <Reveal className="split-lead">
            <h1>What is your car worth?</h1>
            <p>
              Trading in, selling or consigning: tell us the car and get an estimate from today's market.
              We buy any car, exotic or not.
            </p>
            <a className="powered" href="https://specscan.net" target="_blank" rel="noreferrer">
              <span>Market values by</span>
              <img src={specscan} alt="SpecScan" width="348" height="140" />
            </a>
            <p className="quiet">Prefer to talk? Call <a href={`tel:${SITE.tel}`}>{SITE.phone}</a>.</p>
          </Reveal>

          <Reveal className="panel value-panel" delay={90}>
            <div ref={panel}>
              {state === 'sent' ? (
                <div className="step-in value-done" role="status">
                  {result?.show ? (
                    <>
                      {/* The label and terms are SpecScan's and are shown as given: an estimate, not an offer. */}
                      <p className="hud">{result.label}</p>
                      <p className="estimate">{money(result.amount)}</p>
                      {result.low != null && result.high != null && <p className="estimate-range">Range {money(result.low)} to {money(result.high)}</p>}
                      <p className="small quiet">{result.terms}</p>
                      <p>Your {label || 'car'} is with our buyers. We will reply to {f.email} during business hours.</p>
                    </>
                  ) : (
                    <>
                      <h2>Your {label || 'car'} is with our buyers.</h2>
                      <p>{result?.message ?? 'We will value your car by hand and be in touch.'} We will reply to {f.email} during business hours.</p>
                    </>
                  )}
                  {vinOk && (
                    <div className="specscan-card">
                      <img src={specscan} alt="SpecScan" width="348" height="140" />
                      <p>See what the market says right now. SpecScan prices your exact VIN against the same cars for sale today.</p>
                      <a className="btn" href={specscanFor(vin)} target="_blank" rel="noreferrer">Open my car on SpecScan <Arrow /></a>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <ol className="steps-bar" aria-label="Progress">
                    {steps.map((s, i) => (
                      <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
                        {i < step ? <button type="button" onClick={() => go(i)}>{s}</button> : <span>{s}</span>}
                      </li>
                    ))}
                  </ol>

                  {step === 0 && (
                    <form className="form step-in" key="car" onSubmit={next}>
                      <label className="field">
                        <span>VIN</span>
                        <input
                          className="vin" value={f.vin} onChange={(e) => setF({ ...f, vin: e.target.value.toUpperCase() })}
                          maxLength={17} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="17 characters"
                          aria-describedby="vin-note"
                        />
                        <small id="vin-note" className={decoded ? 'found' : ''} aria-live="polite">
                          {decoded ? `That is a ${decoded}.` : vin.length > 0 && vin.length < 17 ? `${17 - vin.length} to go.` : vin.length === 17 && !vinOk ? 'A VIN never has the letters I, O or Q.' : 'On the driver’s door jamb, the dash by the windshield, or your registration.'}
                        </small>
                      </label>
                      {!decoded && (
                        <label className="field">
                          <span>Year, make and model{vinOk ? '' : ' (if you do not have the VIN handy)'}</span>
                          <input value={f.car} onChange={set('car')} placeholder="2019 Porsche 911 GT3 RS" required={!vinOk} />
                        </label>
                      )}
                      <label className="field">
                        <span>Mileage</span>
                        <input value={f.mileage} onChange={(e) => setF({ ...f, mileage: e.target.value.replace(/[^0-9]/g, '') })} inputMode="numeric" required placeholder="21000" />
                      </label>
                      <button className="btn">Next <Arrow /></button>
                    </form>
                  )}

                  {step === 1 && (
                    <form className="form step-in" key="plan" onSubmit={next}>
                      <fieldset className="choices">
                        <legend>What would you like to do?</legend>
                        {PLANS.map(([id, name, text]) => (
                          <label key={id} className="choice">
                            <input type="radio" name="plan" value={id} checked={f.plan === id} onChange={set('plan')} />
                            <b>{name}</b><span>{text}</span>
                          </label>
                        ))}
                      </fieldset>
                      <fieldset className="choices four">
                        <legend>What shape is it in?</legend>
                        {CONDITIONS.map(([id, name, text]) => (
                          <label key={id} className="choice">
                            <input type="radio" name="condition" value={id} checked={f.condition === id} onChange={set('condition')} />
                            <b>{name}</b><span>{text}</span>
                          </label>
                        ))}
                      </fieldset>
                      <label className="field">
                        <span>Anything we should know</span>
                        <textarea value={f.notes} onChange={set('notes')} placeholder="Options, service history, modifications, paintwork" />
                      </label>
                      <div className="btn-row">
                        <button type="button" className="btn ghost" onClick={() => go(0)}>Back</button>
                        <button className="btn">Next <Arrow /></button>
                      </div>
                    </form>
                  )}

                  {step === 2 && (
                    <form className="form step-in" key="you" onSubmit={submit}>
                      <p className="value-recap">{[label, f.mileage && `${Number(f.mileage).toLocaleString('en-US')} miles`, PLANS.find(([id]) => id === f.plan)[1].toLowerCase()].filter(Boolean).join(', ')}</p>
                      <label className="field"><span>Name</span><input value={f.name} onChange={set('name')} required autoComplete="name" /></label>
                      <div className="form-row">
                        <label className="field"><span>Email</span><input value={f.email} onChange={set('email')} type="email" required autoComplete="email" /></label>
                        <label className="field"><span>Phone</span><input value={f.phone} onChange={set('phone')} type="tel" autoComplete="tel" /></label>
                      </div>
                      {state && state !== 'busy' && <p className="notice err" role="alert">{state}</p>}
                      <div className="btn-row">
                        <button type="button" className="btn ghost" onClick={() => go(1)}>Back</button>
                        <button className="btn" disabled={state === 'busy'}>{state === 'busy' ? 'Pricing your car' : <>Get my estimate <Arrow /></>}</button>
                      </div>
                      {state === 'busy' && <p className="small quiet" role="status">Checking it against the cars for sale right now. This can take up to a minute.</p>}
                    </form>
                  )}
                </>
              )}
            </div>
          </Reveal>
        </div>
      </main>
      <Footer />
    </>
  )
}
