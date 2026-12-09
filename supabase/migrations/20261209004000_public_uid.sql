-- NOT APPLIED. Requires explicit owner approval before running on the target project.
-- Public UID: FP-XXXXXXXX, random, unique, immutable, never proactively reused after account deletion.

begin;

create table if not exists fp_account.uid_registry (
  uid text primary key,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);

alter table fp_account.uid_registry enable row level security;
revoke all on table fp_account.uid_registry from public, anon, authenticated, service_role;

create or replace function public.fp_account_new_uid()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_candidate text;
  v_bytes bytea;
  v_index integer;
begin
  for v_attempt in 1..20 loop
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_candidate := 'FP-';
    for v_index in 0..7 loop
      v_candidate := v_candidate || substr(v_alphabet, (get_byte(v_bytes, v_index) % 32) + 1, 1);
    end loop;
    begin
      insert into fp_account.uid_registry(uid) values (v_candidate);
      return v_candidate;
    exception when unique_violation then
      null;
    end;
  end loop;
  raise exception using errcode = '55000', message = 'uid_generation_failed';
end;
$$;

create or replace function public.fp_account_assign_uid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing text;
begin
  -- Serialize allocation for the same account. This prevents a losing
  -- INSERT ... ON CONFLICT path from allocating an unused registry row.
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)::bigint);

  -- Never accept a caller-supplied UID. In particular, this prevents a
  -- retired UID from being rebound to a new account through an explicit INSERT.
  if new.uid is not null then
    raise exception using errcode = '22023', message = 'uid_must_be_generated';
  end if;

  select uid into v_existing from fp_account.profiles where user_id = new.user_id;
  if v_existing is not null then
    new.uid := v_existing;
    return new;
  end if;

  new.uid := public.fp_account_new_uid();
  update fp_account.uid_registry set user_id = new.user_id where uid = new.uid;
  return new;
end;
$$;

create or replace function public.fp_account_protect_uid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.uid is distinct from old.uid then
    raise exception using errcode = '22023', message = 'uid_immutable';
  end if;
  return new;
end;
$$;

create or replace function public.fp_account_retire_uid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update fp_account.uid_registry
    set user_id = null, retired_at = coalesce(retired_at, now())
    where uid = old.uid;
  return old;
end;
$$;

alter table fp_account.profiles add column if not exists uid text;

do $$
declare
  v_profile record;
  v_uid text;
begin
  for v_profile in select user_id from fp_account.profiles where uid is null loop
    v_uid := public.fp_account_new_uid();
    update fp_account.profiles set uid = v_uid where user_id = v_profile.user_id;
    update fp_account.uid_registry set user_id = v_profile.user_id where uid = v_uid;
  end loop;
end;
$$;

alter table fp_account.profiles alter column uid set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_uid_key' and conrelid = 'fp_account.profiles'::regclass
  ) then
    alter table fp_account.profiles add constraint profiles_uid_key unique (uid);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_uid_fkey' and conrelid = 'fp_account.profiles'::regclass
  ) then
    alter table fp_account.profiles
      add constraint profiles_uid_fkey foreign key (uid) references fp_account.uid_registry(uid);
  end if;
end;
$$;

drop trigger if exists fp_account_assign_uid on fp_account.profiles;
create trigger fp_account_assign_uid
  before insert on fp_account.profiles
  for each row execute function public.fp_account_assign_uid();

drop trigger if exists fp_account_retire_uid on fp_account.profiles;
create trigger fp_account_retire_uid
  before delete on fp_account.profiles
  for each row execute function public.fp_account_retire_uid();

drop trigger if exists fp_account_protect_uid on fp_account.profiles;
create trigger fp_account_protect_uid
  before update on fp_account.profiles
  for each row execute function public.fp_account_protect_uid();

create or replace function public.fp_account_read()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_data fp_account.profiles;
begin
  if v_id is null then
    raise exception using errcode = '42501', message = 'account authentication required';
  end if;
  -- First authenticated read creates the profile and permanent UID before
  -- nickname, merge, or sync. ON CONFLICT keeps repeated/concurrent reads safe.
  insert into fp_account.profiles(user_id) values (v_id) on conflict do nothing;
  select * into v_data from fp_account.profiles where user_id = v_id;
  return jsonb_build_object(
    'nickname', v_data.nickname,
    'snapshot', v_data.snapshot,
    'revision', coalesce(v_data.revision, 0),
    'uid', v_data.uid
  );
end;
$$;

revoke all on function public.fp_account_new_uid() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_assign_uid() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_retire_uid() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_protect_uid() from public, anon, authenticated, service_role;
revoke all on function public.fp_account_read() from public, anon, authenticated, service_role;
grant execute on function public.fp_account_read() to authenticated;

commit;
