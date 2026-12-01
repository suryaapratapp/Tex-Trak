-- Client administrators manage their own sites, a curtain location can be linked to a site (which puts it on the
-- Live map), and each bay can hold more than one curtain.

-- ---------------------------------------------------------------- sites

/** Who added, changed or removed a site through the app. A site's position and radius decide when a delivery counts
 *  as arrived, so changes are kept. */
create table if not exists public.site_changes (
  id bigint generated always as identity primary key, site_id uuid not null, org_id text not null, action text not null,
  before jsonb, after jsonb, by_name text not null default '', by_id uuid, at timestamptz not null default now());
alter table public.site_changes enable row level security;
revoke all on public.site_changes from anon, authenticated;
grant select on public.site_changes to authenticated;
drop policy if exists site_changes_read on public.site_changes;
create policy site_changes_read on public.site_changes for select to authenticated using (
  (select private.my_role()) = 'superadmin' or ((select private.my_role()) = 'org_admin' and org_id = (select private.my_org())));

/** Only the Super Admin, or the administrator of that client. Customer accounts and staff cannot. */
create or replace function private.site_guard(p_org text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(
    exists (select 1 from public.orgs o where o.id = p_org and o.kind = 'client')
    and (private.my_role() = 'superadmin'
      or (private.my_role() = 'org_admin' and private.my_org() = p_org and exists (select 1 from public.orgs o where o.id = p_org and o.active))), false) then
    raise exception 'Only your administrator can change sites.';
  end if;
end $$;
revoke all on function private.site_guard(text) from public, anon, authenticated;

create or replace function public.site_save(p_org text, p_id uuid, p_name text, p_kind text, p_lat double precision, p_lng double precision, p_radius integer default 200, p_address text default '', p_floors integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); old public.sites; neu public.sites;
begin
  perform private.site_guard(p_org);
  perform pg_advisory_xact_lock(hashtextextended('site:' || p_org, 0));
  if length(nm) < 2 or length(nm) > 120 then return jsonb_build_object('ok', false, 'message', 'Enter a name of 2 to 120 characters.'); end if;
  -- ports, incinerators and landfill raise restricted-area alerts for every client's trackers, so only the Super Admin marks them
  if p_kind is null or p_kind not in ('hospital', 'facility', 'community', 'customer', 'hub', 'decon', 'recycler') then return jsonb_build_object('ok', false, 'message', 'Choose the type of site.'); end if;
  if p_lat is null or p_lng is null or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) or (p_lat = 0 and p_lng = 0) then
    return jsonb_build_object('ok', false, 'message', 'Set the position on the map, or enter a latitude and longitude.'); end if;
  if coalesce(p_radius, 0) not between 25 and 2000 then return jsonb_build_object('ok', false, 'message', 'The radius must be between 25 and 2,000 metres.'); end if;
  if exists (select 1 from public.sites where lower(name) = lower(nm) and (org_id = p_org or org_id is null) and id is distinct from p_id) then
    return jsonb_build_object('ok', false, 'message', 'There is already a site called ' || nm || '.'); end if;
  if p_id is null then
    if (select count(*) from public.sites where org_id = p_org) >= 500 then return jsonb_build_object('ok', false, 'message', 'You have reached the limit of 500 sites.'); end if;
    insert into public.sites (code, name, kind, lat, lng, radius_m, org_id, floors, status, address, source)
    values (coalesce(nullif(left(upper(regexp_replace(nm, '[^A-Za-z0-9]+', '', 'g')), 6), ''), 'SITE') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 8)),
      nm, p_kind::public.site_kind, p_lat, p_lng, p_radius, p_org, greatest(0, least(coalesce(p_floors, 1), 200)), 'live', left(btrim(coalesce(p_address, '')), 300), 'admin')
    returning * into neu;
  else
    select * into old from public.sites where id = p_id and org_id = p_org and source = 'admin' for update;
    if not found then return jsonb_build_object('ok', false, 'message', 'That site is not one of yours.'); end if;
    if lower(old.name) <> lower(nm) then -- deliveries that found this site by its name keep pointing at it after a rename
      update public.shipments set from_site_id = p_id where org_id = p_org and from_site_id is null and lower(from_name) = lower(old.name);
      update public.shipments set to_site_id = p_id where org_id = p_org and to_site_id is null and lower(to_name) = lower(old.name);
    end if;
    update public.sites set name = nm, kind = p_kind::public.site_kind, lat = p_lat, lng = p_lng, radius_m = p_radius, floors = greatest(0, least(coalesce(p_floors, 1), 200)), address = left(btrim(coalesce(p_address, '')), 300)
    where id = p_id returning * into neu;
  end if;
  insert into public.site_changes (site_id, org_id, action, before, after, by_name, by_id)
  values (neu.id, p_org, case when p_id is null then 'added' else 'changed' end, case when p_id is not null then to_jsonb(old) end, to_jsonb(neu), private.qr_who(), auth.uid());
  return jsonb_build_object('ok', true, 'message', nm || ' saved.', 'id', neu.id);
