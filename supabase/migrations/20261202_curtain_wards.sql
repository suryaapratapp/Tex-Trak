-- Curtains: wards and bays can be set up in the app, every curtain goes into a real bay,
-- and two people working at the same moment cannot fill the same bay.

/** One lock per hospital, held to the end of the transaction, so hanging a curtain and editing the layout take turns. */
create or replace function private.qr_lock_hospital(p_org text, p_hospital uuid)
returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('qr:' || p_org || ':' || coalesce(p_hospital::text, ''), 0))
$$;
revoke all on function private.qr_lock_hospital(text, uuid) from public, anon, authenticated;

create or replace function public.qr_save_hospital(p_org text, p_id uuid, p_name text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'); cd text; hid uuid := p_id;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  if length(nm) < 2 or length(nm) > 120 then return jsonb_build_object('ok', false, 'message', 'Enter the hospital name.'); end if;
  perform private.qr_lock_hospital(p_org, null);
  if exists (select 1 from public.qr_hospitals where org_id = p_org and lower(name) = lower(nm) and id is distinct from p_id) then
    return jsonb_build_object('ok', false, 'message', nm || ' is already on the list.'); end if;
  cd := upper(left(coalesce(nullif(btrim(p_code), ''), regexp_replace(nm, '(\m\w)\w*\W*', '\1', 'g')), 6));
  if p_id is null then
    insert into public.qr_hospitals (org_id, name, code) values (p_org, nm, cd) returning id into hid;
  else
    update public.qr_hospitals set name = nm, code = cd where id = p_id and org_id = p_org;
    if not found then return jsonb_build_object('ok', false, 'message', 'That hospital is no longer on the list.'); end if;
  end if;
  return jsonb_build_object('ok', true, 'message', nm || ' saved.', 'id', hid);
end $$;

/** Adds a ward, or more bays to a ward that already exists. */
create or replace function public.qr_add_bays(p_org text, p_hospital uuid, p_floor text, p_ward text, p_bays text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare fl text := btrim(coalesce(p_floor, '')); wd text := regexp_replace(btrim(coalesce(p_ward, '')), '\s+', ' ', 'g'); b text; n integer; added integer := 0; ex_fl text; ex_wd text;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if not exists (select 1 from public.qr_hospitals where id = p_hospital and org_id = p_org) then return jsonb_build_object('ok', false, 'message', 'Choose the hospital first.'); end if;
  if fl = '' or wd = '' or length(fl) > 60 or length(wd) > 80 then return jsonb_build_object('ok', false, 'message', 'Enter the floor and the ward name.'); end if;
  if coalesce(array_length(p_bays, 1), 0) < 1 or array_length(p_bays, 1) > 100 then return jsonb_build_object('ok', false, 'message', 'Add between 1 and 100 bays.'); end if;
  -- keep one spelling of a floor and ward
  select floor into ex_fl from public.qr_locations where hospital_id = p_hospital and lower(floor) = lower(fl) limit 1; fl := coalesce(ex_fl, fl);
  select ward into ex_wd from public.qr_locations where hospital_id = p_hospital and floor = fl and lower(ward) = lower(wd) limit 1; wd := coalesce(ex_wd, wd);
  foreach b in array p_bays loop
    b := regexp_replace(btrim(coalesce(b, '')), '\s+', ' ', 'g'); continue when b = '' or length(b) > 40;
    continue when exists (select 1 from public.qr_locations where hospital_id = p_hospital and floor = fl and ward = wd and lower(bay) = lower(b));
    insert into public.qr_locations (org_id, hospital_id, floor, ward, bay) values (p_org, p_hospital, fl, wd, b) on conflict do nothing;
    get diagnostics n = row_count; added := added + n;
  end loop;
  if added = 0 then return jsonb_build_object('ok', false, 'message', 'Those bays are already in ' || wd || '.'); end if;
  return jsonb_build_object('ok', true, 'message', added || case when added = 1 then ' bay' else ' bays' end || ' added to ' || wd || '.', 'added', added);
end $$;

/** Renames a ward or moves it to another floor. Curtains hanging there move with it. */
create or replace function public.qr_edit_ward(p_org text, p_hospital uuid, p_floor text, p_ward text, p_new_floor text, p_new_ward text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare fl text := btrim(coalesce(p_new_floor, '')); wd text := regexp_replace(btrim(coalesce(p_new_ward, '')), '\s+', ' ', 'g');
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if fl = '' or wd = '' or length(fl) > 60 or length(wd) > 80 then return jsonb_build_object('ok', false, 'message', 'Enter the floor and the ward name.'); end if;
  if exists (select 1 from public.qr_locations where org_id = p_org and hospital_id = p_hospital and lower(floor) = lower(fl) and lower(ward) = lower(wd) and not (floor = p_floor and ward = p_ward)) then
    return jsonb_build_object('ok', false, 'message', 'There is already a ward called ' || wd || ' on ' || fl || '.'); end if;
  update public.qr_locations set floor = fl, ward = wd where org_id = p_org and hospital_id = p_hospital and floor = p_floor and ward = p_ward;
  if not found then return jsonb_build_object('ok', false, 'message', 'That ward is no longer on the list.'); end if;
  update public.qr_products set floor = fl, ward = wd where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward;
  return jsonb_build_object('ok', true, 'message', wd || ' saved.');
end $$;

/** Removes one bay, or a whole ward when p_bay is null. Never while a curtain is hanging there. */
create or replace function public.qr_remove_bays(p_org text, p_hospital uuid, p_floor text, p_ward text, p_bay text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare busy integer; n integer;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  select count(*) into busy from public.qr_products where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and (p_bay is null or bay = p_bay);
  if busy > 0 then return jsonb_build_object('ok', false, 'message', 'Take down the curtain' || case when busy = 1 then '' else 's' end || ' there first.'); end if;
  delete from public.qr_locations where org_id = p_org and hospital_id = p_hospital and floor = p_floor and ward = p_ward and (p_bay is null or bay = p_bay);
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'message', 'That is no longer on the list.'); end if;
  return jsonb_build_object('ok', true, 'message', case when p_bay is null then p_ward || ' removed.' else p_bay || ' removed.' end);
end $$;

/** Removes a hospital that has never had a curtain in it. One with history is kept, so records keep its name. */
create or replace function public.qr_remove_hospital(p_org text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_id);
  select name into nm from public.qr_hospitals where id = p_id and org_id = p_org;
  if nm is null then return jsonb_build_object('ok', false, 'message', 'That hospital is no longer on the list.'); end if;
  if exists (select 1 from public.qr_history where hospital_id = p_id) or exists (select 1 from public.qr_products where hospital_id = p_id) then
    return jsonb_build_object('ok', false, 'message', nm || ' has curtain records, so it cannot be removed.'); end if;
  delete from public.qr_hospitals where id = p_id and org_id = p_org;
  return jsonb_build_object('ok', true, 'message', nm || ' removed.');
end $$;

create or replace function public.qr_install(p_org text, p_code text, p_hospital uuid, p_floor text default null, p_ward text default null, p_bay text default null, p_replaces text default null, p_op uuid default null, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text := upper(regexp_replace(coalesce(p_code, ''), '\s+', '', 'g')); p public.qr_products; h public.qr_hospitals; taken public.qr_products; at_ timestamptz := greatest(least(coalesce(p_at, now()), now()), now() - interval '60 days');
begin
  perform private.qr_guard(p_org, 'qrinstall');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if p_op is not null and exists (select 1 from public.qr_ops where op_id = p_op) then return jsonb_build_object('ok', true, 'message', c || ' was already recorded.', 'duplicate', true); end if;
  select * into h from public.qr_hospitals where id = p_hospital and org_id = p_org;
  if not found then return jsonb_build_object('ok', false, 'message', 'Choose the hospital first.'); end if;
  if not exists (select 1 from public.qr_locations where org_id = p_org and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and bay = p_bay) then
    return jsonb_build_object('ok', false, 'message', 'Choose the ward and bay. If you did, that bay is no longer on the list.'); end if;
  select * into p from public.qr_products where org_id = p_org and code = c for update;
  if not found then return jsonb_build_object('ok', false, 'message', c || ' is not registered. Register the label first.'); end if;
  if p.status = 'in_use' then return jsonb_build_object('ok', false, 'message', c || ' is already hanging in ' || concat_ws(' · ', p.ward, p.bay) || '.'); end if;
  if p.status = 'retired' then return jsonb_build_object('ok', false, 'message', c || ' has been retired and cannot be installed.'); end if;
  if p.status = 'removed' then return jsonb_build_object('ok', false, 'message', c || ' was taken down. Register it again once it is back in stock.'); end if;
  select * into taken from public.qr_products where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and floor is not distinct from p_floor and ward = p_ward and bay = p_bay limit 1;
  if found then return jsonb_build_object('ok', false, 'message', p_bay || ' already has ' || taken.code || '. Take it down first.'); end if;
  update public.qr_products set status = 'in_use', installed_at = at_, due_at = at_ + make_interval(days => p.due_days), hospital_id = p_hospital, floor = p_floor, ward = p_ward, bay = p_bay where org_id = p_org and code = c;
  insert into public.qr_history (org_id, code, type, hospital_id, where_text, replaces, by_name, created_by, created_at) values (p_org, c, 'installed', p_hospital, concat_ws(' · ', p_ward, p_bay), nullif(p_replaces, ''), private.qr_who(), auth.uid(), at_);
  if p_op is not null then insert into public.qr_ops (op_id, org_id) values (p_op, p_org) on conflict do nothing; end if;
  return jsonb_build_object('ok', true, 'message', c || ' installed at ' || concat_ws(' · ', h.name, p_floor, p_ward, p_bay));
end $$;

revoke all on function public.qr_save_hospital(text, uuid, text, text), public.qr_add_bays(text, uuid, text, text, text[]), public.qr_edit_ward(text, uuid, text, text, text, text), public.qr_remove_bays(text, uuid, text, text, text), public.qr_remove_hospital(text, uuid) from public, anon;
grant execute on function public.qr_save_hospital(text, uuid, text, text), public.qr_add_bays(text, uuid, text, text, text[]), public.qr_edit_ward(text, uuid, text, text, text, text), public.qr_remove_bays(text, uuid, text, text, text), public.qr_remove_hospital(text, uuid) to authenticated;
