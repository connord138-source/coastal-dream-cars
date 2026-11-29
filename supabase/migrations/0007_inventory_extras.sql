-- Listing fields the old site had and the feeds need, plus what each car cost.

alter table public.vehicles
  add column carfax_url text,          -- public link to the uploaded CARFAX PDF
  add column doors int,
  add column mpg_city int,
  add column mpg_highway int,
  add column sold_on date;

-- Landed cost is staff-only and never sent to the public site. It sets the floor for private offers.
create table public.vehicle_costs (
  vehicle_id text primary key references public.vehicles (id) on delete cascade,
  landed_cost numeric,
  markup_percent numeric not null default 5,
  updated_at timestamptz not null default now()
);
alter table public.vehicle_costs enable row level security;
create policy "staff use vehicle costs" on public.vehicle_costs for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
create trigger vehicle_costs_touch before update on public.vehicle_costs for each row execute function public.touch_updated_at();
revoke all on public.vehicle_costs from anon;
