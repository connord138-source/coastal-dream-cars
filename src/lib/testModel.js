// Builds a synthetic test model in the browser, in the .splat byte layout
// (32 bytes per point: position, scale, colour, rotation). It is a stand-in
// for trying the walkthrough tools before a real scan exists. Not a real car.

function rng(seed) {
  let a = seed
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const clamp01 = (x) => Math.min(1, Math.max(0, x))
const S = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
const belt = (x) => 0.6 + 0.34 * S(2.3, 1.0, x) - 0.1 * S(-1.5, -2.3, x) + 0.03 * S(1.0, -1.5, x)
const roof = (x) => 0.44 * S(1.05, 0.15, x) * S(-1.95, -0.9, x)
const halfW = (x) => 0.96 - 0.2 * S(1.5, 2.3, x) ** 1.5 - 0.14 * S(-1.7, -2.3, x) ** 1.5
const BOT = 0.24

export function buildTestModel() {
  const r = rng(7)
  const N_BODY = 170000, N_WHEEL = 36000, N_FLOOR = 26000
  const n = N_BODY + N_WHEEL + N_FLOOR
  const buf = new ArrayBuffer(n * 32)
  const f32 = new Float32Array(buf)
  const u8 = new Uint8Array(buf)
  let i = 0
  const put = (x, y, z, sx, sy, sz, cr, cg, cb, alpha) => {
    const o = i * 8
    f32[o] = x; f32[o + 1] = y; f32[o + 2] = z
    f32[o + 3] = sx; f32[o + 4] = sy; f32[o + 5] = sz
    const b = i * 32 + 24
    u8[b] = 255 * clamp01(cr) ** (1 / 2.2); u8[b + 1] = 255 * clamp01(cg) ** (1 / 2.2); u8[b + 2] = 255 * clamp01(cb) ** (1 / 2.2); u8[b + 3] = alpha
    u8[b + 4] = 255; u8[b + 5] = 128; u8[b + 6] = 128; u8[b + 7] = 128
    i++
  }
  const L = [0.35, 0.8, 0.45].map((v) => v / Math.hypot(0.35, 0.8, 0.45))
  const paint = [0.07, 0.2, 0.25], hi = [0.55, 0.78, 0.82]

  for (let k = 0; k < N_BODY; k++) {
    const x = -2.3 + 4.6 * r(), th = 2 * Math.PI * r()
    const b = belt(x), rf = roof(x), w = halfW(x)
    const top = b + rf, yc = (top + BOT) / 2, hh = (top - BOT) / 2
    const c = Math.cos(th), s = Math.sin(th)
    let y = yc + hh * Math.sign(s) * Math.sqrt(Math.abs(s))
    let z = w * Math.sign(c) * Math.sqrt(Math.abs(c))
    const above = rf > 0.02 ? clamp01((y - b) / Math.max(rf, 1e-3)) : 0
    z *= 1 - 0.24 * above
    const endF = S(2.0, 2.3, x), endR = S(-2.05, -2.3, x)
    y = yc + (y - yc) * (1 - 0.35 * endF - 0.2 * endR)
    let nx = 0.5 * (endF - endR), ny = (s * s * s) / hh, nz = (c * c * c) / w
    const nl = Math.hypot(nx, ny, nz) + 1e-9
    nx /= nl; ny /= nl; nz /= nl
    const lam = clamp01(nx * L[0] + ny * L[1] + nz * L[2])
    let col = paint.map((p, j) => p * (0.35 + 0.9 * lam) + hi[j] * lam ** 14 * 0.9)
    const glass = above > 0.12 && above < 0.86 && rf > 0.12
    if (glass) {
      const g = 0.35 * lam ** 10
      col = Math.abs(x) < 0.05 && Math.abs(z) > 0.3 ? paint.map((p) => p * 0.6) : [0.02 + g, 0.035 + g, 0.04 + g]
    }
    if (x > 2.12 && y > 0.52 && y < 0.62 && Math.abs(z) > 0.3) col = [0.95, 0.97, 1]
    if (x < -2.2 && y > 0.7 && y < 0.76) col = [0.85, 0.08, 0.06]
    if (y < 0.34) col = col.map((v) => v * 0.3)
    const sc = 0.016 * (0.8 + 0.45 * r())
    put(x, y, z, sc, sc, sc, col[0], col[1], col[2], 255)
  }

  for (const wx of [1.42, -1.38]) {
    for (const wz of [0.9, -0.9]) {
      for (let k = 0; k < N_WHEEL / 4; k++) {
        let rad = Math.sqrt(r()) * 0.37
        const a = 2 * Math.PI * r(), face = r() < 0.55
        const z = face ? wz + Math.sign(wz) * 0.02 : wz - Math.sign(wz) * 0.24 * r()
        if (!face) rad = 0.37
        let col = [0.025, 0.025, 0.025]
        if (face && rad < 0.27) {
          const spoke = a % ((2 * Math.PI) / 5) < 0.28 || rad < 0.07 || rad > 0.245
          col = spoke ? [0.55, 0.57, 0.6] : [0.06, 0.06, 0.065]
        }
        const sc = 0.012 * (0.8 + 0.45 * r())
        put(wx + rad * Math.cos(a), 0.37 + rad * Math.sin(a), z, sc, sc, sc, col[0], col[1], col[2], 255)
      }
    }
  }

  for (let k = 0; k < N_FLOOR; k++) {
    const rad = Math.sqrt(r()) * 6.5, a = 2 * Math.PI * r()
    const x = rad * Math.cos(a), z = rad * Math.sin(a)
    const shadow = Math.exp(-((x / 2.4) ** 4 + (z / 1.05) ** 4))
    const g = 0.17 * (1 - rad / 6.5) ** 1.3 * (1 - 0.85 * shadow)
    const sc = 0.085 * (0.8 + 0.45 * r())
    put(x, 0, z, sc, 0.004, sc, g * 0.9, g, g * 1.02, 200)
  }
  return new Uint8Array(buf)
}
