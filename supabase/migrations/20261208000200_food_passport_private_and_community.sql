begin;

-- Supabase Auth manages identities and passwords. App records retain their
-- existing text IDs and scope all cross-record foreign keys to their owner.
create table public.fp_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text check (length(display_name) <= 80),
  created_at timestamptz not null default now()
);
create table public.fp_preferences (
  user_id uuid primary key references public.fp_profiles on delete cascade,
  locale text not null default 'zh-CN' check (locale in ('zh-CN','ja-JP','en-US')),
  city_id text references public.fp_cities,
  halal boolean not null default false,
  vegetarian boolean not null default false,
  reminders boolean not null default false
);
create table public.fp_passports (
  user_id uuid primary key references public.fp_profiles on delete cascade,
  id text not null,
  claimed_at timestamptz not null,
  starter_continent_id text references public.fp_continents,
  active_volume_id text
);
create table public.fp_visits (
  user_id uuid references public.fp_profiles on delete cascade,
  id text not null,
  restaurant_id text not null references public.fp_restaurants,
  visited_on date not null,
  note text not null default '' check (length(note) <= 2000),
  created_at timestamptz not null,
  primary key (user_id, id)
);
create index fp_visits_user_date on public.fp_visits (user_id, visited_on desc, id);
create index fp_visits_restaurant on public.fp_visits (restaurant_id);
create table public.fp_volumes (
  user_id uuid references public.fp_passports on delete cascade,
  id text not null,
  continent_id text references public.fp_continents,
  theme_id text not null,
  volume_number integer not null check (volume_number > 0),
  page_count integer not null check (page_count between 1 and 64),
  active_page integer not null check (active_page >= 0 and active_page < page_count),
  created_at timestamptz not null,
  unlocked_at timestamptz,
  unlock_reason text,
  source_visit_id text,
  primary key (user_id, id),
  unique (user_id, continent_id),
  foreign key (user_id, source_visit_id) references public.fp_visits on delete set null (source_visit_id),
  check ((continent_id is null and theme_id = 'archive') or (continent_id is not null and theme_id = continent_id))
);
alter table public.fp_passports add constraint fp_active_volume
  foreign key (user_id, active_volume_id) references public.fp_volumes on delete set null (active_volume_id)
  deferrable initially deferred;
create table public.fp_pages (
  user_id uuid,
  volume_id text,
  id text,
  page_index integer not null check (page_index between 0 and 63),
  primary key (user_id, volume_id, id),
  unique (user_id, volume_id, page_index),
  foreign key (user_id, volume_id) references public.fp_volumes on delete cascade
);
create table public.fp_awards (
  user_id uuid references public.fp_passports on delete cascade,
  id text not null,
  award_type text not null,
  subject_id text not null,
  continent_id text references public.fp_continents,
  title text not null,
  awarded_at timestamptz not null,
  source_visit_id text,
  primary key (user_id, id),
  unique (user_id, award_type, subject_id),
  foreign key (user_id, source_visit_id) references public.fp_visits on delete set null (source_visit_id)
);
create table public.fp_placements (
  user_id uuid,
  id text,
  award_id text not null,
  volume_id text not null,
  page_id text not null,
  x double precision not null check (x between 0 and 1),
  y double precision not null check (y between 0 and 1),
  placed_at timestamptz not null,
  primary key (user_id, id),
  unique (user_id, award_id),
  foreign key (user_id, award_id) references public.fp_awards on delete cascade,
  foreign key (user_id, volume_id, page_id) references public.fp_pages on delete cascade
);
create index fp_placements_page on public.fp_placements (user_id, volume_id, page_id);
create table public.fp_favorites (
  user_id uuid references public.fp_profiles on delete cascade,
  restaurant_id text references public.fp_restaurants,
  added_at timestamptz,
  primary key (user_id, restaurant_id)
);
create index fp_favorites_restaurant on public.fp_favorites (restaurant_id);

-- Reserved for a later transactional synchronization API.
create table fp_internal.sync_operations (
  user_id uuid references public.fp_profiles on delete cascade,
  operation_id text,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz not null default now(),
  primary key (user_id, operation_id)
);

create table fp_internal.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.fp_profiles on delete cascade,
  restaurant_id text references public.fp_restaurants,
  body text not null check (length(body) between 1 and 4000),
  moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','hidden')),
  created_at timestamptz not null default now()
);
create table fp_internal.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references fp_internal.posts on delete cascade,
  user_id uuid not null references public.fp_profiles on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','hidden')),
  created_at timestamptz not null default now()
);
create table fp_internal.likes (
  post_id uuid references fp_internal.posts on delete cascade,
  user_id uuid references public.fp_profiles on delete cascade,
  primary key (post_id, user_id)
);
create table fp_internal.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.fp_profiles on delete cascade,
  post_id uuid references fp_internal.posts on delete cascade,
  comment_id uuid references fp_internal.comments on delete cascade,
  reason text not null check (length(reason) between 1 and 2000),
  created_at timestamptz not null default now(),
  check (num_nonnulls(post_id, comment_id) = 1)
);
create index fp_posts_author on fp_internal.posts (user_id);
create index fp_comments_post on fp_internal.comments (post_id, created_at);
create index fp_comments_author on fp_internal.comments (user_id);
create index fp_likes_author on fp_internal.likes (user_id);
create index fp_reports_author on fp_internal.reports (user_id);
create unique index fp_reports_one_per_post on fp_internal.reports (user_id, post_id) where post_id is not null;
create unique index fp_reports_one_per_comment on fp_internal.reports (user_id, comment_id) where comment_id is not null;

do $$
declare table_name text;
begin
  foreach table_name in array array['fp_profiles','fp_preferences','fp_passports','fp_visits',
    'fp_volumes','fp_pages','fp_awards','fp_placements','fp_favorites']
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on public.%I from public, anon, authenticated', table_name);
    execute format('grant select on public.%I to authenticated', table_name);
    execute format('create policy owner_read on public.%I for select to authenticated using ((select auth.uid()) = user_id)', table_name);
  end loop;
  foreach table_name in array array['sync_operations','posts','comments','likes','reports']
  loop
    execute format('alter table fp_internal.%I enable row level security', table_name);
    execute format('revoke all on fp_internal.%I from public, anon, authenticated', table_name);
  end loop;
end $$;

commit;
