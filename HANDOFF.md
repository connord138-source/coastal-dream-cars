# Handoff for the coding session

This repo is a working setup, not a finished design. The current look is a placeholder and reads as crude; redesigning it is the main job. Read `README.md` first.

## What exists

- Vite + React. Three.js + `@sparkjsdev/spark` for Gaussian-splat 3D walkthroughs.
- Public pages: home, inventory, vehicle page, sell your car. Staff tools at `/staff`: listing editor, photo upload, scan upload, scan calibration sliders, saved camera views, shopper messages.
- `src/lib/store.js` is the only data layer. With `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` set it uses Supabase; without them it runs in preview mode from `src/lib/seed.js`, with edits kept in the browser.
- Supabase project (dealership-owned): `https://hfcxjunrvhkcdspfmnpp.supabase.co`. The schema in `supabase/migrations/0001_init.sql` is applied and 12 cars are seeded. Access is controlled by the `public.staff` table. No staff users exist yet.
- `src/lib/testModel.js` generates a rough synthetic test shape for the viewer. It is not a car. Never show it on a public page.
- `VITE_PREVIEW=1` builds a self-contained preview (in-memory routing, test model attached to the first car). Do not use it for the real deploy.

## Priorities, in order

1. Rebrand to the dealership's real identity. The logo is in `public/brand/logo-neon.png`: electric blue neon with a white core, red for "Auto Sales". Dark theme: near-black base, that blue as the brand colour, the red as a small accent. Sample exact values from the file. It must look professional and hand-built, not AI-generated or templated. The current Base44 site is what this replaces. Every page needs the high-tech feel, the vehicle pages most of all, not only the home page.
2. Verify listing photos load. They hotlink the old site's image host (`media.base44.com`) and have never been seen rendering. Then migrate them into the Supabase `photos` bucket so nothing depends on the old site.
3. Wire up `.env`, create Connor's staff user, and test the staff flow end to end against the live database. It has never been tested against it.
4. Deploy to Cloudflare Pages (build `npm run build`, output `dist`).
5. Build the virtual showroom viewer for vehicle pages (direction agreed with Connor on 2026-11-28, replacing the scan-first plan):
   - A modelled room, not the real showroom: dark space, white platform under the car, hexagonal ceiling lights, the neon logo on the back wall. Build it in Three.js.
   - On the platform, a 3D model of the car that the shopper rotates. Clickable hotspots on the model (wheels, interior, engine bay, paint) open the actual listing photos of that part. Staff place hotspots and link them to photos in `/staff`.
   - The full set of real photos (typically 30 to 40 per car) also sits on the same page.
   - Open question, not solved: where each car's 3D model comes from. 30 to 40 listing photos cannot produce an accurate reconstruction. Options are an AI image-to-3D model (plausible shape, invented detail, not the real car; Connor's Higgsfield account is on the free plan with no credits), a purchased or licensed model per make and model, or a real walkaround capture (150+ stills or a video). Whatever is used, label the model as a representation and let the photos carry accuracy. Never present a generated model as the actual car.
   - The existing Gaussian-splat viewer (`src/components/Walkthrough.jsx`) and staff scan tools stay as the path for real captures.
6. Later: automatic walkaround-video-to-scan processing (not built; the video is only stored today), and real financing and detailing flows (currently phone links).

## Rules

- One PR at a time, show the diff, fast merge. Surgical changes over rewrites. Investigate before building.
- Listing copy: confirmed details only, no assumed options, concise and human, no hyphens, nothing AI-sounding.
- The home page says every car can be walked in 3D. That is only true once cars are scanned; keep the copy honest to what is live.
- This Supabase project is separate from SpecScan. Never touch SpecScan or EdgeRunner.
- Push back when Connor is wrong.
