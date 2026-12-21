-- RC6.20 invite management. NOT APPLIED to production.
-- Additive only: existing hooks and account RPCs are untouched.
-- Rollback: docs/sql/rollback-invite-management.sql
begin;

-- 1) Metadata on the authoritative invite table (additive).
alter table fp_account.invited_emails
  add column invited_by text not null default 'admin',
  add column source text not null default 'manual'
    check (source in ('manual', 'import', 'api', 'system', 'reconcile')),
  add column note text check (note is null or char_length(note) <= 200);

-- 2) Audit trail. Survives revocation, which is a hard delete of the invite.
create table fp_account.invite_audit (
  id bigserial primary key,
  email text check (email is null or
    (email = lower(btrim(email)) and length(email) between 3 and 255)),
  action text not null check (action in
    ('invite', 'revoke', 'restore', 'resend', 'export', 'preview', 'queue', 'request')),
  actor text not null check (char_length(actor) between 1 and 80),
  result text not null check (char_length(result) between 1 and 40),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table fp_account.invite_audit enable row level security;
revoke all on table fp_account.invite_audit from public, anon, authenticated, service_role;
create index invite_audit_email_at on fp_account.invite_audit (email, created_at desc);
create index invite_audit_action_at on fp_account.invite_audit (action, created_at desc);

-- 3) Durable outbox. A row exists before any Resend call, so a crash after
--    submission can be retried with the same idempotency key.
create table fp_account.invite_outbox (
  id bigserial primary key,
  email text not null check (email = lower(btrim(email)) and length(email) between 3 and 255),
  locale text not null default 'zh-CN' check (locale in ('zh-CN', 'ja-JP', 'en-US')),
  kind text not null default 'invite' check (kind in ('invite', 'resend')),
  dedupe_key text not null unique check (char_length(dedupe_key) between 8 and 200),
  status text not null default 'queued' check (status in
    ('queued', 'sending', 'accepted', 'delivered', 'bounced', 'complained', 'failed', 'unknown', 'cancelled')),
  attempt integer not null default 0 check (attempt between 0 and 10),
  next_attempt_at timestamptz not null default now(),
  provider_message_id text,
  error_code text check (error_code is null or char_length(error_code) <= 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table fp_account.invite_outbox enable row level security;
revoke all on table fp_account.invite_outbox from public, anon, authenticated, service_role;
create index invite_outbox_email_at on fp_account.invite_outbox (email, created_at desc);
create index invite_outbox_pending on fp_account.invite_outbox (status, next_attempt_at);

-- 4) Idempotent admin requests (network retries must not repeat sends).
create table fp_account.invite_requests (
  key text primary key check (char_length(key) between 8 and 128),
  actor text not null check (char_length(actor) between 1 and 80),
  state text not null default 'processing' check (state in ('processing', 'done')),
  response jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table fp_account.invite_requests enable row level security;
revoke all on table fp_account.invite_requests from public, anon, authenticated, service_role;

-- 5) Invite lookup used by the Pages worker before any OTP is generated.
create function public.fp_account_invite_check(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from fp_account.invited_emails i
    where i.email = lower(btrim(coalesce(p_email, '')))
  );
$$;

-- 6) Budget helper that can reserve more than one unit (batch limits).
create function public.fp_account_take_budget(
  p_key text, p_minutes integer, p_limit integer, p_amount integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_now timestamptz := clock_timestamp();
begin
  if p_key is null or p_key !~ '^[a-z_]+:[a-z0-9][a-z0-9:_-]{0,63}$'
      or p_minutes not between 1 and 1440 or p_limit not between 1 and 10000
      or p_amount not between 1 and 500 then
    raise exception using errcode = '22023', message = 'invalid account budget';
  end if;
  delete from fp_account.attempts where window_at < v_now - interval '2 days';
  insert into fp_account.attempts as slots(bucket, window_at, count)
    values (p_key, v_now, p_amount)
    on conflict (bucket) do update set
      count = case when slots.window_at <= v_now - make_interval(mins => p_minutes)
        then p_amount else least(slots.count + p_amount, p_limit + 1) end,
      window_at = case when slots.window_at <= v_now - make_interval(mins => p_minutes)
        then v_now else slots.window_at end
    returning count into v_count;
  return v_count <= p_limit;
end;
$$;

-- 7) Add invites. Duplicate and already invited addresses are reported, never duplicated.
create function public.fp_account_invite_add(
  p_emails text[], p_actor text, p_source text default 'api')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_actor text := left(btrim(coalesce(p_actor, '')), 80);
  v_source text := case when p_source in ('manual', 'import', 'api', 'system')
    then p_source else 'api' end;
  v_results jsonb := '[]'::jsonb;
  v_added boolean;