end $$;

/** Removes one of the client's sites, unless deliveries, readers or item records depend on it. */
create or replace function public.site_remove(p_org text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old public.sites; used text;
begin
  perform private.site_guard(p_org);
  select * into old from public.sites where id = p_id and org_id = p_org and source = 'admin' for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'That site is not one of yours.'); end if;
  used := case
    when exists (select 1 from public.shipments s where s.from_site_id = p_id or s.to_site_id = p_id or (s.org_id = p_org and (lower(s.from_name) = lower(old.name) or lower(s.to_name) = lower(old.name)))) then 'delivery records'
    when exists (select 1 from public.readers where site_id = p_id) or exists (select 1 from public.zones where site_id = p_id) then 'RFID readers or zones'
    when exists (select 1 from public.items where site_id = p_id) or exists (select 1 from public.item_events where site_id = p_id) then 'item records'
  end;
  if used is not null then return jsonb_build_object('ok', false, 'message', old.name || ' is used by ' || used || ', so it cannot be removed.'); end if;
  begin
    delete from public.sites where id = p_id;
  exception when foreign_key_violation then return jsonb_build_object('ok', false, 'message', old.name || ' is used by other records, so it cannot be removed.');
  end;
  insert into public.site_changes (site_id, org_id, action, before, by_name, by_id) values (p_id, p_org, 'removed', to_jsonb(old), private.qr_who(), auth.uid());
  return jsonb_build_object('ok', true, 'message', old.name || ' removed.');
end $$;

-- ---------------------------------------------------------------- curtain locations linked to sites

alter table public.qr_hospitals add column if not exists site_id uuid references public.sites(id) on delete set null;
create unique index if not exists qr_hospitals_org_site on public.qr_hospitals (org_id, site_id) where site_id is not null;

