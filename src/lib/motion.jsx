import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- smooth scrolling ---------- */

let lenis = null

/** Eased wheel scrolling for the public site. Touch devices keep their native scroll. */
export function startSmoothScroll() {
  if (lenis || reducedMotion()) return () => {}
  lenis = new Lenis({ lerp: 0.12 })
  let frame
  const tick = (t) => { lenis.raf(t); frame = requestAnimationFrame(tick) }
  frame = requestAnimationFrame(tick)
  return () => { cancelAnimationFrame(frame); lenis.destroy(); lenis = null }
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

/**
 * Writes how far an element has travelled through the viewport to `--p` on it:
 * 0 as its top reaches the bottom of the screen, 1 as its bottom leaves the top.
 * CSS does the rest. Idle while the element is off screen.
 */
export function useScrollVar(ref) {
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    let frame = 0
    let live = false
    const write = () => {
      frame = 0
      const r = el.getBoundingClientRect()
      const p = (window.innerHeight - r.top) / (window.innerHeight + r.height)
      el.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(4))
    }
    const onScroll = () => { if (live && !frame) frame = requestAnimationFrame(write) }
    const io = new IntersectionObserver(([e]) => { live = e.isIntersecting; onScroll() }, { rootMargin: '10% 0px' })
    io.observe(el)
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { io.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll) }
  }, [ref])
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
