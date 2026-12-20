-- Read-only Alpha account directory: never includes email, password, token, snapshot, or raw metadata.
create or replace function public.fp_alpha_account_directory(
  p_query text, p_offset integer, p_database_invites boolean, p_static_allowlist text[]
) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('rows', coalesce(jsonb_agg(s.row order by s.created_at desc, s.id), '[]'::jsonb))
  from (
    select jsonb_build_object(
      'uid', p.uid,
      'nickname', p.nickname,
      'registeredAt', u.created_at,
      'registration', case when u.raw_app_meta_data->>'food_passport_registration' in ('pending','password_set','complete')
        then u.raw_app_meta_data->>'food_passport_registration' else 'legacy' end,
      'allowed', case when p_database_invites is true then exists(
        select 1 from fp_account.invited_emails i where i.email = lower(btrim(u.email))
      ) else coalesce(lower(btrim(u.email)) = any(p_static_allowlist), false) end
    ) as row, u.created_at, u.id
    from auth.users u left join fp_account.profiles p on p.user_id = u.id
    where coalesce(p_query, '') = '' or strpos(coalesce(p.uid::text, ''), left(btrim(p_query), 80)) > 0
      or strpos(lower(coalesce(p.nickname, '')), lower(left(btrim(p_query), 80))) > 0
    order by u.created_at desc, u.id
    limit 51 offset greatest(0, least(coalesce(p_offset, 0), 100000))
  ) s;
$$;
revoke all on function public.fp_alpha_account_directory(text,integer,boolean,text[]) from public, anon, authenticated;
grant execute on function public.fp_alpha_account_directory(text,integer,boolean,text[]) to service_role;
