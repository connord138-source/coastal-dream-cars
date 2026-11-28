import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { SparkRenderer, SplatMesh } from '@sparkjsdev/spark'
import { resolveFile } from '../lib/store'

import { DEFAULT_TRANSFORM } from '../lib/scan'
const DEFAULT_VIEW = { pos: [4.2, 1.5, 4.6], target: [0, 0.6, 0] }

const applyTransform = (mesh, t) => {
  const d = THREE.MathUtils.degToRad
  mesh.rotation.set(d(t.rx), d(t.ry), d(t.rz))
  mesh.scale.setScalar(t.scale)
  mesh.position.set(t.x, t.y, t.z)
}

/**
 * Interactive Gaussian-splat walkthrough of one car.
 * scan = { splat, transform, views: [{ name, pos, target, inside }] }
 */
const Walkthrough = forwardRef(function Walkthrough({ scan, className = '', staff = false }, ref) {
  const host = useRef(null)
  const api = useRef(null)
  const [progress, setProgress] = useState(0)
  const [state, setState] = useState('loading') // loading | ready | error
  const [active, setActive] = useState(null)
  const [help, setHelp] = useState(true)

  useImperativeHandle(ref, () => ({
    getView: () => api.current?.getView(),
    goTo: (v) => api.current?.goTo(v),
  }))

  useEffect(() => {
    const el = host.current
    let disposed = false
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x0c1719)
    el.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(50, 1, 0.02, 200)
    scene.add(new SparkRenderer({ renderer }))

    const start = scan.views?.[0] ?? DEFAULT_VIEW
    camera.position.fromArray(start.pos)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.fromArray(start.target)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.minDistance = 0.02
    controls.maxDistance = 14
    controls.zoomToCursor = true
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    controls.autoRotate = !calm && !staff
    controls.autoRotateSpeed = 0.6

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.fov = w < h ? 78 : 50 // widen on portrait phones so the whole car fits
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    // Camera moves: ease position and target together.
    let fly = null
    const goTo = (view, ms = calm ? 0 : 1100) => {
      controls.autoRotate = false
      const to = { pos: new THREE.Vector3(...view.pos), target: new THREE.Vector3(...view.target) }
      // Inside the cabin the camera stays put and you look around from the seat.
      controls.rotateSpeed = view.inside ? -0.45 : 1
      if (!ms) {
        camera.position.copy(to.pos)
        controls.target.copy(to.target)
        return
      }
      fly = { from: { pos: camera.position.clone(), target: controls.target.clone() }, to, t0: performance.now(), ms }
    }
    const getView = () => ({
      pos: camera.position.toArray().map((n) => +n.toFixed(3)),
      target: controls.target.toArray().map((n) => +n.toFixed(3)),
    })

    // Walking: WASD / arrows move you through the scene, Q and E lower and raise.
    const keys = new Set()
    const onKey = (e) => {
      if (e.target.closest('input, textarea, select')) return
      const k = e.key.toLowerCase()
      if (!['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return
      if (e.type === 'keydown') {
        keys.add(k)
        controls.autoRotate = false
        setHelp(false)
        e.preventDefault()
      } else keys.delete(k)
    }
    el.addEventListener('keydown', onKey)
    el.addEventListener('keyup', onKey)
    const stopSpin = () => { controls.autoRotate = false; setHelp(false); setActive(null) }
    controls.addEventListener('start', stopSpin)

    const fwd = new THREE.Vector3()
    const side = new THREE.Vector3()
    const step = new THREE.Vector3()
    let last = performance.now()
    renderer.setAnimationLoop((now) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      if (fly) {
        const k = Math.min((now - fly.t0) / fly.ms, 1)
        const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
        camera.position.lerpVectors(fly.from.pos, fly.to.pos, e)
        controls.target.lerpVectors(fly.from.target, fly.to.target, e)
        if (k === 1) fly = null
      }
      if (keys.size) {
        camera.getWorldDirection(fwd)
        fwd.y = 0
        fwd.normalize()
        side.crossVectors(fwd, camera.up)
        step.set(0, 0, 0)
        if (keys.has('w') || keys.has('arrowup')) step.add(fwd)
        if (keys.has('s') || keys.has('arrowdown')) step.sub(fwd)
        if (keys.has('d') || keys.has('arrowright')) step.add(side)
        if (keys.has('a') || keys.has('arrowleft')) step.sub(side)
        if (keys.has('e')) step.y += 1
        if (keys.has('q')) step.y -= 1
        step.multiplyScalar(1.6 * dt)
        camera.position.add(step)
        controls.target.add(step)
      }
      controls.update()
      renderer.render(scene, camera)
    })

    let mesh = null
    ;(async () => {
      try {
        let bytes
        if (scan.splat.startsWith('generated:')) {
          bytes = (await import('../lib/testModel')).buildTestModel()
        } else {
          const url = await resolveFile(scan.splat)
          if (!url) throw new Error('missing file')
          const res = await fetch(url)
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const total = +res.headers.get('content-length') || 0
          const reader = res.body.getReader()
          const chunks = []
          let got = 0
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            chunks.push(value)
            got += value.length
            if (total && !disposed) setProgress(got / total)
          }
          bytes = new Uint8Array(got)
          let o = 0
          for (const c of chunks) { bytes.set(c, o); o += c.length }
        }
        if (disposed) return
        const fileName = scan.splat.split('/').pop().split('?')[0]
        mesh = new SplatMesh({ fileBytes: bytes, fileName })
        applyTransform(mesh, scan.transform ?? DEFAULT_TRANSFORM)
        scene.add(mesh)
        await mesh.initialized
        if (!disposed) setState('ready')
      } catch (err) {
        console.error('Walkthrough failed to load', err)
        if (!disposed) setState('error')
      }
    })()

    api.current = { goTo, getView, setTransform: (t) => mesh && applyTransform(mesh, t) }

    return () => {
      disposed = true
      renderer.setAnimationLoop(null)
      ro.disconnect()
      el.removeEventListener('keydown', onKey)
      el.removeEventListener('keyup', onKey)
      controls.dispose()
      mesh?.dispose?.()
      renderer.dispose()
      renderer.domElement.remove()
    }
    // The scene is rebuilt only when a different scan file is shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan.splat])

  // Live calibration from the staff editor.
  useEffect(() => {
    api.current?.setTransform(scan.transform ?? DEFAULT_TRANSFORM)
  }, [scan.transform])

  const fullscreen = () => {
    const el = host.current.parentElement
    if (document.fullscreenElement) document.exitFullscreen()
    else el.requestFullscreen?.().catch(() => {})
  }

  return (
    <div className={`walk ${className}`}>
      <div
        ref={host}
        className="walk-canvas"
        tabIndex={0}
        role="application"
        aria-label="3D walkthrough. Drag to look around, scroll to zoom, W A S D to walk."
      />
      {state === 'loading' && (
        <div className="walk-status" role="status">
          <span>Loading the scan</span>
          <div className="walk-bar"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
        </div>
      )}
      {state === 'error' && (
        <div className="walk-status" role="alert">
          <span>This scan could not be loaded. The photos below show the same car.</span>
        </div>
      )}
      {state === 'ready' && (
        <>
          {scan.views?.length > 0 && (
            <div className="walk-views" role="group" aria-label="Jump to a view">
              {scan.views.map((v, i) => (
                <button
                  key={v.name + i}
                  className={active === i ? 'is-on' : ''}
                  onClick={() => { api.current.goTo(v); setActive(i); setHelp(false) }}
                >
                  {v.name}
                </button>
              ))}
            </div>
          )}
          {help && (
            <p className="walk-help">
              Drag to look around. Scroll or pinch to move closer. <span className="keys-only">W A S D to walk.</span>
            </p>
          )}
          <button className="walk-full" onClick={fullscreen}>Full screen</button>
        </>
      )}
    </div>
  )
})

export default Walkthrough
