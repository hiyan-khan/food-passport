begin;

create table public.fp_catalog_releases (
  city_id text references public.fp_cities,
  version text not null,
  package jsonb not null,
  sha256 text not null,
  published_at timestamptz not null default now(),
  primary key (city_id, version)
);
create table public.fp_catalog_heads (
  city_id text primary key references public.fp_cities,
  version text not null,
  updated_at timestamptz not null default now(),
  foreign key (city_id, version) references public.fp_catalog_releases
);
alter table public.fp_catalog_releases enable row level security;
alter table public.fp_catalog_heads enable row level security;
revoke all on public.fp_catalog_releases, public.fp_catalog_heads from public, anon, authenticated;
grant select on public.fp_catalog_releases, public.fp_catalog_heads to anon, authenticated;
create policy public_releases on public.fp_catalog_releases for select to anon, authenticated
  using (exists (select 1 from public.fp_cities c where c.id = city_id and c.status = 'open'));
create policy public_heads on public.fp_catalog_heads for select to anon, authenticated
  using (exists (select 1 from public.fp_cities c where c.id = city_id and c.status = 'open'));

create table fp_internal.catalog_batches (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references public.fp_cities,
  base_version text not null,
  version text not null unique,
  state text not null default 'collected' check (state in ('collected','submitted','approved','imported','published')),
  -- Complete active city package proposed by the batch. Reviews and hold records are separate.
  candidate jsonb not null,
  review_material jsonb not null default '{}' check (jsonb_typeof(review_material) = 'object'),
  digest text not null,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by text,
  imported_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (city_id, base_version) references public.fp_catalog_releases
);
create table fp_internal.catalog_import_rows (
  batch_id uuid references fp_internal.catalog_batches,
  restaurant_id text,
  payload jsonb not null,
  primary key (batch_id, restaurant_id)
);
create table fp_internal.catalog_release_events (
  id bigint generated always as identity primary key,
  city_id text not null references public.fp_cities,
  old_version text,
  new_version text not null,
  action text not null check (action in ('publish','rollback')),
  actor text not null,
  reason text not null,
  created_at timestamptz not null default now()
);
alter table fp_internal.catalog_batches enable row level security;
alter table fp_internal.catalog_import_rows enable row level security;
alter table fp_internal.catalog_release_events enable row level security;
revoke all on all tables in schema fp_internal from public, anon, authenticated;

-- Existing accepted public data becomes the first immutable release.
with snapshots as (
  select c.id as city_id, c.data_version as version, jsonb_build_object(
    'schemaVersion','2.0.0','cityId',c.id,'dataVersion',c.data_version,
    'publishedRecordCount', (select count(*) from public.fp_restaurants r where r.city_id=c.id and r.catalog is not null),
    'restaurants', coalesce((select jsonb_agg(r.catalog order by r.id) from public.fp_restaurants r
      where r.city_id=c.id and r.catalog is not null),'[]'::jsonb),
    'legacyFavorites', coalesce((select jsonb_object_agg(v.source_record->>'legacy_favorite_key',v.restaurant_id)
      from fp_internal.restaurant_reviews v join public.fp_restaurants r on r.id=v.restaurant_id
      where r.city_id=c.id and v.source_record->>'legacy_favorite_key' is not null),'{}'::jsonb)
  ) as package from public.fp_cities c where c.status='open'
)
insert into public.fp_catalog_releases (city_id,version,package,sha256)
select city_id,version,package,encode(sha256(convert_to(package::text,'UTF8')),'hex') from snapshots;
insert into public.fp_catalog_heads (city_id,version)
select city_id,version from public.fp_catalog_releases;

create function fp_internal.catalog_validate(p_city text, p_version text, p jsonb) returns void
language plpgsql set search_path = pg_catalog as $$
declare
  row_data jsonb;
  aliases jsonb;
  allowed constant text[] := string_to_array(
    'id name name_original name_localized branch_name brand_id brand_name brand_name_localized city prefecture_id prefectureId municipality area address address_localized station_names venue_services country_id cuisine_area_id cuisine_country_ids cuisine_region_ids cuisine_region_status passport_award_country_id passport_award_cuisine_region_ids description_localized dish verified_menu_items min max collected_on lat lon price_source hours closed_days seat_count english_menu halal_status halal_scope halal_source_url halal_checked_on vegetarian_status vegetarian_scope vegetarian_source_url vegetarian_checked_on source official_source source_links operating_status operating_status_sources operating_status_checked release_status map_url memorial',' ');
