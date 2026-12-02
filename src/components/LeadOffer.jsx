import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Arrow } from '../lib/motion'
import { sendInquiry } from '../lib/store'

const SEEN = 'cdc.offer.seen'
const WAIT = 12000   // long enough to have looked at a car first
const seen = () => { try { return localStorage.getItem(SEEN) === '1' } catch { return true } }
const remember = () => { try { localStorage.setItem(SEEN, '1') } catch { /* private window */ } }

/**
 * The old site's "$295 off" lead offer. There it was a full-screen popup eight seconds in; here it
 * is a card in the corner that does not block the page. Shown once per browser, on the home page
 * (once the banner is out of view) and the inventory, and never again after it is closed or sent.
 */
export default function LeadOffer() {
  const { pathname } = useLocation()
  const here = pathname === '/' || pathname === '/inventory'
  const [open, setOpen] = useState(false)
  const [state, setState] = useState(null)   // null | 'busy' | 'sent' | an error message
  useEffect(() => {
    if (!here || seen()) return
    // On the home page it also waits until the banner has scrolled away, so it never sits on the headline.
    const clear = () => pathname !== '/' || window.scrollY > window.innerHeight * 0.6
    let due = false
    // Checked again each time: once it has been closed or sent, a later scroll must not bring it back.
    const show = () => { if (due && !seen() && clear()) setOpen(true) }
    const t = setTimeout(() => { due = true; show() }, WAIT)
    window.addEventListener('scroll', show, { passive: true })
    return () => { clearTimeout(t); window.removeEventListener('scroll', show) }
  }, [here, pathname])
  // Esc closes it, like any dialog.
  useEffect(() => {
    if (!open) return
    const key = (e) => { if (e.key === 'Escape') { remember(); setOpen(false) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  if (!open || (!here && state !== 'sent')) return null
  const close = () => { remember(); setOpen(false) }
  const submit = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.currentTarget))
    setState('busy')
    try {
      await sendInquiry({ vehicle: 'Website popup', name: f.name, email: f.email, phone: f.phone, message: 'Asked for the $295 off offer from the website.' })
      remember()
      setState('sent')
    } catch {
      setState('That did not send. Try again, or call us.')
    }
  }
  return (
    <aside className="offer" role="dialog" aria-label="An offer from Coastal Dream Cars">
      <button className="offer-x" onClick={close} aria-label="Close">×</button>
      {state === 'sent' ? (
        <>
          <p className="hud">Done</p>
          <h2>Your $295 credit is locked in.</h2>
          <p className="small quiet">We will be in touch to help find your car.</p>
          <div><button className="btn sm ghost" onClick={() => setOpen(false)}>Keep browsing</button></div>
        </>
      ) : (
        <form onSubmit={submit}>
          <p className="hud">For new customers</p>
          <h2>$295 off your purchase.</h2>
          <p className="small quiet">Looking, or shopping? Our inventory is small on purpose. Tell us what you are after and we will find it.</p>
          <input name="name" required placeholder="First name" autoComplete="given-name" aria-label="First name" />
          <input name="email" type="email" required placeholder="Email" autoComplete="email" aria-label="Email" />
          <input name="phone" type="tel" required placeholder="Phone" autoComplete="tel" aria-label="Phone" />
          {state && state !== 'busy' && <p className="notice err small" role="alert">{state}</p>}
          <button className="btn sm" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : <>Claim the $295 credit <Arrow /></>}</button>
          <p className="offer-fine">We only get in touch about finding your car.</p>
        </form>
      )}
    </aside>
  )
}
