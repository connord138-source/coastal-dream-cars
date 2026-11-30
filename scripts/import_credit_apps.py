"""Bring the old site's credit applications across without their sensitive fields ever being
printed, logged or left in the clear.

  STAFF_EMAIL=... STAFF_PASSWORD=... python3 scripts/import_credit_apps.py <path to CreditApplication_export.csv>

Each row goes to store_credit_application(), which seals the Social Security number, date of
birth and licence number in the database. Licence photos, which the old site kept at public
addresses, are copied into the private credit-docs bucket. Safe to run again: rows are matched
on their old id. This script prints counts only.
"""
import csv, json, mimetypes, os, re, sys
import requests

csv.field_size_limit(10 ** 9)
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
BASE, KEY = env['VITE_SUPABASE_URL'], env['VITE_SUPABASE_KEY']
SEALED = ('ssn', 'dob', 'dl_number')
TOP = ('first_name', 'last_name', 'email', 'home_phone', 'vehicle_of_interest', 'has_co_applicant', 'co_applicant', 'dl_photos',
       'status', 'admin_notes', 'agree_to_terms', 'id', 'created_date', 'updated_date', 'created_by_id', 'is_sample')

s = requests.Session()
r = s.post(f'{BASE}/auth/v1/token?grant_type=password', headers={'apikey': KEY},
           json={'email': os.environ['STAFF_EMAIL'], 'password': os.environ['STAFF_PASSWORD']})
r.raise_for_status()
AUTH = {'apikey': KEY, 'Authorization': f"Bearer {r.json()['access_token']}"}


def parsed(v):
    """Lists and objects arrive as JSON text; everything else as it is."""
    v = (v or '').strip()
    if v[:1] in '[{':
        try:
            return json.loads(v)
        except ValueError:
            return v
    return v


def keep(v):
    return v not in ('', None, [], {})


def photo(legacy, n, url):
    got = requests.get(url, timeout=90)
    got.raise_for_status()
    kind = got.headers.get('content-type', 'image/jpeg').split(';')[0]
    ext = mimetypes.guess_extension(kind) or '.jpg'
    path = f'{legacy}/{n}{ext}'
    up = requests.post(f'{BASE}/storage/v1/object/credit-docs/{path}', data=got.content, timeout=90, headers={**AUTH, 'Content-Type': kind})
    if not (up.status_code == 400 and 'Duplicate' in up.text):
        up.raise_for_status()
    return path


done = photos = failed = photo_failed = 0
for row in csv.DictReader(open(sys.argv[1], newline='', encoding='utf-8-sig')):
    if row.get('is_sample') == 'true':
        continue
    try:
        co = parsed(row.get('co_applicant'))
        co = co if isinstance(co, dict) and any(keep(v) for v in co.values()) else None
        has_co = row.get('has_co_applicant') == 'true' and co is not None
        paths = []
        for n, url in enumerate(parsed(row.get('dl_photos')) or []):
            try:
                paths.append(photo(row['id'], n + 1, url))
                photos += 1
            except Exception:
                photo_failed += 1
        details = {k: parsed(v) for k, v in row.items() if k not in TOP and k not in SEALED and keep(parsed(v))}
        if has_co:
            details['co_applicant'] = {k: v for k, v in co.items() if k not in SEALED and keep(v)}
        secret = {k: (row.get(k) or '').strip() for k in SEALED}
        if has_co:
            secret['co'] = {k: str(co.get(k) or '').strip() for k in SEALED}
        created = row['created_date'].strip()
        res = s.post(f'{BASE}/rest/v1/rpc/store_credit_application', headers=AUTH, json={
            'p_app': {
                'legacy_id': row['id'], 'status': row.get('status') if row.get('status') in ('New', 'In Review', 'Approved', 'Declined') else 'New',
                'first_name': row['first_name'].strip() or 'Unknown', 'last_name': row['last_name'].strip() or '', 'email': row['email'].strip(),
                'phone': row.get('home_phone', '').strip(), 'vehicle_of_interest': row.get('vehicle_of_interest', '').strip(),
                'has_co_applicant': has_co, 'details': details, 'dl_photos': paths, 'staff_notes': row.get('admin_notes', '').strip(),
                'created_at': created + ('' if re.search(r'(Z|[+-]\d\d:?\d\d)$', created) else 'Z'),
            },
            'p_secret': secret,
        })
        if res.ok:
            done += 1
        else:
            failed += 1
            print('  a row was refused with status', res.status_code)   # never the body: it could echo the row
    except Exception as e:
        failed += 1
        print('  a row failed:', type(e).__name__)

print(f'{done} applications stored, {failed} failed; {photos} licence photos copied, {photo_failed} could not be fetched')
