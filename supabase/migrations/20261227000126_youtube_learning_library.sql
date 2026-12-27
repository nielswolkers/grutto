create table if not exists public.youtube_channels (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  youtube_username text,
  youtube_url text not null unique,
  youtube_channel_id text,
  subject_names text[] not null default '{}'::text[],
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.youtube_channels enable row level security;
grant select on public.youtube_channels to authenticated;

drop policy if exists "Authenticated users can view YouTube channel catalog" on public.youtube_channels;
create policy "Authenticated users can view YouTube channel catalog"
  on public.youtube_channels
  for select
  to authenticated
  using (true);

create table if not exists public.youtube_topic_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid references public.subjects(id) on delete set null,
  channel_id uuid references public.youtube_channels(id) on delete cascade,
  video_id text,
  keyword text,
  scope text not null default 'video'
    check (scope in ('video', 'platform')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint youtube_topic_rules_scope_target_check check (
    (scope = 'video' and video_id is not null)
    or
    (scope = 'platform' and video_id is null and channel_id is null and nullif(btrim(keyword), '') is not null)
  )
);

create index if not exists youtube_topic_rules_user_scope_idx
  on public.youtube_topic_rules (user_id, scope, channel_id, video_id);
create index if not exists youtube_topic_rules_keyword_idx
  on public.youtube_topic_rules (user_id, lower(keyword))
  where scope = 'platform';

alter table public.youtube_topic_rules enable row level security;
grant select, insert, update, delete on public.youtube_topic_rules to authenticated;

drop policy if exists "Users can view their own YouTube topic rules" on public.youtube_topic_rules;
create policy "Users can view their own YouTube topic rules"
  on public.youtube_topic_rules for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own YouTube topic rules" on public.youtube_topic_rules;
create policy "Users can create their own YouTube topic rules"
  on public.youtube_topic_rules for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own YouTube topic rules" on public.youtube_topic_rules;
create policy "Users can update their own YouTube topic rules"
  on public.youtube_topic_rules for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own YouTube topic rules" on public.youtube_topic_rules;
create policy "Users can delete their own YouTube topic rules"
  on public.youtube_topic_rules for delete to authenticated
  using ((select auth.uid()) = user_id);

insert into public.youtube_channels
  (name, youtube_username, youtube_url, youtube_channel_id, subject_names, sort_order)
values
  ('Math with Menno', '@MathwithMenno', 'https://www.youtube.com/@MathwithMenno', null, array['Wiskunde'], 1),
  ('Wiskunde met Bob Pruiksma', '@wiskundemetbobpruiksma9766', 'https://www.youtube.com/@wiskundemetbobpruiksma9766', null, array['Wiskunde'], 2),
  ('Meneer Wietsma', '@MeneerWietsma', 'https://www.youtube.com/c/meneerwietsma', 'UCwYyMhtIV3naNx_AZTEZqSA', array['Natuurkunde'], 3),
  ('Ralph Meulenbroeks', null, 'https://www.youtube.com/channel/UC60v3qy9ggEqzKXZfgRP6vg', 'UC60v3qy9ggEqzKXZfgRP6vg', array['Natuurkunde'], 4),
  ('KEMIA', '@kemia', 'https://www.youtube.com/@kemia', null, array['Scheikunde'], 5),
  ('Your Biology NL', '@YourBiologyNL', 'https://www.youtube.com/@YourBiologyNL', null, array['Biologie'], 6),
  ('NGbiologie', 'NGbiologie', 'https://www.youtube.com/user/NGbiologie', null, array['Biologie'], 7),
  ('Amoeba Sisters', '@AmoebaSisters', 'https://www.youtube.com/@AmoebaSisters', null, array['Biologie'], 8),
  ('JorCademy', '@JorCademy', 'https://www.youtube.com/@JorCademy', null, array['Informatica'], 9),
  ('Economie Academy', 'FrankEconomie', 'https://www.youtube.com/user/FrankEconomie', null, array['Economie', 'Bedrijfseconomie'], 10),
  ('Meester Patrick', '@MeesterPatrick', 'https://www.youtube.com/@MeesterPatrick', null, array['Economie', 'Bedrijfseconomie'], 11),
  ('OsAcademie', 'OsAcademie', 'https://www.youtube.com/user/OsAcademie', null, array['Economie', 'Bedrijfseconomie'], 12),
  ('Seneca Burgerschap', '@SenecaBurgerschap', 'https://www.youtube.com/@SenecaBurgerschap', null, array['Maatschappijwetenschappen'], 13),
  ('Aardrijkskunde Kennisclips', null, 'https://www.youtube.com/channel/UC27uTOwh2cfW8lJomJck-iA', 'UC27uTOwh2cfW8lJomJck-iA', array['Aardrijkskunde'], 14),
  ('JORTgeschiedenis', '@jortgeschiedenis', 'https://www.youtube.com/@jortgeschiedenis', null, array['Geschiedenis'], 15),
  ('Arnoud Kuijpers', '@ArnoudKuijpers', 'https://www.youtube.com/@ArnoudKuijpers', null, array['Nederlands'], 16),
  ('EngelsAcademie', '@engelsacademie', 'https://www.youtube.com/@engelsacademie', null, array['Engels'], 17),
  ('24Dornier', '24Dornier', 'https://www.youtube.com/user/24Dornier', null, array['Duits'], 18)
on conflict (youtube_url) do update set
  name = excluded.name,
  youtube_username = excluded.youtube_username,
  youtube_channel_id = excluded.youtube_channel_id,
  subject_names = excluded.subject_names,
  sort_order = excluded.sort_order,
  updated_at = now();