begin
  if v_actor = '' then
    raise exception using errcode = '22023', message = 'invalid actor';
  end if;
  if p_emails is null or cardinality(p_emails) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'invalid email batch';
  end if;
  for v_email in select distinct lower(btrim(e)) from unnest(p_emails) e order by 1 loop
    if v_email = '' or length(v_email) > 255
        or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'email', v_email, 'result', 'invalid', 'reason', 'invalid_email'));
      continue;
    end if;

    insert into fp_account.invited_emails(email, invited_by, source)
      values (v_email, v_actor, v_source)
      on conflict (email) do nothing;
    v_added := found;

    if v_added then
      insert into fp_account.invite_audit(email, action, actor, result)
        values (v_email, 'invite', v_actor, 'added');
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'email', v_email, 'result', 'added', 'reason', null));
    else
      insert into fp_account.invite_audit(email, action, actor, result)
        values (v_email, 'invite', v_actor, 'existing');
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'email', v_email, 'result', 'existing', 'reason', 'already_invited'));
    end if;
  end loop;
  return v_results;
end;
$$;

-- 8) Revoke a pending invite. Registered accounts are never revoked here.
create function public.fp_account_invite_revoke(p_email text, p_actor text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_actor text := left(btrim(coalesce(p_actor, '')), 80);
begin
  if v_actor = '' then
    raise exception using errcode = '22023', message = 'invalid actor';
  end if;
  if v_email = '' or length(v_email) > 255 then
    return 'invalid';
  end if;
  if not exists (select 1 from fp_account.invited_emails i where i.email = v_email) then
    insert into fp_account.invite_audit(email, action, actor, result)
      values (v_email, 'revoke', v_actor, 'not_found');
    return 'not_found';
  end if;
  if exists (
    select 1 from auth.users u where lower(btrim(u.email)) = v_email
  ) then
    insert into fp_account.invite_audit(email, action, actor, result)
      values (v_email, 'revoke', v_actor, 'blocked_registered');
    return 'registered';
  end if;
  delete from fp_account.invited_emails i where i.email = v_email;
  update fp_account.invite_outbox
    set status = 'cancelled', updated_at = now()
    where email = v_email and status in ('queued', 'sending');
  insert into fp_account.invite_audit(email, action, actor, result, detail)
    values (v_email, 'revoke', v_actor, 'revoked', jsonb_build_object('restored', false));
  return 'revoked';
end;
$$;

-- 9) Compensate the narrow revoke/registration race without touching Auth hooks.
--    If a registration committed after the delete, restore the invite so the
--    new account is never locked out by the token hook.
create function public.fp_account_invite_reconcile()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select a.id, a.email
    from fp_account.invite_audit a
    where a.action = 'revoke' and a.result = 'revoked'
      and a.email is not null
      and coalesce((a.detail->>'restored')::boolean, false) = false
      and a.created_at > now() - interval '24 hours'
      and exists (select 1 from auth.users u where lower(btrim(u.email)) = a.email)
      and not exists (select 1 from fp_account.invited_emails i where i.email = a.email)
  loop
    insert into fp_account.invited_emails(email, invited_by, source, note)
      values (v_row.email, 'reconcile', 'reconcile', 'restored after concurrent registration')
      on conflict (email) do nothing;
    update fp_account.invite_audit
      set detail = detail || jsonb_build_object('restored', true)
      where id = v_row.id;
    insert into fp_account.invite_audit(email, action, actor, result)
      values (v_row.email, 'restore', 'reconcile', 'restored');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- 10) Admin listing with registration and latest email state.
