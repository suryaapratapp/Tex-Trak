-- Phones record their location in the background. The Android app keeps recording and sending points while the
-- app is closed or the screen is off, when no one is signed in on the screen. So each registered phone gets its own
-- long random upload key. The server keeps only a hash of it. The key can do exactly one thing: add location points
-- for that one phone. It is removed when the person signs out, and it stops working if the phone or the user is switched off.

create table if not exists public.phone_keys (
  imei text primary key references public.trackers(imei) on delete cascade,
  key_hash text not null,
  issued_at timestamptz not null default now()
);
alter table public.phone_keys enable row level security;
revoke all on public.phone_keys from anon, authenticated;

-- Signed-in owner of the phone asks for a fresh key. The plain key is returned once and never stored.
create or replace function public.phone_issue_key(p_device text) returns text
language plpgsql security definer set search_path = '' as $$
declare t public.trackers; k text;
begin
  select * into t from public.trackers where imei = p_device and kind = 'phone';
  if not found or t.last_user is distinct from auth.uid() or not t.active then raise exception 'This device is not registered to you.'; end if;
  k := replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.phone_keys (imei, key_hash) values (p_device, encode(sha256(convert_to(k, 'utf8')), 'hex'))
  on conflict (imei) do update set key_hash = excluded.key_hash, issued_at = now();
  return k;
end $$;

create or replace function public.phone_revoke_key(p_device text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.phone_keys k using public.trackers t where k.imei = p_device and t.imei = k.imei and t.last_user = auth.uid();
end $$;

-- Used by the phone's own background service. Same checks and the same storage as phone_report.
create or replace function public.phone_report_key(p_device text, p_key text, p_points jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.trackers; pt jsonb; n integer := 0; ins integer; ts_ timestamptz; lat_ double precision; lng_ double precision; ok boolean;
begin
  if p_device is null or p_device !~ '^ph-[A-Za-z0-9_-]{6,64}$' or p_key is null or length(p_key) < 32 then raise exception 'Not allowed.'; end if;
  select exists (select 1 from public.phone_keys where imei = p_device and key_hash = encode(sha256(convert_to(p_key, 'utf8')), 'hex')) into ok;
  if not ok then raise exception 'Not allowed.'; end if;
  select * into t from public.trackers where imei = p_device and kind = 'phone' and active;
  if not found or not exists (select 1 from public.profiles where id = t.last_user and active) then raise exception 'Not allowed.'; end if;
  if jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) > 500 then raise exception 'Too many points.'; end if;
  for pt in select * from jsonb_array_elements(p_points) loop
    ts_ := (pt->>'ts')::timestamptz; lat_ := (pt->>'lat')::double precision; lng_ := (pt->>'lng')::double precision;
    continue when lat_ not between -90 and 90 or lng_ not between -180 and 180 or (lat_ = 0 and lng_ = 0) or ts_ > now() + interval '5 minutes' or ts_ < now() - interval '14 days';
    insert into public.tracker_positions (imei, ts, lat, lng, speed_kmh, heading, altitude_m, fix_valid, battery_mv, io)
      values (p_device, ts_, lat_, lng_, coalesce((pt->>'speed')::real, 0), coalesce((pt->>'heading')::real, 0), (pt->>'alt')::real, true, null,
              jsonb_build_object('accuracy', pt->'acc', 'battery', pt->'battery', 'source', 'phone'))
      on conflict (imei, ts) do nothing;
    get diagnostics ins = row_count; n := n + ins;
  end loop;
  update public.trackers set last_seen = now(), battery_pct = coalesce((p_points->-1->>'battery')::integer, battery_pct) where imei = p_device;
  return jsonb_build_object('ok', true, 'stored', n);
end $$;

revoke all on function public.phone_issue_key(text), public.phone_revoke_key(text), public.phone_report_key(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.phone_issue_key(text), public.phone_revoke_key(text) to authenticated;
grant execute on function public.phone_report_key(text, text, jsonb) to anon, authenticated;
