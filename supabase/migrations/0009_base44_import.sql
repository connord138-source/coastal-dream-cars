-- For bringing the old Base44 site's records across (scripts/import_base44.py).
-- legacy_id is the record's id on the old site: it makes the import safe to run twice and lets
-- old /inventory/<id> links find the car. `legacy` keeps the old row whole, so fields this
-- schema has no column for are not lost.

alter table public.vehicles add column legacy_id text unique;
alter table public.customers add column legacy_id text unique, add column legacy jsonb;
alter table public.opportunities add column legacy_id text unique, add column legacy jsonb;
alter table public.activities add column legacy_id text unique;
alter table public.tasks add column legacy_id text unique, add column legacy jsonb;
alter table public.customer_vehicles add column legacy_id text unique, add column legacy jsonb;

-- Old records with no home here yet (appraisal detail, website leads, contact messages,
-- reservations, offers, detailing bookings), kept whole until their features are rebuilt.
-- Credit applications are NOT stored here: they hold Social Security numbers.
create table public.legacy_records (
  kind text not null,
  legacy_id text not null,
  data jsonb not null,
  created_at timestamptz,
  primary key (kind, legacy_id)
);
alter table public.legacy_records enable row level security;
revoke all on public.legacy_records from anon;
create policy "staff use legacy records" on public.legacy_records for all to authenticated
  using ((select public.is_staff())) with check ((select public.is_staff()));
