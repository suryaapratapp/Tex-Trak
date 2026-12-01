-- Supabase advisor items: a fixed search path for geo_m, and no direct calls to a trigger function.
alter function public.geo_m(double precision, double precision, double precision, double precision) set search_path to '';
revoke execute on function public.shipment_link_customer() from public, anon, authenticated;
