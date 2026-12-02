-- Phones and computers are no longer tracked. Stop the server accepting their locations and take them off every list.
-- (GNSS trackers and vehicles are untouched: only kind = 'phone' rows are affected.)
do $$ begin
  if to_regprocedure('public.phone_register(text,text,text)') is not null then revoke execute on function public.phone_register(text, text, text) from authenticated, anon, public; end if;
  if to_regprocedure('public.phone_report(text,jsonb)') is not null then revoke execute on function public.phone_report(text, jsonb) from authenticated, anon, public; end if;
  if to_regprocedure('public.phone_stop(text)') is not null then revoke execute on function public.phone_stop(text) from authenticated, anon, public; end if;
end $$;
update public.trackers set active = false, on_now = false where kind = 'phone';
