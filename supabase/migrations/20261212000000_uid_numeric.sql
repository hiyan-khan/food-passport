-- RC6.12: permanent UID is a 10-digit numeric identifier. Existing profiles
-- are re-keyed atomically; auth.users.id and all user data are untouched.
begin;

drop trigger if exists fp_account_protect_uid on fp_account.profiles;

create or replace function public.fp_account_new_uid()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate text;
  v_bytes bytea;
  v_index integer;
begin
  for v_attempt in 1..40 loop
    v_bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    v_candidate := ((get_byte(v_bytes, 0) % 9) + 1)::text;
    for v_index in 1..9 loop
      v_candidate := v_candidate || ((get_byte(v_bytes, v_index) % 10)::text);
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

do $$
declare
  v_profile record;
  v_new text;
begin
  -- Idempotent: already-numeric UIDs are never reallocated.
  for v_profile in select user_id, uid from fp_account.profiles
    where uid !~ '^[1-9][0-9]{9}$' loop
    v_new := public.fp_account_new_uid();
    update fp_account.uid_registry set user_id = v_profile.user_id where uid = v_new;
    update fp_account.profiles set uid = v_new where user_id = v_profile.user_id;
    update fp_account.uid_registry
      set user_id = null, retired_at = coalesce(retired_at, now())
      where uid = v_profile.uid and uid <> v_new;
  end loop;
end $$;

create trigger fp_account_protect_uid
  before update on fp_account.profiles
  for each row execute function public.fp_account_protect_uid();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_uid_format' and conrelid = 'fp_account.profiles'::regclass
  ) then
    alter table fp_account.profiles add constraint profiles_uid_format
      check (uid ~ '^[1-9][0-9]{9}$');
  end if;
end $$;

drop function if exists public.fp_account_public_id(text);
drop trigger if exists fp_account_assign_public_id on fp_account.profiles;
drop function if exists public.fp_account_assign_public_id();
alter table fp_account.profiles drop column if exists public_id;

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
  if v_id is null or not public.fp_account_is_invited() then
    raise exception using errcode = '42501', message = 'account not invited';
  end if;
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

revoke all on function public.fp_account_read() from public, anon, authenticated, service_role;
grant execute on function public.fp_account_read() to authenticated;
revoke all on function public.fp_account_new_uid() from public, anon, authenticated, service_role;

commit;
