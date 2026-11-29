-- CRM core: customers, opportunities (leads), activity log, tasks, customers' own vehicles and
-- email templates. Field names follow the old Base44 CRM so its export can be imported as is.
-- Staff only. Website forms feed in through the trigger at the bottom.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text,
  preferred_name text,
  primary_email text,
  primary_phone text,
  normalized_email text generated always as (nullif(lower(trim(primary_email)), '')) stored,
  normalized_phone text generated always as (nullif(right(regexp_replace(coalesce(primary_phone, ''), '\D', '', 'g'), 10), '')) stored,
  street_address text, city text, state text, zip text,
  date_of_birth date,
  customer_type text not null default 'New Lead',
  lead_source text,
  source_detail text,
  preferred_contact_method text,
  do_not_call boolean not null default false,
  do_not_email boolean not null default false,
  do_not_text boolean not null default false,
  tags text[] not null default '{}',
  notes text,
  dealercenter_id text,
  assigned_to uuid references public.staff (user_id) on delete set null,
  last_contacted_date timestamptz,
  last_activity_date timestamptz,
  next_follow_up_date date,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_email_idx on public.customers (normalized_email);
create index customers_phone_idx on public.customers (normalized_phone);
create index customers_assigned_idx on public.customers (assigned_to);

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  vehicle_id text references public.vehicles (id) on delete set null,
  vehicle_name text,
  opportunity_type text not null default 'General Inquiry',
  status text not null default 'New',
  rating text,
  lead_source text,
  source_detail text,
  original_message text,
  assigned_to uuid references public.staff (user_id) on delete set null,
  next_follow_up_date date,
  last_contacted_date timestamptz,
  date_received timestamptz not null default now(),
  date_closed timestamptz,
  sale_price numeric,
  sale_date date,
  lost_reason text,
  archived boolean not null default false,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index opportunities_customer_idx on public.opportunities (customer_id);
create index opportunities_vehicle_idx on public.opportunities (vehicle_id);
create index opportunities_status_idx on public.opportunities (status);
create index opportunities_assigned_idx on public.opportunities (assigned_to);

-- Everything that happens to a customer, by staff, the website or an agent. Append only in practice.
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  vehicle_id text references public.vehicles (id) on delete set null,
  activity_type text not null default 'Note',
  content text,
  admin_user text,                      -- who did it, as shown: a staff name, "Website", or an agent's name
  admin_user_id uuid,
  actor text not null default 'staff',  -- staff | system | agent
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activities_customer_idx on public.activities (customer_id, created_at desc);
create index activities_opportunity_idx on public.activities (opportunity_id);
create index activities_vehicle_idx on public.activities (vehicle_id);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers (id) on delete cascade,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  vehicle_id text references public.vehicles (id) on delete set null,
  title text not null,
  task_type text not null default 'Follow-Up',
  status text not null default 'Open',
  due_date date,
  due_time time,
  notes text,
  assigned_to uuid references public.staff (user_id) on delete set null,
  assigned_to_name text,
  created_by_name text,
  completion_date timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_customer_idx on public.tasks (customer_id);
create index tasks_opportunity_idx on public.tasks (opportunity_id);
create index tasks_vehicle_idx on public.tasks (vehicle_id);
create index tasks_assigned_idx on public.tasks (assigned_to);
create index tasks_open_due_idx on public.tasks (due_date) where status = 'Open';

create table public.customer_vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  relationship text not null default 'Owns',   -- Owns | Trade-In | Sold To Us | Bought From Us
  year int, make text, model text, trim text, vin text, mileage int, color text, notes text,
  created_at timestamptz not null default now()
);
create index customer_vehicles_customer_idx on public.customer_vehicles (customer_id);

create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.customers enable row level security;
alter table public.opportunities enable row level security;
alter table public.activities enable row level security;
alter table public.tasks enable row level security;
alter table public.customer_vehicles enable row level security;
alter table public.email_templates enable row level security;

create policy "staff use customers" on public.customers for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff use opportunities" on public.opportunities for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff use activities" on public.activities for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff use tasks" on public.tasks for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff use customer vehicles" on public.customer_vehicles for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create policy "staff use email templates" on public.email_templates for all to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
create trigger opportunities_touch before update on public.opportunities for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();
create trigger email_templates_touch before update on public.email_templates for each row execute function public.touch_updated_at();

-- Website forms. Every message saved to `inquiries` becomes (or joins) a customer, opens an
-- opportunity and writes the first line of that customer's activity log.
alter table public.inquiries add column customer_id uuid references public.customers (id) on delete set null;
alter table public.inquiries add column opportunity_id uuid references public.opportunities (id) on delete set null;
create index inquiries_customer_idx on public.inquiries (customer_id);
create index inquiries_opportunity_idx on public.inquiries (opportunity_id);

create function public.inquiry_to_crm() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_id uuid;
  o_id uuid;
  em text := nullif(lower(trim(new.email)), '');
  ph text := nullif(right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10), '');
  nm text := trim(coalesce(new.name, ''));
  first text := split_part(nm, ' ', 1);
  o_type text := 'Vehicle Purchase';
  o_source text := 'Vehicle Inquiry';
  o_status text := 'New';
begin
  if new.vehicle like 'Valuation:%' then
    o_type := 'Vehicle Appraisal'; o_source := 'Vehicle Appraisal'; o_status := 'New Appraisal';
  elsif new.vehicle = 'Contact form' then
    o_type := 'General Inquiry'; o_source := 'Contact Form';
  end if;

  if em is not null then select id into c_id from public.customers where normalized_email = em order by created_at limit 1; end if;
  if c_id is null and length(ph) = 10 then select id into c_id from public.customers where normalized_phone = ph order by created_at limit 1; end if;
  if c_id is null then
    insert into public.customers (first_name, last_name, primary_email, primary_phone, lead_source)
    values (coalesce(nullif(first, ''), 'Unknown'), nullif(trim(substr(nm, length(first) + 1)), ''), new.email, new.phone, o_source)
    returning id into c_id;
  end if;

  insert into public.opportunities (customer_id, vehicle_id, vehicle_name, opportunity_type, status, lead_source, original_message)
  values (c_id, new.vehicle_id, new.vehicle, o_type, o_status, o_source, new.message)
  returning id into o_id;

  insert into public.activities (customer_id, opportunity_id, vehicle_id, activity_type, content, admin_user, actor)
  values (c_id, o_id, new.vehicle_id, 'Form Submission', concat_ws(E'\n', new.vehicle, new.message), 'Website', 'system');

  update public.customers set last_activity_date = now() where id = c_id;
  new.customer_id := c_id;
  new.opportunity_id := o_id;
  return new;
end $$;
revoke execute on function public.inquiry_to_crm() from public, anon, authenticated;
create trigger inquiries_to_crm before insert on public.inquiries for each row execute function public.inquiry_to_crm();
