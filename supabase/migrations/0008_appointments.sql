-- Appointment requests, and a private place for connections to outside accounts (Google).

-- Service role only: no policies, no grants. Holds the Google refresh token for team@.
create table public.integrations (
  name text primary key,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.integrations enable row level security;
revoke all on public.integrations from anon, authenticated;

create table public.appointment_requests (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,                 -- in the customer's "pick a time" link
  customer_name text not null,
  email text not null,
  phone text not null,
  vehicle_id text references public.vehicles (id) on delete set null,
  vehicle_name text,
  preferred_at timestamptz not null,
  notes text,
  status text not null default 'New' check (status in ('New', 'Times_Suggested', 'Confirmed', 'Declined', 'Cancelled')),
  proposed_times jsonb not null default '[]', -- ISO times staff offered instead
  confirmed_at timestamptz,
  calendar_event_id text,
  calendar_event_link text,
  staff_notes text,
  customer_contacted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointment_requests_status_idx on public.appointment_requests (status, preferred_at);
alter table public.appointment_requests enable row level security;
revoke all on public.appointment_requests from anon;
-- Staff read the list directly; every change goes through the `appointments` function.
create policy "staff read appointments" on public.appointment_requests for select to authenticated using ((select public.is_staff()));
create trigger appointment_requests_touch before update on public.appointment_requests for each row execute function public.touch_updated_at();
