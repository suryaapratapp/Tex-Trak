-- A client can give a customer a read-only dashboard for chosen hospitals (locations) of the client's own.
-- The customer sees only totals, wards and what is due for those hospitals: no scanning, no history, nothing else.
create table if not exists public.customer_hospitals (
  customer_org text not null references public.orgs(id) on delete cascade,
  hospital_id uuid not null references public.qr_hospitals(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_org, hospital_id)
);
alter table public.customer_hospitals enable row level security; -- no policies: read and written only by the functions below

/** Which of the client's hospitals this customer may see. Super Admin, or the administrator of the client that owns the customer. */
create or replace function public.customer_hospital_list(p_customer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.orgs;
begin
  select * into c from public.orgs where id = p_customer and kind = 'customer';
  if not found then raise exception 'Customer not found.'; end if;
  if not (coalesce(private.my_role() = 'superadmin', false) or coalesce(private.my_role() = 'org_admin' and private.my_org() = c.owner_org, false)) then raise exception 'You cannot manage this customer.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'on', exists (select 1 from public.customer_hospitals x where x.customer_org = c.id and x.hospital_id = h.id)) order by h.name)
    from public.qr_hospitals h where h.org_id = c.owner_org), '[]'::jsonb);
end $$;

/** Replaces the list of hospitals a customer can see. Switches the customer's Dashboard page on when there is at least one. */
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
  update public.orgs set features = case when cardinality(ids) > 0 then (select array_agg(distinct f) from unnest(features || array['custdash']) f) else array_remove(features, 'custdash') end where id = c.id;
  return jsonb_build_object('ok', true, 'count', cardinality(ids));
end $$;

/** The customer's own dashboard: totals and wards for the hospitals they have been given, and what is due. */
create or replace function public.customer_dashboard()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; o public.orgs;
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found then raise exception 'Not signed in.'; end if;
  select * into o from public.orgs where id = me.org_id and kind = 'customer' and active;
  if not found or not ('custdash' = any (o.features)) then raise exception 'You do not have access to this.'; end if;
  return jsonb_build_object('customer', o.name, 'hospitals', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', h.id, 'name', h.name,
      'bays', (select coalesce(sum(l.slots), 0) from public.qr_locations l where l.hospital_id = h.id),
      'hanging', (select count(*) from public.qr_products p where p.hospital_id = h.id and p.status = 'in_use'),
      'overdue', (select count(*) from public.qr_products p where p.hospital_id = h.id and p.status = 'in_use' and p.due_at < now()),
      'due_soon', (select count(*) from public.qr_products p where p.hospital_id = h.id and p.status = 'in_use' and p.due_at >= now() and p.due_at < now() + interval '2 days'),
      'wards', coalesce((select jsonb_agg(w order by w->>'floor', w->>'ward') from (
          select jsonb_build_object('floor', l.floor, 'ward', l.ward, 'bays', sum(l.slots),
            'hanging', (select count(*) from public.qr_products p where p.hospital_id = h.id and p.status = 'in_use' and p.floor = l.floor and p.ward = l.ward),
            'overdue', (select count(*) from public.qr_products p where p.hospital_id = h.id and p.status = 'in_use' and p.floor = l.floor and p.ward = l.ward and p.due_at < now())) w
          from public.qr_locations l where l.hospital_id = h.id group by l.floor, l.ward) s), '[]'::jsonb),
      'due', coalesce((select jsonb_agg(jsonb_build_object('code', p.code, 'type', p.type, 'floor', p.floor, 'ward', p.ward, 'bay', p.bay, 'due_at', p.due_at) order by p.due_at)
          from (select * from public.qr_products p0 where p0.hospital_id = h.id and p0.status = 'in_use' and p0.due_at < now() + interval '2 days' order by p0.due_at limit 30) p), '[]'::jsonb)
    ) order by h.name)
    from public.customer_hospitals ch join public.qr_hospitals h on h.id = ch.hospital_id where ch.customer_org = o.id), '[]'::jsonb));
end $$;

revoke all on function public.customer_hospital_list(text), public.customer_hospital_set(text, uuid[]), public.customer_dashboard() from public, anon;
grant execute on function public.customer_hospital_list(text), public.customer_hospital_set(text, uuid[]), public.customer_dashboard() to authenticated;
