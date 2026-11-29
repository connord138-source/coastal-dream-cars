"""Bring the old Base44 site's records into Supabase. Safe to run again: every row is matched on
its old id, and photos already copied are skipped.

  STAFF_EMAIL=... STAFF_PASSWORD=... python3 scripts/import_base44.py <folder of *_export.csv> [--no-photos]

What it does:
  Vehicle            -> vehicles. A car we already list (same VIN) keeps its wording and gains its
                        old id, every photo, CARFAX, doors, MPG and sold date. Cars we do not have
                        are added. Cars for sale get all their photos; sold cars get the first four.
  VehicleFinancials  -> vehicle_costs
  Customer, Opportunity, Activity, Task, CustomerVehicle -> the CRM tables
  AppraisalRequest, Lead, ContactMessage, Reservation, OfferSession, DetailingAppointment
                     -> legacy_records, whole
  CreditApplication is never read: it holds Social Security numbers.
"""
import csv, glob, json, os, re, sys
from concurrent.futures import ThreadPoolExecutor
import requests

csv.field_size_limit(10 ** 9)
FOLDER = sys.argv[1]
PHOTOS = '--no-photos' not in sys.argv
env = dict(l.strip().split('=', 1) for l in open('.env') if '=' in l and not l.startswith('#'))
BASE, KEY = env['VITE_SUPABASE_URL'], env['VITE_SUPABASE_KEY']
MEDIA = 'https://media.base44.com/images/public/6a53994fff9890d18b7307c9'

s = requests.Session()
r = s.post(f'{BASE}/auth/v1/token?grant_type=password', headers={'apikey': KEY},
           json={'email': os.environ['STAFF_EMAIL'], 'password': os.environ['STAFF_PASSWORD']})
r.raise_for_status()
AUTH = {'apikey': KEY, 'Authorization': f"Bearer {r.json()['access_token']}"}


def rows(name):
    found = glob.glob(os.path.join(FOLDER, f'*{name}_export.csv'))
    found = [f for f in found if os.path.basename(f).split('-')[-1] == f'{name}_export.csv' or os.path.basename(f) == f'{name}_export.csv']
    if not found or os.path.getsize(found[0]) == 0:
        return []
    return [x for x in csv.DictReader(open(found[0], newline='', encoding='utf-8-sig')) if x.get('is_sample') != 'true']


def upsert(table, data, on):
    for i in range(0, len(data), 200):
        res = s.post(f'{BASE}/rest/v1/{table}?on_conflict={on}', json=data[i:i + 200],
                     headers={**AUTH, 'Prefer': 'resolution=merge-duplicates,return=representation'})
        if not res.ok:
            sys.exit(f'{table}: {res.status_code} {res.text[:400]}')
        yield from res.json()


txt = lambda v: (v or '').strip() or None
num = lambda v: float(v) if txt(v) and re.fullmatch(r'-?\d+(\.\d+)?', v.strip()) else None
whole = lambda v: int(num(v)) if num(v) is not None else None
yes = lambda v: str(v).lower() == 'true'
when = lambda v: (v.strip() + ('' if re.search(r'(Z|[+-]\d\d:?\d\d)$', v.strip()) else 'Z')) if txt(v) else None
day = lambda v: v.strip()[:10] if txt(v) else None
blob = lambda row: {k: v for k, v in row.items() if v not in ('', '[]', '{}', None)}
KEEP = {'BMW': 'BMW', 'GMC': 'GMC', 'RAM': 'RAM', 'MCLAREN': 'McLaren', 'INFINITI': 'INFINITI'}
# The old site shouts makes (LAMBORGHINI). Title case, word by word, with the few that are not.
name_case = lambda m: KEEP.get(m) or (m if not m.isupper() else ' '.join('-'.join(p.capitalize() for p in w.split('-')) for w in m.split(' ')))


def copy(src, path, kind=None):
    """Copy one file into the photos bucket. A file already there counts as done."""
    got = requests.get(src, timeout=90)
    got.raise_for_status()
    up = requests.post(f'{BASE}/storage/v1/object/photos/{path}', data=got.content, timeout=90,
                       headers={**AUTH, 'Content-Type': kind or got.headers.get('content-type', 'image/webp'), 'cache-control': 'max-age=31536000'})
    if not (up.status_code == 400 and 'Duplicate' in up.text):
        up.raise_for_status()
    return f'{BASE}/storage/v1/object/public/photos/{path}'


def photo(stock, url):
    """Two sizes from the old host's resizer where it has the file; otherwise the file as it is."""
    file = url.rsplit('/', 1)[-1]
    stem = re.sub(r'[^A-Za-z0-9._-]+', '-', file.rsplit('.', 1)[0])
    if 'base44' in url:
        sized = lambda w, h: f'{MEDIA}/{file}/v1/fit/w_{w},h_{h},q_80,usm_0.66_1.00_0.01,enc_webp,quality_auto/{stem}.webp'
        return {'url': copy(sized(1536, 960), f'{stock}/{stem}.webp'), 'thumb': copy(sized(768, 480), f'{stock}/{stem}-thumb.webp')}
    return {'url': copy(url, f'{stock}/{stem}.jpg')}


