import { useEffect, useState } from 'react'
import { glideTo } from '../lib/motion'

/** Section markers down the right edge of a long page. Shows where you are and jumps on click. */
export default function SideNav({ items }) {
  const [active, setActive] = useState(null)
  const ids = items.map(([id]) => id).join()
  useEffect(() => {
    const els = ids.split(',').map((id) => document.getElementById(id)).filter(Boolean)
    // A section counts as current while it crosses the middle of the screen.
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id) })
      if (window.scrollY < window.innerHeight * 0.5) setActive(null)
    }, { rootMargin: '-50% 0px -50% 0px' })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [ids])
  return (
    <nav className={`sidenav ${active ? 'on' : ''}`} aria-label="On this page">
      {items.map(([id, label]) => (
        <a
          key={id} href={`#${id}`} aria-current={active === id ? 'true' : undefined}
          onClick={(e) => { e.preventDefault(); const el = document.getElementById(id); if (el) glideTo(el) }}
        >
          <span>{label}</span><i />
        </a>
      ))}
    </nav>
  )
}
