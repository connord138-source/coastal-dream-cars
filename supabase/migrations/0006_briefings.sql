-- The manager agent's daily briefings. Written by the `staff-agents` edge function; staff read them.
create table public.briefings (
  id uuid primary key default gen_random_uuid(),
  content jsonb not null,
  requested_by text,
  created_at timestamptz not null default now()
);
create index briefings_created_idx on public.briefings (created_at desc);
alter table public.briefings enable row level security;
create policy "staff read briefings" on public.briefings for select to authenticated using ((select public.is_staff()));
