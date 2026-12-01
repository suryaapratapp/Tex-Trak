-- A signed-in caller with no active profile has no role (null). "null <> 'superadmin'" is null, not true,
-- so the old checks did not refuse them. "is distinct from" treats a missing role as not the Super Admin.

create or replace function public.reader_key(p_reader uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare k text;
begin
  if private.my_role() is distinct from 'superadmin' then raise exception 'Only the Super Admin can see reader keys.'; end if;
  select ingest_key into k from public.readers where id = p_reader; return k;
end $$;

create or replace function public.reader_rotate_key(p_reader uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare k text := encode(extensions.gen_random_bytes(16), 'hex');
begin
  if private.my_role() is distinct from 'superadmin' then raise exception 'Only the Super Admin can change reader keys.'; end if;
  update public.readers set ingest_key = k where id = p_reader; return k;
end $$;

-- Already refused by the private.can() line first; tightened so they do not rely on it.
create or replace function private.qr_guard(p_org text, p_feature text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not private.can(p_feature) then raise exception 'You do not have access to this.'; end if;
  if private.my_role() is distinct from 'superadmin' and private.my_org() is distinct from p_org then raise exception 'That belongs to another client.'; end if;
end $$;

create or replace function private.wh_guard(p_org text, p_feature text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not private.can(p_feature) then raise exception 'You do not have access to this.'; end if;
  if private.my_role() is distinct from 'superadmin' and private.my_org() is distinct from p_org then raise exception 'That belongs to another client.'; end if;
end $$;
