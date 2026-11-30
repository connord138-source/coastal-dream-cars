# Handoff for the coding session

This repo is a working setup, not a finished design. The current look is a placeholder and reads as crude; redesigning it is the main job. Read `README.md` first.

## What exists

- Vite + React. Three.js + `@sparkjsdev/spark` for Gaussian-splat 3D walkthroughs.
- Public pages: home, inventory, vehicle page, value your car. Staff tools at `/admin`: CRM, listing editor, photo upload, scan upload, scan calibration sliders, saved camera views, shopper messages.
- `src/lib/store.js` is the only data layer. With `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` set it uses Supabase; without them it runs in preview mode from `src/lib/seed.js`, with edits kept in the browser.
- Supabase project (dealership-owned): `https://hfcxjunrvhkcdspfmnpp.supabase.co`. Both files in `supabase/migrations/` are applied and 12 cars are seeded. Access is controlled by the `public.staff` table.
- `src/lib/testModel.js` generates a rough synthetic test shape for the viewer. It is not a car. Never show it on a public page.
- `VITE_PREVIEW=1` builds a self-contained preview (in-memory routing, test model attached to the first car). Do not use it for the real deploy.

## How the public site moves

House style and checks borrow from the Scrolltide AI Studio skill (github.com/scrolltide/ai-studio-skill): one accent, mono readouts, soft ease-out entrances, and checking a page at points all the way down.

- **On the lot** is a showroom (`src/components/Showroom.jsx`): one stage and the whole lot listed beside it. Pointing at a car in the list puts it on the stage with a WebGL wipe; the thumbnails switch between that car's first four photos. A sideways scroll reel was tried here and dropped because it read as a slideshow.
- **Scans fit the same stage.** A car with `scan.splat` gets a 3D tag in the list, sorts to the top, and its stage gains a Photos / Walk around in 3D switch that loads the walkthrough viewer in the same frame. Checked with the preview build's test model (`VITE_PREVIEW=1`, no Supabase variables); no real scan exists yet.
- Smooth wheel scrolling is Lenis, started in `src/lib/motion.jsx` for the public site only and off under reduced motion. No section is pinned or scroll-driven.
- `TLink` runs a browser view transition, so a car's photo travels from its card to the vehicle page; `withTransition` reflows the inventory grid; `Reveal` fades sections up once.
- Each car photo carries `view-transition-name: car-<slug>`. A slug must appear once per page or the transition is skipped, so do not show the same car twice in card form on one page.
- The home hero is a WebGL scene (`src/components/HeroStage.jsx`, plain WebGL): featured cars with a shader wipe and cursor parallax. It caps pixel ratio at 2, stops drawing off screen, and falls back to a CSS slideshow without WebGL or under reduced motion. Photos must be served with CORS headers; Supabase Storage does.
- Small mono capitals (`.hud`, JetBrains Mono) are the voice for readouts and labels: counters, makes, spec labels, the showroom clock.
- To check a change, run that skill's `scripts/scrollshot.mjs` against the dev server and look at every checkpoint on desktop and phone, not only the top of the page.
- Services live in `src/components/Switcher.jsx`. Its copy only restates what the old site said; confirm before adding claims.
- `useVehicles` caches the last inventory fetch so page changes render at once.

## Rebuilding the old Base44 site

The old site at coastaldreamcars.com (Base44 app `6a53994fff9890d18b7307c9`) is being rebuilt here in full, addresses included.

Connor exported the Base44 project on 2026-11-29 (`cdc-website-8b7307c9.zip`, not in this repo). It holds code only: the React front end, 20 record definitions (`base44/entities`), 39 server functions (`base44/functions`, shared logic in `base44/shared`), the concierge's instructions and one scheduled job. The records came separately as one CSV per record type (see "Imported records" below). What the code shows:

