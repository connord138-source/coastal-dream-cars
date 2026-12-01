-- Instagram access tokens last 60 days. Once a week the `instagram` function renews the one the
-- dealership connected on the Account page, so the home page's posts keep working unattended.
select cron.schedule('instagram-refresh', '23 10 * * 1', $$
  select net.http_post(
    url := 'https://hfcxjunrvhkcdspfmnpp.supabase.co/functions/v1/instagram',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select data->>'key' from public.integrations where name = 'cron')),
    body := '{"action":"refresh"}'::jsonb)
$$);
