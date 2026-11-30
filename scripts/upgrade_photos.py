"""Add a high-resolution copy to listing photos, made from the old site's originals.

  STAFF_EMAIL=... STAFF_PASSWORD=... python3 scripts/upgrade_photos.py <folder holding Vehicle_export.csv>

For each car that is for sale, every photo gets its original's pixel size recorded (w, h), and,
where the original is big enough to be worth it, a copy up to 2560 pixels wide at
photos/<stock>/<name>-large.webp, stored on the photo as `large` with its width `lw`.
Nothing is ever enlarged: a small original stays as it is, and the site keeps it off the banner.
Safe to run again; photos already done are skipped.
"""
import csv, glob, io, json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
import requests
from PIL import Image, ImageOps

csv.field_size_limit(10 ** 9)
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
BASE, KEY = env['VITE_SUPABASE_URL'], env['VITE_SUPABASE_KEY']
MEDIA = 'https://media.base44.com/images/public/6a53994fff9890d18b7307c9'
WIDE, WORTH_IT = 2560, 1300   # largest copy we keep; the standard copy is at most 1280 wide, so narrower originals gain nothing

s = requests.Session()
r = s.post(f'{BASE}/auth/v1/token?grant_type=password', headers={'apikey': KEY},
           json={'email': os.environ['STAFF_EMAIL'], 'password': os.environ['STAFF_PASSWORD']})
r.raise_for_status()
AUTH = {'apikey': KEY, 'Authorization': f"Bearer {r.json()['access_token']}"}

stem_of = lambda url: re.sub(r'[^A-Za-z0-9._-]+', '-', url.rsplit('/', 1)[-1].rsplit('.', 1)[0])
source = {}   # (old vehicle id, stem) -> original file name
found = glob.glob(os.path.join(sys.argv[1], '*Vehicle_export.csv'))
for v in csv.DictReader(open([f for f in found if 'Customer' not in f][0], newline='', encoding='utf-8-sig')):
    for u in json.loads(v['photos'] or '[]'):
        if 'base44' in u:
            source[(v['id'], stem_of(u))] = u.rsplit('/', 1)[-1]


def upgrade(stock, legacy, p):
    if not isinstance(p, dict) or p.get('large') or (p.get('w') and p['w'] < WORTH_IT) or '/photos/' not in p.get('url', ''):
        return p
    stem = p['url'].rsplit('/', 1)[-1].rsplit('.', 1)[0]
    file = source.get((legacy, stem))
    if not file:
        return p
    got = requests.get(f'{MEDIA}/{file}', timeout=120)
    got.raise_for_status()
    try:
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(got.content))).convert('RGB')
    except Exception:
        # A format Pillow cannot read here (phone HEIC). The old host's resizer can, so take its largest copy.
        # It gives no way to learn the original's size, so only keep the result when the bytes say it was a big file.
        if len(got.content) < 1_500_000:
            raise
        sized = requests.get(f'{MEDIA}/{file}/v1/fit/w_{WIDE},h_{WIDE},q_90,enc_webp/{stem}.webp', timeout=120)
        sized.raise_for_status()
        im = Image.open(io.BytesIO(sized.content)).convert('RGB')
    out = {**p, 'w': im.width, 'h': im.height}
    if im.width >= WORTH_IT:
        if im.width > WIDE:
            im = im.resize((WIDE, round(im.height * WIDE / im.width)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, 'WEBP', quality=86, method=6)
        path = f'{stock}/{stem}-large.webp'
        up = requests.post(f'{BASE}/storage/v1/object/photos/{path}', data=buf.getvalue(), timeout=120,
                           headers={**AUTH, 'Content-Type': 'image/webp', 'cache-control': 'max-age=31536000'})
        if not (up.status_code == 400 and 'Duplicate' in up.text):
            up.raise_for_status()
        out.update(large=f'{BASE}/storage/v1/object/public/photos/{path}', lw=im.width)
    return out


cars = s.get(f'{BASE}/rest/v1/vehicles?select=id,legacy_id,photos&status=eq.available', headers=AUTH).json()
for car in cars:
    def one(p):
        try:
            return upgrade(car['id'], car['legacy_id'], p)
        except Exception as e:
            print('  failed', car['id'], str(e)[:80])
            return p
    with ThreadPoolExecutor(4) as pool:
        photos = list(pool.map(one, car['photos']))
    if photos != car['photos']:
        res = s.patch(f"{BASE}/rest/v1/vehicles?id=eq.{car['id']}", json={'photos': photos}, headers={**AUTH, 'Prefer': 'return=representation'})
        res.raise_for_status()
    big = sum(1 for p in photos if isinstance(p, dict) and p.get('large'))
    print(car['id'], f'{big} of {len(photos)} photos have a high-resolution copy')
