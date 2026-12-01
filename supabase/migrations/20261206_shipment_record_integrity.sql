-- Shipment records are written only by server functions, so that status, receipt and history
-- always pass the app's checks. The app edits just three fields directly: vehicle, tracker and customer.

-- 1. No direct inserts, deletes or free edits.
revoke insert, update, delete, truncate on public.shipments, public.shipment_events, public.shipment_lines from anon, authenticated;
grant update (vehicle_reg, tracker_imei, customer_org_id) on public.shipments to authenticated;
drop policy if exists shipments_insert on public.shipments;
drop policy if exists shipment_events_insert on public.shipment_events;
drop policy if exists shipment_lines_insert on public.shipment_lines;

-- 2. When those three fields may change, and to what. Server functions run as their owner and are not affected.
create or replace function private.shipment_direct_edit() returns trigger language plpgsql set search_path to '' as $fn$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if (new.vehicle_reg is distinct from old.vehicle_reg or new.tracker_imei is distinct from old.tracker_imei) then
    if old.status not in ('booked', 'in_transit') or old.arrived_at is not null then raise exception 'Tracking cannot be changed after a shipment has arrived or closed.'; end if;
    if new.tracker_imei is distinct from old.tracker_imei and coalesce(new.tracker_imei, '') <> ''
       and not exists (select 1 from public.trackers t where t.imei = new.tracker_imei and (t.org_id = old.org_id or t.org_id is null))
    then raise exception 'That tracker does not belong to this client.'; end if;
  end if;
  if new.customer_org_id is distinct from old.customer_org_id then
    if old.status not in ('booked', 'in_transit') or old.received_at is not null then raise exception 'The customer cannot be changed after a shipment has been received or closed.'; end if;
    if new.customer_org_id is not null and not private.customer_ok(old.org_id, new.customer_org_id) then raise exception 'That customer account is not set up for this client.'; end if;
  end if;
  return new;
end $fn$;
drop trigger if exists shipments_direct_edit on public.shipments;
create trigger shipments_direct_edit before update on public.shipments for each row execute function private.shipment_direct_edit();

-- 3. Booking and the sender's steps now write with the function's rights, so each checks the caller itself.
create or replace function public.shipment_book(p_org text, p_kind text, p_from text, p_to text, p_carrier text, p_vehicle text, p_desc text, p_items integer, p_weight numeric, p_planned_dispatch timestamp with time zone, p_planned_arrival timestamp with time zone, p_lines jsonb default null::jsonb, p_customer text default null::text)
returns public.shipments language plpgsql security definer set search_path to '' as $fn$
declare s public.shipments; who text; l jsonb; n int := 0; tot numeric := 0; clash text; cnt int; cust text := nullif(btrim(coalesce(p_customer, '')), ''); sf record; st record;
begin
  if not coalesce(private.can('shipments') and (private.my_role() = 'superadmin' or p_org = private.my_org()), false) then raise exception 'You cannot book shipments for that client.'; end if;
  select full_name into who from public.profiles where id = auth.uid();
  if cust is not null and not private.customer_ok(p_org, cust) then raise exception 'That customer account is not set up for this client.'; end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one item to the shipment.'; end if;
  select id, name into sf from public.sites where lower(btrim(name)) = lower(btrim(coalesce(p_from, ''))) and source = 'admin' and (org_id = p_org or org_id is null) order by (org_id is null) limit 1;
  if sf.id is null then raise exception 'Choose the From site from the list.'; end if;
  select id, name into st from public.sites where lower(btrim(name)) = lower(btrim(coalesce(p_to, ''))) and source = 'admin' and (org_id = p_org or org_id is null) order by (org_id is null) limit 1;
  if st.id is null then raise exception 'Choose the To site from the list.'; end if;
  if sf.id = st.id then raise exception 'From and To must be two different sites.'; end if;
  cnt := jsonb_array_length(p_lines);
  if cnt > 2000 then raise exception 'Up to 2000 lines per shipment.'; end if;
  for l in select * from jsonb_array_elements(p_lines) loop
    if coalesce(l->>'source', '') not in ('wh_order', 'wh_goods_out', 'qr', 'rfid') then raise exception 'Unknown source.'; end if;
    if coalesce(l->>'ref', '') = '' or coalesce((l->>'qty')::numeric, 1) <= 0 then raise exception 'Each item needs a reference and a quantity.'; end if;
    select sh.ref into clash from public.shipment_lines sl join public.shipments sh on sh.id = sl.shipment_id
      where sl.org_id = p_org and sl.source = l->>'source' and sl.ref_id = l->>'ref' and sh.status <> 'cancelled' limit 1;
    if clash is not null then raise exception '% is already on shipment %.', coalesce(l->>'label', l->>'ref'), clash; end if;
    tot := tot + coalesce((l->>'qty')::numeric, 1); n := n + 1;
  end loop;
  insert into public.shipments (org_id, kind, from_name, to_name, from_site_id, to_site_id, carrier, vehicle_reg, description, items, weight_kg, planned_dispatch, planned_arrival, created_by, customer_org_id)
  values (p_org, p_kind, sf.name, st.name, sf.id, st.id, coalesce(p_carrier,''), coalesce(p_vehicle,''), coalesce(p_desc,''), greatest(1, round(tot)::int), p_weight, p_planned_dispatch, p_planned_arrival, auth.uid(), cust) returning * into s;
  insert into public.shipment_lines (shipment_id, org_id, source, ref_id, label, qty)
    select s.id, s.org_id, x->>'source', x->>'ref', coalesce(x->>'label', ''), coalesce((x->>'qty')::numeric, 1) from jsonb_array_elements(p_lines) x;
  insert into public.shipment_events (shipment_id, org_id, type, detail, by_name, created_by) values (s.id, s.org_id, 'booked', format('%s to %s', sf.name, st.name), coalesce(who,''), auth.uid());
  return s;
