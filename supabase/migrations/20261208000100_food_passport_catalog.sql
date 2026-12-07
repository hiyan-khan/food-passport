begin;

create schema fp_internal;
revoke all on schema fp_internal from public, anon, authenticated;

create table public.fp_cities (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  names jsonb not null check (jsonb_typeof(names) = 'object' and names ?& array['zh-CN','ja-JP','en-US']),
  status text not null check (status in ('open','unavailable')),
  data_version text,
  check ((status = 'open') = (data_version is not null))
);
create table public.fp_continents (id text primary key);
create table public.fp_regions (
  id text primary key,
  continent_id text not null references public.fp_continents,
  source jsonb not null check (source->>'id' is not distinct from id)
);
create table public.fp_countries (
  id text primary key,
  region_id text references public.fp_regions,
  source jsonb not null check (source->>'id' is not distinct from id)
);
create table public.fp_cuisine_regions (
  id text primary key,
  country_id text not null references public.fp_countries,
  source jsonb not null check (source->>'id' is not distinct from id)
);
create table public.fp_dishes (
  id text primary key,
  source jsonb not null check (source->>'id' is not distinct from id)
);
create table public.fp_brands (id text primary key, name text not null);
create table public.fp_restaurants (
  id text primary key,
  city_id text not null references public.fp_cities,
  brand_id text references public.fp_brands,
  branch_name text,
  country_id text references public.fp_countries,
  cuisine_area_id text references public.fp_regions,
  operating_status text not null check (operating_status in ('confirmed_open','relocated','unknown','permanently_closed')),
  visibility text not null check (visibility in ('published','memorial','held')),
  replaced_by text references public.fp_restaurants deferrable initially deferred,
  catalog jsonb,
  check (replaced_by is distinct from id),
  check ((visibility = 'held') = (catalog is null)),
  check (catalog is null or catalog->>'id' is not distinct from id),
  check (visibility <> 'published' or operating_status = 'confirmed_open'),
  check (visibility <> 'memorial' or operating_status = 'permanently_closed'),
  check (country_id is not null or cuisine_area_id is not null)
);
create index fp_restaurants_city_visibility on public.fp_restaurants (city_id, visibility, id);
create index fp_restaurants_brand on public.fp_restaurants (brand_id);
create index fp_restaurants_country on public.fp_restaurants (country_id);
create index fp_restaurants_cuisine_area on public.fp_restaurants (cuisine_area_id);
create table public.fp_restaurant_countries (
  restaurant_id text references public.fp_restaurants on delete cascade,
  country_id text references public.fp_countries,
  primary key (restaurant_id, country_id)
);
create table public.fp_restaurant_cuisines (
  restaurant_id text references public.fp_restaurants on delete cascade,
  cuisine_region_id text references public.fp_cuisine_regions,
  primary key (restaurant_id, cuisine_region_id)
);
create table fp_internal.restaurant_reviews (
  restaurant_id text primary key references public.fp_restaurants on delete cascade,
  operating_history jsonb not null check (jsonb_typeof(operating_history) = 'array'),
  sources jsonb not null check (jsonb_typeof(sources) = 'array'),
  source_record jsonb not null check (source_record->>'id' is not distinct from restaurant_id)
);
create table fp_internal.catalog_imports (
  city_id text references public.fp_cities,
  data_version text not null,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  public_sha256 text not null check (public_sha256 ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  primary key (city_id, data_version)
);

do $$
declare table_name text;
begin
  foreach table_name in array array['fp_cities','fp_continents','fp_regions','fp_countries',
    'fp_cuisine_regions','fp_dishes','fp_brands','fp_restaurants','fp_restaurant_countries','fp_restaurant_cuisines']
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to anon, authenticated', table_name);
  end loop;
  foreach table_name in array array['fp_cities','fp_continents','fp_regions','fp_countries','fp_cuisine_regions','fp_dishes']
  loop
    execute format('create policy catalog_read on public.%I for select to anon, authenticated using (true)', table_name);
  end loop;
end $$;

alter table fp_internal.restaurant_reviews enable row level security;
alter table fp_internal.catalog_imports enable row level security;

create policy restaurants_read on public.fp_restaurants for select to anon, authenticated
  using (visibility in ('published','memorial') and exists (
    select 1 from public.fp_cities where id = city_id and status = 'open'
  ));
create policy brands_read on public.fp_brands for select to anon, authenticated
  using (exists (select 1 from public.fp_restaurants where brand_id = fp_brands.id));
create policy restaurant_countries_read on public.fp_restaurant_countries for select to anon, authenticated
  using (exists (select 1 from public.fp_restaurants where id = restaurant_id));
create policy restaurant_cuisines_read on public.fp_restaurant_cuisines for select to anon, authenticated
  using (exists (select 1 from public.fp_restaurants where id = restaurant_id));

commit;
