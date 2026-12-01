-- What a car's CARFAX report says, read once by the concierge and kept so the same PDF is not
-- read (and paid for) again on every question. `version` is the file's etag: a report replaced
-- under the same address is read afresh. Staff can read these; the public site never does.
create table public.carfax_summaries (
  vehicle_id text primary key references public.vehicles(id) on delete cascade on update cascade,
  url text not null,
  version text not null default '',
  summary jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.carfax_summaries enable row level security;
create policy "staff read carfax summaries" on public.carfax_summaries for select to authenticated using (public.is_staff());
revoke all on public.carfax_summaries from anon;
