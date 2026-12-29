-- Template for the existing isolated culi_console_state table.
-- Replace __TOKEN_HASH__ with the lowercase SHA-256 hex of the lowercase
-- hex HMAC-SHA256(ADMIN_SECRET, 'culi-console-store-v1'). Never store the token.
create or replace function public.culi_console_read_v1(p_token text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $fn$
declare result jsonb;
begin
  if p_token is null or encode(sha256(convert_to(p_token,'UTF8')),'hex') is distinct from '__TOKEN_HASH__' then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  select jsonb_build_object('version',version,'state',state) into result
    from public.culi_console_state where id='console';
  return result;
end $fn$;

create or replace function public.culi_console_write_v1(p_token text,p_version bigint,p_state jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog as $fn$
declare changed integer;
begin
  if p_token is null or encode(sha256(convert_to(p_token,'UTF8')),'hex') is distinct from '__TOKEN_HASH__' then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  if p_state is null or jsonb_typeof(p_state) <> 'object' or octet_length(p_state::text)>10485760 then
    raise exception 'invalid_state';
  end if;
  update public.culi_console_state set version=version+1,state=p_state where id='console' and version=p_version;
  get diagnostics changed = row_count;
  return changed=1;
end $fn$;
revoke all on function public.culi_console_read_v1(text) from public,authenticated;
revoke all on function public.culi_console_write_v1(text,bigint,jsonb) from public,authenticated;
grant execute on function public.culi_console_read_v1(text) to anon;
grant execute on function public.culi_console_write_v1(text,bigint,jsonb) to anon;