- Email: every notice goes through Base44's built-in `SendEmail`; emails to customers from the CRM go out through a connected Gmail account. Neither comes with us, so an email service is needed before any customer-facing flow can notify anyone.
- Calendar: appointments and detailing bookings write to a connected Google Calendar (events, free/busy, customer invited as attendee).
- Stripe: reservations ($500 deposit, 48 hour hold), private offers (card authorised for 30 minutes; an offer at or above landed cost plus 5% wins the car automatically) and detailing ($25 deposit). A reservation and an offer compete for one car through a shared lock on the vehicle; `reconcileOffers` runs every 5 minutes to expire and refund. Rebuild these together, not one at a time.
- Appointments: weekdays, start times 8am to 4pm Eastern, one hour. Customer asks for a time; staff confirm or suggest others; the customer picks from a tokened link.
- Instagram feed on the home page through a connected Instagram account.
- The old concierge's instructions are in `base44/agents/inventory_concierge.jsonc`. Ours follows the same limits; it does not yet read CARFAX reports or take offers.

- Done: the staff tools live at `/admin` (`/admin/inventory`, `/admin/inventory/new`, `/admin/inventory/:id/edit`, `/admin/leads`), and the public addresses match the old site: `/sell-your-car`, `/about`, `/contact`, `/previously-sold`. `/staff`, `/login`, `/sell` and `/value` redirect.
- Old vehicle links used Base44 record ids (`/inventory/<id>`); ours use slugs. They cannot be mapped until the data export arrives.
- Done: CRM core at `/admin/crm/...` (Today, Leads, Pipeline, Customers, one customer, Tasks). Tables are in `supabase/migrations/0004_crm.sql` and use the old CRM's field names and option lists, so its export can be imported as is. Screens are `src/pages/admin/Crm.jsx`, data calls `src/lib/crm.js`. Every row saved to `inquiries` (car pages, contact, valuation) is turned into a customer, an opportunity and a first activity by the `inquiry_to_crm` trigger; repeat visitors are matched on email, then phone. Run end to end against the live database on 2026-11-29.
- The activity log has an `actor` column (`staff`, `system`, `agent`). Agents must write there so staff can see what they did.
- Done (2026-11-29): inventory extras, in `supabase/migrations/0007_inventory_extras.sql`.
  - Feeds: the `feeds` edge function serves CarGurus XML and Cars.com CSV (`?type=cargurus`, `?type=carscom`), available cars only, same fields as the old feeds plus the listing address. `/admin/feeds` shows the addresses. The addresses differ from the old site's, so each listing site has to be given the new one at go-live.
  - Listing editor: "Fill details from VIN" (public NHTSA decoder, in the browser; fills empty boxes only and skips a trim when the decoder lists several). The old site also asked an AI model to guess missing specs; that was left out on purpose (confirmed details only). Doors, MPG, date sold, CARFAX PDF upload (stored in the `photos` bucket under the stock number) and landed cost.
  - Landed cost lives in `vehicle_costs`, staff only, never in the public vehicle row. Private offers will read it.
  - Car page: CARFAX button, payment estimate (same sum as the old site, default 6.9% over 60 months with 10% down), share button.
  - Not done: listing video, and link previews for shared cars (the old site served a small page with preview tags; ours would need a Worker script in front of the assets).
- Imported records (2026-11-29, `scripts/import_base44.py`, migration 0009). Every imported row carries `legacy_id` (its old id), so the script can be run again on a fresh export without duplicating anything.
  - Vehicles: all 61 (14 for sale, 47 sold). Cars already listed here were matched by VIN and kept their rewritten wording; they gained every photo, the CARFAX, doors, MPG and sold date. Cars for sale have all their photos; sold cars have the first four. Cars added from the export carry the old site's own description, unedited. Sold cars with no stock number have ids starting `OLD-`.
  - Old links `/inventory/<old id>` open the right car (`getVehicle` also matches `legacy_id`) and settle on the new address.
  - Landed costs are in `vehicle_costs`.
  - CRM: 82 customers, 94 opportunities, 105 activities, 8 tasks, 9 customer vehicles. The old row is kept whole in each table's `legacy` column for fields this schema has no column for (offer amounts, trade details, task priority).
  - `legacy_records` holds, whole and staff only: 9 appraisal requests, 48 website leads, 14 contact messages, 6 reservations, 5 offer sessions, 1 detailing booking. Their features read from here when rebuilt.
  - AppointmentRequest, AgentLead, EmailTemplate, DetailingEstimateRequest and DetailingPortfolio were empty on the old site.
  - Credit applications: all 31 imported on 2026-11-30 by `scripts/import_credit_apps.py`, which sends each row straight to `store_credit_application()` and prints counts only. Their 34 licence photos, public on the old host, were copied into the private bucket. One old application has a Social Security number that is not nine digits, as it was entered.
