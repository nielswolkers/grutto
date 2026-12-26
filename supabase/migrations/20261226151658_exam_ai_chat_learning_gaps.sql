begin;

create table if not exists public.exam_ai_saved_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_session_id uuid not null references public.exam_sessions(id) on delete cascade,
  exam_item_id text not null,
  question_number text not null,
  subject text not null,
  level text not null check (level in ('HAVO', 'VWO')),
  title text not null default '',
  messages jsonb not null default '[]'::jsonb,
  saved_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_ai_saved_conversations_messages_array
    check (jsonb_typeof(messages) = 'array')
);

alter table public.exam_ai_saved_conversations enable row level security;

grant select, insert, update, delete
  on public.exam_ai_saved_conversations to authenticated;

drop policy if exists exam_ai_saved_conversations_own
  on public.exam_ai_saved_conversations;

create policy exam_ai_saved_conversations_own
  on public.exam_ai_saved_conversations
  for all to authenticated
  using (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.exam_sessions es
      where es.id = exam_session_id
        and es.user_id = (select auth.uid())
    )
  )
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.exam_sessions es
      where es.id = exam_session_id
        and es.user_id = (select auth.uid())
    )
  );

create index if not exists exam_ai_saved_conversations_user_saved_idx
  on public.exam_ai_saved_conversations (user_id, saved_at desc);
create index if not exists exam_ai_saved_conversations_session_idx
  on public.exam_ai_saved_conversations (exam_session_id);

create table if not exists public.exam_ai_difficulties (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_session_id uuid references public.exam_sessions(id) on delete set null,
  exam_item_id text not null,
  question_number text not null,
  subject text not null,
  level text not null check (level in ('HAVO', 'VWO')),
  domain text,
  user_question text not null,
  learning_gap_summary text not null,
  difficulty_tags text[] not null default '{}'::text[],
  confidence text not null default 'gemiddeld'
    check (confidence in ('hoog', 'gemiddeld', 'laag')),
  created_at timestamptz not null default now()
);

alter table public.exam_ai_difficulties enable row level security;

revoke all on public.exam_ai_difficulties from anon, authenticated;
grant select on public.exam_ai_difficulties to authenticated;
grant select, insert, update, delete on public.exam_ai_difficulties to service_role;

drop policy if exists exam_ai_difficulties_own_read
  on public.exam_ai_difficulties;

create policy exam_ai_difficulties_own_read
  on public.exam_ai_difficulties
  for select to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists exam_ai_difficulties_user_created_idx
  on public.exam_ai_difficulties (user_id, created_at desc);
create index if not exists exam_ai_difficulties_user_tags_idx
  on public.exam_ai_difficulties using gin (difficulty_tags);
create index if not exists exam_ai_difficulties_session_idx
  on public.exam_ai_difficulties (exam_session_id);

commit;