begin
  if jsonb_typeof(p) is distinct from 'object' or
     not ((p - array['schemaVersion','cityId','dataVersion','publishedRecordCount','restaurants','legacyFavorites']) = '{}'::jsonb)
     or p->>'schemaVersion' is distinct from '2.0.0' or p->>'cityId' is distinct from p_city
     or p->>'dataVersion' is distinct from p_version or jsonb_typeof(p->'restaurants') is distinct from 'array'
     or jsonb_typeof(p->'legacyFavorites') is distinct from 'object'
     or pg_column_size(p) > 1500000
     or to_jsonb(jsonb_array_length(p->'restaurants')) is distinct from p->'publishedRecordCount' then
    raise exception 'Invalid city release envelope or size';
  end if;
  if (select count(distinct r->>'id') from jsonb_array_elements(p->'restaurants') r) <> jsonb_array_length(p->'restaurants') then
    raise exception 'Duplicate or missing restaurant ID';
  end if;
  aliases := p->'legacyFavorites';
  if exists (select 1 from jsonb_each(aliases) a where jsonb_typeof(a.value) <> 'string') then
    raise exception 'Invalid legacy favorite mapping';
  end if;
  for row_data in select value from jsonb_array_elements(p->'restaurants') loop
    if jsonb_typeof(row_data) <> 'object' or row_data - allowed <> '{}'::jsonb
      or coalesce(row_data->>'id','') !~ '^[a-z0-9][a-z0-9-]{1,127}$'
      or nullif(trim(row_data->>'name'),'') is null
      or not coalesce((
        (row_data->>'release_status'='verified' and row_data->>'operating_status'='confirmed_open'
         and nullif(trim(row_data->>'address'),'') is not null
         and row_data->>'map_url' ~ '^https?://'
         and row_data->>'operating_status_checked' ~ '^\d{4}-\d{2}-\d{2}$'
         and jsonb_typeof(row_data->'operating_status_sources')='array'
         and row_data->'operating_status_sources' <> '[]'::jsonb
         and nullif(trim(row_data->'description_localized'->>'zh-CN'),'') is not null
         and nullif(trim(row_data->'description_localized'->>'ja-JP'),'') is not null
         and nullif(trim(row_data->'description_localized'->>'en-US'),'') is not null)
        or (row_data->>'release_status'='memorial' and row_data->>'operating_status'='permanently_closed')
      ),false) then
      raise exception 'Record failed publication validation: %',row_data->>'id';
    end if;
    if (row_data->>'country_id' is null and row_data->>'cuisine_area_id' is null)
      or (row_data->>'country_id' is not null and not exists
        (select 1 from public.fp_countries where id=row_data->>'country_id'))
      or (row_data->>'cuisine_area_id' is not null and not exists
        (select 1 from public.fp_regions where id=row_data->>'cuisine_area_id'))
      or (row_data->>'brand_id' is not null and nullif(trim(row_data->>'brand_name'),'') is null)
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(row_data->'cuisine_country_ids','[]')) country(id)
        where not exists (select 1 from public.fp_countries c where c.id=country.id)
      )
      or exists (
        select 1 from jsonb_array_elements_text(coalesce(row_data->'cuisine_region_ids','[]')) region(id)
        where not exists (select 1 from public.fp_cuisine_regions c where c.id=region.id and
          (c.country_id=row_data->>'country_id' or coalesce(row_data->'cuisine_country_ids','[]') ? c.country_id))
      ) then
      raise exception 'Invalid catalog relationship: %',row_data->>'id';
    end if;
  end loop;
end $$;

create function fp_internal.catalog_submit(p_id uuid) returns text
language plpgsql set search_path = pg_catalog as $$
declare b fp_internal.catalog_batches%rowtype;
begin
  select * into strict b from fp_internal.catalog_batches where id=p_id for update;
  if b.state <> 'collected' then raise exception 'Batch was already submitted'; end if;
  if b.digest <> encode(sha256(convert_to(jsonb_build_object('candidate',b.candidate,'review',b.review_material)::text,'UTF8')),'hex') then raise exception 'Batch digest mismatch'; end if;
  perform fp_internal.catalog_validate(b.city_id,b.version,b.candidate);
  update fp_internal.catalog_batches set state='submitted',submitted_at=now() where id=p_id;
  return b.digest;
end $$;

create function fp_internal.catalog_approve(p_id uuid,p_digest text,p_owner text) returns void
language plpgsql set search_path = pg_catalog as $$
begin
  if nullif(trim(p_owner),'') is null then raise exception 'Owner acknowledgement required'; end if;
  update fp_internal.catalog_batches set state='approved',approved_at=now(),approved_by=p_owner
    where id=p_id and state='submitted' and digest=p_digest and
    digest=encode(sha256(convert_to(jsonb_build_object('candidate',candidate,'review',review_material)::text,'UTF8')),'hex');
  if not found then raise exception 'Approval does not match the submitted batch'; end if;
end $$;

