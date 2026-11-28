"""Builds public/demo/sample-scan.splat: a synthetic stand-in used to exercise
the walkthrough viewer before a real walkaround scan exists. Not a real car."""
import numpy as np
rng = np.random.default_rng(7)
S = lambda a, b, x: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))

def belt(x):
    return 0.60 + 0.34 * S(2.3, 1.0, x) - 0.10 * S(-1.5, -2.3, x) + 0.03 * S(1.0, -1.5, x)
def roof(x):
    up = S(1.05, 0.15, x) * S(-1.95, -0.9, x)
    return 0.44 * up
def halfw(x):
    return 0.96 - 0.20 * S(1.5, 2.3, x) ** 1.5 - 0.14 * S(-1.7, -2.3, x) ** 1.5
BOT = 0.24

def body(n):
    x = rng.uniform(-2.3, 2.3, n); th = rng.uniform(0, 2 * np.pi, n)
    b, r, w = belt(x), roof(x), halfw(x)
    top = b + r; yc = (top + BOT) / 2; hh = (top - BOT) / 2
    p = 4.0
    c, s = np.cos(th), np.sin(th)
    y = yc + hh * np.sign(s) * np.abs(s) ** (2 / p)
    z = w * np.sign(c) * np.abs(c) ** (2 / p)
    above = np.clip((y - b) / np.maximum(r, 1e-3), 0, 1) * (r > 0.02)
    z *= 1 - 0.24 * above                       # tumblehome
    # nose and tail caps
    endf = S(2.0, 2.3, x); endr = S(-2.05, -2.3, x)
    y = yc + (y - yc) * (1 - 0.35 * endf - 0.2 * endr)
    nrm = np.stack([0.5 * (endf - endr), s * np.abs(s) ** (p - 2) / hh, c * np.abs(c) ** (p - 2) / w], 1)
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
    L = np.array([0.35, 0.8, 0.45]); L /= np.linalg.norm(L)
    lam = np.clip(nrm @ L, 0, 1)
    paint = np.array([0.07, 0.20, 0.25]); hi = np.array([0.55, 0.78, 0.82])
    col = paint * (0.35 + 0.9 * lam[:, None]) + hi * (lam[:, None] ** 14) * 0.9
    glass = (above > 0.12) & (above < 0.86) & (r > 0.12)
    pillar = glass & ((np.abs(x - 0.0) < 0.05) & (np.abs(z) > 0.3))
    col[glass] = np.array([0.02, 0.035, 0.04]) + 0.35 * (lam[glass, None] ** 10)
    col[pillar] = paint * 0.6
    front = (x > 2.12) & (y > 0.52) & (y < 0.62) & (np.abs(z) > 0.3); col[front] = [0.95, 0.97, 1.0]
    rear = (x < -2.2) & (y > 0.70) & (y < 0.76); col[rear] = [0.85, 0.08, 0.06]
    under = y < 0.34; col[under] *= 0.3
    return np.stack([x, y, z], 1), col

def wheels(n):
    pts, cols = [], []
    for wx in (1.42, -1.38):
        for wz in (0.90, -0.90):
            m = n // 4
            rad = np.sqrt(rng.uniform(0, 1, m)) * 0.37; a = rng.uniform(0, 2 * np.pi, m)
            face = rng.uniform(0, 1, m) < 0.55
            zz = np.where(face, wz + np.sign(wz) * 0.02, wz - np.sign(wz) * rng.uniform(0, 0.24, m))
            rad = np.where(face, rad, 0.37)
            p = np.stack([wx + rad * np.cos(a), 0.37 + rad * np.sin(a), zz], 1)
            c = np.full((m, 3), 0.025)
            rim = face & (rad < 0.27)
            spoke = rim & ((np.mod(a, 2 * np.pi / 5) < 0.28) | (rad < 0.07) | (rad > 0.245))
            c[rim] = [0.06, 0.06, 0.065]; c[spoke] = [0.55, 0.57, 0.6]
            pts.append(p); cols.append(c)
    return np.concatenate(pts), np.concatenate(cols)

def floor(n):
    r = np.sqrt(rng.uniform(0, 1, n)) * 6.5; a = rng.uniform(0, 2 * np.pi, n)
    x, z = r * np.cos(a), r * np.sin(a)
    shadow = np.exp(-((x / 2.4) ** 4 + (z / 1.05) ** 4))
    g = 0.17 * (1 - r / 6.5) ** 1.3 * (1 - 0.85 * shadow)
    return np.stack([x, np.zeros(n), z], 1), np.stack([g * 0.9, g * 1.0, g * 1.02], 1)

parts = [(*body(170000), 0.016, 255), (*wheels(36000), 0.012, 255), (*floor(26000), 0.085, 200)]
out = []
for pos, col, sc, alpha in parts:
    n = len(pos); rec = np.zeros(n, dtype=[('p', '<f4', 3), ('s', '<f4', 3), ('c', 'u1', 4), ('r', 'u1', 4)])
    rec['p'] = pos; rec['s'] = sc * rng.uniform(0.8, 1.25, (n, 1))
    if sc > 0.05: rec['s'][:, 1] = 0.004
    rec['c'][:, :3] = np.clip(col ** (1 / 2.2), 0, 1) * 255; rec['c'][:, 3] = alpha
    rec['r'] = [255, 128, 128, 128]
    out.append(rec)
data = np.concatenate(out); data.tofile('public/demo/sample-scan.splat')
print(len(data), 'splats', data.nbytes / 1e6, 'MB')
