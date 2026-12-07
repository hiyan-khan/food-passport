begin;

-- Keep the existing trigger and its owner. API roles do not need direct EXECUTE.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.rls_auto_enable()', 'EXECUTE') or
     has_function_privilege('authenticated', 'public.rls_auto_enable()', 'EXECUTE') then
    raise exception 'An API role retains EXECUTE through another grant';
  end if;
  if not exists (
    select 1 from pg_event_trigger
    where evtname = 'ensure_rls' and evtevent = 'ddl_command_end' and evtenabled = 'O'
      and evtfoid = 'public.rls_auto_enable()'::regprocedure
  ) then
    raise exception 'The expected ensure_rls event trigger is missing or disabled';
  end if;
end $$;

commit;
