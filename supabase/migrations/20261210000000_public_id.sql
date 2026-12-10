-- Public, user-editable ID. The permanent FP UID remains separate and immutable.
begin;

alter table fp_account.profiles add column if not exists public_id text;

update fp_account.profiles
  set public_id = lower(replace(uid, '-', '_'))
  where public_id is null;

create or replace function public.fp_account_assign_public_id()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.public_id is null then
    new.public_id := 'fp_' || lower(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  end if;
  return new;
end;
$$;

drop trigger if exists fp_account_assign_public_id on fp_account.profiles;
create trigger fp_account_assign_public_id
  before insert on fp_account.profiles
  for each row execute function public.fp_account_assign_public_id();

alter table fp_account.profiles alter column public_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_public_id_key' and conrelid = 'fp_account.profiles'::regclass
  ) then
    alter table fp_account.profiles add constraint profiles_public_id_key unique (public_id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_public_id_format' and conrelid = 'fp_account.profiles'::regclass
  ) then
    alter table fp_account.profiles add constraint profiles_public_id_format
      check (public_id ~ '^[a-z][a-z0-9_]{2,23}$');
  end if;
end $$;

create or replace function public.fp_account_read()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_data fp_account.profiles;
  v_new boolean;
begin
  if v_id is null or not public.fp_account_is_invited() then
    raise exception using errcode = '42501', message = 'account not invited';
  end if;
  v_new := not exists (select 1 from fp_account.profiles where user_id = v_id);
  insert into fp_account.profiles(user_id) values (v_id) on conflict do nothing;
  select * into v_data from fp_account.profiles where user_id = v_id;
  return jsonb_build_object(
    'nickname', v_data.nickname,
    'public_id', v_data.public_id,
    'is_new', v_new,
    'snapshot', v_data.snapshot,
    'revision', coalesce(v_data.revision, 0),
    'uid', v_data.uid
  );
end;
$$;

create or replace function public.fp_account_public_id(p_public_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := auth.uid();
  v_name text := lower(btrim(coalesce(p_public_id, '')));
  v_reserved text[] := array['admin','administrator','support','help','foodpassport',
    'food_passport','official','system','root','api','account','accounts','privacy',
    'terms','security','null','undefined'];
begin
  if v_id is null or not public.fp_account_is_invited() then
    raise exception using errcode = '42501', message = 'account not invited';
  end if;
  if v_name !~ '^[a-z][a-z0-9_]{2,23}$' or v_name = any(v_reserved) then
    raise exception using errcode = '22023', message = 'invalid_public_id';
  end if;
  begin
    insert into fp_account.profiles(user_id, public_id) values (v_id, v_name)
      on conflict (user_id) do update
        set public_id = excluded.public_id, updated_at = now();
  exception when unique_violation then
    raise exception using errcode = '23505', message = 'public_id_taken';
  end;
  return v_name;
end;
$$;

revoke all on function public.fp_account_read() from public, anon, authenticated, service_role;
grant execute on function public.fp_account_read() to authenticated;
revoke all on function public.fp_account_public_id(text) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_public_id(text) to authenticated;
revoke all on function public.fp_account_assign_public_id() from public, anon, authenticated, service_role;

commit;
