-- Reservation deposits and private offers, both taken through Stripe by the `deposits` function.

-- Why a car is pending, until when, and which deposit holds it. Public like the rest of the row.
alter table public.vehicles add column pending_reason text, add column pending_until timestamptz, add column pending_ref uuid;

create table public.deposits (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('reservation', 'offer')),
  token text not null unique,                 -- in the customer's link
  vehicle_id text references public.vehicles (id) on delete set null,
  vehicle_name text,
  customer_name text not null,
  email text not null,
  phone text not null,
  -- reservation: awaiting_payment, paid, paid_conflict, refunded, completed, expired
  -- offer: awaiting_auth, active, sent_to_team, eligible, paid, paid_conflict, refunded, completed, ended, expired
  status text not null,
  offer_amount numeric,
  floor numeric,                              -- landed cost plus markup when the offer began; staff only
  auth_session_id text, auth_intent_id text,  -- the $100 card hold on an offer
  deposit_session_id text, deposit_intent_id text,
  amount numeric,                             -- deposit paid, in dollars
  session_expires_at timestamptz,
  pending_until timestamptz,
  refund_id text,
  staff_notes text,
  audit jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deposits_vehicle_idx on public.deposits (vehicle_id);
create index deposits_status_idx on public.deposits (status);
alter table public.deposits enable row level security;
revoke all on public.deposits from anon;
-- Staff read the list; every change goes through the function.
create policy "staff read deposits" on public.deposits for select to authenticated using ((select public.is_staff()));
create trigger deposits_touch before update on public.deposits for each row execute function public.touch_updated_at();

-- One statement decides who gets the car, so a reservation and an offer cannot both win it.
create function public.claim_vehicle(p_vehicle text, p_reason text, p_ref uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.vehicles set status = 'pending', pending_reason = p_reason, pending_until = now() + interval '48 hours', pending_ref = p_ref
   where id = p_vehicle and status = 'available';
  return found;
end $$;
create function public.release_vehicle(p_ref uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.vehicles set status = 'available', pending_reason = null, pending_until = null, pending_ref = null
   where pending_ref = p_ref and status = 'pending';
  return found;
end $$;
revoke execute on function public.claim_vehicle(text, text, uuid) from public, anon, authenticated;
revoke execute on function public.release_vehicle(uuid) from public, anon, authenticated;

-- Every five minutes the function tidies up: expired card holds, checkouts paid after the tab
-- was closed, and offer holds past 48 hours. The key proves the call came from this database.
create extension if not exists pg_cron;
create extension if not exists pg_net;
insert into public.integrations (name, data) values ('cron', jsonb_build_object('key', gen_random_uuid()::text || gen_random_uuid()::text))
on conflict (name) do nothing;
select cron.schedule('deposits-reconcile', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://hfcxjunrvhkcdspfmnpp.supabase.co/functions/v1/deposits',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select data->>'key' from public.integrations where name = 'cron')),
    body := '{"action":"reconcile"}'::jsonb)
$$);

-- A test deposit runs on the Stripe test key (staff only), for trying the flow with test cards.
alter table public.deposits add column test boolean not null default false;

-- Claiming again for the deposit that already holds the car succeeds, so a retried confirmation is harmless.
create or replace function public.claim_vehicle(p_vehicle text, p_reason text, p_ref uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.vehicles set status = 'pending', pending_reason = p_reason, pending_until = now() + interval '48 hours', pending_ref = p_ref
   where id = p_vehicle and (status = 'available' or (status = 'pending' and pending_ref = p_ref));
  return found;
end $$;
