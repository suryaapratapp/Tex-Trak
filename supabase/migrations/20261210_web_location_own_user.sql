-- A computer's browser may only report its location for the person who is signed in on it.
-- 1. A browser's device id now contains the signed-in person's id, so nobody else can register or take it over.
-- 2. Signing out (or closing the page) takes the browser off the live map straight away.
alter table public.trackers add column if not exists on_now boolean not null default true;

-- Browser ids made before this change were shared by everyone who used that browser: take them off the map.
update public.trackers set on_now = false where kind = 'phone' and imei like 'ph-web-%' and imei not like 'ph-web-%-%';

create or replace function public.phone_register(p_device text, p_model text default 'Android phone', p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare me public.profiles; ex public.trackers; nm text; web boolean := coalesce(p_note, '') = 'web';
begin
  select * into me from public.profiles where id = auth.uid() and active;
  if not found then raise exception 'Not signed in.'; end if;
  if p_device !~ '^ph-[A-Za-z0-9_-]{6,64}$' then raise exception 'Bad device id.'; end if;
  if web and p_device not like 'ph-web-' || left(replace(me.id::text, '-', ''), 12) || '-%' then raise exception 'This browser belongs to a different sign-in.'; end if;
  if not web and p_device like 'ph-web-%' then raise exception 'Bad device id.'; end if;
  nm := me.username || case when coalesce(p_note, '') <> '' then ' (' || left(p_note, 20) || ')' else '' end;
  select * into ex from public.trackers where imei = p_device;
  if found and ex.kind <> 'phone' then raise exception 'That id belongs to a tracker.'; end if;
  if found and web and ex.last_user is distinct from me.id then raise exception 'This browser belongs to a different sign-in.'; end if;
  insert into public.trackers (imei, name, model, vendor, kind, org_id, last_user, active, last_seen, on_now)
  values (p_device, nm, coalesce(nullif(p_model, ''), 'Android phone'), 'Phone', 'phone', me.org_id, me.id, true, now(), true)
  on conflict (imei) do update set name = nm, org_id = me.org_id, last_user = me.id, model = excluded.model, last_seen = now(), on_now = true;
  return jsonb_build_object('ok', true, 'name', nm);
end $$;

-- Called when the person signs out (or the page closes): the browser leaves the live map until they sign in again.
create or replace function public.phone_stop(p_device text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.trackers set on_now = false where imei = p_device and kind = 'phone' and last_user = auth.uid();
end $$;
revoke all on function public.phone_stop(text) from public, anon;
grant execute on function public.phone_stop(text) to authenticated;
