-- RC6.20 rollback. Removes only the objects added by
-- 20261215000000_invite_management.sql. Invite rows themselves are preserved;
-- dropping invited_by/source/note loses that metadata but not the addresses.
begin;

drop function if exists public.fp_account_invite_request_get(text);
drop function if exists public.fp_account_invite_audit_write(text, text, text, text, jsonb);
drop function if exists public.fp_account_invite_request_finish(text, jsonb);
drop function if exists public.fp_account_invite_request_begin(text, text, integer);
drop function if exists public.fp_account_invite_outbox_stats();
drop function if exists public.fp_account_invite_outbox_get(bigint);
drop function if exists public.fp_account_invite_outbox_status(bigint, text);
drop function if exists public.fp_account_invite_outbox_complete(bigint, text, text, text, timestamptz);
drop function if exists public.fp_account_invite_outbox_claim(integer);
drop function if exists public.fp_account_invite_outbox_enqueue(text, text, text, text);
drop function if exists public.fp_account_invite_audit_list(integer, integer);
drop function if exists public.fp_account_invite_list(text, text, integer, integer);
drop function if exists public.fp_account_invite_stats();
drop function if exists public.fp_account_invite_reconcile();
drop function if exists public.fp_account_invite_revoke(text, text);
drop function if exists public.fp_account_invite_add(text[], text, text);
drop function if exists public.fp_account_take_budget(text, integer, integer, integer);
drop function if exists public.fp_account_invite_check(text);

drop table if exists fp_account.invite_requests;
drop table if exists fp_account.invite_outbox;
drop table if exists fp_account.invite_audit;

alter table fp_account.invited_emails
  drop column if exists note,
  drop column if exists source,
  drop column if exists invited_by;

commit;
