# Rebuilds the site logo files from public/brand/logo-neon.png with a clean glow.
# Usage: python3 scripts/make_logo.py public/brand/logo-neon.png <out dir>, then copy the
# .webp files to src/assets and the two .png icons to public.
import sys
from PIL import Image, ImageFilter
import numpy as np
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
a = np.asarray(im).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3]
white = rgb.min(-1) * al                      # how much of the pixel is the white tube core
tube = np.clip((white - 0.10) / 0.45, 0, 1)   # tube mask incl. its tight coloured rim

# Local hue field: red around AUTO SALES, blue elsewhere.
isred = ((rgb[..., 0] > rgb[..., 2] + 0.25) & (al > 0.5)).astype(np.float32)
def blur(arr, r): return np.asarray(Image.fromarray((np.clip(arr,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
redness = np.clip(blur(isred, 14) * 3, 0, 1)[..., None]
BLUE = np.array([0, 104, 252], np.float32) / 255
RED = np.array([244, 12, 10], np.float32) / 255
hue = BLUE * (1 - redness) + RED * redness

# Rebuilt glow: tight halo plus two soft falloffs, from the tube mask only.
glow = np.clip(blur(tube, 5) * 1.5, 0, 1) * 0.85 + blur(tube, 16) * 1.1 + blur(tube, 40) * 0.9
glow = np.clip(glow, 0, 1) ** 0.9 * 0.92

# Tube colour: white core, rim tinted toward a lighter version of the hue.
rim = hue * 0.45 + 0.55
tcol = rim * (1 - np.clip((white - 0.45) / 0.4, 0, 1))[..., None] + np.clip((white - 0.45) / 0.4, 0, 1)[..., None]
A = tube + glow * (1 - tube)
C = (tcol * tube[..., None] + hue * (glow * (1 - tube))[..., None]) / np.maximum(A, 1e-4)[..., None]
res = Image.fromarray((np.dstack([C, A]).clip(0, 1) * 255).astype(np.uint8), 'RGBA')

def feather(img, px=36):
    # Fade the glow to nothing at the crop edges so no rectangle shows on the page.
    w, h = img.size
    fx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / px, 0, 1)
    fy = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / px, 0, 1)
    arr = np.asarray(img).astype(np.float32)
    arr[..., 3] *= np.outer(fy, fx)
    return Image.fromarray(arr.astype(np.uint8), 'RGBA')
full = feather(res.crop((0, 0, 2172, 724)))
full.resize((1320, 440), Image.LANCZOS).save(f'{out}/logo-sign.webp', quality=80, method=6)
car = feather(res.crop((290, 150, 1985, 500)))  # car outline + arches, with room for glow
car.resize((car.width * 150 // car.height, 150), Image.LANCZOS).save(f'{out}/logo-mark.webp', quality=82, method=6)

# Icons: the car on the site's near-black.
def icon(n, name):
    bg = Image.new('RGBA', (n, n), (7, 9, 12, 255))
    w = int(n * 0.94); h = car.height * w // car.width
    c = car.resize((w, h), Image.LANCZOS)
    bg.alpha_composite(c, ((n - w) // 2, (n - h) // 2))
    bg.convert('RGB').save(f'{out}/{name}')
icon(180, 'apple-touch-icon.png'); icon(64, 'favicon.png')
import os
for f in sorted(os.listdir(out)): print(f, os.path.getsize(f'{out}/{f}'))
