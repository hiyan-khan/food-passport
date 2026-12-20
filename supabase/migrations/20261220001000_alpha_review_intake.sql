-- Private, opt-in Alpha review intake. Existing account and catalogue records are untouched.
create table if not exists public.fp_alpha_review_requests (
  request_id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('correction', 'merchant', 'feedback')),
  restaurant_id text check (restaurant_id is null or char_length(restaurant_id) between 1 and 120),
  message text not null check (char_length(message) between 8 and 2000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  check (kind = 'feedback' or restaurant_id is not null)
);
alter table public.fp_alpha_review_requests enable row level security;
revoke all on public.fp_alpha_review_requests from public, anon, authenticated;
grant select, insert, update on public.fp_alpha_review_requests to service_role;
drop policy if exists fp_alpha_review_service_only on public.fp_alpha_review_requests;
create policy fp_alpha_review_service_only on public.fp_alpha_review_requests for all to service_role using (true) with check (true);
create index if not exists fp_alpha_review_requests_status_created_idx
  on public.fp_alpha_review_requests(status, created_at desc);

create or replace function public.fp_alpha_submit_review(
  p_request_id uuid, p_account_id uuid, p_kind text, p_restaurant_id text, p_message text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare saved public.fp_alpha_review_requests;
begin
  insert into public.fp_alpha_review_requests(request_id, account_id, kind, restaurant_id, message)
  values (p_request_id, p_account_id, p_kind, p_restaurant_id, p_message)
  on conflict(request_id) do nothing;
  select * into saved from public.fp_alpha_review_requests where request_id = p_request_id;
  if saved.account_id is distinct from p_account_id or saved.kind is distinct from p_kind
    or saved.restaurant_id is distinct from p_restaurant_id or saved.message is distinct from p_message then
    return jsonb_build_object('error', 'request_conflict');
  end if;
  return jsonb_build_object('requestId', saved.request_id, 'status', saved.status);
end;
$$;
revoke all on function public.fp_alpha_submit_review(uuid,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.fp_alpha_submit_review(uuid,uuid,text,text,text) to service_role;

-- A review decision records the manual outcome only. It never edits restaurant data or grants merchant certification.
create or replace function public.fp_alpha_decide_review(p_request_id uuid, p_status text, p_note text)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare saved public.fp_alpha_review_requests;
begin
  if p_status not in ('accepted', 'rejected') then return jsonb_build_object('error','invalid_status'); end if;
  update public.fp_alpha_review_requests set status = p_status, review_note = p_note, reviewed_at = now()
  where request_id = p_request_id and status = 'pending' returning * into saved;
  if not found then return jsonb_build_object('error','already_reviewed_or_missing'); end if;
  return jsonb_build_object('requestId', saved.request_id, 'status', saved.status);
end;
$$;
revoke all on function public.fp_alpha_decide_review(uuid,text,text) from public, anon, authenticated;
grant execute on function public.fp_alpha_decide_review(uuid,text,text) to service_role;
