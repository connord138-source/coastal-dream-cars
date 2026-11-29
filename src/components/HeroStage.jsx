import { useEffect, useRef } from 'react'

// The hero's photo stage, drawn in WebGL: each featured car is a texture on one
// full-screen quad. The shader handles cover-fit, a slow push-in, a little
// cursor parallax and the glassy wipe between cars. Plain WebGL, no library,
// so the home page does not pay for the 3D engine the walkthroughs use.

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }'
const FRAG = `
precision mediump float;
uniform sampler2D ta, tb;
uniform vec2 res, sa, sb, mouse;
uniform float mixv, za, zb, time;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
// Map screen uv to image uv so the photo covers the canvas, then zoom about the centre.
vec2 cover(vec2 uv, vec2 img, float zoom){
  float rs = res.x / res.y, ri = img.x / img.y;
  vec2 s = rs > ri ? vec2(1., ri / rs) : vec2(rs / ri, 1.);
  return (uv - .5) * s / zoom + .5;
}
void main(){
  vec2 uv = gl_FragCoord.xy / res;
  vec2 drift = mouse * vec2(-.012, .008);
  // The wipe travels right to left with an uneven, slightly liquid edge.
  float n = noise(uv * vec2(2.5, 5.) + time * .15);
  float edge = (1. - uv.x) * .75 + n * .25;
  // Mapped so the wipe is fully off screen at rest (0) and fully across at the end (1).
  float f = smoothstep(edge - .22, edge + .02, mixv * 1.3 - .25);
  float band = f * (1. - f) * 4.;
  vec2 ua = cover(uv, sa, 1.06 + za * .07) + drift + vec2(band * .03, 0.);
  vec2 ub = cover(uv, sb, 1.06 + zb * .07) + drift - vec2((1. - f) * .06, 0.);
  // Split the colour channels a touch inside the moving band.
  float sp = band * .002;
  vec3 a = vec3(texture2D(ta, ua + vec2(sp, 0.)).r, texture2D(ta, ua).g, texture2D(ta, ua - vec2(sp, 0.)).b);
  vec3 b = vec3(texture2D(tb, ub + vec2(sp, 0.)).r, texture2D(tb, ub).g, texture2D(tb, ub - vec2(sp, 0.)).b);
  vec3 col = mix(a, b, f);
  // A faint pool of light follows the cursor, like a hand torch over paint.
  vec2 d = (uv - (mouse * .5 + .5)) * vec2(res.x / res.y, 1.);
  col += .07 * smoothstep(.55, 0., length(d)) * col;
  gl_FragColor = vec4(col, 1.);
}`

const FADE = 1500 // ms for one car to give way to the next
const HOLD = 9000 // ms over which a car's push-in plays out

export const canStage = () => {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false
    return !!document.createElement('canvas').getContext('webgl')
  } catch { return false }
}

export default function HeroStage({ photos, at, label, onFail }) {
  const canvas = useRef(null)
  const api = useRef(null)

  useEffect(() => {
    const el = canvas.current
    const gl = el.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
    if (!gl) { onFail(); return }

    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
    const vs = shader(gl.VERTEX_SHADER, VERT), fs = shader(gl.FRAGMENT_SHADER, FRAG)
    const prog = gl.createProgram()
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { onFail(); return }
    gl.useProgram(prog)
    const quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const u = Object.fromEntries(['ta', 'tb', 'res', 'sa', 'sb', 'mouse', 'mixv', 'za', 'zb', 'time'].map((n) => [n, gl.getUniformLocation(prog, n)]))
    gl.uniform1i(u.ta, 0); gl.uniform1i(u.tb, 1)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)

    let dead = false
    const textures = new Map() // photo index -> Promise<{ tex, w, h }>
    const load = (i) => {
      if (!textures.has(i)) {
        textures.set(i, new Promise((resolve, reject) => {
          const img = new Image()
          img.crossOrigin = 'anonymous'
          img.onload = () => {
            if (dead) return
            const tex = gl.createTexture()
            gl.bindTexture(gl.TEXTURE_2D, tex)
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
            resolve({ tex, w: img.naturalWidth, h: img.naturalHeight })
          }
          img.onerror = reject
          img.src = photos[i]
        }))
      }
      return textures.get(i)
    }

    const s = { cur: null, next: null, since: 0, fadeFrom: 0, mouse: [0, 0], aim: [0, 0], visible: true, frame: 0 }

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr)
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; gl.viewport(0, 0, w, h) }
    }
    const draw = (now) => {
      s.frame = 0
      if (dead || !s.cur) return
      size()
      s.mouse[0] += (s.aim[0] - s.mouse[0]) * 0.06
      s.mouse[1] += (s.aim[1] - s.mouse[1]) * 0.06
      let mixv = 0
      if (s.next) {
        const t = Math.min(1, (now - s.fadeFrom) / FADE)
        mixv = t * t * (3 - 2 * t)
        if (t >= 1) { s.cur = s.next; s.next = null; s.since = s.fadeFrom; mixv = 0 }
      }
      const a = s.cur, b = s.next ?? s.cur
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex)
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex)
      gl.uniform2f(u.res, el.width, el.height)
      gl.uniform2f(u.sa, a.w, a.h); gl.uniform2f(u.sb, b.w, b.h)
      gl.uniform2f(u.mouse, s.mouse[0], s.mouse[1])
      gl.uniform1f(u.mixv, mixv)
      gl.uniform1f(u.za, 1 - Math.min(1, (now - s.since) / HOLD))
      gl.uniform1f(u.zb, 1 - Math.min(1, (now - s.fadeFrom) / HOLD))
      gl.uniform1f(u.time, now / 1000)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      queue()
    }
    // Only draw while the hero is on screen and the tab is in front.
    const queue = () => { if (!s.frame && s.visible && !document.hidden && !dead) s.frame = requestAnimationFrame(draw) }

    api.current = {
      show(i) {
        load(i).then((t) => {
          if (dead) return
          const now = performance.now()
          if (!s.cur) { s.cur = t; s.since = now; el.classList.add('on') }
          else if (t !== s.cur) { if (s.next) { s.cur = s.next; s.since = s.fadeFrom } s.next = t; s.fadeFrom = now }
          queue()
          if (photos.length > 1) load((i + 1) % photos.length).catch(() => {})
        }).catch(() => { if (!dead) onFail() })
      },
    }

    const onMove = (e) => {
      const r = el.getBoundingClientRect()
      s.aim = [((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2]
    }
    const onLost = (e) => { e.preventDefault(); onFail() }
    const io = new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; queue() })
    io.observe(el)
    window.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('visibilitychange', queue)
    el.addEventListener('webglcontextlost', onLost)

    return () => {
      dead = true
      cancelAnimationFrame(s.frame)
      io.disconnect()
      window.removeEventListener('pointermove', onMove)
      document.removeEventListener('visibilitychange', queue)
      el.removeEventListener('webglcontextlost', onLost)
      textures.forEach((p) => p.then((t) => gl.deleteTexture(t.tex)).catch(() => {}))
      gl.deleteBuffer(quad); gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs)
      api.current = null
    }
    // The stage is rebuilt only when the set of photos changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photos.join('|')])

  useEffect(() => { api.current?.show(at) }, [at, photos])

  return <canvas ref={canvas} className="hero-gl" role="img" aria-label={label} />
}
