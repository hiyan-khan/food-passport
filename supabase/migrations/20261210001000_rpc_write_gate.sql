-- Direct PostgREST RPC calls must not bypass Pages registration/password gating.
begin;

create or replace function public.fp_account_can_write()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_meta jsonb;
begin
  if v_id is null or not public.fp_account_is_invited() then
    return false;
  end if;
  select raw_app_meta_data into v_meta from auth.users where id = v_id;
  if v_meta is null then
    return false;
  end if;
  if coalesce(v_meta->>'food_passport_registration', '') in ('pending', 'password_set') then
    return false;
  end if;
  if coalesce((v_meta->>'food_passport_password_required')::boolean, false) then
    return false;
  end if;
  return true;
end;
$$;

revoke all on function public.fp_account_can_write() from public, anon, authenticated, service_role;

create or replace function public.fp_account_nickname(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_name text := btrim(p_name);
begin
  if v_id is null or not public.fp_account_can_write() then
    raise exception using errcode = '42501', message = 'account setup incomplete';
  end if;
  if v_name is null or char_length(v_name) not between 1 and 32 or v_name ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'invalid nickname';
  end if;
  insert into fp_account.profiles(user_id, nickname) values (v_id, v_name)
    on conflict (user_id) do update set nickname = excluded.nickname, updated_at = now();
  return v_name;
end;
$$;

create or replace function public.fp_account_write(p_expected bigint, p_snapshot jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_data fp_account.profiles;
  v_revision bigint;
begin
  if v_id is null or not public.fp_account_can_write() then
    raise exception using errcode = '42501', message = 'account setup incomplete';
  end if;
  if coalesce(p_expected, -1) < 0 or jsonb_typeof(p_snapshot) is distinct from 'object'
      or (p_snapshot->'schemaVersion') is distinct from '3'::jsonb or octet_length(p_snapshot::text) > 262144
      or jsonb_typeof(p_snapshot->'placements') is distinct from 'array'
      or jsonb_typeof(p_snapshot->'visits') is distinct from 'array'
      or jsonb_path_exists(p_snapshot, '$.**.photoData') or jsonb_path_exists(p_snapshot, '$.**.gps')
      or jsonb_path_exists(p_snapshot, '$.**.email') then
    raise exception using errcode = '22023', message = 'invalid snapshot';
  end if;
  insert into fp_account.profiles(user_id) values (v_id) on conflict do nothing;
  select * into v_data from fp_account.profiles where user_id = v_id for update;
  if v_data.revision <> p_expected then
    return jsonb_build_object('conflict', true, 'revision', v_data.revision);
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_snapshot->'placements') p
    group by p->>'awardId' having p->>'awardId' is null or count(*) > 1
  ) or exists (
    select 1 from jsonb_array_elements(p_snapshot->'placements') p
    where p ? 'reprintId' and (jsonb_typeof(p->'reprintId') is distinct from 'string'
      or char_length(p->>'reprintId') not between 1 and 100
      or jsonb_typeof(p->'reprintedAt') is distinct from 'string')
  ) or exists (
    select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'placements','[]'::jsonb)) previous
    where not exists (
      select 1 from jsonb_array_elements(p_snapshot->'placements') replacement
      where previous = replacement or (
        not (previous ? 'reprintId') and replacement ? 'reprintId'
        and previous->'id' = replacement->'id'
        and previous->'awardId' = replacement->'awardId'
        and previous->'volumeId' = replacement->'volumeId'
        and previous->'placedAt' is not distinct from replacement->'placedAt'
      )
    )
  ) then
    raise exception using errcode = '22023', message = 'invalid stamp reconciliation';
  end if;
  if p_snapshot is not distinct from v_data.snapshot then
    return jsonb_build_object('conflict', false, 'revision', v_data.revision);
  end if;
  update fp_account.profiles set snapshot = p_snapshot, revision = revision + 1, updated_at = now()
    where user_id = v_id returning revision into v_revision;
  return jsonb_build_object('conflict', false, 'revision', v_revision);
end;
$$;

create or replace function public.fp_account_public_id(p_public_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_name text := lower(btrim(coalesce(p_public_id, '')));
  v_reserved text[] := array['admin','administrator','support','help','foodpassport',
    'food_passport','official','system','root','api','account','accounts','privacy',
    'terms','security','null','undefined'];
begin
  if v_id is null or not public.fp_account_can_write() then
    raise exception using errcode = '42501', message = 'account setup incomplete';
  end if;
  if v_name !~ '^[a-z][a-z0-9_]{2,23}$' or v_name = any(v_reserved) then
    raise exception using errcode = '22023', message = 'invalid_public_id';
  end if;
  begin
    insert into fp_account.profiles(user_id, public_id) values (v_id, v_name)
      on conflict (user_id) do update
        set public_id = excluded.public_id, updated_at = now();
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'public_id_taken';
  end;
  return v_name;
end;
$$;

revoke all on function public.fp_account_nickname(text) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_nickname(text) to authenticated;
revoke all on function public.fp_account_write(bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_write(bigint, jsonb) to authenticated;
revoke all on function public.fp_account_public_id(text) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_public_id(text) to authenticated;

commit;
