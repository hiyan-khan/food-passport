-- Read-only verification for RC6.20. Safe to run in production.
select 'invites' as check_name, count(*)::text as value from fp_account.invited_emails
union all
select 'invites_without_auth_user', count(*)::text
  from fp_account.invited_emails i
  where not exists (select 1 from auth.users u where lower(btrim(u.email)) = i.email)
union all
select 'auth_users_without_invite', count(*)::text
  from auth.users u
  where not exists (select 1 from fp_account.invited_emails i where i.email = lower(btrim(u.email)))
union all
select 'audit_rows', count(*)::text from fp_account.invite_audit
union all
select 'outbox_queued', count(*)::text from fp_account.invite_outbox where status = 'queued'
union all
select 'outbox_failed', count(*)::text from fp_account.invite_outbox where status = 'failed';

select status, count(*)::int as rows
from fp_account.invite_outbox
group by status
order by status;

select i.email, i.created_at as invited_at, u.created_at as registered_at,
       (u.id is not null) as registered
from fp_account.invited_emails i
left join auth.users u on lower(btrim(u.email)) = i.email
order by i.created_at desc;
