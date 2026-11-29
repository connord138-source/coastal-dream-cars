-- The concierge chat: one row per conversation with a site visitor. Written only by the
-- `concierge` edge function; staff can read it. `messages` holds the conversation exactly as it
-- was exchanged with the model, so a conversation can be continued and reviewed.
create table public.concierge_conversations (
  id uuid primary key default gen_random_uuid(),
  messages jsonb not null default '[]',
  turns int not null default 0,
  page text,
  ip_hash text,
  lead jsonb,                       -- what the concierge captured: name, contact, intent, summary
  customer_id uuid references public.customers (id) on delete set null,
  opportunity_id uuid references public.opportunities (id) on delete set null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index concierge_updated_idx on public.concierge_conversations (updated_at desc);
create index concierge_ip_idx on public.concierge_conversations (ip_hash, created_at);
create index concierge_customer_idx on public.concierge_conversations (customer_id);
create index concierge_opportunity_idx on public.concierge_conversations (opportunity_id);
alter table public.concierge_conversations enable row level security;
create policy "staff read concierge conversations" on public.concierge_conversations for select to authenticated using ((select public.is_staff()));
create trigger concierge_touch before update on public.concierge_conversations for each row execute function public.touch_updated_at();

-- Leads the concierge captures arrive through `inquiries` like every other form, marked
-- "Concierge: ...", and are logged as the agent's work rather than a form submission.
-- This replaces inquiry_to_crm() from 0004 with one extra branch.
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
  o_status text := 'New';
  a_type text := 'Form Submission';
  a_user text := 'Website';
  a_actor text := 'system';
begin
  if new.vehicle like 'Valuation:%' then
    o_type := 'Vehicle Appraisal'; o_source := 'Vehicle Appraisal'; o_status := 'New Appraisal';
  elsif new.vehicle = 'Contact form' then
    o_type := 'General Inquiry'; o_source := 'Contact Form';
  elsif new.vehicle like 'Concierge:%' then
    o_source := 'Concierge Chat'; a_type := 'Concierge Chat'; a_user := 'Concierge'; a_actor := 'agent';
    if new.vehicle_id is null then o_type := 'General Inquiry'; end if;
  end if;

  if em is not null then select id into c_id from public.customers where normalized_email = em order by created_at limit 1; end if;
  if c_id is null and length(ph) = 10 then select id into c_id from public.customers where normalized_phone = ph order by created_at limit 1; end if;
  if c_id is null then
    insert into public.customers (first_name, last_name, primary_email, primary_phone, lead_source)
    values (coalesce(nullif(first, ''), 'Unknown'), nullif(trim(substr(nm, length(first) + 1)), ''), nullif(new.email, ''), new.phone, o_source)
    returning id into c_id;
  end if;

  insert into public.opportunities (customer_id, vehicle_id, vehicle_name, opportunity_type, status, lead_source, original_message)
  values (c_id, new.vehicle_id, new.vehicle, o_type, o_status, o_source, new.message)
  returning id into o_id;

  insert into public.activities (customer_id, opportunity_id, vehicle_id, activity_type, content, admin_user, actor)
  values (c_id, o_id, new.vehicle_id, a_type, concat_ws(E'\n', new.vehicle, new.message), a_user, a_actor);

  update public.customers set last_activity_date = now() where id = c_id;
  new.customer_id := c_id;
  new.opportunity_id := o_id;
  return new;
end $$;
revoke execute on function public.inquiry_to_crm() from public, anon, authenticated;
