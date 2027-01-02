create table if not exists public.school_directory (
  id uuid primary key default gen_random_uuid(),
  sector text not null check (sector in ('VO', 'MBO')),
  institution_code text not null,
  institution_name text not null,
  province text,
  street_name text,
  house_number text,
  postal_code text,
  city text,
  phone text,
  website text,
  education_structure text,
  source_name text not null default 'DUO Open Onderwijsdata',
  source_resource_id text not null,
  source_updated_at date,
  last_synced_at timestamptz not null default now(),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sector, institution_code)
);

create index if not exists school_directory_name_search_idx
  on public.school_directory using gin (to_tsvector('simple', coalesce(institution_name, '') || ' ' || coalesce(city, '') || ' ' || coalesce(institution_code, '')));
create index if not exists school_directory_city_idx on public.school_directory (city);
create index if not exists school_directory_code_idx on public.school_directory (institution_code);

alter table public.school_directory enable row level security;
revoke all on table public.school_directory from anon, authenticated;
grant select on table public.school_directory to anon, authenticated;
drop policy if exists "School directory is public read only" on public.school_directory;
create policy "School directory is public read only"
  on public.school_directory for select to anon, authenticated using (true);

create table if not exists public.school_auth_methods (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.school_directory(id) on delete cascade,
  provider text not null check (provider in ('azure', 'entree')),
  display_name text not null,
  status text not null default 'pending_setup' check (status in ('active', 'pending_setup', 'unavailable')),
  tenant_id text,
  scopes text[] not null default '{}'::text[],
  notes text,
  updated_at timestamptz not null default now(),
  unique (school_id, provider)
);

alter table public.school_auth_methods enable row level security;
revoke all on table public.school_auth_methods from anon, authenticated;
grant select on table public.school_auth_methods to anon, authenticated;
drop policy if exists "School login methods are public read only" on public.school_auth_methods;
create policy "School login methods are public read only"
  on public.school_auth_methods for select to anon, authenticated using (true);

create table if not exists public.school_directory_sync_status (
  id boolean primary key default true check (id = true),
  synced_at timestamptz,
  vo_count integer not null default 0,
  mbo_count integer not null default 0,
  source_updated_at date,
  last_error text
);
alter table public.school_directory_sync_status enable row level security;
revoke all on table public.school_directory_sync_status from anon, authenticated;

create table if not exists public.school_account_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  school_id uuid not null references public.school_directory(id) on delete restrict,
  provider text not null check (provider in ('azure', 'entree')),
  provider_subject text not null,
  external_email text,
  display_name text,
  tenant_id text,
  school_verified boolean not null default false,
  linked_at timestamptz not null default now(),
  last_calendar_sync_at timestamptz,
  unique (user_id, provider),
  unique (provider, provider_subject)
);
create index if not exists school_account_links_school_idx on public.school_account_links (school_id);

alter table public.school_account_links enable row level security;
revoke all on table public.school_account_links from anon, authenticated;
grant select on table public.school_account_links to authenticated;
drop policy if exists "Users can view their own school account links" on public.school_account_links;
create policy "Users can view their own school account links"
  on public.school_account_links for select to authenticated
  using ((select auth.uid()) = user_id);

alter table public.calendar_events
  add column if not exists external_provider text,
  add column if not exists external_event_id text,
  add column if not exists external_calendar_name text;

create unique index if not exists calendar_events_external_unique
  on public.calendar_events (user_id, external_provider, external_event_id)
  where external_event_id is not null;