create function fp_internal.catalog_import(p_id uuid) returns void
language plpgsql set search_path = pg_catalog as $$
declare b fp_internal.catalog_batches%rowtype;
begin
  select * into strict b from fp_internal.catalog_batches where id=p_id for update;
  if b.state <> 'approved' or b.digest <> encode(sha256(convert_to(jsonb_build_object('candidate',b.candidate,'review',b.review_material)::text,'UTF8')),'hex') then
    raise exception 'Batch requires owner approval for its exact contents';
  end if;
  perform fp_internal.catalog_validate(b.city_id,b.version,b.candidate);
  insert into fp_internal.catalog_import_rows (batch_id,restaurant_id,payload)
    select b.id,row_data->>'id',row_data from jsonb_array_elements(b.candidate->'restaurants') row_data;
  update fp_internal.catalog_batches set state='imported',imported_at=now() where id=p_id;
end $$;

-- Keep the compatibility endpoint aligned with the active approved snapshot.
create function fp_internal.catalog_apply_snapshot(p_city text,p jsonb) returns void
language plpgsql set search_path = pg_catalog as $$
begin
  if exists (select 1 from jsonb_array_elements(p->'restaurants') a
    join public.fp_restaurants r on r.id=a->>'id' where r.city_id<>p_city) then
    raise exception 'A stable restaurant ID already belongs to another city';
  end if;
  insert into public.fp_brands (id,name)
    select distinct on (a->>'brand_id') a->>'brand_id',a->>'brand_name'
    from jsonb_array_elements(p->'restaurants') a where a->>'brand_id' is not null
    order by a->>'brand_id',a->>'id' on conflict (id) do nothing;
  update public.fp_restaurants r set visibility='held',catalog=null
    where r.city_id=p_city and r.catalog is not null
      and not exists (select 1 from jsonb_array_elements(p->'restaurants') a where a->>'id'=r.id);
  insert into public.fp_restaurants
    (id,city_id,brand_id,branch_name,country_id,cuisine_area_id,operating_status,visibility,catalog)
    select a->>'id',p_city,a->>'brand_id',a->>'branch_name',a->>'country_id',a->>'cuisine_area_id',
      a->>'operating_status',case when a->>'release_status'='memorial' then 'memorial' else 'published' end,a
    from jsonb_array_elements(p->'restaurants') a
    on conflict (id) do update set brand_id=excluded.brand_id,branch_name=excluded.branch_name,
      country_id=excluded.country_id,cuisine_area_id=excluded.cuisine_area_id,
      operating_status=excluded.operating_status,visibility=excluded.visibility,catalog=excluded.catalog
    where fp_restaurants.city_id=excluded.city_id;
end $$;

create function fp_internal.catalog_publish(p_id uuid) returns text
language plpgsql set search_path = pg_catalog as $$
declare b fp_internal.catalog_batches%rowtype; live_version text;
begin
  select * into strict b from fp_internal.catalog_batches where id=p_id for update;
  if b.state='published' then return b.version; end if;
  if b.state <> 'imported' or b.approved_at is null or
    b.digest <> encode(sha256(convert_to(jsonb_build_object('candidate',b.candidate,'review',b.review_material)::text,'UTF8')),'hex') then raise exception 'Batch is not eligible to publish'; end if;
  select version into strict live_version from public.fp_catalog_heads where city_id=b.city_id for update;
  if live_version <> b.base_version then raise exception 'This batch has a stale base. Rebase and obtain a new approval.'; end if;
  if (select count(*) from fp_internal.catalog_import_rows where batch_id=b.id) <> jsonb_array_length(b.candidate->'restaurants') then
    raise exception 'Incomplete staged import';
  end if;
  perform fp_internal.catalog_validate(b.city_id,b.version,b.candidate);
  perform fp_internal.catalog_apply_snapshot(b.city_id,b.candidate);
  insert into public.fp_catalog_releases (city_id,version,package,sha256) values (b.city_id,b.version,b.candidate,encode(sha256(convert_to(b.candidate::text,'UTF8')),'hex'));
  update public.fp_catalog_heads set version=b.version,updated_at=now() where city_id=b.city_id;
  update fp_internal.catalog_batches set state='published',published_at=now() where id=p_id;
  insert into fp_internal.catalog_release_events (city_id,old_version,new_version,action,actor,reason)
    values (b.city_id,live_version,b.version,'publish',session_user,'Approved batch '||p_id);
  return b.version;
end $$;

create function fp_internal.catalog_rollback(p_city text,p_expected text,p_target text,p_reason text) returns void
language plpgsql set search_path = pg_catalog as $$
begin
  if nullif(trim(p_reason),'') is null or p_expected=p_target then raise exception 'Select a prior release and record a reason'; end if;
  update public.fp_catalog_heads set version=p_target,updated_at=now()
    where city_id=p_city and version=p_expected;
  if not found then raise exception 'The active release changed. Refresh and review the rollback.'; end if;
  perform fp_internal.catalog_apply_snapshot(p_city,(select package from public.fp_catalog_releases where city_id=p_city and version=p_target));
  insert into fp_internal.catalog_release_events (city_id,old_version,new_version,action,actor,reason)
    values (p_city,p_expected,p_target,'rollback',session_user,p_reason);
end $$;

revoke execute on all functions in schema fp_internal from public, anon, authenticated, service_role;

commit;
