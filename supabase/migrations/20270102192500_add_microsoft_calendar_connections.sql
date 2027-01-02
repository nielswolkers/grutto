create table if not exists public.microsoft_calendar_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider_subject text not null,
  external_email text,
  display_name text,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz
);

create unique index if not exists microsoft_calendar_connections_provider_subject_uidx
  on public.microsoft_calendar_connections (provider_subject);

alter table public.microsoft_calendar_connections enable row level security;
revoke all on table public.microsoft_calendar_connections from anon, authenticated;
grant select, delete on table public.microsoft_calendar_connections to authenticated;

drop policy if exists "Users can view their own Microsoft calendar connection"
  on public.microsoft_calendar_connections;
create policy "Users can view their own Microsoft calendar connection"
  on public.microsoft_calendar_connections
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can disconnect their own Microsoft calendar"
  on public.microsoft_calendar_connections;
create policy "Users can disconnect their own Microsoft calendar"
  on public.microsoft_calendar_connections
  for delete to authenticated
  using ((select auth.uid()) = user_id);
