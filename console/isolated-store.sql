-- Apply only to a separately approved isolated Supabase project.
create table public.culi_console_state (
  id text primary key check (id = 'console'),
  version bigint not null default 0,
  state jsonb not null
);
alter table public.culi_console_state enable row level security;
revoke all on public.culi_console_state from public, anon, authenticated;
grant select, update on public.culi_console_state to service_role;
insert into public.culi_console_state values
  ('console', 0, '{"invites":[],"drafts":[],"audit":[],"limits":{}}'::jsonb);
