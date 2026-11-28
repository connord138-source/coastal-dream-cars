-- Storage needs to read a file's record before it can replace or delete it. Without this the
-- existing "staff manage files" and "staff delete files" policies could never take effect.
-- Public downloads from the photos and scans buckets do not go through this policy.
create policy "staff see file records" on storage.objects for select to authenticated
  using (bucket_id in ('photos', 'scans', 'walkarounds') and (select public.is_staff()));
drop policy "staff read walkaround videos" on storage.objects;
