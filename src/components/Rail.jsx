import { useEffect, useRef, useState } from 'react'
import { Arrow } from '../lib/motion'

/** A horizontal run of cards: swipe on a phone, drag or use the arrows with a mouse. */
export default function Rail({ label, children }) {
  const track = useRef(null)
  const drag = useRef(null)
  const [edge, setEdge] = useState({ start: true, end: false, fill: 0 })

  const measure = () => {
    const el = track.current
    if (!el) return
    const max = el.scrollWidth - el.clientWidth
    setEdge({ start: el.scrollLeft < 4, end: el.scrollLeft > max - 4, fill: max > 0 ? el.scrollLeft / max : 1 })
  }
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [children])

  const step = (dir) => {
    const el = track.current
    const card = el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth
    el.scrollBy({ left: dir * (card + 24) * Math.max(1, Math.floor(el.clientWidth / (card + 24))), behavior: 'smooth' })
  }

  // Mouse drag. Touch already scrolls natively.
  const down = (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    drag.current = { x: e.clientX, left: track.current.scrollLeft, moved: false }
  }
  const move = (e) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) > 6) { d.moved = true; track.current.classList.add('dragging') }
    if (d.moved) track.current.scrollLeft = d.left - dx
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (!d?.moved) return
    track.current.classList.remove('dragging')
    // Swallow the click that ends a drag so it does not open a car.
    const stop = (ev) => { ev.preventDefault(); ev.stopPropagation() }
    window.addEventListener('click', stop, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50)
  }

  return (
    <div className="rail">
      <div
        className="rail-track" ref={track} role="group" aria-label={label} tabIndex={0}
        onScroll={measure} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up}
        onDragStart={(e) => e.preventDefault()}
      >
        {children}
      </div>
      <div className="rail-foot wrap">
        <div className="rail-bar" aria-hidden="true"><i style={{ transform: `scaleX(${0.12 + edge.fill * 0.88})` }} /></div>
        <button className="round" onClick={() => step(-1)} disabled={edge.start} aria-label="Previous cars"><Arrow dir="left" /></button>
        <button className="round" onClick={() => step(1)} disabled={edge.end} aria-label="More cars"><Arrow /></button>
      </div>
    </div>
  )
}
