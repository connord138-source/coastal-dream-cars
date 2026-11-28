import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- the scroll engine ---------- */
// One requestAnimationFrame loop runs the page: Lenis advances first, then every scroll-driven
// section reads its own position and writes styles straight onto its elements. Nothing a
// section does while scrolling goes through React state, so the page never re-renders mid-scroll.

let lenis = null
let running = false
const frames = new Set()

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v))
/** Where v sits between a and b, clamped to 0..1. The unit every scroll beat is written in. */
export const range = (v, a, b) => clamp((v - a) / (b - a))

/** Start the loop for the public site. Wheel scrolling is eased unless the visitor prefers reduced motion. */
export function startSmoothScroll() {
  if (running) return () => {}
  running = true
  if (!reducedMotion()) lenis = new Lenis({ lerp: 0.09 })
  let frame
  const tick = (t) => { lenis?.raf(t); frames.forEach((fn) => fn(t)); frame = requestAnimationFrame(tick) }
  frame = requestAnimationFrame(tick)
  return () => { cancelAnimationFrame(frame); lenis?.destroy(); lenis = null; running = false }
}

export function onFrame(fn) {
  frames.add(fn)
  return () => frames.delete(fn)
}

/**
 * Run render(p) for a tall section whose child is pinned with position: sticky. p is 0 when the
 * section's top meets the top of the screen and 1 as the pinned child is about to let go.
 * Only runs while the section is on screen and only when p has moved.
 */
export function drive(section, render) {
  let last = -1
  return onFrame(() => {
    const rect = section.getBoundingClientRect()
    const vh = window.innerHeight
    if (rect.bottom < 0 || rect.top > vh) return
    const p = clamp(-rect.top / Math.max(1, rect.height - vh))
    if (Math.abs(p - last) < 0.00005) return
    last = p
    render(p)
  })
}

export function jumpTo(target) {
  if (lenis) { lenis.resize(); lenis.scrollTo(target, { immediate: true, force: true }) }
  else if (typeof target === 'number') window.scrollTo(0, target)
  else target.scrollIntoView()
}

export function glideTo(el) {
  // Lenis caches the page height; refresh it in case the page has just grown.
  if (lenis) { lenis.resize(); lenis.scrollTo(el, { offset: -96, duration: 1.1 }) }
  else el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' })
}

export function lockScroll(on) {
  document.documentElement.classList.toggle('locked', on)
  if (!lenis) return
  if (on) lenis.stop()
  else lenis.start()
}

/* ---------- page transitions ---------- */

let settle = null
/** Called once the new route has rendered, so the browser can animate old page to new. */
export function routeSettled() {
  settle?.()
  settle = null
}

export function transitionTo(navigate, to) {
  if (!document.startViewTransition || reducedMotion()) return navigate(to)
  document.startViewTransition(() => new Promise((resolve) => {
    settle = resolve
    navigate(to)
    setTimeout(resolve, 600)
  }))
}

/** A link that morphs the page instead of cutting to it. */
export function TLink({ to, onClick, ...rest }) {
  const navigate = useNavigate()
  return (
    <Link
      to={to}
      {...rest}
      onClick={(e) => {
        onClick?.(e)
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        transitionTo(navigate, to)
      }}
    />
  )
}

/** Run a state change inside a view transition so a grid reflows instead of jumping. */
export function withTransition(change) {
  if (!document.startViewTransition || reducedMotion()) return change()
  document.startViewTransition(() => flushSync(change))
}

/* ---------- reveal on scroll ---------- */

export function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...rest }) {
  const ref = useRef(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); io.disconnect() }
    }, { rootMargin: '0px 0px -6% 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <Tag ref={ref} className={`reveal ${seen ? 'in' : ''} ${className}`} style={{ '--d': `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  )
}

/** A hairline across the top of the screen that fills as the page is read. */
export function ScrollProgress() {
  const bar = useRef(null)
  useEffect(() => {
    let frame = 0
    const write = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      bar.current.style.transform = `scaleX(${max > 0 ? Math.min(1, window.scrollY / max) : 0})`
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(write) }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [])
  return <div className="progress" aria-hidden="true"><i ref={bar} /></div>
}

export function Arrow({ dir = 'right' }) {
  return (
    <svg className={`arrow ${dir}`} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
      <path d="M4 10h11M10.5 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
