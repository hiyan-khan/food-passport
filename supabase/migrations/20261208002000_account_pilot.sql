begin;

-- Private pilot schema. Public catalogue access does not traverse this schema.
create schema fp_account;
revoke all on schema fp_account from public, anon, authenticated;

create table fp_account.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text check (char_length(nickname) between 1 and 32),
  snapshot jsonb,
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);
alter table fp_account.profiles enable row level security;
create policy own_profile on fp_account.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on table fp_account.profiles from public, anon, authenticated;

create table fp_account.attempts (
  bucket text primary key,
  window_at timestamptz not null,
  count integer not null check (count > 0)
);
alter table fp_account.attempts enable row level security;
revoke all on table fp_account.attempts from public, anon, authenticated;

-- Inputs are HMACs generated at the edge, with no raw email or IP.
create function public.fp_account_take_limit(p_keys text[], p_minutes integer, p_limit integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_key text; v_count integer; v_allowed boolean := true; v_now timestamptz := clock_timestamp();
begin
  if p_minutes not between 1 and 1440 or p_limit not between 1 and 200
      or cardinality(p_keys) not between 1 and 3
      or exists (select 1 from unnest(p_keys) k where k !~ '^[a-z_]+:[0-9a-f]{64}$') then
    raise exception using errcode = '22023', message = 'invalid account limit';
  end if;
  delete from fp_account.attempts where window_at < v_now - interval '2 days';
  for v_key in select distinct k from unnest(p_keys) k order by k loop
    insert into fp_account.attempts as slots(bucket, window_at, count) values (v_key, v_now, 1)
      on conflict (bucket) do update set
        count = case when slots.window_at <= v_now - make_interval(mins => p_minutes) then 1
          else least(slots.count + 1, p_limit + 1) end,
        window_at = case when slots.window_at <= v_now - make_interval(mins => p_minutes) then v_now else slots.window_at end
      returning count into v_count;
    v_allowed := v_allowed and v_count <= p_limit;
  end loop;
  return v_allowed;
end $$;

create function public.fp_account_read()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := auth.uid(); v_data fp_account.profiles;
begin
  if v_id is null then raise exception using errcode = '42501', message = 'account authentication required'; end if;
  select * into v_data from fp_account.profiles where user_id = v_id;
  return jsonb_build_object('nickname', v_data.nickname, 'snapshot', v_data.snapshot, 'revision', coalesce(v_data.revision, 0));
end $$;

create function public.fp_account_nickname(p_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid := auth.uid(); v_name text := btrim(p_name);
begin
  if v_id is null then raise exception using errcode = '42501', message = 'account authentication required'; end if;
  if v_name is null or char_length(v_name) not between 1 and 32 or v_name ~ '[[:cntrl:]]' then
    raise exception using errcode = '22023', message = 'invalid nickname';
  end if;
  insert into fp_account.profiles(user_id, nickname) values (v_id, v_name)
    on conflict(user_id) do update set nickname = excluded.nickname, updated_at = now();
  return v_name;
end $$;

create function public.fp_account_write(p_expected bigint, p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := auth.uid(); v_data fp_account.profiles; v_revision bigint;
begin
  if v_id is null then raise exception using errcode = '42501', message = 'account authentication required'; end if;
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
end $$;

revoke all on function public.fp_account_take_limit(text[], integer, integer) from public, anon, authenticated;
grant execute on function public.fp_account_take_limit(text[], integer, integer) to service_role;
revoke all on function public.fp_account_read(), public.fp_account_nickname(text), public.fp_account_write(bigint, jsonb)
  from public, anon, authenticated;
grant execute on function public.fp_account_read(), public.fp_account_nickname(text), public.fp_account_write(bigint, jsonb)
  to authenticated;

commit;
