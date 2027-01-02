-- Phase 3 postcard service: durable jobs, private favorites, user limits,
-- runtime AI config, audit log and a private Storage bucket.
-- NOT APPLIED automatically. Requires owner approval before remote execution.
-- Raw uploaded reference photos are never stored in these tables or buckets.
begin;

create schema if not exists fp_postcards;
grant usage on schema fp_postcards to service_role;

create table if not exists fp_postcards.jobs (
  job_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  checkin_id text not null,
  style_id text not null,
  mode text not null check (mode in ('TEXT_ONLY', 'IMAGE_ONLY', 'IMAGE_AND_TEXT')),
  status text not null default 'PENDING' check (status in ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED')),
  provider text,
  model text,
  resolution text,
  provider_model text,
  cost_estimate_jpy numeric(12,2) not null default 0,
  cost_estimate_usd numeric(12,6) not null default 0,
  request_json jsonb not null default '{}'::jsonb,
  result_json jsonb not null default '{}'::jsonb,
  usage_json jsonb,
  error_code text,
  degraded boolean not null default false,
  fallback_reason text,
  svg_object_key text,
  raw_object_key text,
  attempts integer not null default 0,
  client_request_id text,
  consent_version text,
  duration_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  deleted_at timestamptz
);
create index if not exists fp_postcards_jobs_user_created_idx on fp_postcards.jobs (user_id, created_at desc);
create index if not exists fp_postcards_jobs_user_checkin_idx on fp_postcards.jobs (user_id, checkin_id, created_at desc);
create unique index if not exists fp_postcards_jobs_client_request_idx on fp_postcards.jobs (user_id, client_request_id) where client_request_id is not null;

create table if not exists fp_postcards.favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  visit_id text not null,
  job_id text not null references fp_postcards.jobs(job_id) on delete cascade,
  restaurant_id text,
  style_id text not null,
  mode text not null,
  generation integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, visit_id)
);
create index if not exists fp_postcards_favorites_job_idx on fp_postcards.favorites (job_id);

create table if not exists fp_postcards.user_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  daily_limit integer check (daily_limit is null or (daily_limit >= 1 and daily_limit <= 1000)),
  max_concurrent integer check (max_concurrent is null or (max_concurrent >= 1 and max_concurrent <= 10)),
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists fp_postcards.service_config (
  id integer primary key check (id = 1),
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);
insert into fp_postcards.service_config (id, config) values (1, '{}'::jsonb) on conflict (id) do nothing;

create table if not exists fp_postcards.audit (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  target text,
  detail jsonb not null default '{}'::jsonb
);

revoke all on all tables in schema fp_postcards from public, anon, authenticated;
revoke all on all sequences in schema fp_postcards from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema fp_postcards to service_role;
grant usage, select on all sequences in schema fp_postcards to service_role;

-- Private Storage bucket for rendered postcards. Only the Worker service-role
-- key can read/write it; no anon/authenticated object policy is created.
insert into storage.buckets (id, name, public)
values ('culipassia-postcards-private', 'culipassia-postcards-private', false)
on conflict (id) do update set public = false;

-- Atomic quota + concurrency + global budget reservation.
create or replace function public.fp_postcard_reserve_job(
  p_user_id uuid,
  p_job jsonb,
  p_daily_limit integer,
  p_max_concurrent integer,
  p_total_budget_jpy numeric,
  p_reserve_cost boolean
) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $fn$
declare
  v_existing fp_postcards.jobs%rowtype;
  v_job fp_postcards.jobs%rowtype;
  v_limit integer;
  v_concurrency integer;
  v_used integer;
  v_active integer;
  v_spent numeric;
  v_cost numeric;
  v_today date := (now() at time zone 'UTC')::date;
  v_job_id text;
