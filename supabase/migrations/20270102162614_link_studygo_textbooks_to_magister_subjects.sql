-- Link the StudyGo textbook catalog to Magister and manual Grutto subjects.
begin;

create table if not exists public.study_textbook_subjects (
  id text primary key,
  subject_name text not null unique,
  magister_aliases text[] not null default '{}'::text[],
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.study_textbook_subjects (id, subject_name, magister_aliases, sort_order, is_active)
values
  ('aardrijkskunde', 'Aardrijkskunde', array['Aardrijkskunde','Geografie']::text[], 10, true),
  ('biologie', 'Biologie', array['Biologie']::text[], 20, true),
  ('duits', 'Duits', array['Duits']::text[], 30, true),
  ('economie', 'Economie', array['Economie']::text[], 40, true),
  ('engels', 'Engels', array['Engels']::text[], 50, true),
  ('frans', 'Frans', array['Frans']::text[], 60, true),
  ('geschiedenis', 'Geschiedenis', array['Geschiedenis']::text[], 70, true),
  ('natuurkunde', 'Natuurkunde', array['Natuurkunde','Physics']::text[], 80, true),
  ('nask', 'Natuurkunde/Scheikunde', array['Natuurkunde/Scheikunde','NaSk','NaSk 1','NaSk 2']::text[], 90, true),
  ('nederlands', 'Nederlands', array['Nederlands']::text[], 100, true),
  ('slim-leren', 'Slim leren', '{}'::text[], 110, true),
  ('wiskunde', 'Wiskunde', array['Wiskunde','Wiskunde A','Wiskunde B','Wiskunde C','Wiskunde D']::text[], 120, true)
on conflict (id) do update
set subject_name = excluded.subject_name,
    magister_aliases = excluded.magister_aliases,
    sort_order = excluded.sort_order,
    is_active = excluded.is_active,
    updated_at = now();

alter table public.study_textbook_methods
  add column if not exists subject_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'study_textbook_methods_subject_id_fkey'
      and conrelid = 'public.study_textbook_methods'::regclass
  ) then
    alter table public.study_textbook_methods
      add constraint study_textbook_methods_subject_id_fkey
      foreign key (subject_id) references public.study_textbook_subjects(id) on delete restrict;
  end if;
end
$$;

update public.study_textbook_methods m
set subject_id = s.id
from public.study_textbook_subjects s
where lower(btrim(m.subject_name)) = lower(btrim(s.subject_name))
  and m.subject_id is distinct from s.id;

alter table public.study_textbook_methods
  alter column subject_id set not null;

create index if not exists study_textbook_methods_subject_id_idx
  on public.study_textbook_methods (subject_id, sort_order);

alter table public.study_textbooks
  add column if not exists cover_url text,
  add column if not exists cover_source_url text,
  add column if not exists cover_storage_path text,
  add column if not exists studygo_page_url text;

alter table public.subjects
  add column if not exists study_textbook_subject_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'subjects_study_textbook_subject_id_fkey'
      and conrelid = 'public.subjects'::regclass
  ) then
    alter table public.subjects
      add constraint subjects_study_textbook_subject_id_fkey
      foreign key (study_textbook_subject_id)
      references public.study_textbook_subjects(id) on delete set null;
  end if;
end
$$;

update public.subjects sub
set study_textbook_subject_id = s.id
from public.study_textbook_subjects s
where s.is_active
  and (
    lower(btrim(sub.name)) = lower(btrim(s.subject_name))
    or exists (
      select 1
      from unnest(s.magister_aliases) as alias_name
      where lower(btrim(alias_name)) = lower(btrim(sub.name))
    )
  )
  and sub.study_textbook_subject_id is distinct from s.id;

create index if not exists subjects_study_textbook_subject_id_idx
  on public.subjects (study_textbook_subject_id)
  where study_textbook_subject_id is not null;

create schema if not exists private;

create or replace function private.sync_subject_study_textbook_subject()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.study_textbook_subject_id := null;

  select s.id
    into new.study_textbook_subject_id
  from public.study_textbook_subjects s
  where s.is_active
    and (
      lower(btrim(new.name)) = lower(btrim(s.subject_name))
      or exists (
        select 1
        from unnest(s.magister_aliases) as alias_name
        where lower(btrim(alias_name)) = lower(btrim(new.name))
      )
    )
  order by
    case when lower(btrim(new.name)) = lower(btrim(s.subject_name)) then 0 else 1 end,
    s.sort_order
  limit 1;

  return new;
end;
$$;

drop trigger if exists subjects_sync_study_textbook_subject on public.subjects;
create trigger subjects_sync_study_textbook_subject
before insert or update of name
on public.subjects
for each row
execute function private.sync_subject_study_textbook_subject();

alter table public.study_textbook_subjects enable row level security;

drop policy if exists "Authenticated users can view textbook subjects" on public.study_textbook_subjects;
create policy "Authenticated users can view textbook subjects"
on public.study_textbook_subjects
for select
to authenticated
using (is_active = true);

grant select on public.study_textbook_subjects to authenticated;

commit;
