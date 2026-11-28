import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import Home from './pages/Home'
import Inventory from './pages/Inventory'
import Vehicle from './pages/Vehicle'
import Sell from './pages/Sell'

// Staff tools are loaded only when someone opens /staff.
const Staff = lazy(() => import('./pages/Staff'))

function ScrollTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

export default function App() {
  return (
    <>
      <ScrollTop />
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/inventory/:slug" element={<Vehicle />} />
          <Route path="/sell" element={<Sell />} />
          <Route path="/staff/*" element={<Staff />} />
          <Route path="*" element={<Inventory />} />
        </Routes>
      </Suspense>
    </>
  )
}