create function public.fp_account_invite_list(
  p_query text, p_status text, p_limit integer, p_offset integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_query text := left(btrim(coalesce(p_query, '')), 80);
  v_status text := case when p_status in ('pending', 'registered', 'email_failed', 'queued')
    then p_status else 'all' end;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
  v_total integer;
begin
  select count(*)::integer into v_total
  from fp_account.invited_emails i
  left join auth.users u on lower(btrim(u.email)) = i.email
  left join lateral (
    select x.status from fp_account.invite_outbox x
    where x.email = i.email order by x.created_at desc limit 1
  ) o on true
  where (v_query = '' or i.email ilike '%' || replace(replace(v_query, '%', '\%'), '_', '\_') || '%')
    and (v_status = 'all'
      or (v_status = 'pending' and u.id is null)
      or (v_status = 'registered' and u.id is not null)
      or (v_status = 'queued' and o.status = 'queued')
      or (v_status = 'email_failed' and o.status = 'failed'));

  select coalesce(jsonb_agg(row order by invited_at desc), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'email', i.email,
      'invitedAt', i.created_at,
      'invitedBy', i.invited_by,
      'source', i.source,
      'note', i.note,
      'registered', u.id is not null,
      'registeredAt', u.created_at,
      'emailStatus', o.status,
      'emailSentAt', o.created_at,
      'emailId', o.id,
      'queued', o.status = 'queued'
    ) as row,
    i.created_at as invited_at
    from fp_account.invited_emails i
    left join auth.users u on lower(btrim(u.email)) = i.email
    left join lateral (
      select * from fp_account.invite_outbox x
      where x.email = i.email order by x.created_at desc limit 1
    ) o on true
    where (v_query = '' or i.email ilike '%' || replace(replace(v_query, '%', '\%'), '_', '\_') || '%')
      and (v_status = 'all'
        or (v_status = 'pending' and u.id is null)
        or (v_status = 'registered' and u.id is not null)
        or (v_status = 'queued' and o.status = 'queued')
        or (v_status = 'email_failed' and o.status = 'failed'))
    order by i.created_at desc
    limit v_limit offset v_offset
  ) s;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;

-- 11) Overview counters.
create function public.fp_account_invite_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  select jsonb_build_object(
    'total', (select count(*)::integer from fp_account.invited_emails),
    'pending', (select count(*)::integer from fp_account.invited_emails i
      where not exists (select 1 from auth.users u where lower(btrim(u.email)) = i.email)),
    'registered', (select count(*)::integer from fp_account.invited_emails i
      where exists (select 1 from auth.users u where lower(btrim(u.email)) = i.email)),
    'emailFailed', (select count(*)::integer from fp_account.invited_emails i
      where (select o.status from fp_account.invite_outbox o where o.email = i.email
        order by o.created_at desc limit 1) = 'failed')
  ) into v;
  return v;
end;
$$;

-- 12) Audit listing.
create function public.fp_account_invite_audit_list(p_limit integer, p_offset integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
  v_total integer;
begin
  select count(*)::integer into v_total from fp_account.invite_audit;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'email', a.email, 'action', a.action, 'actor', a.actor,
    'result', a.result, 'detail', a.detail, 'at', a.created_at) order by a.id desc), '[]'::jsonb)
    into v_rows
  from (select * from fp_account.invite_audit order by id desc limit v_limit offset v_offset) a;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end;
$$;

-- 12) Durable outbox operations.
create function public.fp_account_invite_outbox_enqueue(
  p_email text, p_locale text, p_kind text, p_dedupe_key text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_locale text := case when p_locale in ('zh-CN', 'ja-JP', 'en-US') then p_locale else 'zh-CN' end;
  v_kind text := case when p_kind in ('invite', 'resend') then p_kind else 'invite' end;
begin
  if v_email = '' or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception using errcode = '22023', message = 'invalid email';
  end if;
  if p_dedupe_key is null or char_length(p_dedupe_key) not between 8 and 200 then
    raise exception using errcode = '22023', message = 'invalid dedupe key';
  end if;
  select id into v_id from fp_account.invite_outbox where dedupe_key = p_dedupe_key;
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from fp_account.invite_outbox where status in ('queued', 'sending')) >= 1000 then
    raise exception using errcode = '54000', message = 'outbox backlog limit';
  end if;
  insert into fp_account.invite_outbox(email, locale, kind, dedupe_key)
    values (v_email, v_locale, v_kind, p_dedupe_key)
    on conflict (dedupe_key) do nothing
    returning id into v_id;
  if v_id is null then
    select id into v_id from fp_account.invite_outbox where dedupe_key = p_dedupe_key;
  end if;
  return v_id;
