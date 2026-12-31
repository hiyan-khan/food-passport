-- Food Passport 历史开发库（food-passport-dev / cvamoknezejnuqloxpat）只读核查
-- 仅包含 SELECT；不含 INSERT / UPDATE / DELETE / ALTER / DROP / TRUNCATE / 函数调用写入。
-- 仅在确认 Dashboard 项目为 food-passport-dev（ref cvamoknezejnuqloxpat）后，于 SQL Editor 执行。
-- 不要在生产项目 ntlovpzuiurbhfnxgbql 执行；不要执行任何修改语句。

-- 1. 项目与连接信息
select current_database() as database_name,
       current_user as sql_editor_role,
       current_setting('server_version') as postgres_version,
       now() as observed_at;

-- 2. 相关 schema 是否存在及属主（用于发现误执行账户迁移的 fp_account 残留）
select n.nspname as schema_name,
       pg_get_userbyid(n.nspowner) as owner_name
from pg_namespace n
where n.nspname in ('public', 'fp_internal', 'fp_account', 'fp_alpha')
order by 1;

-- 3. 所有 public / fp_internal / fp_account 表的 RLS、属主与精确行数
--    query_to_xml 只执行 SELECT count(*)，用于核对 21 张 public 表、内部表数量与各表数据量。
with user_tables as (
  select n.nspname as schema_name,
         c.relname as table_name,
         c.relrowsecurity,
         c.relforcerowsecurity,
         pg_get_userbyid(c.relowner) as owner_name
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'fp_internal', 'fp_account')
    and c.relkind in ('r', 'p')
)
select t.schema_name,
       t.table_name,
       t.owner_name,
       t.relrowsecurity as rls_enabled,
       t.relforcerowsecurity as rls_forced,
       (xpath('/row/cnt/text()',
              query_to_xml(format('select count(*) as cnt from %I.%I', t.schema_name, t.table_name),
                           false, true, '')))[1]::text::bigint as row_count
from user_tables t
order by t.schema_name, t.table_name;

-- 4. 函数清单与权限（用于核对账户迁移是否残留、Hook 函数是否存在、rls_auto_enable ACL）
select n.nspname as schema_name,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as arguments,
       p.prosecdef as security_definer,
       p.proconfig as function_settings,
       pg_get_userbyid(p.proowner) as owner_name,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
       has_function_privilege('supabase_auth_admin', p.oid, 'EXECUTE') as auth_admin_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'fp_internal', 'fp_account')
order by n.nspname, p.proname, arguments;

-- 5. RLS 策略清单
select schemaname,
       tablename,
       policyname,
       roles,
       cmd,
       qual,
       with_check
from pg_policies
where schemaname in ('public', 'fp_internal', 'fp_account')
order by schemaname, tablename, policyname;

-- 6. 表级权限（只读检查 anon/authenticated 是否拥有 SELECT 或写权限）
select n.nspname as schema_name,
       c.relname as table_name,
       has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
       has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select,
       has_table_privilege('service_role', c.oid, 'SELECT') as service_role_select,
       has_table_privilege('anon', c.oid, 'INSERT') as anon_insert,
       has_table_privilege('anon', c.oid, 'UPDATE') as anon_update,
       has_table_privilege('anon', c.oid, 'DELETE') as anon_delete,
       has_table_privilege('authenticated', c.oid, 'INSERT') as authenticated_insert,
       has_table_privilege('authenticated', c.oid, 'UPDATE') as authenticated_update,
       has_table_privilege('authenticated', c.oid, 'DELETE') as authenticated_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public', 'fp_internal', 'fp_account')
  and c.relkind in ('r', 'p')
order by n.nspname, c.relname;

-- 7. 事件触发器（确认 ensure_rls 仍存在且启用，且函数 ACL 未被意外改动）
select evtname,
       evtevent,
       evtenabled,
       evtfoid::regprocedure::text as function_name
from pg_event_trigger
order by evtname;

-- 8. 目录与发布工作流数据核对
select visibility,
       operating_status,
       count(*) as restaurant_count
