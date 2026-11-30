// Inventory feeds for the listing sites. Public and read-only: the same cars and
// fields the website already shows, in the two formats the old site served.
//   .../functions/v1/feeds?type=cargurus  -> XML
//   .../functions/v1/feeds?type=carscom   -> CSV
//   .../functions/v1/feeds?type=sitemap   -> XML sitemap of the public pages and every listed car (robots.txt points here)
import { createClient } from 'npm:@supabase/supabase-js@2'

const SITE = Deno.env.get('SITE_URL') ?? 'https://coastaldreamcars.com'
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!)

// The listing sites get the sharpest copy of each photo.
const photoUrl = (p: unknown) => (typeof p === 'string' ? p : (p as { large?: string; url?: string })?.large ?? (p as { url?: string })?.url ?? '')
const xml = (s: unknown) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const csv = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`

Deno.serve(async (req) => {
  const type = new URL(req.url).searchParams.get('type')
  if (type === 'sitemap') {
    const { data } = await db.from('vehicles').select('slug, status, updated_at').in('status', ['available', 'pending', 'sold'])
    const page = (path: string, freq: string, priority: string, mod?: string) =>
      `  <url><loc>${xml(SITE + path)}</loc>${mod ? `<lastmod>${mod.slice(0, 10)}</lastmod>` : ''}<changefreq>${freq}</changefreq><priority>${priority}</priority></url>`
    const fixed = [['/', 'weekly', '1.0'], ['/inventory', 'daily', '0.9'], ['/sell-your-car', 'monthly', '0.7'], ['/detailing', 'monthly', '0.6'], ['/credit-application', 'monthly', '0.5'], ['/about', 'monthly', '0.5'], ['/contact', 'monthly', '0.5'], ['/previously-sold', 'monthly', '0.4']]
    const urls = [...fixed.map(([p, f, pr]) => page(p, f, pr)), ...(data ?? []).map((v) => page(`/inventory/${v.slug}`, v.status === 'sold' ? 'yearly' : 'weekly', v.status === 'sold' ? '0.3' : '0.8', v.updated_at))]
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
    })
  }
  if (type !== 'cargurus' && type !== 'carscom') {
    return Response.json({ error: 'Use ?type=cargurus, ?type=carscom or ?type=sitemap' }, { status: 400 })
  }
  // Only cars that are for sale. Pending and sold cars drop out of the feeds.
  const { data, error } = await db.from('vehicles').select('*').eq('status', 'available').order('created_at', { ascending: false })
  if (error) return Response.json({ error: error.message }, { status: 500 })
  const cars = data ?? []

  if (type === 'cargurus') {
    const body = cars.map((v) => `  <vehicle>
    <vin>${xml(v.vin)}</vin>
    <stock_number>${xml(v.stock)}</stock_number>
    <year>${v.year ?? ''}</year>
    <make>${xml(v.make)}</make>
    <model>${xml(v.model)}</model>
    <trim>${xml(v.trim)}</trim>
    <body_style>${xml(v.body)}</body_style>
    <mileage>${v.mileage ?? 0}</mileage>
    <price>${v.price ?? 0}</price>
    <exterior_color>${xml(v.exterior)}</exterior_color>
    <interior_color>${xml(v.interior)}</interior_color>
    <transmission>${xml(v.transmission)}</transmission>
    <engine>${xml(v.engine)}</engine>
    <fuel_type>${xml(v.fuel)}</fuel_type>
    <drivetrain>${xml(v.drivetrain)}</drivetrain>
    <doors>${v.doors ?? ''}</doors>
    <condition>Used</condition>
    <description>${xml(v.description)}</description>
    <url>${xml(`${SITE}/inventory/${v.slug}`)}</url>
    <photos>
${(v.photos ?? []).map((p: unknown) => `      <photo_url>${xml(photoUrl(p))}</photo_url>`).join('\n')}
    </photos>
  </vehicle>`).join('\n')
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<inventory>\n${body}\n</inventory>`, {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-cache' },
    })
  }

  const head = ['VIN', 'StockNumber', 'Year', 'Make', 'Model', 'Trim', 'BodyStyle', 'Mileage', 'Price', 'ExteriorColor', 'InteriorColor', 'Transmission', 'Engine', 'FuelType', 'Drivetrain', 'Doors', 'Condition', 'Description', 'PhotoURLs', 'URL']
  const rows = cars.map((v) => [
    v.vin, v.stock, v.year, v.make, v.model, v.trim, v.body, v.mileage ?? 0, v.price ?? 0, v.exterior, v.interior,
    v.transmission, v.engine, v.fuel, v.drivetrain, v.doors ?? '', 'Used',
    String(v.description ?? '').replace(/\s*\n\s*/g, ' '),
    (v.photos ?? []).map(photoUrl).join('|'), `${SITE}/inventory/${v.slug}`,
  ].map(csv).join(','))
  return new Response([head.join(','), ...rows].join('\n') + '\n', {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-cache' },
  })
})
