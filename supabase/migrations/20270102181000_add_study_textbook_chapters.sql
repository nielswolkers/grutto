create table if not exists public.study_textbook_chapters (
  id uuid primary key default gen_random_uuid(),
  textbook_id uuid not null references public.study_textbooks(id) on delete cascade,
  grade_level text not null,
  chapter_number integer not null check (chapter_number > 0),
  title text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (textbook_id, grade_level, chapter_number)
);

alter table public.study_textbook_chapters enable row level security;
revoke all on table public.study_textbook_chapters from anon, authenticated;
grant select on table public.study_textbook_chapters to authenticated;

drop policy if exists "Authenticated users can read textbook chapters" on public.study_textbook_chapters;
create policy "Authenticated users can read textbook chapters"
  on public.study_textbook_chapters
  for select
  to authenticated
  using (true);

update public.study_textbooks
set cover_url = 'https://images.bookmatch.nl/omslag/9789/402/085/9789402085716/9789402085716_VRK.jpg'
where id = '7901264d-2344-42e4-892d-384b09510ce3'
  and (cover_url is null or cover_url = '');

insert into public.study_textbook_chapters
  (textbook_id, grade_level, chapter_number, title, sort_order)
values
  ('7901264d-2344-42e4-892d-384b09510ce3', '6 vwo', 17, 'DNA', 17),
  ('7901264d-2344-42e4-892d-384b09510ce3', '6 vwo', 18, 'Eiwitten', 18),
  ('7901264d-2344-42e4-892d-384b09510ce3', '6 vwo', 19, 'Sport', 19),
  ('7901264d-2344-42e4-892d-384b09510ce3', '6 vwo', 20, 'Planten', 20),
  ('7901264d-2344-42e4-892d-384b09510ce3', '6 vwo', 21, 'Afweer', 21)
on conflict (textbook_id, grade_level, chapter_number)
do update set title = excluded.title, sort_order = excluded.sort_order;
