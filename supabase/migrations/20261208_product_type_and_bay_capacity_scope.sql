-- 1. Registering a label can say what type of product it is. Registering a taken-down curtain again now takes
--    the type given, and keeps the old one when none is given.
-- 2. Items per bay can be set for a whole hospital or floor at once, not only a ward or a bay.

create or replace function public.qr_register(p_org text, p_codes text[], p_batch text default null, p_size text default null, p_colour text default null, p_due_days integer default 7, p_product text default 'MVN191', p_type text default 'Curtain', p_op uuid default null, p_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c text; n integer := 0; skipped text[] := '{}'; added text[] := '{}'; who text; ex public.qr_products; at_ timestamptz := least(coalesce(p_at, now()), now());
  tp text := left(nullif(regexp_replace(btrim(coalesce(p_type, '')), '\s+', ' ', 'g'), ''), 60);
begin
  perform private.qr_guard(p_org, 'qrregister'); who := private.qr_who();
  if p_op is not null and exists (select 1 from public.qr_ops where op_id = p_op) then return jsonb_build_object('added', '[]'::jsonb, 'addedCount', 0, 'skipped', '[]'::jsonb, 'skippedCount', 0, 'duplicate', true); end if;
  foreach c in array p_codes loop
    c := upper(regexp_replace(coalesce(c, ''), '\s+', '', 'g')); continue when c = '';
    select * into ex from public.qr_products where org_id = p_org and code = c;
    if found and ex.status <> 'removed' then skipped := skipped || c; continue; end if;
    insert into public.qr_products (org_id, code, product_code, type, size, colour, batch, status, due_days, registered_at)
    values (p_org, c, p_product, coalesce(tp, 'Curtain'), nullif(p_size,''), nullif(p_colour,''), nullif(p_batch,''), 'registered', greatest(1, coalesce(p_due_days, 7)), at_)
    -- "Curtain" is what older app versions always send, so it does not overwrite a more specific type already on the record
    on conflict (org_id, code) do update set status = 'registered', type = case when tp is null or tp = 'Curtain' then public.qr_products.type else tp end, size = excluded.size, colour = excluded.colour, batch = excluded.batch, due_days = excluded.due_days, installed_at = null, due_at = null, hospital_id = null, floor = null, ward = null, bay = null, registered_at = at_;
    insert into public.qr_history (org_id, code, type, by_name, created_by, created_at) values (p_org, c, 'registered', who, auth.uid(), at_);
    added := added || c; n := n + 1;
  end loop;
  if p_op is not null then insert into public.qr_ops (op_id, org_id) values (p_op, p_org) on conflict do nothing; end if;
  return jsonb_build_object('added', added[1:500], 'addedCount', n, 'skipped', skipped[1:500], 'skippedCount', coalesce(array_length(skipped, 1), 0));
end $$;

/** How many items a bay holds. Leave the bay empty (null) for a whole ward, the ward null for a whole floor, the floor null for the whole hospital. */
create or replace function public.qr_set_slots(p_org text, p_hospital uuid, p_floor text, p_ward text, p_bay text, p_slots integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare most integer; n integer;
begin
  perform private.qr_guard(p_org, 'qrlocations');
  perform private.qr_lock_hospital(p_org, p_hospital);
  if coalesce(p_slots, 0) not between 1 and 50 then return jsonb_build_object('ok', false, 'message', 'Each bay can hold between 1 and 50 items.'); end if;
  if not exists (select 1 from public.qr_hospitals where id = p_hospital and org_id = p_org) then return jsonb_build_object('ok', false, 'message', 'That location is no longer on the list.'); end if;
  select coalesce(max(c), 0) into most from (select count(*) c from public.qr_products where org_id = p_org and status = 'in_use' and hospital_id = p_hospital and (p_floor is null or floor is not distinct from p_floor) and (p_ward is null or ward = p_ward) and (p_bay is null or bay = p_bay) group by floor, ward, bay) x;
  if most > p_slots then return jsonb_build_object('ok', false, 'message', 'A bay there already holds ' || most || '. Take some down first.'); end if;
  update public.qr_locations set slots = p_slots where org_id = p_org and hospital_id = p_hospital and (p_floor is null or floor = p_floor) and (p_ward is null or ward = p_ward) and (p_bay is null or bay = p_bay);
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'message', 'That is no longer on the list.'); end if;
  return jsonb_build_object('ok', true, 'message', case when p_bay is not null then p_bay when p_ward is not null then 'Each bay in ' || p_ward when p_floor is not null then 'Each bay on ' || p_floor else 'Every bay' end || ' now holds ' || p_slots || case when p_slots = 1 then ' item.' else ' items.' end, 'changed', n);
end $$;
