-- A customer does not have to get both pages. A client chooses, per customer: Shipments, Hospital dashboard, or both.
-- The hospital list is now separate from switching the dashboard on.
create or replace function public.customer_hospital_set(p_customer text, p_hospitals uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.orgs; ids uuid[];
begin
  select * into c from public.orgs where id = p_customer and kind = 'customer';
  if not found then raise exception 'Customer not found.'; end if;
  if not (coalesce(private.my_role() = 'superadmin', false) or coalesce(private.my_role() = 'org_admin' and private.my_org() = c.owner_org, false)) then raise exception 'You cannot manage this customer.'; end if;
  select coalesce(array_agg(id), '{}') into ids from public.qr_hospitals where org_id = c.owner_org and id = any (coalesce(p_hospitals, '{}'));
  delete from public.customer_hospitals where customer_org = c.id;
  insert into public.customer_hospitals (customer_org, hospital_id) select c.id, unnest(ids);
  return jsonb_build_object('ok', true, 'count', cardinality(ids));
end $$;

/** What this customer can use now, and the client's hospitals with the ones shared ticked. */
create or replace function public.customer_access_get(p_customer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.orgs;
begin
  select * into c from public.orgs where id = p_customer and kind = 'customer';
  if not found then raise exception 'Customer not found.'; end if;
  if not (coalesce(private.my_role() = 'superadmin', false) or coalesce(private.my_role() = 'org_admin' and private.my_org() = c.owner_org, false)) then raise exception 'You cannot manage this customer.'; end if;
  return jsonb_build_object('shipments', 'shipments' = any (c.features), 'dashboard', 'custdash' = any (c.features), 'hospitals', public.customer_hospital_list(p_customer));
end $$;

/** Sets which pages the customer gets, and which hospitals the dashboard shows. At least one page is needed. */
create or replace function public.customer_access_set(p_customer text, p_shipments boolean, p_dashboard boolean, p_hospitals uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.orgs; r jsonb;
begin
  select * into c from public.orgs where id = p_customer and kind = 'customer';
  if not found then raise exception 'Customer not found.'; end if;
  if not (coalesce(private.my_role() = 'superadmin', false) or coalesce(private.my_role() = 'org_admin' and private.my_org() = c.owner_org, false)) then raise exception 'You cannot manage this customer.'; end if;
  if not (coalesce(p_shipments, false) or coalesce(p_dashboard, false)) then raise exception 'Choose at least one thing the customer can use.'; end if;
  r := public.customer_hospital_set(p_customer, case when coalesce(p_dashboard, false) then p_hospitals else '{}' end);
  update public.orgs set features = array_remove(array_remove(features, 'shipments'), 'custdash')
    || (case when coalesce(p_shipments, false) then array['shipments'] else '{}'::text[] end) || (case when coalesce(p_dashboard, false) then array['custdash'] else '{}'::text[] end)
    where id = c.id;
  return jsonb_build_object('ok', true, 'hospitals', r->'count');
end $$;

revoke all on function public.customer_access_get(text), public.customer_access_set(text, boolean, boolean, uuid[]) from public, anon;
grant execute on function public.customer_access_get(text), public.customer_access_set(text, boolean, boolean, uuid[]) to authenticated;