from public.fp_restaurants
group by visibility, operating_status
order by visibility, operating_status;

select 'public.fp_restaurant_countries' as item, count(*) as value from public.fp_restaurant_countries
union all select 'public.fp_restaurant_cuisines', count(*) from public.fp_restaurant_cuisines
union all select 'public.fp_catalog_releases', count(*) from public.fp_catalog_releases
union all select 'public.fp_catalog_heads', count(*) from public.fp_catalog_heads
union all select 'fp_internal.restaurant_reviews', count(*) from fp_internal.restaurant_reviews
union all select 'fp_internal.catalog_imports', count(*) from fp_internal.catalog_imports
union all select 'fp_internal.catalog_batches', count(*) from fp_internal.catalog_batches
union all select 'fp_internal.catalog_import_rows', count(*) from fp_internal.catalog_import_rows
union all select 'fp_internal.catalog_release_events', count(*) from fp_internal.catalog_release_events;

select city_id,
       version,
       sha256,
       published_at,
       pg_column_size(package) as package_bytes,
       jsonb_array_length(package->'restaurants') as package_restaurants
from public.fp_catalog_releases
order by published_at;

-- legacyFavorites 是对象而不是数组，单独核对键数量。
select city_id,
       version,
       (select count(*)
        from jsonb_object_keys(coalesce(package->'legacyFavorites', '{}'::jsonb))) as legacy_favorite_count
from public.fp_catalog_releases
order by published_at;

select city_id,
       version,
       updated_at
from public.fp_catalog_heads
order by city_id;

select city_id,
       data_version,
       source_sha256,
       public_sha256,
       imported_at
from fp_internal.catalog_imports
order by imported_at;

-- 9. 旧账户/私人相关表的行数（预期均为 0；若有非 0，先停下交负责人确认）
select 'public.fp_profiles' as item, count(*) as value from public.fp_profiles
union all select 'public.fp_preferences', count(*) from public.fp_preferences
union all select 'public.fp_passports', count(*) from public.fp_passports
union all select 'public.fp_visits', count(*) from public.fp_visits
union all select 'public.fp_volumes', count(*) from public.fp_volumes
union all select 'public.fp_pages', count(*) from public.fp_pages
union all select 'public.fp_awards', count(*) from public.fp_awards
union all select 'public.fp_placements', count(*) from public.fp_placements
union all select 'public.fp_favorites', count(*) from public.fp_favorites
union all select 'fp_internal.sync_operations', count(*) from fp_internal.sync_operations
union all select 'fp_internal.posts', count(*) from fp_internal.posts
union all select 'fp_internal.comments', count(*) from fp_internal.comments
union all select 'fp_internal.likes', count(*) from fp_internal.likes
union all select 'fp_internal.reports', count(*) from fp_internal.reports;

-- 10. Auth 基线（只返回计数，不读取邮箱/令牌/元数据）
select (select count(*) from auth.users) as auth_users,
       (select count(*) from auth.identities) as auth_identities,
       (select count(*) from auth.sessions) as auth_sessions,
       (select count(*) from auth.refresh_tokens) as auth_refresh_tokens;

-- 11. 迁移历史：表存在则返回 XML 行清单；不存在返回 NULL（不要修改迁移历史）
select case
         when to_regclass('supabase_migrations.schema_migrations') is null then null
         else query_to_xml('select version, name from supabase_migrations.schema_migrations order by version',
                           false, true, '')
       end as migration_history_xml;

-- 12. 补充人工核对（SQL 无法确认，需 Dashboard 只读查看并记录，不修改）：
--   Authentication → Users：用户数应为 0（或记录实际数量）；不要导出邮箱。
--   Authentication → Providers：当前 Google 应禁用、Email 状态；不要读取/复制 Secret。
--   Authentication → Hooks：三个 Hook 当前应为未启用（若已有配置，先停下记录）。
--   Authentication → Sessions/Token：记录当前 JWT expiry / refresh rotation 配置。
--   Project Settings → General：确认 Plan 为 Free、项目 ref = cvamoknezejnuqloxpat。
