-- What SpecScan returned for a "Value your car" lead: the staff detail, the figure the customer
-- was shown (or why none was), and the usage count. Written by the `valuation` edge function.
alter table public.inquiries add column valuation jsonb;

-- Shoppers may still send a message, but only the server may fill in `valuation`,
-- so nobody can post a made-up SpecScan figure for staff to read.
revoke insert on public.inquiries from anon, authenticated;
grant insert (vehicle_id, vehicle, name, email, phone, message) on public.inquiries to anon, authenticated;
