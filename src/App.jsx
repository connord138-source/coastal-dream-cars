import { lazy, Suspense, useEffect, useLayoutEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { glideTo, jumpTo, routeSettled, ScrollProgress, startSmoothScroll } from './lib/motion'
import Home from './pages/Home'
import Inventory from './pages/Inventory'
import Vehicle from './pages/Vehicle'
import Value from './pages/Value'

// Staff tools are loaded only when someone opens /staff.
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
  const staff = useLocation().pathname.startsWith('/staff')
  useEffect(() => (staff ? undefined : startSmoothScroll()), [staff])
  return (
    <>
      <ScrollTop />
      {!staff && <ScrollProgress />}
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/inventory/:slug" element={<Vehicle />} />
          <Route path="/value" element={<Value />} />
          <Route path="/sell" element={<Navigate to="/value" replace />} />
          <Route path="/staff/*" element={<Staff />} />
          <Route path="*" element={<Inventory />} />
        </Routes>
      </Suspense>
    </>
  )
}
