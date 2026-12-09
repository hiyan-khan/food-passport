-- Food Passport isolated restore verification.
-- Read-only. Run only against the isolated restore database.
-- Do not run against the production project.

select 'auth.users' as check_name, count(*)::text as value from auth.users;

select 'fp_account.profiles' as check_name, count(*)::text as value from fp_account.profiles;

select 'fp_account.uid_registry.total' as check_name, count(*)::text as value
from fp_account.uid_registry;

select 'fp_account.uid_registry.assigned' as check_name, count(*)::text as value
from fp_account.uid_registry where user_id is not null;

select 'fp_account.uid_registry.retired' as check_name, count(*)::text as value
from fp_account.uid_registry where user_id is null and retired_at is not null;

select 'fp_account.invited_emails' as check_name, count(*)::text as value
from fp_account.invited_emails;

select 'fp_account.attempts' as check_name, count(*)::text as value
from fp_account.attempts;

select 'supabase_migrations.schema_migrations' as check_name, count(*)::text as value
from supabase_migrations.schema_migrations;

-- Compare these two digests with the values captured before the backup.
-- They contain no raw email or snapshot content.
select 'auth.users.digest' as check_name,
  md5(string_agg(id::text || ':' || email, ',' order by id)) as value
from auth.users;

select 'fp_account.profiles.digest' as check_name,
  md5(string_agg(user_id::text || ':' || revision::text || ':' || coalesce(md5(snapshot::text), ''), ',' order by user_id)) as value
from fp_account.profiles;

select 'fp_account.uid_registry.digest' as check_name,
  md5(string_agg(uid || ':' || coalesce(user_id::text, '') || ':' || coalesce(retired_at::text, ''), ',' order by uid)) as value
from fp_account.uid_registry;

select 'migrations.digest' as check_name,
  md5(string_agg(version || ':' || name, ',' order by version)) as value
from supabase_migrations.schema_migrations;

-- Structural checks: every query should return true.
select 'profiles.uid.column' as check_name,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'fp_account' and table_name = 'profiles' and column_name = 'uid'
  ) as value;

select 'profiles.uid.rls' as check_name,
  (select relrowsecurity from pg_class where oid = to_regclass('fp_account.profiles')) as value;

select 'uid_registry.rls' as check_name,
  (select relrowsecurity from pg_class where oid = to_regclass('fp_account.uid_registry')) as value;

select 'required.functions' as check_name,
  (
    select count(*) = 7
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'fp_account_read', 'fp_account_write', 'fp_account_nickname',
        'fp_account_new_uid', 'fp_account_assign_uid',
        'fp_account_protect_uid', 'fp_account_retire_uid'
      )
  ) as value;

select 'authenticated.cannot.read.uid_registry' as check_name,
  not has_table_privilege('authenticated', 'fp_account.uid_registry', 'select') as value;

select 'authenticated.cannot.generate.uid' as check_name,
  not has_function_privilege('authenticated', 'public.fp_account_new_uid()', 'execute') as value;
