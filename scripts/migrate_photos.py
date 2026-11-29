"""One-off: copy listing photos from the old site's image host into the Supabase `photos` bucket
and repoint each listing at the copies. Safe to run again; files already copied are skipped.

  STAFF_EMAIL=... STAFF_PASSWORD=... python3 scripts/migrate_photos.py

Reads VITE_SUPABASE_URL and VITE_SUPABASE_KEY from .env. Each photo is stored at two sizes:
photos/<stock>/<name>.webp (1536 wide) and photos/<stock>/<name>-thumb.webp (768 wide).
"""
import json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
import requests

env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
BASE, KEY = env['VITE_SUPABASE_URL'], env['VITE_SUPABASE_KEY']
OLD = 'media.base44.com'

s = requests.Session()
r = s.post(f'{BASE}/auth/v1/token?grant_type=password', headers={'apikey': KEY},
           json={'email': os.environ['STAFF_EMAIL'], 'password': os.environ['STAFF_PASSWORD']})
r.raise_for_status()
AUTH = {'apikey': KEY, 'Authorization': f"Bearer {r.json()['access_token']}"}

cars = s.get(f'{BASE}/rest/v1/vehicles?select=id,photos&order=price.desc', headers=AUTH).json()
if '--backup' in sys.argv:
    json.dump(cars, open(sys.argv[sys.argv.index('--backup') + 1], 'w'), indent=1)

def copy(src, path):
    img = requests.get(src, timeout=60)
    img.raise_for_status()
    up = requests.post(f'{BASE}/storage/v1/object/photos/{path}', data=img.content, timeout=60,
                       headers={**AUTH, 'Content-Type': img.headers.get('content-type', 'image/webp'),
                                'cache-control': 'max-age=31536000'})
    # Staff can add files but not overwrite them, so a file that is already there counts as done.
    if not (up.status_code == 400 and 'Duplicate' in up.text):
        up.raise_for_status()
    return f'{BASE}/storage/v1/object/public/photos/{path}', len(img.content)

total = 0
for car in cars:
    jobs, keep = [], []
    for p in car['photos']:
        url = p if isinstance(p, str) else p.get('url')
        if not url or OLD not in url:
            keep.append((p, None))          # already ours (or a staff upload): leave it alone
            continue
        stem = re.sub(r'[^A-Za-z0-9._-]+', '-', url.rsplit('/', 1)[-1].rsplit('.', 1)[0])
        thumb = p.get('thumb') if isinstance(p, dict) else None
        keep.append((None, (url, f"{car['id']}/{stem}.webp", thumb, f"{car['id']}/{stem}-thumb.webp")))
    with ThreadPoolExecutor(6) as pool:
        done = []
        for kept, job in keep:
            if job is None:
                done.append(kept)
                continue
            url, path, thumb, tpath = job
            big = pool.submit(copy, url, path)
            small = pool.submit(copy, thumb, tpath) if thumb else None
            jobs.append((big, small))
            done.append(jobs[-1])
        photos = []
        for d in done:
            if isinstance(d, tuple):
                (u, n), small = d[0].result(), d[1]
                total += n
                entry = {'url': u}
                if small:
                    tu, tn = small.result()
                    total += tn
                    entry['thumb'] = tu
                photos.append(entry)
            else:
                photos.append(d)
    if jobs:
        r = s.patch(f"{BASE}/rest/v1/vehicles?id=eq.{car['id']}", headers={**AUTH, 'Prefer': 'return=representation'}, json={'photos': photos})
        r.raise_for_status()
        assert len(r.json()) == 1, 'update did not apply (not staff?)'
    print(car['id'], f'{len(jobs)} copied, {len(photos)} photos on the listing')
print(f'{total / 1e6:.1f} MB uploaded')
