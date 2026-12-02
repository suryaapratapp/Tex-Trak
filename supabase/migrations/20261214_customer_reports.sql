-- The data a customer's reports are made from: only the hospitals shared with them, only curtains hanging or taken down there.
-- No stock, no other locations, and no staff names.
create or replace function public.customer_report_data()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; o public.orgs; hs uuid[];
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found then raise exception 'Not signed in.'; end if;
  select * into o from public.orgs where id = me.org_id and kind = 'customer' and active;
  if not found or not ('custdash' = any (o.features)) then raise exception 'You do not have access to this.'; end if;
  select coalesce(array_agg(hospital_id), '{}') into hs from public.customer_hospitals where customer_org = o.id;
  return jsonb_build_object(
    'hospitals', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'code', code) order by name) from public.qr_hospitals where id = any (hs)), '[]'::jsonb),
    'locs', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'hospital_id', hospital_id, 'floor', floor, 'ward', ward, 'bay', bay, 'slots', slots)) from public.qr_locations where hospital_id = any (hs)), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(h) from (select id, created_at, type, code, hospital_id, where_text, reason from public.qr_history
        where hospital_id = any (hs) and created_at > now() - interval '400 days' order by created_at desc limit 5000) h), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(p) from (select code, product_code, type, size, colour, status, due_days, registered_at, installed_at, due_at, hospital_id, floor, ward, bay from public.qr_products
        where (status = 'in_use' and hospital_id = any (hs)) or code in (select code from public.qr_history where hospital_id = any (hs) and created_at > now() - interval '400 days')) p), '[]'::jsonb));
end $$;
revoke all on function public.customer_report_data() from public, anon;
grant execute on function public.customer_report_data() to authenticated;