- Done (2026-11-29): appointments and the Google connection. Migration 0008; functions `appointments` and `google` (`supabase/functions/_shared/http.ts` is shared between them); screens in `src/pages/Appointments.jsx`.
  - Shoppers ask for a time from "Book a visit" on a car's page or the contact page. Rules are the old site's: weekdays, on the hour, 8am to 4pm Eastern, one hour. Note the posted showroom hours are 9am to 7pm and Saturdays; Connor has not been asked whether the booking hours should change.
  - Staff answer at `/admin/appointments`: confirm as asked, offer other times, decline, cancel, note. Offered times go to the customer as a link, `/appointment/<token>/pick`.
  - Each request also lands in the CRM as a website message.
  - `google` is the only place Gmail and Calendar are called; other functions reach it with the service key. `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. The account is connected once with the button on `/admin/account`; the refresh token is kept in `integrations`, which only the service role can read.
  - Google was connected as team@coastaldreamcars.com on 2026-11-30. If it is ever disconnected nothing is mailed: staff see "no email went out" and, for offered times, the link to pass on by hand.
  - Tested in a browser against the live database with Google not connected: request, weekend refusal, offer times, customer pick, cancel, unknown link. With Google connected (2026-11-30) a request addressed to team@ itself was confirmed and cancelled: Gmail accepted each message, and the calendar event was created and removed. Not checked: how the mail looks in an inbox, or delivery to an outside address.
- Done (2026-11-30): `/admin/payments` and the `stripe` function. Whoever owns the Stripe account pastes a restricted key there; it is checked against Stripe (must be able to list checkout sessions and payment intents) and kept in `integrations` (service role only). Only the account name and the key's last four are ever sent back. A live restricted key was connected on 2026-11-30. Only one key is stored, so there is no separate test mode.
- Private offer rules, confirmed by Connor on 2026-11-30 and matching the old code (`base44/shared/offers.ts`, `submitOffer`): the floor is landed cost plus 5%, taken from `vehicle_costs` and never sent to the browser. Below the floor the shopper is told "we are sending your offer to our team" (Connor's wording, chosen over the old site's "below our range") and the offer lands in the CRM as a lead; the page must not hint where the floor is. At or above it the shopper is told the offer is in an acceptable range and is asked for a refundable $500 deposit; the car goes to Sale Pending for 48 hours only once Stripe confirms the deposit. A car with no landed cost takes no offers. Keep the old site's $100 card authorisation for now (Connor, 2026-11-30): placed before the shopper can type an offer, valid 30 minutes, released on a qualifying offer or when the session ends.
- Live for shoppers since 2026-11-30 (Connor's go-ahead), after an end to end run in Stripe test mode: reservation deposits and private offers. `SITE.depositsLive` in `src/lib/site.js` hides the Reserve tab again if set to false. Deposit emails go out through the Google connection (connected the same day, after switch-on). Migration 0010, the `deposits` function, `src/pages/Deposits.jsx`.
  - Shoppers start from the Reserve tab on a car's page. Card details are only ever entered on Stripe's hosted page; Stripe returns the shopper to `/deposit/<token>`, which shows where things stand.
  - Reservation: $500 Checkout. When Stripe reports it paid, `claim_vehicle` marks the car pending for 48 hours.
  - Offer: a $100 Checkout with manual capture (a hold, not a charge), then the shopper enters one offer. Under the floor: "We are sending your offer to our team", hold released, lead in the CRM. At or over the floor: hold released, shopper asked for the $500 deposit; the car goes pending when it is paid. This differs from the old site in two ways, both deliberate: the hold is taken on Stripe's page instead of an embedded card form, and a shopper gets one offer per session, not repeated tries, so the floor cannot be found by trial. Three sessions a day per email per car.
  - `claim_vehicle` and `release_vehicle` are single SQL statements, so a reservation and an offer cannot both win a car. A payment that lands after the car is taken is marked `paid_conflict` for staff to refund. When one deposit wins, other open holds on that car are released.
  - A database timer (`cron` job `deposits-reconcile`, every five minutes, authenticated by a key in `integrations`) catches payments completed after the tab was closed, releases expired holds, and after 48 hours refunds an offer deposit and relists the car, as the old site did. A reservation past 48 hours is left for staff, also as the old site did.
  - Staff: `/admin/deposits` shows offers with the floor, and has Mark sold and Refund (two presses). Refunds go through Stripe.
  - There is no Stripe webhook; state is read from Stripe when the shopper returns and by the timer.
  - Test mode: the Payments page holds a Stripe test key beside the live one. A signed-in staff member can switch their browser to test mode there; deposits they start are marked `test`, run on the test key and take Stripe's test card (4242 4242 4242 4242). A paid test deposit still marks the real car pending until refunded.
  - Checkout is limited to cards. Stripe's Link may still show its own bank and pay-later choices on the page; that is a Stripe dashboard setting.
  - A paid checkout can be seen by two requests at once (the return page and the timer). `paid()` first moves the record to `confirming` in one statement, and only the request that made that change acts on it. Found in testing: without it the car was held but the record was labelled as a conflict.
  - Run end to end in test mode on 2026-11-30 with the Wraith: reservation paid, car pending, refund through Stripe, car relisted; offer under the floor (hold placed, "sending your offer to our team", hold cancelled at Stripe with nothing captured); offer over the floor (hold cancelled, $500 paid, car pending, refund, car relisted). Not run: two shoppers racing for one car with real payments (the SQL claim was tested on its own), the 48 hour automatic refund, and anything on the live key beyond creating unpaid checkouts.
- Done (2026-11-30): credit applications. Migration 0011, the `credit` function, `src/pages/Credit.jsx`. Public form at `/credit-application` (the old address), staff screen at `/admin/credit-apps`.
  - Social Security number, date of birth and licence number (applicant and co-applicant) are split off by the function and sealed with `pgp_sym_encrypt` under a key generated inside the database and held in Supabase Vault (`credit_app_key`). Nobody, including the staff role, can select the `sealed` column. Staff read it only through `reveal_credit_application()`, which writes who and when to `credit_application_views`; the screen shows that log.
  - Never select `*` from `credit_applications`: the sealed column is not granted and the query fails. Use the column list in `store.js`.
  - Licence photos go to the private `credit-docs` bucket: applicants can add, only staff can read (five minute signed links) or delete.
  - The old site stored these in plain text and emailed the full application, SSN included. This one emails the team only that an application arrived. Do not add sensitive fields to any email, log or lead.
  - Agents: no agent function reads this table, in line with the standing rule.
  - Tested in a browser against the live database: submit with a licence photo, sealed fields absent from the page and from `details`, reveal, view log, licence photo link, anonymous read refused.
- Photos (2026-11-30): Connor reported a fuzzy banner. Cause: the stored copies were capped at 1280 wide and some originals are small (the McLaren's cover is a 965 pixel portrait). `scripts/upgrade_photos.py` records each photo's original size (`w`, `h`) and stores a copy up to 2560 wide as `large` (`lw` is its width) wherever the original is at least 1300 wide; nothing is enlarged. `Photo` offers `large` through `srcset`; the home banner uses `bannerPhoto()` (first landscape photo with a `large` at least 1400 wide) and shows only featured cars that have one. Do not fix soft photos with upscaling or sharpening filters: Connor wants nothing that reads as processed. The real fix for a soft car is better originals. Photos added through the admin are stored as uploaded, with no `large`, so a newly added car stays off the banner until this is extended to uploads.
- Done (2026-11-30): detailing. Migration 0012, the `detailing` function, `src/pages/Detailing.jsx`, prices in `src/lib/detailing.js` (the function has its own copy and is the one that counts).
  - `/detailing` books a detail online: vehicle type, service, add-ons, drop-off or mobile, an open time, then a $25 deposit on Stripe's page. Stripe returns the customer to `/detailing/booking/<token>`, where they can also cancel. The old cancel address `/detailing/cancel/<token>` shows the same page.
  - Rules are the old site's: 48 hours notice, half hour starts, opening hours Mon to Fri 9 to 7 and Sat 9 to 5, drop-off work can run into the next open day, mobile must fit in one day within 15 miles with 45 minutes of travel blocked either side and a $75 fee. Cancelling 48 hours or more ahead refunds the deposit automatically; later than that the booking becomes `cancel_requested` and staff choose to keep or refund.
  - `book_detailing()` takes a slot under one lock, so two customers cannot hold the same hours. A slot is held 35 minutes while the deposit is paid (Stripe's shortest checkout is 30).
  - Confirmed work is written to the detailing Google Calendar (the old site's calendar id, overridable with the `DETAILING_CALENDAR_ID` secret), and events already on that calendar block those hours on the site. `google` gained a `busy` action for this; it lists events, which the existing `calendar.events` permission allows.
  - Distance for mobile service is worked out by the SQL function `detailing_miles()` with the `http` extension (US Census geocoder first, then Photon), because the lookup services refuse calls from the edge functions. The showroom coordinates are the old site's.
  - Paint correction and ceramic coating are an estimate request form, no deposit; rows go to `detailing_estimates` and the CRM. Staff screen: `/admin/detailing`.
  - `supabase/functions/_shared/stripe.ts` holds the Stripe helper; `deposits` still has its own copy.
  - Tested in Stripe test mode against the live database: open times, booking, payment, calendar write, the slot disappearing for the next customer, customer cancel with refund and calendar clean-up, mobile refused at 503 miles and accepted at 6, double booking refused. Not tested: a late cancellation, staff keep or refund, a job spanning two days booked for real, the estimate form end to end.
  - Left out on purpose: the old page's customer reviews and "why choose us" claims (not verified), estimate photo uploads, and the before and after portfolio (empty on the old site).
- Done (2026-11-30): more of the CRM, in `src/pages/admin/CrmTools.jsx`.
  - Email from a customer's page (Email tab) and from a front desk draft ("Edit and send"). The `crm-mail` function sends from team@ through the Google connection, refuses customers marked do not email, and logs an "Outgoing Email" activity. A person always presses Send; no agent sends.
  - Email templates at `/admin/crm/email-templates`, with `{{first_name}}` and `{{vehicle}}`.
  - Duplicates at `/admin/crm/duplicates`: customers sharing an email or phone, merged by `merge_customers()` (migration 0014). The import left no duplicates.
  - Reports at `/admin/crm/reports`: leads, open, sold, close rate and breakdowns by source, status, type, month and car, worked out in the browser from the opportunities list.
  - `inquiry_to_crm()` (migration 0013) now gives leads from the popup, credit applications, detailing, appointments, reservations and offers their own source.
  - Tested in a browser against the live database: template create, fill and delete, a real email to team@ with its log entry, a merge of two throwaway records, the reports page.
- Done (2026-11-30): the lead offer (`src/components/LeadOffer.jsx`). The old site's "$295 off your purchase" popup, which produced about a third of its leads, is back as a corner card: once per browser, after 12 seconds, on the inventory and on the home page once the banner has scrolled away. It was a full-screen popup at 8 seconds on the old site; Connor has not been asked whether he prefers that. The old site also suppressed it by visitor IP; this one remembers by browser only.
- Done (2026-11-30): `public/robots.txt`, and a sitemap served by the `feeds` function (`?type=sitemap`) listing the public pages and every listed car. The feeds now send each photo's sharpest copy.
- Still to build, in order: DealerCenter import; appraisal analytics; Instagram feed on the home page; link previews for shared cars; concierge reading CARFAX and taking offers; a banner photo picker in the admin; high-resolution copies for photos uploaded through the admin.
- Decided by Connor: everything is rebuilt; Social Security numbers move across; the concierge runs on a Claude Opus agent that reports to the dashboard; an agent team supports the back office. No agent may be given Social Security numbers or the power to move money without staff approval.

## Agents

Approved team: concierge (site chat), front desk (lead triage and replies), payments (watches Stripe, prepares actions), credit desk, inventory, manager (daily briefing). Standing rules: no agent is given Social Security numbers, dates of birth or licence numbers, and none may refund, capture or release money without a staff click. Every agent writes to `activities` with `actor = 'agent'`.

- Built: the concierge. `supabase/functions/concierge/index.ts` runs a Claude Opus 5.5 tool loop on the Messages API (three tools: search inventory, read one listing, save a lead). Conversations are stored whole in `concierge_conversations` and shown at `/admin/concierge`; a saved lead goes through `inquiries` into the CRM as source "Concierge Chat", with a task when the visitor wants a visit or a call. The widget is `src/components/Concierge.jsx`.
- Limits: 40 visitor messages a conversation, 1,500 characters a message, 8 new conversations an hour from one address. Effort is `low`; refusals fall back server-side.
- The key is the function secret `ANTHROPIC-KEY` (falling back to `ANTHROPIC_KEY`, then `ANTHROPIC_API_KEY`). It must be a key created inside a workspace; an organisation-level key is rejected.
- Tested live on 2026-11-29: inventory answers, a listing question it could not answer (it said so and offered a check by VIN), refusing to negotiate or quote payments, lead capture with a visit task, a second save in one conversation becoming an update, refusing a Social Security number, an instruction-override attempt and an off-topic question. About 2 cents a visitor message.
- Known gap: when the concierge saves a second time in one conversation, the stored `lead.wants` is overwritten by the newer one (the CRM keeps both notes).
- Built: front desk, inventory and manager, in `supabase/functions/staff-agents/index.ts` (signed-in staff only; one Claude Opus 5.5 request each, returning a fixed shape). None of them sends, publishes or changes a record; staff apply suggestions with a click.
  - Front desk: on a lead (customer page, Opportunities), reads the lead, history and listing and returns a read, a rating, a next step, a task and a draft reply. Stored in `opportunities.metadata.front_desk` and logged as an agent activity. It is not shown date of birth.
  - Inventory: in the listing editor, checks the record for gaps and contradictions and drafts a description from the entered facts only.
  - Manager: on Today, writes a briefing from open leads, tasks, concierge chats and inventory into `briefings`. On request only; nothing runs on a schedule yet.
  - Tested live 2026-11-29 with test leads, about 10 to 14 seconds a request.
- Not built: payments and credit desk (they wait on Stripe and credit applications). Front desk cannot send email until an email service is chosen; today it drafts and staff send.

## Valuation page and SpecScan

- `/sell-your-car` (with `/value` and `/sell` redirecting to it) takes a VIN, mileage, plan (trade in, sell, consign), condition and contact details. The VIN is checked against the public NHTSA decoder so the shopper sees their car named.
- The page calls the `valuation` edge function (`supabase/functions/valuation/index.ts`, deployed with JWT checking off because the form is public). The function saves the lead first, then calls SpecScan's partner endpoint with the secret `SPECSCAN_PARTNER_KEY`, and returns only SpecScan's `customer` block. The staff detail is saved in `inquiries.valuation` and shown under the message in the staff tools.
- The figure is an estimate, never an "offer": the label and terms line come from SpecScan and are shown as given. With no figure the page says the car will be valued by hand.
- Shoppers can insert messages but cannot write `inquiries.valuation` (column grants in migration 0003).
- Switched on: `SPECSCAN_PARTNER_KEY` is set under Edge Functions > Secrets and the dealership's numbers are set in SpecScan. If the key is ever removed, every lead is still saved and marked "value by hand".
- Checked: the function with no key set, input validation, the page end to end, and on 2026-11-29 a real priced answer with the key set (a 2019 911, trade in, came back as a range with the staff detail saved on the lead). SpecScan reported caps of 10 a day and 120 a month for this site.
- The request and answer format is SpecScan's `PARTNER-VALUES.md` (worker V24.21). The rule below still stands: this project calls SpecScan, it never touches SpecScan's code or database.

## Priorities, in order

1. Done: rebranded to the neon sign. Dark theme, colours sampled from the logo: electric blue `#0068FC` (the sign is blue, not aqua), red `#F40C0A` as a small accent. Source logo is `public/brand/logo-neon.png`; `scripts/make_logo.py` rebuilds the site files from it with a clean glow. Connor still to review the look.
2. Done: all 112 listing photos are in the Supabase `photos` bucket at two sizes (224 files, 35 MB) and every listing points at them; nothing loads from the old site. `scripts/migrate_photos.py` did the copy. The full-size originals (about 5 MB each) were not copied and still live only on the old host.
3. Done: `.env` is wired up locally (gitignored). The staff account is `team@coastaldreamcars.com`. The staff flow was run end to end against the live database on 2026-11-28: sign in, add a draft, upload a photo, publish, edit, shopper message arrives, delete, change password. Staff change their password at `/admin/account`.
4. Deploy on Cloudflare Workers static assets (build `npm run build`, deploy `npx wrangler deploy`, settings in `wrangler.jsonc`). The Cloudflare project `coastal-dream-cars` exists and is connected to this repo; its first build on 2026-11-29 failed on the old `_redirects` file, since replaced by `not_found_handling` in `wrangler.jsonc`. The `VITE_` variables must be set as build variables there.
5. Build the virtual showroom viewer for vehicle pages (direction agreed with Connor on 2026-11-28, replacing the scan-first plan):
   - A modelled room, not the real showroom: dark space, white platform under the car, hexagonal ceiling lights, the neon logo on the back wall. Build it in Three.js.
   - On the platform, a 3D model of the car that the shopper rotates. Clickable hotspots on the model (wheels, interior, engine bay, paint) open the actual listing photos of that part. Staff place hotspots and link them to photos in `/admin`.
   - The full set of real photos (typically 30 to 40 per car) also sits on the same page.
   - Open question, not solved: where each car's 3D model comes from. 30 to 40 listing photos cannot produce an accurate reconstruction. Options are an AI image-to-3D model (plausible shape, invented detail, not the real car; Connor's Higgsfield account is on the free plan with no credits), a purchased or licensed model per make and model, or a real walkaround capture (150+ stills or a video). Whatever is used, label the model as a representation and let the photos carry accuracy. Never present a generated model as the actual car.
   - The existing Gaussian-splat viewer (`src/components/Walkthrough.jsx`) and staff scan tools stay as the path for real captures.
   - Already in place for it: the home page's showroom stage (`src/components/Showroom.jsx`) and the vehicle page stage each hold either photos or a 3D viewer in one frame, switched by a tab. The modelled room would mount there.
6. Later: automatic walkaround-video-to-scan processing (not built; the video is only stored today), and real financing and detailing flows (currently phone links).

## Rules

- One PR at a time, show the diff, fast merge. Surgical changes over rewrites. Investigate before building.
- Listing copy: confirmed details only, no assumed options, concise and human, no hyphens, nothing AI-sounding.
- The home page says every car can be walked in 3D. That is only true once cars are scanned; keep the copy honest to what is live.
- This Supabase project is separate from SpecScan. Never touch SpecScan or EdgeRunner.
- Push back when Connor is wrong.
