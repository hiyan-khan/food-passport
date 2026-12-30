-- Additive, service-role-only read model. Never changes rewards or user records.
begin;
create or replace function public.culi_admin_operations_v2()
returns jsonb language sql stable security definer set search_path = '' as $$
with profiles as (
 select u.id,u.created_at,u.last_sign_in_at,u.banned_until,p.uid,p.nickname,p.updated_at,
 coalesce(p.snapshot,'{}'::jsonb) s,
 case when u.raw_app_meta_data->>'food_passport_registration' in ('pending','password_set','complete')
 then u.raw_app_meta_data->>'food_passport_registration' else 'legacy' end registration
 from auth.users u left join fp_account.profiles p on p.user_id=u.id
), visits as (
 select v->>'restaurantId' restaurant_id,left(v->>'createdAt',10) utc_date,
 case when v->>'createdAt' ~ '^\d{4}-\d{2}-\d{2}T' then
 to_char((v->>'createdAt')::timestamptz at time zone 'Asia/Tokyo','YYYY-MM-DD') end as day
 from profiles cross join lateral jsonb_array_elements(coalesce(s->'visits','[]')) v
), favorites as (
 select f->>'restaurantId' restaurant_id from profiles cross join lateral jsonb_array_elements(coalesce(s->'favorites','[]')) f
), volumes as (
 select id,v->>'continentId' continent from profiles cross join lateral jsonb_array_elements(coalesce(s->'volumes','[]')) v
), awards as (
 select a->>'type' type,a->>'subjectId' subject from profiles cross join lateral jsonb_array_elements(coalesce(s->'awards','[]')) a
)
select jsonb_build_object(
 'checkedAt',now(),
 'databaseBytes',pg_catalog.pg_database_size(pg_catalog.current_database()),
 'storageBytes',(select coalesce(sum(case when metadata->>'size' ~ '^\d+$' then (metadata->>'size')::bigint else 0 end),0) from storage.objects),
 'storageObjects',(select count(*) from storage.objects),
 'users',coalesce((select jsonb_agg(jsonb_build_object('uid',uid,'nickname',nickname,'registeredAt',created_at,
 'lastSignInAt',last_sign_in_at,'lastSyncAt',updated_at,'registration',registration,'banned',banned_until>now(),
 'visits',jsonb_array_length(coalesce(s->'visits','[]')),'favorites',jsonb_array_length(coalesce(s->'favorites','[]')),
 'awards',jsonb_array_length(coalesce(s->'awards','[]')),'passports',jsonb_array_length(coalesce(s->'volumes','[]')),
 'placements',jsonb_array_length(coalesce(s->'placements','[]')),
 'reprints',(select count(*) from jsonb_array_elements(coalesce(s->'placements','[]')) x where x->>'reprintedAt' is not null)
 ) order by created_at desc) from profiles),'[]'::jsonb),
 'visitsByDay',coalesce((select jsonb_agg(t) from (select day,count(*)::int count from visits where day is not null group by day order by day) t),'[]'::jsonb),
 'continents',coalesce((select jsonb_agg(t) from (select continent,count(distinct id)::int count from volumes group by continent) t),'[]'::jsonb),
 'awards',coalesce((select jsonb_agg(t) from (select type,subject,count(*)::int count from awards group by type,subject order by count(*) desc) t),'[]'::jsonb),
 'popularity',coalesce((select jsonb_agg(t) from (
 select restaurant_id,sum(visits)::int visits,sum(favorites)::int favorites from (
 select restaurant_id,count(*) visits,0 favorites from visits group by restaurant_id union all
 select restaurant_id,0 visits,count(*) favorites from favorites group by restaurant_id
 ) q group by restaurant_id order by sum(visits) desc) t),'[]'::jsonb)
);
$$;
revoke all on function public.culi_admin_operations_v2() from public,anon,authenticated;
grant execute on function public.culi_admin_operations_v2() to service_role;
commit;
