-- Fast Finish Detailing: online bookings with a $25 deposit, and estimate requests for
-- paint correction and ceramic coating. Bookings change only through the `detailing` function.

create table public.detailing_bookings (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,                 -- in the customer's manage link
  test boolean not null default false,        -- taken on the Stripe test key by staff
  -- hold (paying), confirmed, cancel_requested (inside 48 hours, staff decide), cancelled, completed, expired
  status text not null default 'hold',
  customer_name text not null,
  email text not null,
  phone text not null,
  vehicle_type text not null,
  vehicle text,                               -- year, make, model, colour as typed
  service_type text not null,
  add_ons jsonb not null default '[]',
  location text not null default 'Drop-off',  -- Drop-off | Mobile
  address text,
  distance_miles numeric,
  base_price numeric not null,
  add_on_total numeric not null default 0,
  mobile_fee numeric not null default 0,
  total numeric not null,
  deposit numeric not null default 25,
  duration_min int not null,
  service_start timestamptz not null,
  service_end timestamptz not null,           -- when the car is expected to be done
  blocks jsonb not null,                      -- [{start,end}] every stretch of time this job takes, travel included
  notes text,
  checkout_session_id text,
  payment_intent_id text,
  refund_id text,
  calendar_event_ids jsonb not null default '[]',
  hold_expires_at timestamptz,
  cancel_reason text,
  staff_notes text,
  audit jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index detailing_bookings_status_idx on public.detailing_bookings (status, service_start);
alter table public.detailing_bookings enable row level security;
revoke all on public.detailing_bookings from anon;
create policy "staff read detailing bookings" on public.detailing_bookings for select to authenticated using ((select public.is_staff()));
create trigger detailing_bookings_touch before update on public.detailing_bookings for each row execute function public.touch_updated_at();

-- Take a slot. One booking at a time gets past the lock, so two customers cannot both hold the
-- same hours. Returns null when any of the requested time is already taken.
create function public.book_detailing(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('detailing_bookings'));
  if exists (
    select 1 from public.detailing_bookings b, jsonb_array_elements(b.blocks) x, jsonb_array_elements(p->'blocks') y
     where (b.status in ('confirmed', 'cancel_requested') or (b.status = 'hold' and b.hold_expires_at > now()))
       and (x->>'start')::timestamptz < (y->>'end')::timestamptz and (y->>'start')::timestamptz < (x->>'end')::timestamptz
  ) then
    return null;
  end if;
  insert into public.detailing_bookings (token, test, customer_name, email, phone, vehicle_type, vehicle, service_type, add_ons, location, address, distance_miles,
    base_price, add_on_total, mobile_fee, total, deposit, duration_min, service_start, service_end, blocks, notes, hold_expires_at, audit)
  values (p->>'token', coalesce((p->>'test')::boolean, false), p->>'customer_name', p->>'email', p->>'phone', p->>'vehicle_type', p->>'vehicle', p->>'service_type',
    coalesce(p->'add_ons', '[]'::jsonb), p->>'location', nullif(p->>'address', ''), (p->>'distance_miles')::numeric,
    (p->>'base_price')::numeric, (p->>'add_on_total')::numeric, (p->>'mobile_fee')::numeric, (p->>'total')::numeric, (p->>'deposit')::numeric, (p->>'duration_min')::int,
    (p->>'service_start')::timestamptz, (p->>'service_end')::timestamptz, p->'blocks', nullif(p->>'notes', ''), (p->>'hold_expires_at')::timestamptz,
    jsonb_build_array(jsonb_build_object('at', now(), 'event', 'held', 'detail', 'Slot held while the deposit is paid')))
  returning id into new_id;
  return new_id;
end $$;
revoke execute on function public.book_detailing(jsonb) from public, anon, authenticated;

create table public.detailing_estimates (
  id uuid primary key default gen_random_uuid(),
  request_type text not null,                 -- Paint Correction | Ceramic Coating
  customer_name text not null,
  email text not null,
  phone text,
  vehicle text,
  paint_condition text,
  desired_result text,
  has_existing_coating text,
  preferred_timeframe text,
  comments text,
  status text not null default 'New' check (status in ('New', 'Contacted', 'Quoted', 'Closed')),
  staff_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.detailing_estimates enable row level security;
revoke all on public.detailing_estimates from anon;
create policy "staff use detailing estimates" on public.detailing_estimates for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create trigger detailing_estimates_touch before update on public.detailing_estimates for each row execute function public.touch_updated_at();

-- Every five minutes: release slots whose deposit was never paid, and pick up payments finished
-- after the tab was closed.
select cron.schedule('detailing-reconcile', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://hfcxjunrvhkcdspfmnpp.supabase.co/functions/v1/detailing',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select data->>'key' from public.integrations where name = 'cron')),
    body := '{"action":"reconcile"}'::jsonb)
$$);

create extension if not exists http with schema extensions;

-- How far an address is from the showroom, in miles, or null if it cannot be found.
-- Looked up from the database because the lookup services refuse the edge functions' addresses.
-- The US Census Bureau's geocoder is tried first (street addresses), then OpenStreetMap's.
-- The showroom's coordinates are the old site's.
create function public.detailing_miles(p_address text) returns numeric
language plpgsql security definer set search_path = '' as $$
declare
  body jsonb;
  lat double precision;
  lng double precision;
  home_lat constant double precision := 34.1631765;
  home_lng constant double precision := -77.9158746;
  q text := extensions.urlencode(p_address);
  a double precision;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '8');
  begin
    select content::jsonb into body from extensions.http_get('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=' || q);
    lat := (body #>> '{result,addressMatches,0,coordinates,y}')::double precision;
    lng := (body #>> '{result,addressMatches,0,coordinates,x}')::double precision;
  exception when others then lat := null;
  end;
  if lat is null then
    begin
      select content::jsonb into body from extensions.http_get('https://photon.komoot.io/api/?limit=1&q=' || q);
      lng := (body #>> '{features,0,geometry,coordinates,0}')::double precision;
      lat := (body #>> '{features,0,geometry,coordinates,1}')::double precision;
    exception when others then lat := null;
    end;
  end if;
  if lat is null or lng is null then return null; end if;
  a := sin(radians(lat - home_lat) / 2) ^ 2 + cos(radians(home_lat)) * cos(radians(lat)) * sin(radians(lng - home_lng) / 2) ^ 2;
  return round((3958.8 * 2 * atan2(sqrt(a), sqrt(1 - a)))::numeric, 1);
end $$;
revoke execute on function public.detailing_miles(text) from public, anon, authenticated;
