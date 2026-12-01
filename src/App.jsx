import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { glideTo, jumpTo, routeSettled, ScrollProgress, startSmoothScroll } from './lib/motion'
import Concierge from './components/Concierge'
import LeadOffer from './components/LeadOffer'
import { DEMO } from './lib/store'
import Home from './pages/Home'
import Inventory from './pages/Inventory'
import Vehicle from './pages/Vehicle'
import Value from './pages/Value'
import { About, Contact, PreviouslySold } from './pages/Simple'
import { AppointmentPick } from './pages/Appointments'
import { DepositPage } from './pages/Deposits'
import { CreditApplication } from './pages/Credit'
import { DetailingBooking, DetailingPage } from './pages/Detailing'

// Staff tools are loaded only when someone opens /admin.
const Staff = lazy(() => import('./pages/Staff'))

function ScrollTop() {
  const { pathname, hash } = useLocation()
  useLayoutEffect(() => {
    if (!hash) jumpTo(0)
    routeSettled()
  }, [pathname, hash])
  useEffect(() => {
    if (!hash) return
    // The target may still be rendering (inventory loads first), so give it a moment.
    const t = setTimeout(() => {
      const target = document.getElementById(hash.slice(1))
      if (target) glideTo(target)
    }, 250)
    return () => clearTimeout(t)
  }, [pathname, hash])
  return null
}

export default function App() {
  const staff = /^\/(admin|staff|login)/.test(useLocation().pathname)
  useEffect(() => (staff ? undefined : startSmoothScroll()), [staff])
  return (
    <>
      <ScrollTop />
      {!staff && <ScrollProgress />}
      {!staff && !DEMO && <Concierge />}
      {!staff && !DEMO && <LeadOffer />}
      <Suspense fallback={null}>
        {/* Public addresses match the old site, so existing links and search results keep working. */}
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/inventory/:slug" element={<Vehicle />} />
          <Route path="/previously-sold" element={<PreviouslySold />} />
          <Route path="/sell-your-car" element={<Value />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/appointment/:token/pick" element={<AppointmentPick />} />
          <Route path="/detailing" element={<DetailingPage />} />
          <Route path="/detailing/booking/:token" element={<DetailingBooking />} />
          <Route path="/detailing/cancel/:token" element={<DetailingBooking />} />
          <Route path="/credit-application" element={<CreditApplication />} />
          <Route path="/deposit/:token" element={<DepositPage />} />
          <Route path="/admin/*" element={<Staff />} />
          <Route path="/value" element={<Navigate to="/sell-your-car" replace />} />
          <Route path="/sell" element={<Navigate to="/sell-your-car" replace />} />
          <Route path="/staff/*" element={<Navigate to="/admin" replace />} />
          <Route path="/login" element={<Navigate to="/admin" replace />} />
          <Route path="*" element={<Inventory />} />
        </Routes>
      </Suspense>
    </>
  )
}