/** Links a curtain location to one of the client's sites, or a shared one. Pass null to take it off the map. */
create or replace function public.qr_link_site(p_org text, p_hospital uuid, p_site uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare nm text; sn text;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.site_guard(p_org);
  perform private.qr_lock_hospital(p_org, null);
  select name into nm from public.qr_hospitals where id = p_hospital and org_id = p_org;
  if nm is null then return jsonb_build_object('ok', false, 'message', 'That location is no longer on the list.'); end if;
  if p_site is not null then
    select name into sn from public.sites where id = p_site and (org_id = p_org or org_id is null) and source = 'admin';
    if sn is null then return jsonb_build_object('ok', false, 'message', 'Choose one of your sites.'); end if;
    if exists (select 1 from public.qr_hospitals where org_id = p_org and site_id = p_site and id <> p_hospital) then
      return jsonb_build_object('ok', false, 'message', sn || ' is already linked to another location.'); end if;
  end if;
  update public.qr_hospitals set site_id = p_site where id = p_hospital;
  return jsonb_build_object('ok', true, 'message', case when p_site is null then nm || ' is no longer on the map.' else nm || ' is linked to ' || sn || '.' end);
end $$;

-- ---------------------------------------------------------------- more than one curtain in a bay

alter table public.qr_locations add column if not exists slots integer not null default 1;
alter table public.qr_locations drop constraint if exists qr_locations_slots_range;
alter table public.qr_locations add constraint qr_locations_slots_range check (slots between 1 and 50);

-- the extra argument has a default, so app versions that do not send it keep working
drop function if exists public.qr_add_bays(text, uuid, text, text, text[]);
create or replace function public.qr_add_bays(p_org text, p_hospital uuid, p_floor text, p_ward text, p_bays text[], p_slots integer default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare fl text := btrim(coalesce(p_floor, '')); wd text := regexp_replace(btrim(coalesce(p_ward, '')), '\s+', ' ', 'g'); b text; n integer; added integer := 0; ex_fl text; ex_wd text;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if not exists (select 1 from public.qr_hospitals where id = p_hospital and org_id = p_org) then return jsonb_build_object('ok', false, 'message', 'Choose the hospital first.'); end if;
  if fl = '' or wd = '' or length(fl) > 60 or length(wd) > 80 then return jsonb_build_object('ok', false, 'message', 'Enter the floor and the ward name.'); end if;
  if coalesce(array_length(p_bays, 1), 0) < 1 or array_length(p_bays, 1) > 100 then return jsonb_build_object('ok', false, 'message', 'Add between 1 and 100 bays.'); end if;
  if coalesce(p_slots, 0) not between 1 and 50 then return jsonb_build_object('ok', false, 'message', 'Each bay can hold between 1 and 50 items.'); end if;
  -- keep one spelling of a floor and ward
  select floor into ex_fl from public.qr_locations where hospital_id = p_hospital and lower(floor) = lower(fl) limit 1; fl := coalesce(ex_fl, fl);
  select ward into ex_wd from public.qr_locations where hospital_id = p_hospital and floor = fl and lower(ward) = lower(wd) limit 1; wd := coalesce(ex_wd, wd);
  foreach b in array p_bays loop
    b := regexp_replace(btrim(coalesce(b, '')), '\s+', ' ', 'g'); continue when b = '' or length(b) > 40;
    continue when exists (select 1 from public.qr_locations where hospital_id = p_hospital and floor = fl and ward = wd and lower(bay) = lower(b));
    insert into public.qr_locations (org_id, hospital_id, floor, ward, bay, slots) values (p_org, p_hospital, fl, wd, b, p_slots) on conflict do nothing;
    get diagnostics n = row_count; added := added + n;
  end loop;
  if added = 0 then return jsonb_build_object('ok', false, 'message', 'Those bays are already in ' || wd || '.'); end if;
  return jsonb_build_object('ok', true, 'message', added || case when added = 1 then ' bay' else ' bays' end || ' added to ' || wd || '.', 'added', added);
end $$;

/** How many items one bay holds, or every bay in a ward when p_bay is null. */
create or replace function public.qr_set_slots(p_org text, p_hospital uuid, p_floor text, p_ward text, p_bay text, p_slots integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare most integer; n integer;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if coalesce(p_slots, 0) not between 1 and 50 then return jsonb_build_object('ok', false, 'message', 'Each bay can hold between 1 and 50 items.'); end if;
  select coalesce(max(c), 0) into most from (select count(*) c from public.qr_products where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and (p_bay is null or bay = p_bay) group by bay) x;
  if most > p_slots then return jsonb_build_object('ok', false, 'message', 'A bay there already holds ' || most || '. Take some down first.'); end if;
  update public.qr_locations set slots = p_slots where org_id = p_org and hospital_id = p_hospital and floor = p_floor and ward = p_ward and (p_bay is null or bay = p_bay);
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'message', 'That is no longer on the list.'); end if;
  return jsonb_build_object('ok', true, 'message', case when p_bay is null then 'Each bay in ' || p_ward else p_bay end || ' now holds ' || p_slots || case when p_slots = 1 then ' item.' else ' items.' end);
end $$;

create or replace function public.qr_install(p_org text, p_code text, p_hospital uuid, p_floor text default null, p_ward text default null, p_bay text default null, p_replaces text default null, p_op uuid default null, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g')); p public.qr_products; h public.qr_hospitals; cap integer; here integer; one_code text; at_ timestamptz := greatest(least(coalesce(p_at, now()), now()), now() - interval '60 days');
begin
  perform private.qr_guard(p_org, 'qrinstall');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if p_op is not null and exists (select 1 from public.qr_ops where op_id = p_op) then return jsonb_build_object('ok', true, 'message', c || ' was already recorded.', 'duplicate', true); end if;
  select * into h from public.qr_hospitals where id = p_hospital and org_id = p_org;
  if not found then return jsonb_build_object('ok', false, 'message', 'Choose the hospital first.'); end if;
  select slots into cap from public.qr_locations where org_id = p_org and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and bay = p_bay limit 1;
  if cap is null then return jsonb_build_object('ok', false, 'message', 'Choose the ward and bay. If you did, that bay is no longer on the list.'); end if;
  select * into p from public.qr_products where org_id = p_org and code = c for update;
  if not found then return jsonb_build_object('ok', false, 'message', c || ' is not registered. Register the label first.'); end if;
  if p.status = 'in_use' then return jsonb_build_object('ok', false, 'message', c || ' is already hanging in ' || concat_ws(' · ', p.ward, p.bay) || '.'); end if;
  if p.status = 'retired' then return jsonb_build_object('ok', false, 'message', c || ' has been retired and cannot be installed.'); end if;
  if p.status = 'removed' then return jsonb_build_object('ok', false, 'message', c || ' was taken down. Register it again once it is back in stock.'); end if;
  select count(*), min(code) into here, one_code from public.qr_products where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and bay = p_bay;
  if here >= cap then
    return jsonb_build_object('ok', false, 'message', case when cap = 1 then p_bay || ' already has ' || one_code || '. Take it down first.' else p_bay || ' is full (' || here || ' of ' || cap || '). Take one down first.' end); end if;
  update public.qr_products set status = 'in_use', installed_at = at_, due_at = at_ + make_interval(days => p.due_days), hospital_id = p_hospital, floor = p_floor, ward = p_ward, bay = p_bay where org_id = p_org and code = c;
  insert into public.qr_history (org_id, code, type, hospital_id, where_text, replaces, by_name, created_by, created_at) values (p_org, c, 'installed', p_hospital, concat_ws(' · ', p_ward, p_bay), nullif(p_replaces, ''), private.qr_who(), auth.uid(), at_);
  if p_op is not null then insert into public.qr_ops (op_id, org_id) values (p_op, p_org) on conflict do nothing; end if;
  return jsonb_build_object('ok', true, 'message', c || ' installed at ' || concat_ws(' · ', h.name, p_floor, p_ward, p_bay));
end $$;

-- as before, with an optional "items" value for how many each new bay holds
create or replace function public.qr_import_locations(p_org text, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r jsonb; hid uuid; added integer := 0; newh integer := 0; hn text; fl text; ins integer; n integer;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  for r in select * from jsonb_array_elements(p_rows) loop
    hn := btrim(coalesce(r->>'hospital', '')); continue when hn = '' or btrim(coalesce(r->>'ward','')) = '' or btrim(coalesce(r->>'bay','')) = '';
    select id into hid from public.qr_hospitals where org_id = p_org and lower(name) = lower(hn);
    if hid is null then
      insert into public.qr_hospitals (org_id, name, code) values (p_org, hn, upper(left(coalesce(nullif(r->>'code',''), regexp_replace(hn, '[^A-Za-z]+', '', 'g')), 6))) returning id into hid; newh := newh + 1;
    end if;
    fl := coalesce(nullif(btrim(r->>'floor'), ''), 'Ground');
    n := case when btrim(coalesce(r->>'items', '')) ~ '^[0-9]{1,3}$' then greatest(1, least(btrim(r->>'items')::integer, 50)) else 1 end;
    insert into public.qr_locations (org_id, hospital_id, floor, ward, bay, slots) values (p_org, hid, fl, btrim(r->>'ward'), btrim(r->>'bay'), n) on conflict do nothing;
    get diagnostics ins = row_count; added := added + ins;
  end loop;
  return jsonb_build_object('added', added, 'hospitals', newh);
end $$;

revoke all on function public.site_save(text, uuid, text, text, double precision, double precision, integer, text, integer), public.site_remove(text, uuid), public.qr_link_site(text, uuid, uuid), public.qr_add_bays(text, uuid, text, text, text[], integer), public.qr_set_slots(text, uuid, text, text, text, integer) from public, anon;
grant execute on function public.site_save(text, uuid, text, text, double precision, double precision, integer, text, integer), public.site_remove(text, uuid), public.qr_link_site(text, uuid, uuid), public.qr_add_bays(text, uuid, text, text, text[], integer), public.qr_set_slots(text, uuid, text, text, text, integer) to authenticated;