begin
  if p_user_id is null or p_job is null or coalesce(p_job->>'job_id', '') = '' then
    return jsonb_build_object('ok', false, 'error', 'invalid_job');
  end if;
  v_job_id := p_job->>'job_id';
  perform pg_advisory_xact_lock(hashtextextended('fp_postcard_user:' || p_user_id::text, 0));

  if coalesce(p_job->>'client_request_id', '') <> '' then
    select * into v_existing from fp_postcards.jobs
      where user_id = p_user_id and client_request_id = p_job->>'client_request_id' limit 1;
    if found then
      select count(*) into v_used from fp_postcards.jobs
        where user_id = p_user_id and (created_at at time zone 'UTC')::date = v_today;
      select coalesce(sum(cost_estimate_jpy), 0) into v_spent from fp_postcards.jobs;
      return jsonb_build_object('ok', true, 'existing', true, 'job', to_jsonb(v_existing),
        'quota_used', v_used, 'quota_remaining', greatest(0, coalesce(p_daily_limit, 5) - v_used),
        'budget_spent', v_spent, 'budget_remaining', greatest(0, coalesce(p_total_budget_jpy, 0) - v_spent));
    end if;
  end if;

  -- Stale jobs from an interrupted isolate are failed conservatively (the
  -- provider call is never automatically repeated or charged twice).
  update fp_postcards.jobs
    set status = 'FAILED', error_code = 'provider_timeout',
        result_json = jsonb_build_object('job_id', job_id, 'status', 'FAILED', 'error', 'provider_timeout'),
        completed_at = now(), updated_at = now()
    where user_id = p_user_id and status in ('PENDING', 'PROCESSING')
      and updated_at < now() - interval '5 minutes';

  select ul.daily_limit, ul.max_concurrent into v_limit, v_concurrency
    from fp_postcards.user_limits ul where ul.user_id = p_user_id;
  v_limit := coalesce(v_limit, p_daily_limit, 5);
  v_concurrency := coalesce(v_concurrency, p_max_concurrent, 1);

  select count(*) into v_used from fp_postcards.jobs
    where user_id = p_user_id and (created_at at time zone 'UTC')::date = v_today;
  if v_used >= v_limit then
    return jsonb_build_object('ok', false, 'error', 'daily_limit_reached', 'quota_used', v_used, 'quota_remaining', 0);
  end if;

  select count(*) into v_active from fp_postcards.jobs
    where user_id = p_user_id and deleted_at is null and status in ('PENDING', 'PROCESSING');
  if v_active >= v_concurrency then
    return jsonb_build_object('ok', false, 'error', 'concurrency_limit_reached');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('fp_postcard_global_budget', 0));
  select coalesce(sum(cost_estimate_jpy), 0) into v_spent from fp_postcards.jobs;
  v_cost := case when p_reserve_cost then coalesce((p_job->>'cost_estimate_jpy')::numeric, 0) else 0 end;
  if p_reserve_cost and (coalesce(p_total_budget_jpy, 0) <= 0 or v_cost > coalesce(p_total_budget_jpy, 0) - v_spent + 0.000001) then
    return jsonb_build_object('ok', false, 'error', 'budget_exhausted', 'budget_spent', v_spent,
      'budget_remaining', greatest(0, coalesce(p_total_budget_jpy, 0) - v_spent));
  end if;

  insert into fp_postcards.jobs (
    job_id, user_id, checkin_id, style_id, mode, status, provider, model, resolution,
    cost_estimate_jpy, cost_estimate_usd, request_json, result_json, client_request_id, consent_version,
    created_at, updated_at
  ) values (
    v_job_id, p_user_id, p_job->>'checkin_id', p_job->>'style_id', p_job->>'mode', 'PENDING',
    p_job->>'provider', p_job->>'model', p_job->>'resolution',
    v_cost, coalesce((p_job->>'cost_estimate_usd')::numeric, 0),
    coalesce(p_job->'request_json', '{}'::jsonb), '{}'::jsonb,
    nullif(p_job->>'client_request_id', ''), nullif(p_job->>'consent_version', ''),
    now(), now()
  ) returning * into v_job;

  v_spent := v_spent + case when p_reserve_cost then v_cost else 0 end;
  return jsonb_build_object('ok', true, 'existing', false, 'job', to_jsonb(v_job),
    'quota_used', v_used + 1, 'quota_remaining', greatest(0, v_limit - v_used - 1),
    'budget_spent', v_spent, 'budget_remaining', greatest(0, coalesce(p_total_budget_jpy, 0) - v_spent));
