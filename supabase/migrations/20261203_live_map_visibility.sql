-- Show or hide the Live map screen, for a whole client or for one account, without touching their feature access.
alter table public.orgs add column if not exists hide_live_map boolean not null default false;
alter table public.profiles add column if not exists hide_live_map boolean not null default false;

/** Pass p_org for a whole client (Super Admin only) or p_user for one account.
 *  A client administrator may change their own staff; only the Super Admin may change an administrator. */
create or replace function public.set_live_map(p_show boolean, p_org text default null, p_user uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.profiles; me text := private.my_role();
begin
  if me is null then raise exception 'You are not signed in.'; end if;
  if p_show is null or (p_org is null) = (p_user is null) then raise exception 'Choose a client or an account.'; end if;
  if p_org is not null then
    if me <> 'superadmin' then raise exception 'Only the Super Admin can change this for a whole client.'; end if;
    update public.orgs set hide_live_map = not p_show where id = p_org;
    if not found then raise exception 'That client was not found.'; end if;
    return;
  end if;
  select * into t from public.profiles where id = p_user;
  if not found or t.role = 'superadmin' then raise exception 'That account cannot be changed.'; end if;
  if not (me = 'superadmin' or (me = 'org_admin' and t.role = 'staff' and t.org_id = private.my_org())) then
    raise exception 'You do not have access to change that account.'; end if;
  update public.profiles set hide_live_map = not p_show where id = p_user;
end $$;
revoke all on function public.set_live_map(boolean, text, uuid) from public, anon;
grant execute on function public.set_live_map(boolean, text, uuid) to authenticated;
