import { useEffect, useRef, useState } from 'react'
import Photo from './Photo'
import { Arrow, clamp, drive, range, reducedMotion, TLink } from '../lib/motion'
import { money, title } from '../lib/store'

const FOCUS = 0.62       // the focus line, as a fraction of the screen width (right of centre)
const SVH_PER_CARD = 65  // how much scrolling each car gets

const two = (n) => String(n).padStart(2, '0')

/**
 * The home page's scroll moment: scrolling walks you down the line of cars on the lot.
 * The section is tall and its child is pinned; progress through it slides the track sideways.
 */
export default function LotReel({ cars, total }) {
  const stage = useRef(null)
  const track = useRef(null)
  const bar = useRef(null)
  const [now, setNow] = useState(0)

  useEffect(() => {
    const cardEls = [...track.current.children]
    const drift = !reducedMotion() // the slide stays under reduced motion (it is the scrollbar); the inner drift goes
    let current = -1
    return drive(stage.current, (p) => {
      const vw = window.innerWidth
      const k = range(p, 0.04, 0.96)
      const tr = track.current
      // offsetLeft is the untransformed layout position, so it stays put while the track moves.
      const travel = Math.max(0, tr.offsetLeft + tr.scrollWidth - vw * 0.94)
      tr.style.transform = `translate3d(${-k * travel}px, 0, 0)`

      const focus = vw < 768 ? 0.5 : FOCUS
      const rects = cardEls.map((c) => c.getBoundingClientRect()) // read everything, then write
      let nearest = 0
      let best = Infinity
      rects.forEach((r, i) => {
        const off = (r.left + r.width / 2 - vw * focus) / vw
        const far = clamp(Math.abs(off) * 1.6)
        cardEls[i].style.opacity = String(1 - far * 0.6)
        cardEls[i].style.transform = `scale(${1 - far * 0.07})`
        const img = drift && cardEls[i].querySelector('img')
        if (img) img.style.transform = `translate3d(${off * -60}px, 0, 0) scale(1.15)` // the photo drifts in its frame
        if (Math.abs(off) < best) { best = Math.abs(off); nearest = i }
      })
      bar.current.style.transform = `scaleX(${k})`
      // The readout is the only thing that goes through React, and only when the car changes.
      if (nearest !== current) { current = nearest; setNow(nearest) }
    })
  }, [cars])

  const shown = cars[Math.min(now, cars.length - 1)]

  return (
    <section className="stage" id="lot" ref={stage} style={{ height: `${(cars.length + 1) * SVH_PER_CARD}svh` }} aria-labelledby="lot-title">
      <div className="stage-pin reel">
        <div className="reel-intro">
          <h2 id="lot-title">On the lot</h2>
          <p className="reel-now" aria-hidden="true">{title(shown)}<span>{money(shown.price)}</span></p>
          <p className="hud reel-count" aria-hidden="true">
            <span><b>{two(Math.min(now, cars.length - 1) + 1)}</b> / {two(cars.length)}</span>
            <span className="bar"><i ref={bar} /></span>
          </p>
          <TLink className="more" to="/inventory">All {total} cars <Arrow /></TLink>
        </div>
        <ol className="reel-track" ref={track}>
          {/* Photos are fetched up front so a card never arrives at the focus line empty. */}
          {cars.map((v, i) => (
            <li className="reel-card" key={v.id}>
              <TLink to={`/inventory/${v.slug}`}>
                <div className="reel-frame" style={{ viewTransitionName: `car-${v.slug}` }}>
                  <Photo photo={v.photos?.[0]} alt={`${title(v)}, ${v.exterior}`} loading="eager" decoding="sync" draggable={false} />
                </div>
                <div className="reel-cap">
                  <span className="hud">{two(i + 1)} · {v.year} {v.make}</span>
                  <b>{[v.model, v.trim].filter(Boolean).join(' ')}</b>
                  <span>{money(v.price)}</span>
                </div>
              </TLink>
            </li>
          ))}
          <li className="reel-card reel-end">
            <TLink to="/inventory">
              <span className="hud">{two(total)} cars on the lot</span>
              <b>See them all</b>
              <Arrow />
            </TLink>
          </li>
        </ol>
      </div>
    </section>
  )
}
