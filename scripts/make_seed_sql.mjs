// Writes supabase/seed.sql from src/lib/seed.js:  node scripts/make_seed_sql.mjs
import { writeFileSync } from 'node:fs'
import { SEED } from '../src/lib/seed.js'
const q = (v) => (v == null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`)
const cols = ['id', 'slug', 'stock', 'vin', 'year', 'make', 'model', 'trim', 'price', 'was_price', 'mileage', 'body', 'transmission', 'fuel', 'engine', 'drivetrain', 'exterior', 'interior', 'description', 'features', 'photos', 'scan', 'status', 'featured']
const rows = SEED.map((v) => `(${cols.map((c) => (['features', 'photos', 'scan'].includes(c) ? (v[c] == null ? 'null' : `${q(JSON.stringify(v[c]))}::jsonb`) : q(v[c]))).join(', ')})`)
writeFileSync(new URL('../supabase/seed.sql', import.meta.url), `insert into public.vehicles (${cols.join(', ')}) values\n${rows.join(',\n')}\non conflict (id) do nothing;\n`)
console.log(`${rows.length} cars written`)
