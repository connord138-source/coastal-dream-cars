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
-- This replaces inquiry_to_crm() from 0004 with one extra branch; the applied version is in the
-- database (see `select prosrc from pg_proc where proname = 'inquiry_to_crm'`).
