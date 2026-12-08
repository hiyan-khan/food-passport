begin;

-- The Pages allowlist alone cannot protect public Supabase Auth endpoints.
-- Populate this table with the same invited addresses before enabling this hook.
create table fp_account.invited_emails (
  email text primary key,
  created_at timestamptz not null default now(),
  constraint invited_email_normalized check (email = lower(btrim(email)) and length(email) between 3 and 255)
);
alter table fp_account.invited_emails enable row level security;
revoke all on table fp_account.invited_emails from public, anon, authenticated, service_role;

create function public.fp_account_allow_invited_user(event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(event->'user'->>'email', '')));
begin
  if v_email <> '' and exists (
    select 1 from fp_account.invited_emails where email = v_email
  ) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Account creation is restricted to invited email addresses'
  ));
end;
$$;

revoke all on function public.fp_account_allow_invited_user(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fp_account_allow_invited_user(jsonb) to supabase_auth_admin;

commit;