end $fn$;

create or replace function public.fp_postcard_update_job(p_user_id uuid, p_job_id text, p_patch jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_job fp_postcards.jobs%rowtype;
begin
  update fp_postcards.jobs j set
    status = coalesce(p_patch->>'status', j.status),
    provider_model = case when p_patch ? 'provider_model' then p_patch->>'provider_model' else j.provider_model end,
    result_json = case when p_patch ? 'result_json' then coalesce(p_patch->'result_json', '{}'::jsonb) else j.result_json end,
    usage_json = case when p_patch ? 'usage_json' then p_patch->'usage_json' else j.usage_json end,
    error_code = case when p_patch ? 'error_code' then p_patch->>'error_code' else j.error_code end,
    degraded = case when p_patch ? 'degraded' then coalesce((p_patch->>'degraded')::boolean, false) else j.degraded end,
    fallback_reason = case when p_patch ? 'fallback_reason' then p_patch->>'fallback_reason' else j.fallback_reason end,
    svg_object_key = case when p_patch ? 'svg_object_key' then p_patch->>'svg_object_key' else j.svg_object_key end,
    raw_object_key = case when p_patch ? 'raw_object_key' then p_patch->>'raw_object_key' else j.raw_object_key end,
    duration_ms = case when p_patch ? 'duration_ms' then nullif(p_patch->>'duration_ms', '')::integer else j.duration_ms end,
    started_at = case when p_patch ? 'started_at' then nullif(p_patch->>'started_at', '')::timestamptz else j.started_at end,
    completed_at = case when p_patch ? 'completed_at' then nullif(p_patch->>'completed_at', '')::timestamptz else j.completed_at end,
    attempts = case when p_patch ? 'attempts' then coalesce((p_patch->>'attempts')::integer, j.attempts) else j.attempts end,
    updated_at = now()
    where j.job_id = p_job_id and j.user_id = p_user_id and j.deleted_at is null
    returning * into v_job;
  return case when found then to_jsonb(v_job) else null end;
end $fn$;

create or replace function public.fp_postcard_get_job(p_user_id uuid, p_job_id text)
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select to_jsonb(j) from fp_postcards.jobs j
    where j.job_id = p_job_id and j.user_id = p_user_id and j.deleted_at is null;
$fn$;

create or replace function public.fp_postcard_list_jobs(p_user_id uuid, p_checkin_id text, p_limit integer)
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select coalesce(jsonb_agg(to_jsonb(j) order by j.created_at desc), '[]'::jsonb)
  from (
    select * from fp_postcards.jobs j
    where j.user_id = p_user_id and j.deleted_at is null
      and (p_checkin_id is null or j.checkin_id = p_checkin_id)
    order by j.created_at desc limit greatest(1, least(200, coalesce(p_limit, 50)))
  ) j;
$fn$;

create or replace function public.fp_postcard_delete_job(p_user_id uuid, p_job_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_job fp_postcards.jobs%rowtype; v_keys jsonb; v_fav integer;
begin
  select * into v_job from fp_postcards.jobs
    where job_id = p_job_id and user_id = p_user_id and deleted_at is null for update;
  if not found then return jsonb_build_object('deleted', false); end if;
  v_keys := to_jsonb(array_remove(array[v_job.svg_object_key, v_job.raw_object_key], null));
  delete from fp_postcards.favorites where user_id = p_user_id and job_id = p_job_id;
  get diagnostics v_fav = row_count;
  update fp_postcards.jobs set
    deleted_at = now(), updated_at = now(),
    request_json = jsonb_build_object('checkin_id', checkin_id, 'style_id', style_id, 'mode', mode),
    result_json = '{}'::jsonb, usage_json = null, svg_object_key = null, raw_object_key = null,
    client_request_id = null, error_code = error_code
    where job_id = p_job_id and user_id = p_user_id;
  return jsonb_build_object('deleted', true, 'job', jsonb_build_object(
    'job_id', v_job.job_id, 'user_id', v_job.user_id, 'checkin_id', v_job.checkin_id,
    'style_id', v_job.style_id, 'mode', v_job.mode, 'status', v_job.status,
    'created_at', v_job.created_at, 'updated_at', now(), 'deleted_at', now()
  ), 'object_keys', v_keys, 'favorite_deleted', v_fav > 0);
end $fn$;

create or replace function public.fp_postcard_set_favorite(
  p_user_id uuid, p_visit_id text, p_job_id text, p_restaurant_id text,
  p_style_id text, p_mode text, p_generation integer, p_metadata jsonb, p_favorite boolean
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_fav fp_postcards.favorites%rowtype; v_job fp_postcards.jobs%rowtype;
begin
  if not coalesce(p_favorite, false) then
    delete from fp_postcards.favorites where user_id = p_user_id and visit_id = p_visit_id
      returning * into v_fav;
    return jsonb_build_object('favorite', case when found then to_jsonb(v_fav) else null end, 'removed', found);
  end if;
  select * into v_job from fp_postcards.jobs
    where job_id = p_job_id and user_id = p_user_id and deleted_at is null and status = 'SUCCEEDED';
  if not found then return jsonb_build_object('error', 'job_not_found'); end if;
  insert into fp_postcards.favorites (
    user_id, visit_id, job_id, restaurant_id, style_id, mode, generation, metadata, created_at, updated_at
  ) values (
    p_user_id, p_visit_id, p_job_id, p_restaurant_id,
    coalesce(p_style_id, v_job.style_id), coalesce(p_mode, v_job.mode),
    coalesce(p_generation, 0), coalesce(p_metadata, '{}'::jsonb), now(), now()
  )
  on conflict (user_id, visit_id) do update set
    job_id = excluded.job_id, restaurant_id = excluded.restaurant_id,
    style_id = excluded.style_id, mode = excluded.mode, generation = excluded.generation,
    metadata = excluded.metadata, updated_at = now()
  returning * into v_fav;
  return jsonb_build_object('favorite', to_jsonb(v_fav));
end $fn$;

create or replace function public.fp_postcard_list_favorites(p_user_id uuid)
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select coalesce(jsonb_agg(to_jsonb(f) order by f.updated_at desc), '[]'::jsonb)
  from fp_postcards.favorites f
  join fp_postcards.jobs j on j.job_id = f.job_id and j.deleted_at is null
  where f.user_id = p_user_id;
$fn$;

create or replace function public.fp_postcard_user_usage(p_user_id uuid)
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select jsonb_build_object(
    'used_today', (select count(*) from fp_postcards.jobs
      where user_id = p_user_id and (created_at at time zone 'UTC')::date = (now() at time zone 'UTC')::date),
    'active_jobs', (select count(*) from fp_postcards.jobs
      where user_id = p_user_id and deleted_at is null and status in ('PENDING', 'PROCESSING')),
    'budget_spent_jpy', (select coalesce(sum(cost_estimate_jpy), 0) from fp_postcards.jobs)
  );
$fn$;

create or replace function public.fp_postcard_admin_get_config()
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select jsonb_build_object('config', config, 'updated_at', updated_at, 'updated_by', updated_by)
    from fp_postcards.service_config where id = 1;
$fn$;

create or replace function public.fp_postcard_admin_set_config(p_config jsonb, p_actor text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_row fp_postcards.service_config%rowtype;
begin
  if p_config is null or jsonb_typeof(p_config) <> 'object' or octet_length(p_config::text) > 4096 then
    raise exception 'invalid_config' using errcode = '22023';
  end if;
  insert into fp_postcards.service_config (id, config, updated_at, updated_by)
    values (1, p_config, now(), left(coalesce(p_actor, 'administrator'), 120))
    on conflict (id) do update set config = excluded.config, updated_at = now(), updated_by = excluded.updated_by
    returning * into v_row;
  insert into fp_postcards.audit (actor, action, target, detail)
    values (left(coalesce(p_actor, 'administrator'), 120), 'postcards.config.update', 'service_config', p_config);
  return jsonb_build_object('config', v_row.config, 'updated_at', v_row.updated_at, 'updated_by', v_row.updated_by);
end $fn$;

create or replace function public.fp_postcard_admin_set_user_limit(
  p_user_id uuid, p_daily_limit integer, p_max_concurrent integer, p_actor text
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_row fp_postcards.user_limits%rowtype; v_actor text := left(coalesce(p_actor, 'administrator'), 120);
begin
  if p_daily_limit is not null and (p_daily_limit < 1 or p_daily_limit > 1000) then
    raise exception 'invalid_daily_limit' using errcode = '22023';
  end if;
  if p_max_concurrent is not null and (p_max_concurrent < 1 or p_max_concurrent > 10) then
    raise exception 'invalid_max_concurrent' using errcode = '22023';
  end if;
  if p_daily_limit is null and p_max_concurrent is null then
    delete from fp_postcards.user_limits where user_id = p_user_id;
    insert into fp_postcards.audit (actor, action, target, detail)
      values (v_actor, 'postcards.limit.clear', p_user_id::text, '{}'::jsonb);
    return jsonb_build_object('limit', jsonb_build_object('user_id', p_user_id, 'daily_limit', null, 'max_concurrent', null));
  end if;
  insert into fp_postcards.user_limits (user_id, daily_limit, max_concurrent, updated_at, updated_by)
    values (p_user_id, p_daily_limit, p_max_concurrent, now(), v_actor)
    on conflict (user_id) do update set
      daily_limit = excluded.daily_limit, max_concurrent = excluded.max_concurrent,
      updated_at = now(), updated_by = excluded.updated_by
    returning * into v_row;
  insert into fp_postcards.audit (actor, action, target, detail)
    values (v_actor, 'postcards.limit.set', p_user_id::text,
      jsonb_build_object('daily_limit', p_daily_limit, 'max_concurrent', p_max_concurrent));
  return jsonb_build_object('limit', to_jsonb(v_row));
end $fn$;

create or replace function public.fp_postcard_admin_stats(
  p_range text, p_default_daily_limit integer, p_default_max_concurrent integer
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare
  v_now timestamptz := now();
  v_start timestamptz;
  v_scope jsonb;
begin
  v_start := case p_range
    when 'today' then (date_trunc('day', v_now at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo')
    when 'yesterday' then ((date_trunc('day', v_now at time zone 'Asia/Tokyo') - interval '1 day') at time zone 'Asia/Tokyo')
    when 'week' then v_now - interval '7 days'
    when 'month' then v_now - interval '30 days'
    else timestamptz '1970-01-01 00:00:00+00'
  end;
  v_scope := jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'jobs', count(*),
        'succeeded', count(*) filter (where status = 'SUCCEEDED'),
        'failed', count(*) filter (where status in ('FAILED', 'CANCELLED')),
        'active', count(*) filter (where status in ('PENDING', 'PROCESSING')),
        'success_rate', case when count(*) filter (where status in ('SUCCEEDED', 'FAILED', 'CANCELLED')) = 0 then 0
          else round((count(*) filter (where status = 'SUCCEEDED'))::numeric / (count(*) filter (where status in ('SUCCEEDED', 'FAILED', 'CANCELLED'))), 4) end,
        'avg_duration_ms', coalesce(round(avg(duration_ms) filter (where status = 'SUCCEEDED' and duration_ms is not null))::bigint, 0),
        'ai_jobs', count(*) filter (where mode <> 'TEXT_ONLY'),
        'ai_succeeded', count(*) filter (where mode <> 'TEXT_ONLY' and status = 'SUCCEEDED'),
        'ai_failed', count(*) filter (where mode <> 'TEXT_ONLY' and status in ('FAILED', 'CANCELLED')),
        'ai_active', count(*) filter (where mode <> 'TEXT_ONLY' and status in ('PENDING', 'PROCESSING')),
        'ai_success_rate', case when count(*) filter (where mode <> 'TEXT_ONLY' and status in ('SUCCEEDED', 'FAILED', 'CANCELLED')) = 0 then 0
          else round((count(*) filter (where mode <> 'TEXT_ONLY' and status = 'SUCCEEDED'))::numeric / (count(*) filter (where mode <> 'TEXT_ONLY' and status in ('SUCCEEDED', 'FAILED', 'CANCELLED'))), 4) end,
        'ai_avg_duration_ms', coalesce(round(avg(duration_ms) filter (where mode <> 'TEXT_ONLY' and status = 'SUCCEEDED' and duration_ms is not null))::bigint, 0),
        'text_only_jobs', count(*) filter (where mode = 'TEXT_ONLY'),
        'total_estimated_cost_jpy', round(coalesce(sum(cost_estimate_jpy), 0), 2),
        'today_estimated_cost_jpy', round(coalesce(sum(cost_estimate_jpy) filter (where created_at >= (date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC')), 0), 2)
      ) from fp_postcards.jobs where created_at >= v_start
    ),
    'failures', coalesce((
      select jsonb_agg(t order by t.count desc) from (
        select error_code, count(*)::int count from fp_postcards.jobs
        where created_at >= v_start and error_code is not null group by error_code
      ) t
    ), '[]'::jsonb),
    'daily', coalesce((
      select jsonb_agg(t order by t.day) from (
        select to_char(created_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD') as day,
          count(*)::int as jobs,
          count(*) filter (where status = 'SUCCEEDED')::int as succeeded,
          count(*) filter (where status in ('FAILED', 'CANCELLED'))::int as failed,
          round(coalesce(sum(cost_estimate_jpy), 0), 2) as estimated_cost_jpy
        from fp_postcards.jobs where created_at >= v_start
        group by 1
      ) t
    ), '[]'::jsonb),
    'providers', coalesce((
      select jsonb_agg(t order by t.jobs desc) from (
        select provider, model, resolution, count(*)::int as jobs,
          count(*) filter (where status = 'SUCCEEDED')::int as succeeded,
          count(*) filter (where status in ('FAILED', 'CANCELLED'))::int as failed,
          coalesce(round(avg(duration_ms) filter (where status = 'SUCCEEDED' and duration_ms is not null))::bigint, 0) as avg_duration_ms,
          round(coalesce(sum(cost_estimate_jpy), 0), 2) as estimated_cost_jpy
        from fp_postcards.jobs where created_at >= v_start and mode <> 'TEXT_ONLY'
        group by provider, model, resolution
      ) t
    ), '[]'::jsonb),
    'users', coalesce((
      select jsonb_agg(t order by t.jobs desc) from (
        select j.user_id, p.uid, p.nickname, count(*)::int as jobs,
          count(*) filter (where j.status = 'SUCCEEDED')::int as succeeded,
          count(*) filter (where j.status in ('FAILED', 'CANCELLED'))::int as failed,
          (select count(*)::int from fp_postcards.jobs j2 where j2.user_id = j.user_id
            and (j2.created_at at time zone 'UTC')::date = (v_now at time zone 'UTC')::date) as used_today,
          (select count(*)::int from fp_postcards.jobs j2 where j2.user_id = j.user_id
            and (j2.created_at at time zone 'UTC')::date = (v_now at time zone 'UTC')::date) as today_used,
          round(coalesce(sum(j.cost_estimate_jpy), 0), 2) as estimated_cost_jpy,
          ul.daily_limit as daily_limit_override, ul.max_concurrent as max_concurrent_override,
          coalesce(ul.daily_limit, p_default_daily_limit, 5) as daily_limit,
          coalesce(ul.max_concurrent, p_default_max_concurrent, 1) as max_concurrent
        from fp_postcards.jobs j
        left join fp_account.profiles p on p.user_id = j.user_id
        left join fp_postcards.user_limits ul on ul.user_id = j.user_id
        where j.created_at >= v_start
        group by j.user_id, p.uid, p.nickname, ul.daily_limit, ul.max_concurrent
      ) t
    ), '[]'::jsonb),
    'audit', coalesce((
      select jsonb_agg(to_jsonb(a) order by a.at desc) from (
        select at, actor, action, target, detail from fp_postcards.audit order by at desc limit 30
      ) a
    ), '[]'::jsonb)
  );
  return v_scope || jsonb_build_object('generated_at', v_now);
end $fn$;

revoke all on function public.fp_postcard_reserve_job(uuid, jsonb, integer, integer, numeric, boolean) from public, anon, authenticated;
revoke all on function public.fp_postcard_update_job(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.fp_postcard_get_job(uuid, text) from public, anon, authenticated;
revoke all on function public.fp_postcard_list_jobs(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.fp_postcard_delete_job(uuid, text) from public, anon, authenticated;
revoke all on function public.fp_postcard_set_favorite(uuid, text, text, text, text, text, integer, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.fp_postcard_list_favorites(uuid) from public, anon, authenticated;
revoke all on function public.fp_postcard_user_usage(uuid) from public, anon, authenticated;
revoke all on function public.fp_postcard_admin_get_config() from public, anon, authenticated;
revoke all on function public.fp_postcard_admin_set_config(jsonb, text) from public, anon, authenticated;
revoke all on function public.fp_postcard_admin_set_user_limit(uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function public.fp_postcard_admin_stats(text, integer, integer) from public, anon, authenticated;

grant execute on function public.fp_postcard_reserve_job(uuid, jsonb, integer, integer, numeric, boolean) to service_role;
grant execute on function public.fp_postcard_update_job(uuid, text, jsonb) to service_role;
grant execute on function public.fp_postcard_get_job(uuid, text) to service_role;
grant execute on function public.fp_postcard_list_jobs(uuid, text, integer) to service_role;
grant execute on function public.fp_postcard_delete_job(uuid, text) to service_role;
grant execute on function public.fp_postcard_set_favorite(uuid, text, text, text, text, text, integer, jsonb, boolean) to service_role;
grant execute on function public.fp_postcard_list_favorites(uuid) to service_role;
grant execute on function public.fp_postcard_user_usage(uuid) to service_role;
grant execute on function public.fp_postcard_admin_get_config() to service_role;
grant execute on function public.fp_postcard_admin_set_config(jsonb, text) to service_role;
grant execute on function public.fp_postcard_admin_set_user_limit(uuid, integer, integer, text) to service_role;
grant execute on function public.fp_postcard_admin_stats(text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Isolated test station state (single-password test identity, no production data)
-- Only used when TEST_STATION_MODE=true on the independent test project.
-- ---------------------------------------------------------------------------
create table if not exists fp_postcards.test_state (
  station_id text primary key,
  revision bigint not null default 0 check (revision >= 0),
  snapshot jsonb,
  updated_at timestamptz not null default now()
);
revoke all on fp_postcards.test_state from public, anon, authenticated;
grant select, insert, update, delete on fp_postcards.test_state to service_role;

create table if not exists fp_postcards.test_console_state (
  id text primary key,
  version bigint not null default 0,
  state jsonb not null default '{"invites":[],"drafts":[],"audit":[],"limits":{}}'::jsonb,
  updated_at timestamptz not null default now()
);
revoke all on fp_postcards.test_console_state from public, anon, authenticated;
grant select, insert, update, delete on fp_postcards.test_console_state to service_role;
insert into fp_postcards.test_console_state (id, version, state)
values ('postcards-test-station', 0, '{"invites":[],"drafts":[],"audit":[],"limits":{}}'::jsonb)
on conflict (id) do nothing;

create or replace function public.fp_postcard_test_state_read(p_station_id text)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_row fp_postcards.test_state%rowtype;
begin
  select * into v_row from fp_postcards.test_state where station_id = p_station_id;
  if not found then return jsonb_build_object('revision', 0, 'snapshot', null); end if;
  return jsonb_build_object('revision', v_row.revision, 'snapshot', v_row.snapshot);
end $fn$;

create or replace function public.fp_postcard_test_state_write(p_station_id text, p_expected bigint, p_snapshot jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_rev bigint; v_changed integer;
begin
  if coalesce(p_station_id, '') = '' or p_expected is null or p_expected < 0 or p_snapshot is null or
     jsonb_typeof(p_snapshot) <> 'object' or octet_length(p_snapshot::text) > 262144 then
    return jsonb_build_object('conflict', true, 'error', 'invalid_snapshot');
  end if;
  if p_expected = 0 then
    insert into fp_postcards.test_state (station_id, revision, snapshot, updated_at)
      values (p_station_id, 1, p_snapshot, now()) on conflict (station_id) do nothing;
    get diagnostics v_changed = row_count;
    if v_changed = 1 then return jsonb_build_object('conflict', false, 'revision', 1); end if;
  end if;
  update fp_postcards.test_state set revision = revision + 1, snapshot = p_snapshot, updated_at = now()
    where station_id = p_station_id and revision = p_expected returning revision into v_rev;
  if found then return jsonb_build_object('conflict', false, 'revision', v_rev); end if;
  select revision into v_rev from fp_postcards.test_state where station_id = p_station_id;
  return jsonb_build_object('conflict', true, 'revision', coalesce(v_rev, 0));
end $fn$;

create or replace function public.fp_postcard_test_console_read()
returns jsonb language sql security definer set search_path = pg_catalog as $fn$
  select coalesce(
    (select jsonb_build_object('version', version, 'state', state)
      from fp_postcards.test_console_state where id = 'postcards-test-station'),
    jsonb_build_object('version', 0, 'state', '{"invites":[],"drafts":[],"audit":[],"limits":{}}'::jsonb));
$fn$;

create or replace function public.fp_postcard_test_console_write(p_version bigint, p_state jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog as $fn$
declare v_changed integer;
begin
  if p_state is null or jsonb_typeof(p_state) <> 'object' or octet_length(p_state::text) > 10485760 then
    raise exception 'invalid_state' using errcode = '22023';
  end if;
  update fp_postcards.test_console_state set version = version + 1, state = p_state, updated_at = now()
    where id = 'postcards-test-station' and version = p_version;
  get diagnostics v_changed = row_count;
  return v_changed = 1;
end $fn$;

revoke all on function public.fp_postcard_test_state_read(text) from public, anon, authenticated;
revoke all on function public.fp_postcard_test_state_write(text, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.fp_postcard_test_console_read() from public, anon, authenticated;
revoke all on function public.fp_postcard_test_console_write(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.fp_postcard_test_state_read(text) to service_role;
grant execute on function public.fp_postcard_test_state_write(text, bigint, jsonb) to service_role;
grant execute on function public.fp_postcard_test_console_read() to service_role;
grant execute on function public.fp_postcard_test_console_write(bigint, jsonb) to service_role;
commit;
