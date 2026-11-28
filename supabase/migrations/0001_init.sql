-- Coastal Dream Cars: listings, shopper messages, staff access and file storage.

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text,
  created_at timestamptz not null default now()
);

create function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

create table public.vehicles (
  id text primary key,                 -- the stock number
  slug text not null unique,
  stock text not null,
  vin text,
  year int not null,
  make text not null,
  model text not null,
  trim text,
  price numeric,
  was_price numeric,
  mileage int,
  body text,
  transmission text,
  fuel text,
  engine text,
  drivetrain text,
  exterior text,
  interior text,
  description text,
  features jsonb not null default '[]',
  photos jsonb not null default '[]',  -- ordered; first is the cover
  scan jsonb,                          -- { splat, video, transform, views[], note }
  status text not null default 'draft' check (status in ('draft', 'available', 'pending', 'sold')),
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.inquiries (
  id bigint generated always as identity primary key,
  vehicle_id text references public.vehicles (id) on delete set null,
  vehicle text,
  name text not null,
  email text not null,
  phone text,
  message text,
  created_at timestamptz not null default now()
);

create index inquiries_vehicle_id_idx on public.inquiries (vehicle_id);

alter table public.staff enable row level security;
alter table public.vehicles enable row level security;
alter table public.inquiries enable row level security;

create policy "staff can see the staff list" on public.staff for select to authenticated using ((select public.is_staff()));

create policy "anyone can read published cars" on public.vehicles for select to anon using (status <> 'draft');
create policy "signed-in users read published cars, staff read all" on public.vehicles for select to authenticated using (status <> 'draft' or (select public.is_staff()));
create policy "staff can add cars" on public.vehicles for insert to authenticated with check ((select public.is_staff()));
create policy "staff can edit cars" on public.vehicles for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff can delete cars" on public.vehicles for delete to authenticated using ((select public.is_staff()));

create policy "anyone can send a message" on public.inquiries for insert to anon, authenticated with check (true);
create policy "staff can read messages" on public.inquiries for select to authenticated using ((select public.is_staff()));

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger vehicles_touch before update on public.vehicles for each row execute function public.touch_updated_at();

-- Files. Photos and finished scans are public; raw walkaround videos are staff-only.
insert into storage.buckets (id, name, public) values
  ('photos', 'photos', true), ('scans', 'scans', true), ('walkarounds', 'walkarounds', false)
on conflict (id) do nothing;

create policy "staff upload files" on storage.objects for insert to authenticated
  with check (bucket_id in ('photos', 'scans', 'walkarounds') and (select public.is_staff()));
create policy "staff manage files" on storage.objects for update to authenticated
  using (bucket_id in ('photos', 'scans', 'walkarounds') and (select public.is_staff()));
create policy "staff delete files" on storage.objects for delete to authenticated
  using (bucket_id in ('photos', 'scans', 'walkarounds') and (select public.is_staff()));
create policy "staff read walkaround videos" on storage.objects for select to authenticated
  using (bucket_id = 'walkarounds' and (select public.is_staff()));
