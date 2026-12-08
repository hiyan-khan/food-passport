begin;

-- Alpha accounts issue Supabase OTPs through the Pages gateway with admin/generate_link.
-- That endpoint generates the OTP without sending email. Every Auth-originated email
-- must fail closed so a public /auth/v1/otp request cannot bypass the pilot allowlist.
create or replace function public.fp_account_deny_direct_auth_email(event jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Auth email must use the Food Passport account gateway'
  ));
end;
$$;

revoke all on function public.fp_account_deny_direct_auth_email(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_deny_direct_auth_email(jsonb) to supabase_auth_admin;

commit;
