-- Permit the existing one-time stamp reprint to move to another owned passport.
-- Retain all RPC authentication, revision, tombstone and memorial guards.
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
      or jsonb_typeof(p_snapshot->'volumes') is distinct from 'array'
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
  if jsonb_typeof(coalesce(p_snapshot->'memorialRevocations','[]'::jsonb)) is distinct from 'array'
      or exists (
        select 1 from jsonb_array_elements(coalesce(p_snapshot->'memorialRevocations','[]'::jsonb)) r
        where jsonb_typeof(r) is distinct from 'object'
          or r->'ruleVersion' is distinct from '1'::jsonb
          or coalesce(r->>'awardId','') not in ('geo-region:east-asia','geo-region:southeast-asia','geo-region:south-asia','geo-region:central-asia','geo-region:west-asia','geo-region:north-asia','geo-region:caucasus','geo-region:north-africa','geo-region:west-africa','geo-region:central-africa','geo-region:east-africa','geo-region:southern-africa','geo-region:western-europe','geo-region:central-europe','geo-region:northern-europe','geo-region:eastern-europe','geo-region:southern-europe','geo-region:balkans','geo-region:britain-ireland','geo-region:canada','geo-region:us-northeast-great-lakes','geo-region:us-south','geo-region:us-west-pacific','geo-region:mexico','geo-region:central-america','geo-region:caribbean','geo-region:northern-south-america','geo-region:andes','geo-region:eastern-south-america','geo-region:guianas','geo-region:southern-cone','geo-region:australia-new-zealand','geo-region:melanesia','geo-region:micronesia','geo-region:polynesia','continent-stamp:asia','continent-stamp:europe','continent-stamp:africa','continent-stamp:north-america','continent-stamp:south-america','continent-stamp:oceania','world:explorer')
          or jsonb_typeof(r->'visitId') is distinct from 'string'
          or char_length(r->>'visitId') not between 1 and 140
          or jsonb_typeof(r->'sourceVisitId') not in ('string','null')
          or not (r ? 'sourceVisitId')
          or jsonb_typeof(r->'awardedAt') not in ('string','null')
          or not (r ? 'awardedAt')
          or not exists (
            select 1 from jsonb_array_elements_text(coalesce(p_snapshot->'visitTombstones','[]')) tomb
            where tomb = r->>'visitId'
          )
          or (
            v_data.snapshot is not null
            and not coalesce(v_data.snapshot->'memorialRevocations','[]') @> jsonb_build_array(r)
            and not (
              exists (
                select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'awards','[]')) a
                where a->>'id' = r->>'awardId'
                  and a->>'sourceVisitId' is not distinct from r->>'sourceVisitId'
                  and a->>'awardedAt' is not distinct from r->>'awardedAt'
                  and a->>'type' in ('geographic-region','continent-commemorative','world-commemorative')
              )
              and exists (
                select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'visits','[]')) v
                where v->>'id' = r->>'visitId'
              )
            )
          )
          or exists (
            select 1 from jsonb_array_elements(p_snapshot->'awards') a
            where a->>'id' = r->>'awardId'
              and a->>'sourceVisitId' is not distinct from r->>'sourceVisitId'
              and a->>'awardedAt' is not distinct from r->>'awardedAt'
          )
      ) or exists (
        select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'memorialRevocations','[]')) previous
        where not coalesce(p_snapshot->'memorialRevocations','[]') @> jsonb_build_array(previous)
      ) then
    raise exception using errcode = '22023', message = 'invalid memorial revocation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'awards', '[]'::jsonb)) old
    where not exists (
      select 1 from jsonb_array_elements(p_snapshot->'awards') current
      where current->>'id' = old->>'id'
    ) and (
      not coalesce((
        (
          old->>'type' in ('country','cuisine-region')
          and exists (
            select 1 from jsonb_array_elements_text(coalesce(p_snapshot->'visitTombstones','[]')) tomb
            where tomb = old->>'sourceVisitId'
          )
        ) or (
          ((old->>'type' = 'geographic-region' and old->>'id' = 'geo-region:' || (old->>'subjectId'))
          or (old->>'type' = 'continent-commemorative' and old->>'id' = 'continent-stamp:' || (old->>'subjectId'))
          or (old->>'type' = 'world-commemorative' and old->>'id' = 'world:explorer' and old->>'subjectId' = 'explorer'))
          and exists (
            select 1 from jsonb_array_elements(coalesce(p_snapshot->'memorialRevocations','[]')) r
            where r->>'awardId' = old->>'id'
              and r->>'sourceVisitId' is not distinct from old->>'sourceVisitId'
              and r->>'awardedAt' is not distinct from old->>'awardedAt'
              and exists (
                select 1 from jsonb_array_elements(coalesce(v_data.snapshot->'visits','[]')) visit
                where visit->>'id' = r->>'visitId'
              )
          )
        )
      ), false)
    )
  ) then
    raise exception using errcode = '22023', message = 'invalid award revocation';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_snapshot->'placements') p
    where exists (
      select 1 from jsonb_array_elements(coalesce(p_snapshot->'memorialRevocations','[]')) r
      where r->>'awardId' = p->>'awardId'
    ) and not exists (
      select 1 from jsonb_array_elements(p_snapshot->'awards') a
      where a->>'id' = p->>'awardId' and a->>'placementId' = p->>'id' and a->>'status' = 'placed'
    )
  ) then
    raise exception using errcode = '22023', message = 'invalid stamp reconciliation';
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
        and (previous->'volumeId' = replacement->'volumeId' or exists (
          select 1 from jsonb_array_elements(coalesce(p_snapshot->'volumes','[]'::jsonb)) volume
          where volume->>'id' = replacement->>'volumeId'
            and volume->>'continentId' in ('asia','europe','africa','north-america','south-america','oceania','antarctica')
            and case when jsonb_typeof(replacement->'pageIndex') = 'number'
                and (replacement->>'pageIndex') ~ '^[0-9]{1,2}$'
              then volume->'pageIds'->(replacement->>'pageIndex')::integer = replacement->'pageId'
              else false end
        ))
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