# ---------- vehicles ----------

STATUS = {'Active': 'available', 'Just Arrived': 'available', 'In Transit': 'available', 'Sale Pending': 'pending', 'Sold': 'sold', 'Hidden': 'draft'}
ours = s.get(f'{BASE}/rest/v1/vehicles?select=id,vin,photos,carfax_url', headers=AUTH).json()
by_vin = {v['vin']: v for v in ours if v['vin']}
car_id = {}   # old id -> our id
failed = []
for v in rows('Vehicle'):
    have = by_vin.get(v['vin'])
    stock = have['id'] if have else (txt(v['stock_number']) or f"OLD-{v['id'][-8:].upper()}")
    car_id[v['id']] = stock
    status = STATUS.get(v['status'], 'draft')
    row = {'legacy_id': v['id'], 'doors': whole(v['doors']), 'mpg_city': whole(v['mpg_city']) or None, 'mpg_highway': whole(v['mpg_highway']) or None,
           'status': status, 'sold_on': day(v['date_sold']) if status == 'sold' else None}
    if PHOTOS:
        urls = json.loads(v['photos'] or '[]')
        if status == 'sold':
            urls = urls[:4]
        with ThreadPoolExecutor(6) as pool:
            jobs = [pool.submit(photo, stock, u) for u in urls]
        done = []
        for u, j in zip(urls, jobs):
            try:
                done.append(j.result())
            except Exception as e:
                failed.append((stock, u.rsplit('/', 1)[-1], str(e)[:80]))
        if done:
            row['photos'] = done
        if txt(v['carfax_pdf']) and status != 'sold':
            try:
                row['carfax_url'] = copy(v['carfax_pdf'], f'{stock}/carfax.pdf', 'application/pdf')
            except Exception as e:
                failed.append((stock, 'carfax', str(e)[:80]))
    if have:
        res = s.patch(f"{BASE}/rest/v1/vehicles?id=eq.{stock}", json=row, headers={**AUTH, 'Prefer': 'return=representation'})
    else:
        make = name_case(v['make'].strip())
        row.update({
            'id': stock, 'stock': stock, 'vin': txt(v['vin']), 'year': whole(v['year']) or 0, 'make': make, 'model': v['model'].strip(), 'trim': txt(v['trim']),
            'slug': re.sub(r'[^a-z0-9]+', '-', f"{v['year']}-{make}-{v['model']}-{stock}".lower()).strip('-'),
            'price': num(v['asking_price']), 'was_price': num(v['previous_price']), 'mileage': whole(v['mileage']),
            'body': txt(v['body_style']), 'transmission': txt(v['transmission']), 'fuel': txt(v['fuel_type']), 'engine': txt(v['engine']),
            'drivetrain': txt(v['drivetrain']), 'exterior': txt(v['exterior_color']), 'interior': txt(v['interior_color']),
            'description': txt(v['description']), 'featured': False, 'created_at': when(v['created_date']),
        })
        row.setdefault('photos', [])
        res = s.post(f'{BASE}/rest/v1/vehicles?on_conflict=id', json=row, headers={**AUTH, 'Prefer': 'resolution=merge-duplicates,return=representation'})
    if not res.ok or not res.json():
        sys.exit(f'vehicle {stock}: {res.status_code} {res.text[:300]}')
    print('vehicle', stock, status, 'kept wording' if have else 'added', len(row.get('photos', [])), 'photos')

# ---------- what each car cost ----------

costs = {}
for c in sorted(rows('VehicleFinancials'), key=lambda c: c['updated_date']):   # the latest row for a car wins
    if c['vehicle_id'] in car_id and (num(c['landed_cost_cents']) or 0) > 0:
        costs[car_id[c['vehicle_id']]] = {'vehicle_id': car_id[c['vehicle_id']], 'landed_cost': num(c['landed_cost_cents']) / 100, 'markup_percent': num(c['markup_percent']) or 5}
print('costs', len(list(upsert('vehicle_costs', list(costs.values()), 'vehicle_id'))))

# ---------- CRM ----------

