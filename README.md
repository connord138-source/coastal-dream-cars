# Coastal Dream Cars: site refresh

Public site, 3D walkthrough viewer and staff tools for coastaldreamcars.com.

- **Stack:** Vite + React, Three.js with the Spark Gaussian-splat renderer, Supabase (database, auth, storage), deployed on Cloudflare Workers (static assets).
- **Pages:** home, inventory, vehicle page (3D walkthrough + photos + spec sheet + inquiry form), value your car (`/sell-your-car`), about, contact, previously sold, staff (`/admin`).

## Run it

```
npm install
npm run dev
```

With no `.env` the site runs in **preview mode**: the 12 cars in `src/lib/seed.js` are the inventory, any email/password signs in at `/admin`, and edits and uploads stay in that browser.

## Connect the database

1. Create a Supabase project.
2. Run the files in `supabase/migrations/` in order, then `supabase/seed.sql`, in the SQL editor.
3. Create each employee under Authentication > Users, then add them to the staff list:
   `insert into public.staff (user_id, name) values ('<user id>', 'Name');`
4. Copy `.env.example` to `.env` and fill in the project URL and publishable key.

Only people in `public.staff` can add or change listings or read messages; shoppers can read published cars and send messages.

## Deploy (Cloudflare Workers)

The Cloudflare project is a Worker serving static assets with one small script, not a Pages project. Build command `npm run build`, deploy command `npx wrangler deploy`. The two `VITE_` variables go under the Worker's Settings > Build > Variables and secrets (they are read at build time, not at run time).

`wrangler.jsonc` points at `dist` and sets single-page-application handling, which is what makes a refresh on a deep link work. It also puts a small script (`worker/index.js`) in front of car pages only, so a car link pasted into a message or a social post shows the car's name, price and photo. Do not add a `public/_redirects` catch-all: Workers rejects it as an infinite loop. Cloudflare's build deploys with the Wrangler version named in `package.json`, which is why `wrangler` is listed there as a development tool: without it the build falls back to an older Wrangler that rejects this configuration.

## 3D walkthroughs

A walkthrough is a Gaussian splat: a photoreal 3D capture of the actual car, made by walking around it with a phone.

1. Capture with Scaniverse, Polycam or KIRI Engine (the staff editor lists the steps).
2. Export `.spz` or `.ply` and upload it on the car's staff page.
3. Straighten it with the sliders, save named views (front corner, driver's seat, engine bay), save the listing.

The staff page also accepts the raw walkaround video and stores it privately with the listing. Turning that video into a scan automatically (a cloud processing service called from a Supabase Edge Function) is not built yet; today the scan file comes from the phone app.

`src/lib/testModel.js` generates synthetic test geometry for trying the staff tools. It is not a car and is not attached to any listing.

## Before launch

- The full-size original photos still live only on the old site's host. The site does not use them, but download them before the old site is turned off if you want to keep them.
- Financing and detailing currently link to the phone number; wire them to the credit application and booking flow.
- The Porsche 911 was listed as AWD in one place and rear-wheel drive in another on the old site; it is entered here as RWD (Carrera). Confirm.
