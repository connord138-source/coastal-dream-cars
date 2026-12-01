-- The manager briefing on a schedule, and somewhere for the two new agents to leave their work.

-- `briefings` now also keeps the payments agent's checks; `kind` tells them apart.
alter table public.briefings add column kind text not null default 'manager';
create index briefings_kind_idx on public.briefings (kind, created_at desc);

-- The credit desk agent's read of an application. It is built from the application's ordinary
-- fields only: the sealed column is never read by an agent.
alter table public.credit_applications add column desk_review jsonb;
grant select (desk_review) on public.credit_applications to authenticated;

-- Monday to Saturday at 12:40 UTC (7:40am in Wilmington in winter, 8:40am in summer) the manager
-- agent writes the day's briefing, so it is waiting on Today when the showroom opens.
select cron.schedule('manager-briefing', '40 12 * * 1-6', $$
  select net.http_post(
    url := 'https://hfcxjunrvhkcdspfmnpp.supabase.co/functions/v1/staff-agents',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select data->>'key' from public.integrations where name = 'cron')),
    body := '{"agent":"manager"}'::jsonb,
    timeout_milliseconds := 120000)
$$);
