-- RC6.19.1: allow guest visit tombstones on the first cloud write and
-- tolerate tombstones already persisted in the cloud snapshot. The award
-- revocation and placement validations remain unchanged.
begin;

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
      or jsonb_typeof(p_snapshot->'awards') is distinct from 'array'
      or jsonb_path_exists(p_snapshot, '$.**.photoData') or jsonb_path_exists(p_snapshot, '$.**.gps')
      or jsonb_path_exists(p_snapshot, '$.**.email') then
    raise exception using errcode = '22023', message = 'invalid snapshot';
  end if;
  insert into fp_account.profiles(user_id) values (v_id) on conflict do nothing;
  select * into v_data from fp_account.profiles where user_id = v_id for update;
  if v_data.revision <> p_expected then
    return jsonb_build_object('conflict', true, 'revision', v_data.revision);
  end if;
  if jsonb_typeof(coalesce(p_snapshot->'visitTombstones', '[]'::jsonb)) is distinct from 'array'
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(p_snapshot->'visitTombstones', '[]'::jsonb)) tomb
        where exists (
          select 1 from jsonb_array_elements(p_snapshot->'visits') current
          where current->>'id' = tomb
        ) or (
          v_data.snapshot is not null
          and not exists (
            select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'visits', '[]'::jsonb)) old
            where old->>'id' = tomb
          )
          and not exists (
            select 1 from jsonb_array_elements_text(coalesce(v_data.snapshot->'visitTombstones', '[]'::jsonb)) oldtomb
            where oldtomb = tomb
          )
        )
      ) then
    raise exception using errcode = '22023', message = 'invalid visit tombstone';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'awards', '[]'::jsonb)) old
    where not exists (
      select 1 from jsonb_array_elements(p_snapshot->'awards') current
      where current->>'id' = old->>'id'
    ) and (
      coalesce(old->>'type', '') not in ('country', 'cuisine-region')
      or coalesce(old->>'sourceVisitId', '') = ''
      or not exists (
        select 1 from jsonb_array_elements_text(coalesce(p_snapshot->'visitTombstones', '[]'::jsonb)) tomb
        where tomb = old->>'sourceVisitId'
      )
    )
  ) then
    raise exception using errcode = '22023', message = 'invalid award revocation';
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
    ) and exists (
      select 1 from jsonb_array_elements(p_snapshot->'awards') award
      where award->>'id' = previous->>'awardId'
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


revoke all on function public.fp_account_write(bigint, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_write(bigint, jsonb) to authenticated;

commit;
