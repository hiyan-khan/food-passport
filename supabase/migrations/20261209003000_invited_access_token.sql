-- NOT APPLIED. Requires explicit owner approval before running on the target project.
-- Alpha 0.1 free-plan password/invite enforcement.
-- Custom Access Token Hook: reject JWT issuance for users not in fp_account.invited_emails.
-- This runs for password, OTP, recovery and refresh token issuance.

create or replace function public.fp_account_require_invited_token(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_email text;
  v_method text := coalesce(event->>'authentication_method', '');
begin
  if v_method = 'anonymous' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Account access is restricted to invited email addresses'
    ));
  end if;

  begin
    v_user_id := (event->>'user_id')::uuid;
  exception when others then
    v_user_id := null;
  end;

  if v_user_id is not null then
    select lower(btrim(u.email)) into v_email
    from auth.users u
    where u.id = v_user_id;
  end if;

  if v_email is not null and exists (
    select 1 from fp_account.invited_emails i where i.email = v_email
  ) then
    return event;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Account access is restricted to invited email addresses'
  ));
end;
$$;

revoke all on function public.fp_account_require_invited_token(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.fp_account_require_invited_token(jsonb)
  to supabase_auth_admin;
