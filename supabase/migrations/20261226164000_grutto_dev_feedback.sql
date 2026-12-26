begin;

create table if not exists public.grutto_dev_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  error_message text not null,
  error_source text not null check (
    error_source in (
      'sonner-toast',
      'shadcn-toast',
      'window-error',
      'unhandled-rejection',
      'react-error-boundary',
      'exam-ai-chat'
    )
  ),
  error_name text,
  error_code text,
  route text,
  stack_trace text,
  component_stack text,
  browser_user_agent text,
  browser_online boolean,
  created_at timestamptz not null default now()
);

alter table public.grutto_dev_feedback enable row level security;

revoke all on public.grutto_dev_feedback from anon, authenticated;
grant insert on public.grutto_dev_feedback to authenticated;
grant select, insert, update, delete on public.grutto_dev_feedback to service_role;

drop policy if exists grutto_dev_feedback_insert_own
  on public.grutto_dev_feedback;

create policy grutto_dev_feedback_insert_own
  on public.grutto_dev_feedback
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create index if not exists grutto_dev_feedback_created_idx
  on public.grutto_dev_feedback (created_at desc);

create index if not exists grutto_dev_feedback_source_created_idx
  on public.grutto_dev_feedback (error_source, created_at desc);

comment on table public.grutto_dev_feedback is
  'Private reports submitted by Grutto users to help Grutto developers investigate app errors. Users may insert only their own report; only service-role developers can read reports.';

commit;
