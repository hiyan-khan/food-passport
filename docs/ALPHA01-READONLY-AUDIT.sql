-- Run only in food-passport-auth (ntlovpzuiurbhfnxgbql).
-- Read-only checks; do not run this in food-passport-dev.

select current_database() as database_name,
       current_setting('server_version') as postgres_version;

select n.nspname as schema_name, c.relname as table_name,
       c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced,
       has_table_privilege('anon', c.oid, 'SELECT') as anon_can_read,
       has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_can_read,
       has_table_privilege('service_role', c.oid, 'SELECT') as service_role_can_read
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'fp_account' and c.relkind = 'r'
order by c.relname;

select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer, p.proconfig as function_settings,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_execute,
       has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE') as auth_admin_can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'fp_account_%'
order by p.proname;

select (select count(*) from fp_account.invited_emails) as invited_email_count,
       (select count(*) from auth.users) as auth_user_count,
       (select count(*) from auth.users u where not exists (
          select 1 from fp_account.invited_emails i where i.email = lower(btrim(u.email))
       )) as non_invited_auth_user_count,
       (select count(*) from auth.sessions) as active_or_historical_session_rows,
       (select count(*) from auth.refresh_tokens where revoked is false) as unrevoked_refresh_token_rows;

select i.provider, count(*) as identity_count
from auth.identities i group by i.provider order by i.provider;

select count(*) filter (where encrypted_password is not null and encrypted_password <> '') as users_with_password,
       count(*) filter (where email_confirmed_at is null) as users_without_confirmed_email
from auth.users;