end $fn$;

create or replace function public.shipment_step(p_id uuid, p_action text, p_detail text default ''::text, p_items integer default null::integer)
returns public.shipments language plpgsql security definer set search_path to '' as $fn$
declare s public.shipments; who text; ev text; next_status text;
begin
  select * into s from public.shipments where id = p_id for update;
  -- only the sending client (or the Super Admin); a customer receives through shipment_customer_receive
  if not found or not coalesce(private.can('shipments') and (private.my_role() = 'superadmin' or s.org_id = private.my_org()), false) then raise exception 'Shipment not found'; end if;
  select full_name into who from public.profiles where id = auth.uid();

  if p_action = 'dispatch' then
    if s.status <> 'booked' then raise exception 'Only a booked shipment can be dispatched'; end if;
    next_status := 'in_transit'; ev := 'dispatched';
    update public.shipments set status = next_status, dispatched_at = now() where id = p_id returning * into s;
  elsif p_action = 'arrived' then
    if s.status <> 'in_transit' then raise exception 'Only a shipment on the way can be marked as arrived'; end if;
    if s.arrived_at is not null then raise exception 'It is already marked as arrived'; end if;
    ev := 'update'; p_detail := coalesce(nullif(btrim(p_detail), ''), 'Marked as arrived.');
    update public.shipments set arrived_at = now() where id = p_id returning * into s;
  elsif p_action = 'update' or p_action = 'delay' then
    if s.status <> 'in_transit' then raise exception 'Updates can only be added while a shipment is on the way'; end if;
    ev := case when p_action = 'delay' then 'delayed' else 'update' end;
  elsif p_action = 'receive' then
    if s.status <> 'in_transit' then raise exception 'Only a shipment on the way can be received'; end if;
    if p_items is null or p_items < 0 then raise exception 'Enter how many items arrived'; end if;
    ev := 'received';
    if p_items = s.items then next_status := 'delivered'; else next_status := 'exception'; p_detail := format('%s of %s items arrived. %s', p_items, s.items, p_detail); end if;
    update public.shipments set status = next_status, delivered_at = now(), items_received = p_items where id = p_id returning * into s;
    if next_status = 'exception' then ev := 'exception'; end if;
  elsif p_action = 'exception' then
    if s.status not in ('booked','in_transit') then raise exception 'This shipment is already closed'; end if;
    ev := 'exception'; update public.shipments set status = 'exception' where id = p_id returning * into s;
  elsif p_action = 'cancel' then
    if s.status <> 'booked' then raise exception 'Only a booked shipment can be cancelled'; end if;
    ev := 'cancelled'; update public.shipments set status = 'cancelled' where id = p_id returning * into s;
  elsif p_action = 'resolve' then
    if s.status <> 'exception' then raise exception 'There is no problem to resolve'; end if;
    ev := 'update'; update public.shipments set status = 'delivered' where id = p_id returning * into s;
  else raise exception 'Unknown action'; end if;

  insert into public.shipment_events (shipment_id, org_id, type, detail, by_name, created_by) values (p_id, s.org_id, ev, coalesce(p_detail, ''), coalesce(who, ''), auth.uid());
  return s;
end $fn$;

-- 4. The public delivery page lists only the sender's own lines.
create or replace function public.public_shipment(p_token text) returns jsonb language plpgsql stable security definer set search_path to '' as $fn$
declare s public.shipments; org text; ls jsonb;
begin
  select * into s from public.shipments where access_token = p_token and length(coalesce(p_token, '')) >= 32;
  if not found then return null; end if;
  select name into org from public.orgs where id = s.org_id;
  select coalesce(jsonb_agg(jsonb_build_object('source', source, 'label', label, 'qty', qty) order by id), '[]'::jsonb) into ls from (select * from public.shipment_lines where shipment_id = s.id and org_id = s.org_id limit 2000) x;
  return jsonb_build_object('ref', s.ref, 'status', s.status, 'sender', org, 'from_name', s.from_name, 'to_name', s.to_name, 'items', s.items, 'description', s.description,
    'planned_arrival', s.planned_arrival, 'dispatched_at', s.dispatched_at, 'arrived_at', s.arrived_at, 'delivered_at', s.delivered_at, 'items_received', s.items_received,
    'received_by_name', s.received_by_name, 'received_at', s.received_at, 'received_method', s.received_method, 'lines', ls);
end $fn$;

-- 5. An item's history entry must be about an item of the same client.
drop policy if exists item_events_insert on public.item_events;
create policy item_events_insert on public.item_events for insert to authenticated with check (
  (select private.can('inventory')) and ((select private.my_role()) = 'superadmin' or org_id = (select private.my_org()))
  and (item_id is null or exists (select 1 from public.items i where i.id = item_events.item_id and i.org_id = item_events.org_id)));
