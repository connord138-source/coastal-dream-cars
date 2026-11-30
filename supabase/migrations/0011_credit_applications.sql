-- Credit applications. Social Security numbers, dates of birth and licence numbers are never
-- stored in the clear: they are sealed with a key held in Supabase Vault, and can only be read
-- through reveal_credit_application(), which is staff only and records who looked and when.
-- The old site kept them as plain text and emailed them; this does neither.

create extension if not exists pgcrypto with schema extensions;
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'base64'), 'credit_app_key', 'Seals sensitive fields on credit applications')
 where not exists (select 1 from vault.secrets where name = 'credit_app_key');

create table public.credit_applications (
  id uuid primary key default gen_random_uuid(),
  legacy_id text unique,
  status text not null default 'New' check (status in ('New', 'In Review', 'Approved', 'Declined')),
  first_name text not null,
  last_name text not null,
  email text not null,
  phone text,
  vehicle_of_interest text,
  has_co_applicant boolean not null default false,
  details jsonb not null default '{}',      -- everything on the form that is not sealed
  ssn_last4 text,
  sealed bytea,                             -- { ssn, dob, dl_number, co: { ssn, dob, dl_number } }
  dl_photos jsonb not null default '[]',    -- paths in the private credit-docs bucket
  staff_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.credit_applications enable row level security;
revoke all on public.credit_applications from anon, authenticated;
-- Staff may read everything except the sealed column, and change only status and notes.
grant select (id, legacy_id, status, first_name, last_name, email, phone, vehicle_of_interest, has_co_applicant, details, ssn_last4, dl_photos, staff_notes, created_at, updated_at)
  on public.credit_applications to authenticated;
grant update (status, staff_notes) on public.credit_applications to authenticated;
create policy "staff read credit applications" on public.credit_applications for select to authenticated using ((select public.is_staff()));
create policy "staff update credit applications" on public.credit_applications for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));
create trigger credit_applications_touch before update on public.credit_applications for each row execute function public.touch_updated_at();

create table public.credit_application_views (
  id bigint generated always as identity primary key,
  application_id uuid not null references public.credit_applications (id) on delete cascade,
  viewed_by uuid,
  viewed_by_email text,
  viewed_at timestamptz not null default now()
);
create index credit_application_views_app_idx on public.credit_application_views (application_id);
alter table public.credit_application_views enable row level security;
revoke all on public.credit_application_views from anon, authenticated;
grant select on public.credit_application_views to authenticated;
create policy "staff read the view log" on public.credit_application_views for select to authenticated using ((select public.is_staff()));

create function public.credit_key() returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'credit_app_key'
$$;
revoke execute on function public.credit_key() from public, anon, authenticated;

-- Store one application. Called by the `credit` function for the public form, and by staff when
-- importing the old site's applications. `p_app` holds the open fields, `p_secret` the sealed ones.
create function public.store_credit_application(p_app jsonb, p_secret jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  ssn text := regexp_replace(coalesce(p_secret->>'ssn', ''), '\D', '', 'g');
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.is_staff() then
    raise exception 'not allowed';
  end if;
  insert into public.credit_applications (legacy_id, status, first_name, last_name, email, phone, vehicle_of_interest, has_co_applicant, details, ssn_last4, sealed, dl_photos, staff_notes, created_at)
  values (
    nullif(p_app->>'legacy_id', ''), coalesce(nullif(p_app->>'status', ''), 'New'),
    p_app->>'first_name', p_app->>'last_name', lower(p_app->>'email'), p_app->>'phone', p_app->>'vehicle_of_interest',
    coalesce((p_app->>'has_co_applicant')::boolean, false), coalesce(p_app->'details', '{}'::jsonb),
    nullif(right(ssn, 4), ''), extensions.pgp_sym_encrypt(p_secret::text, public.credit_key()),
    coalesce(p_app->'dl_photos', '[]'::jsonb), nullif(p_app->>'staff_notes', ''), coalesce((p_app->>'created_at')::timestamptz, now()))
  on conflict (legacy_id) do update set details = excluded.details, sealed = excluded.sealed, ssn_last4 = excluded.ssn_last4, dl_photos = excluded.dl_photos
  returning id into new_id;
  return new_id;
end $$;
revoke execute on function public.store_credit_application(jsonb, jsonb) from public, anon;

-- Staff only. Returns the sealed fields and writes down who asked.
create function public.reveal_credit_application(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare out jsonb;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  select extensions.pgp_sym_decrypt(sealed, public.credit_key())::jsonb into out from public.credit_applications where id = p_id;
  if out is null then raise exception 'not found'; end if;
  insert into public.credit_application_views (application_id, viewed_by, viewed_by_email) values (p_id, auth.uid(), auth.jwt()->>'email');
  return out;
end $$;
revoke execute on function public.reveal_credit_application(uuid) from public, anon;

-- Licence photos: a private bucket. Applicants can add a file but never read or list one;
-- staff read through short-lived signed links.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('credit-docs', 'credit-docs', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;
create policy "anyone can add a licence photo" on storage.objects for insert to anon, authenticated with check (bucket_id = 'credit-docs');
create policy "staff read licence photos" on storage.objects for select to authenticated using (bucket_id = 'credit-docs' and (select public.is_staff()));

-- Staff can purge a licence photo.
create policy "staff remove licence photos" on storage.objects for delete to authenticated using (bucket_id = 'credit-docs' and (select public.is_staff()));
