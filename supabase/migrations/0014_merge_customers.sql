-- Fold one customer record into another. Everything attached to the duplicate moves to the
-- record being kept, blanks on the kept record are filled from the duplicate, and the duplicate
-- is removed. Staff only.
create function public.merge_customers(p_keep uuid, p_drop uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare gone text;
begin
  if not public.is_staff() then raise exception 'not allowed'; end if;
  if p_keep = p_drop then raise exception 'same record'; end if;
  select trim(concat_ws(' ', first_name, last_name)) into gone from public.customers where id = p_drop;
  if gone is null or not exists (select 1 from public.customers where id = p_keep) then raise exception 'not found'; end if;

  update public.opportunities set customer_id = p_keep where customer_id = p_drop;
  update public.activities set customer_id = p_keep where customer_id = p_drop;
  update public.tasks set customer_id = p_keep where customer_id = p_drop;
  update public.customer_vehicles set customer_id = p_keep where customer_id = p_drop;

  update public.customers k set
    last_name = coalesce(nullif(k.last_name, ''), d.last_name),
    primary_email = coalesce(nullif(k.primary_email, ''), d.primary_email),
    primary_phone = coalesce(nullif(k.primary_phone, ''), d.primary_phone),
    street_address = coalesce(nullif(k.street_address, ''), d.street_address),
    city = coalesce(nullif(k.city, ''), d.city),
    state = coalesce(nullif(k.state, ''), d.state),
    zip = coalesce(nullif(k.zip, ''), d.zip),
    date_of_birth = coalesce(k.date_of_birth, d.date_of_birth),
    dealercenter_id = coalesce(nullif(k.dealercenter_id, ''), d.dealercenter_id),
    notes = nullif(concat_ws(E'\n', nullif(k.notes, ''), nullif(d.notes, '')), ''),
    tags = (select coalesce(array_agg(distinct t), '{}') from unnest(k.tags || d.tags) t),
    do_not_call = k.do_not_call or d.do_not_call,
    do_not_email = k.do_not_email or d.do_not_email,
    do_not_text = k.do_not_text or d.do_not_text,
    last_activity_date = now()
  from public.customers d where k.id = p_keep and d.id = p_drop;

  insert into public.activities (customer_id, activity_type, content, admin_user, admin_user_id, actor)
  values (p_keep, 'Note', 'Merged in a duplicate record: ' || gone, coalesce(auth.jwt()->>'email', 'Staff'), auth.uid(), 'staff');
  delete from public.customers where id = p_drop;
end $$;
revoke execute on function public.merge_customers(uuid, uuid) from public, anon;
