-- Leads from the newer forms arrive in the CRM under their own source instead of all reading
-- "Vehicle Inquiry": the lead popup, credit applications, detailing, appointment requests,
-- reservation deposits and private offers. Replaces inquiry_to_crm() from 0005.
create or replace function public.inquiry_to_crm() returns trigger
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
  o_detail text := null;
  o_status text := 'New';
  a_type text := 'Form Submission';
  a_user text := 'Website';
  a_actor text := 'system';
  msg text := coalesce(new.message, '');
begin
  if new.vehicle like 'Valuation:%' then
    o_type := 'Vehicle Appraisal'; o_source := 'Vehicle Appraisal'; o_status := 'New Appraisal';
  elsif new.vehicle = 'Contact form' then
    o_type := 'General Inquiry'; o_source := 'Contact Form';
  elsif new.vehicle like 'Concierge:%' then
    o_source := 'Concierge Chat'; a_type := 'Concierge Chat'; a_user := 'Concierge'; a_actor := 'agent';
    if new.vehicle_id is null then o_type := 'General Inquiry'; end if;
  elsif new.vehicle = 'Website popup' then
    o_type := 'General Inquiry'; o_source := 'Website Popup'; o_detail := '$295 Off Offer';
  elsif msg like 'Credit application submitted%' then
    o_source := 'Credit Application'; if new.vehicle = 'Credit application' then o_type := 'General Inquiry'; end if;
  elsif new.vehicle = 'Detailing booking' or new.vehicle like '% estimate' then
    o_type := 'General Inquiry'; o_source := 'Detailing';
  elsif msg like 'Appointment request for%' then
    o_source := 'Appointment Request'; if new.vehicle_id is null then o_type := 'General Inquiry'; end if;
  elsif msg like 'Started a $500 reservation%' then
    o_type := 'Reservation'; o_source := 'Reserve Vehicle';
  elsif msg like 'Private offer of%' then
    o_type := 'Make an Offer'; o_source := 'Make an Offer';
  end if;

  if em is not null then select id into c_id from public.customers where normalized_email = em order by created_at limit 1; end if;
  if c_id is null and length(ph) = 10 then select id into c_id from public.customers where normalized_phone = ph order by created_at limit 1; end if;
  if c_id is null then
    insert into public.customers (first_name, last_name, primary_email, primary_phone, lead_source, source_detail)
    values (coalesce(nullif(first, ''), 'Unknown'), nullif(trim(substr(nm, length(first) + 1)), ''), nullif(new.email, ''), new.phone, o_source, o_detail)
    returning id into c_id;
  end if;

  insert into public.opportunities (customer_id, vehicle_id, vehicle_name, opportunity_type, status, lead_source, source_detail, original_message)
  values (c_id, new.vehicle_id, new.vehicle, o_type, o_status, o_source, o_detail, new.message)
  returning id into o_id;

  insert into public.activities (customer_id, opportunity_id, vehicle_id, activity_type, content, admin_user, actor)
  values (c_id, o_id, new.vehicle_id, a_type, concat_ws(E'\n', new.vehicle, new.message), a_user, a_actor);

  update public.customers set last_activity_date = now() where id = c_id;
  new.customer_id := c_id;
  new.opportunity_id := o_id;
  return new;
end $$;
revoke execute on function public.inquiry_to_crm() from public, anon, authenticated;