car = lambda old: car_id.get(old) if txt(old) else None
cust = {x['legacy_id']: x['id'] for x in upsert('customers', [{
    'legacy_id': c['id'], 'legacy': blob(c), 'first_name': txt(c['first_name']) or 'Unknown', 'last_name': txt(c['last_name']), 'preferred_name': txt(c['preferred_name']),
    'primary_email': txt(c['primary_email']), 'primary_phone': txt(c['primary_phone']), 'street_address': txt(c['street_address']), 'city': txt(c['city']),
    'state': txt(c['state']), 'zip': txt(c['zip']), 'date_of_birth': day(c['dob']), 'customer_type': txt(c['customer_type']) or 'New Lead',
    'lead_source': txt(c['lead_source']), 'source_detail': txt(c['source_detail']), 'preferred_contact_method': txt(c['preferred_contact_method']),
    'do_not_call': yes(c['do_not_call']), 'do_not_email': yes(c['do_not_email']), 'do_not_text': yes(c['do_not_text']), 'notes': txt(c['notes']),
    'dealercenter_id': txt(c['dealercenter_id']), 'last_contacted_date': when(c['last_contacted_date']), 'next_follow_up_date': day(c['next_follow_up_date']),
    'archived': yes(c['archived']), 'created_at': when(c['created_date']),
} for c in rows('Customer')], 'legacy_id')}
print('customers', len(cust))

opp = {x['legacy_id']: x['id'] for x in upsert('opportunities', [{
    'legacy_id': o['id'], 'legacy': blob(o), 'customer_id': cust[o['customer_id']], 'vehicle_id': car(o['vehicle_id']), 'vehicle_name': txt(o['vehicle_name']),
    'opportunity_type': txt(o['opportunity_type']) or 'General Inquiry', 'status': txt(o['status']) or 'New', 'rating': txt(o['rating']),
    'lead_source': txt(o['lead_source']), 'source_detail': txt(o['source_detail']), 'original_message': txt(o['original_message']),
    'next_follow_up_date': day(o['next_follow_up_date']), 'last_contacted_date': when(o['last_contacted_date']),
    'date_received': when(o['date_received']) or when(o['created_date']), 'date_closed': when(o['date_closed']), 'sale_price': num(o['sale_price']),
    'sale_date': day(o['sale_date']), 'lost_reason': txt(o['lost_reason']), 'archived': yes(o['archived']), 'created_at': when(o['created_date']),
} for o in rows('Opportunity') if o['customer_id'] in cust], 'legacy_id')}
print('opportunities', len(opp))

meta = lambda v: json.loads(v) if txt(v) and v.strip().startswith('{') else {}
print('activities', len(list(upsert('activities', [{
    'legacy_id': a['id'], 'customer_id': cust[a['customer_id']], 'opportunity_id': opp.get(a['opportunity_id']), 'vehicle_id': car(a['vehicle_id']),
    'activity_type': txt(a['activity_type']) or 'Note', 'content': txt(a['content']), 'admin_user': txt(a['admin_user']),
    'actor': 'system' if a['admin_user'] == 'Website' else 'staff', 'metadata': meta(a['metadata']), 'created_at': when(a['created_date']),
} for a in rows('Activity') if a['customer_id'] in cust], 'legacy_id'))))

print('tasks', len(list(upsert('tasks', [{
    'legacy_id': t['id'], 'legacy': blob(t), 'customer_id': cust.get(t['customer_id']), 'opportunity_id': opp.get(t['opportunity_id']), 'vehicle_id': car(t['vehicle_id']),
    'title': txt(t['title']) or 'Task', 'task_type': txt(t['task_type']) or 'Follow-Up', 'status': txt(t['status']) or 'Open', 'due_date': day(t['due_date']),
    'due_time': txt(t['due_time']), 'notes': txt(t['notes']), 'assigned_to_name': txt(t['assigned_to_name']), 'created_by_name': txt(t['created_by_name']),
    'completion_date': when(t['completion_date']), 'created_at': when(t['created_date']),
} for t in rows('Task')], 'legacy_id'))))

print('customer vehicles', len(list(upsert('customer_vehicles', [{
    'legacy_id': x['id'], 'legacy': blob(x), 'customer_id': cust[x['customer_id']], 'relationship': txt(x['relationship']) or 'Owns', 'year': whole(x['year']),
    'make': txt(x['make']), 'model': txt(x['model']), 'trim': txt(x['trim']), 'vin': txt(x['vin']), 'mileage': whole(x['mileage']), 'color': txt(x['color']),
    'notes': txt(x['notes']), 'created_at': when(x['created_date']),
} for x in rows('CustomerVehicle') if x['customer_id'] in cust], 'legacy_id'))))

# ---------- everything else, whole ----------

for kind in ['AppraisalRequest', 'Lead', 'ContactMessage', 'Reservation', 'OfferSession', 'DetailingAppointment']:
    data = [{'kind': kind, 'legacy_id': x['id'], 'data': blob(x), 'created_at': when(x['created_date'])} for x in rows(kind)]
    print(kind, len(list(upsert('legacy_records', data, 'kind,legacy_id'))) if data else 0)

if failed:
    print(f'\n{len(failed)} files did not copy:')
    for f in failed:
        print('  ', *f)