end;
$$;

create function public.fp_account_invite_outbox_claim(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 1), 1), 20);
  v_rows jsonb;
begin
  with picked as (
    select id from fp_account.invite_outbox
    where attempt < 10
      and ((status = 'queued' and next_attempt_at <= now())
        or (status = 'sending' and updated_at < now() - interval '10 minutes'))
    order by id
    limit v_limit
    for update skip locked
  ), updated as (
    update fp_account.invite_outbox o
      set status = 'sending', attempt = attempt + 1, updated_at = now()
      from picked
      where o.id = picked.id
      returning o.id, o.email, o.locale, o.kind, o.dedupe_key, o.attempt
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', id, 'email', email, 'locale', locale, 'kind', kind,
      'dedupeKey', dedupe_key, 'attempt', attempt)), '[]'::jsonb)
    into v_rows
  from updated;
  return v_rows;
end;
$$;

create function public.fp_account_invite_outbox_complete(
  p_id bigint, p_status text, p_message_id text, p_error text, p_next timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('accepted', 'delivered', 'bounced', 'complained', 'failed', 'queued', 'unknown', 'cancelled') then
    raise exception using errcode = '22023', message = 'invalid email status';
  end if;
  update fp_account.invite_outbox
    set status = p_status,
        provider_message_id = coalesce(p_message_id, provider_message_id),
        error_code = left(p_error, 80),
        next_attempt_at = coalesce(p_next, next_attempt_at),
        updated_at = now()
    where id = p_id;
end;
$$;

create function public.fp_account_invite_outbox_status(p_id bigint, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_status not in ('accepted', 'delivered', 'bounced', 'complained', 'failed', 'unknown') then
    raise exception using errcode = '22023', message = 'invalid email status';
  end if;
  update fp_account.invite_outbox
    set status = p_status, updated_at = now()
    where id = p_id;
end;
$$;

create function public.fp_account_invite_outbox_get(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_row fp_account.invite_outbox;
begin
  select * into v_row from fp_account.invite_outbox where id = p_id;
  if v_row.id is null then return null; end if;
  return jsonb_build_object('id', v_row.id, 'email', v_row.email, 'status', v_row.status,
    'messageId', v_row.provider_message_id, 'attempt', v_row.attempt);
end;
$$;

create function public.fp_account_invite_outbox_stats()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v jsonb;
begin
  select coalesce(jsonb_object_agg(status, count), '{}'::jsonb) into v
  from (select status, count(*)::integer as count
        from fp_account.invite_outbox group by status) s;
  return v || jsonb_build_object(
    'backlog', (select count(*)::integer from fp_account.invite_outbox
      where status in ('queued', 'sending')),
    'oldestQueuedAt', (select min(created_at) from fp_account.invite_outbox
      where status = 'queued')
  );
end;
$$;

-- 13) Request idempotency.
create function public.fp_account_invite_request_begin(
  p_key text, p_actor text, p_ttl integer default 120)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row fp_account.invite_requests;
  v_actor text := left(btrim(coalesce(p_actor, '')), 80);
  v_ttl integer := least(greatest(coalesce(p_ttl, 120), 30), 600);
begin
  if p_key is null or char_length(p_key) not between 8 and 128 then
    raise exception using errcode = '22023', message = 'invalid idempotency key';
  end if;
  if v_actor = '' then
    raise exception using errcode = '22023', message = 'invalid actor';
  end if;
  delete from fp_account.invite_requests where created_at < now() - interval '7 days';
  insert into fp_account.invite_requests(key, actor) values (p_key, v_actor)
    on conflict (key) do nothing;
  if found then return jsonb_build_object('state', 'new'); end if;
  select * into v_row from fp_account.invite_requests where key = p_key for update;
  if v_row.state = 'done' then
    return jsonb_build_object('state', 'done', 'response', v_row.response);
  end if;
  if v_row.updated_at < now() - make_interval(secs => v_ttl) then
    update fp_account.invite_requests set state = 'processing', updated_at = now() where key = p_key;
    return jsonb_build_object('state', 'new');
  end if;
  return jsonb_build_object('state', 'in_progress');
end;
$$;

create function public.fp_account_invite_request_finish(p_key text, p_response jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update fp_account.invite_requests
    set state = 'done', response = p_response, updated_at = now()
    where key = p_key;
end;
$$;

create function public.fp_account_invite_request_get(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare v_row fp_account.invite_requests;
begin
  select * into v_row from fp_account.invite_requests where key = p_key;
  if v_row.key is null then return jsonb_build_object('state', 'missing'); end if;
  return jsonb_build_object('state', v_row.state, 'response', v_row.response, 'actor', v_row.actor);
end;
$$;

-- 14) Sanitized audit entry for operations that are not tied to one address.
create function public.fp_account_invite_audit_write(
  p_email text, p_action text, p_actor text, p_result text, p_detail jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_actor text := left(btrim(coalesce(p_actor, '')), 80);
  v_result text := left(btrim(coalesce(p_result, 'ok')), 40);
begin
  if v_actor = '' then
    raise exception using errcode = '22023', message = 'invalid actor';
  end if;
  if p_action not in ('invite', 'revoke', 'restore', 'resend', 'export', 'preview', 'queue', 'request') then
    raise exception using errcode = '22023', message = 'invalid audit action';
  end if;
  if v_email is not null and (length(v_email) > 255
      or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception using errcode = '22023', message = 'invalid email';
  end if;
  insert into fp_account.invite_audit(email, action, actor, result, detail)
    values (v_email, p_action, v_actor, v_result, coalesce(p_detail, '{}'::jsonb));
end;
$$;

-- 14) Privileges: only the Pages service role may call these.
revoke all on function public.fp_account_invite_check(text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_take_budget(text, integer, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_add(text[], text, text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_revoke(text, text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_reconcile() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_list(text, text, integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_stats() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_audit_list(integer, integer) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_enqueue(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_claim(integer) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_complete(bigint, text, text, text, timestamptz) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_status(bigint, text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_get(bigint) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_outbox_stats() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_request_begin(text, text, integer) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_request_finish(text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_request_get(text) from public, anon, authenticated, service_role;
revoke all on function public.fp_account_invite_audit_write(text, text, text, text, jsonb) from public, anon, authenticated, service_role;

grant execute on function public.fp_account_invite_check(text) to service_role;
grant execute on function public.fp_account_take_budget(text, integer, integer, integer) to service_role;
grant execute on function public.fp_account_invite_add(text[], text, text) to service_role;
grant execute on function public.fp_account_invite_revoke(text, text) to service_role;
grant execute on function public.fp_account_invite_reconcile() to service_role;
grant execute on function public.fp_account_invite_list(text, text, integer, integer) to service_role;
grant execute on function public.fp_account_invite_stats() to service_role;
grant execute on function public.fp_account_invite_audit_list(integer, integer) to service_role;
grant execute on function public.fp_account_invite_outbox_enqueue(text, text, text, text) to service_role;
grant execute on function public.fp_account_invite_outbox_claim(integer) to service_role;
grant execute on function public.fp_account_invite_outbox_complete(bigint, text, text, text, timestamptz) to service_role;
grant execute on function public.fp_account_invite_outbox_status(bigint, text) to service_role;
grant execute on function public.fp_account_invite_outbox_get(bigint) to service_role;
grant execute on function public.fp_account_invite_outbox_stats() to service_role;
grant execute on function public.fp_account_invite_request_begin(text, text, integer) to service_role;
grant execute on function public.fp_account_invite_request_finish(text, jsonb) to service_role;
grant execute on function public.fp_account_invite_request_get(text) to service_role;
grant execute on function public.fp_account_invite_audit_write(text, text, text, text, jsonb) to service_role;

commit;
