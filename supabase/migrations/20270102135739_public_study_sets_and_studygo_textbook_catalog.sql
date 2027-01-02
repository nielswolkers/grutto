create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

create table if not exists public.study_textbook_methods (
  id text primary key, subject_name text not null, method_name text not null, source_url text not null,
  source_name text not null default 'StudyGo publieke boekencatalogus', sort_order integer not null default 0,
  is_active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint study_textbook_methods_name_unique unique (subject_name, method_name)
);
create table if not exists public.study_textbooks (
  id uuid primary key default gen_random_uuid(),
  method_id text not null references public.study_textbook_methods(id) on delete cascade,
  title text not null, education_level text not null, grade_scope text not null, edition text not null, source_url text not null,
  sort_order integer not null default 0, is_active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint study_textbooks_variant_unique unique (method_id, education_level, grade_scope, edition)
);

alter table public.study_sets
  add column if not exists is_public boolean not null default false,
  add column if not exists method_id text references public.study_textbook_methods(id) on delete set null,
  add column if not exists textbook_id uuid references public.study_textbooks(id) on delete set null;
alter table public.study_sets alter column is_public set default false;
update public.study_sets set is_public = false where is_public is null;
alter table public.study_sets alter column is_public set not null;

create index if not exists study_sets_owner_updated_idx on public.study_sets (owner_id, updated_at desc);
create index if not exists study_sets_public_updated_idx on public.study_sets (updated_at desc) where is_public = true;
create index if not exists study_sets_title_trgm_idx on public.study_sets using gin (title extensions.gin_trgm_ops);
create index if not exists study_sets_description_trgm_idx on public.study_sets using gin (description extensions.gin_trgm_ops);
create index if not exists study_cards_set_id_idx on public.study_cards (set_id);
create index if not exists study_cards_term_trgm_idx on public.study_cards using gin (term extensions.gin_trgm_ops);
create index if not exists study_cards_definition_trgm_idx on public.study_cards using gin (definition extensions.gin_trgm_ops);
create index if not exists study_textbooks_method_sort_idx on public.study_textbooks (method_id, sort_order, edition);

alter table public.study_textbook_methods enable row level security;
alter table public.study_textbooks enable row level security;
drop policy if exists "Authenticated users can view textbook methods" on public.study_textbook_methods;
create policy "Authenticated users can view textbook methods" on public.study_textbook_methods for select to authenticated using (is_active = true);
drop policy if exists "Authenticated users can view textbooks" on public.study_textbooks;
create policy "Authenticated users can view textbooks" on public.study_textbooks for select to authenticated
using (is_active = true and exists (select 1 from public.study_textbook_methods m where m.id = study_textbooks.method_id and m.is_active = true));
grant select on public.study_textbook_methods, public.study_textbooks to authenticated;

drop policy if exists "Users can view owned and live shared study sets" on public.study_sets;
create policy "Users can view owned and live shared study sets" on public.study_sets for select to authenticated using (
 is_public = true or owner_id = (select auth.uid()) or (
  exists (select 1 from public.study_set_shares sh where sh.set_id = study_sets.id
   and sh.shared_by_user_id = study_sets.owner_id and sh.shared_with_user_id = (select auth.uid()) and sh.share_mode = 'live'
   and exists (select 1 from public.follows f1 where f1.follower_id = sh.shared_by_user_id and f1.following_id = sh.shared_with_user_id)
   and exists (select 1 from public.follows f2 where f2.follower_id = sh.shared_with_user_id and f2.following_id = sh.shared_by_user_id)
  ) or has_live_study_set_group_access(id)
 )
);
drop policy if exists "study_sets_require_owner_or_mutual_share" on public.study_sets;
create policy "study_sets_require_owner_or_mutual_share" on public.study_sets as restrictive for select to authenticated using (
 is_public = true or owner_id = (select auth.uid()) or (
  exists (select 1 from public.study_set_shares sh where sh.set_id = study_sets.id
   and sh.shared_by_user_id = study_sets.owner_id and sh.shared_with_user_id = (select auth.uid()) and sh.share_mode = 'live'
   and exists (select 1 from public.follows f1 where f1.follower_id = sh.shared_by_user_id and f1.following_id = sh.shared_with_user_id)
   and exists (select 1 from public.follows f2 where f2.follower_id = sh.shared_with_user_id and f2.following_id = sh.shared_by_user_id)
  ) or has_live_study_set_group_access(id)
 )
);

create or replace function public.guard_study_set_public_visibility()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
 if new.is_public is distinct from old.is_public and old.owner_id is distinct from (select auth.uid()) then
  raise exception 'Alleen de eigenaar kan de openbare status van een studieset wijzigen.' using errcode = '42501';
 end if;
 return new;
end;
$$;
drop trigger if exists study_sets_public_visibility_owner_only on public.study_sets;
create trigger study_sets_public_visibility_owner_only before update of is_public on public.study_sets
for each row execute function public.guard_study_set_public_visibility();

create or replace function public.ensure_study_set_textbook_method_match()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare catalog_method_id text;
begin
 if new.textbook_id is null then return new; end if;
 select b.method_id into catalog_method_id from public.study_textbooks b where b.id = new.textbook_id;
 if catalog_method_id is null then raise exception 'Het geselecteerde lesboek bestaat niet (meer).' using errcode = '23503'; end if;
 if new.method_id is null then new.method_id := catalog_method_id;
 elsif new.method_id <> catalog_method_id then raise exception 'Het geselecteerde lesboek hoort niet bij de gekozen lesmethode.' using errcode = '23514';
 end if;
 return new;
end;
$$;
drop trigger if exists study_sets_textbook_method_consistency on public.study_sets;
create trigger study_sets_textbook_method_consistency before insert or update of method_id, textbook_id on public.study_sets
for each row execute function public.ensure_study_set_textbook_method_match();

insert into public.study_textbook_methods (id,subject_name,method_name,source_url,sort_order) values
('wiskunde-getal-en-ruimte','Wiskunde','Getal en Ruimte','https://studygo.com/nl/alle-boeken/',10),
('wiskunde-moderne-wiskunde','Wiskunde','Moderne Wiskunde','https://studygo.com/nl/alle-boeken/',20),
('engels-stepping-stones','Engels','Stepping Stones','https://studygo.com/nl/alle-boeken/',10),
('engels-all-right','Engels','All right!','https://studygo.com/nl/alle-boeken/',20),
('engels-new-interface','Engels','New Interface','https://studygo.com/nl/alle-boeken/',30),
('engels-of-course','Engels','Of Course!','https://studygo.com/nl/alle-boeken/',40),
('nederlands-nieuw-nederlands','Nederlands','Nieuw Nederlands','https://studygo.com/nl/alle-boeken/',10),
('nederlands-talent','Nederlands','Talent','https://studygo.com/nl/alle-boeken/',20),
('nederlands-op-niveau','Nederlands','Op Niveau','https://studygo.com/nl/alle-boeken/',30),
('frans-daccord','Frans','D’accord!','https://studygo.com/nl/alle-boeken/',10),
('frans-grandes-lignes','Frans','Grandes Lignes','https://studygo.com/nl/alle-boeken/',20),
('frans-libre-service-junior','Frans','Libre Service Junior','https://studygo.com/nl/lesmethodes/',30),
('biologie-biologie-voor-jou','Biologie','Biologie voor jou','https://studygo.com/nl/alle-boeken/',10),
('biologie-nectar','Biologie','Nectar','https://studygo.com/nl/alle-boeken/',20),
('nask-nova','Natuurkunde/Scheikunde','Nova','https://studygo.com/nl/alle-boeken/',10),
('nask-overal-nask','Natuurkunde/Scheikunde','Overal NaSk','https://studygo.com/nl/alle-boeken/',20),
('natuurkunde-overal','Natuurkunde','Overal Natuurkunde','https://studygo.com/nl/alle-boeken/',10),
('natuurkunde-nova','Natuurkunde','Nova','https://studygo.com/nl/alle-boeken/',20),
('economie-pincode','Economie','Pincode','https://studygo.com/nl/alle-boeken/',10),
('economie-praktische-economie','Economie','Praktische Economie','https://studygo.com/nl/alle-boeken/',20),
('economie-economisch-bekeken','Economie','Economisch Bekeken','https://studygo.com/nl/alle-boeken/',30),
('economie-lweo','Economie','LWEO','https://studygo.com/nl/alle-boeken/',40),
('geschiedenis-geschiedeniswerkplaats','Geschiedenis','Geschiedeniswerkplaats','https://studygo.com/nl/alle-boeken/',10),
('geschiedenis-memo','Geschiedenis','Memo','https://studygo.com/nl/alle-boeken/',20),
('aardrijkskunde-buitenland','Aardrijkskunde','BuiteNLand','https://studygo.com/nl/alle-boeken/',10),
('aardrijkskunde-de-geo','Aardrijkskunde','De Geo','https://studygo.com/nl/alle-boeken/',20),
('duits-trabitour','Duits','TrabiTour','https://studygo.com/nl/lesmethodes/',10),
('duits-neue-kontakte','Duits','Neue Kontakte','https://studygo.com/nl/lesmethodes/',20),
('duits-na-klar','Duits','Na Klar!','https://studygo.com/nl/lesmethodes/',30),
('duits-salzgitter-heute','Duits','Salzgitter Heute','https://studygo.com/nl/lesmethodes/',40),
('slim-leren-slim-jezelf-zijn','Slim leren','Slim jezelf zijn','https://studygo.com/nl/lesmethodes/',10)
on conflict(id) do update set subject_name=excluded.subject_name,method_name=excluded.method_name,source_url=excluded.source_url,sort_order=excluded.sort_order,is_active=true,updated_at=now();

insert into public.study_textbooks(method_id,title,education_level,grade_scope,edition,source_url,sort_order) values
('wiskunde-moderne-wiskunde','Moderne Wiskunde','vmbo-t, havo en vwo','Alle leerjaren','12e editie','https://studygo.com/nl/alle-boeken/',10),
('wiskunde-moderne-wiskunde','Moderne Wiskunde','vmbo-t, havo en vwo','Alle leerjaren','13e editie','https://studygo.com/nl/alle-boeken/',20),
('wiskunde-getal-en-ruimte','Getal en Ruimte','vmbo-t, havo en vwo','vmbo-t 1–4 · havo 1–5 · vwo 1–6','10e editie','https://studygo.com/nl/alle-boeken/',10),
('wiskunde-getal-en-ruimte','Getal en Ruimte','vmbo-t, havo en vwo','vmbo-t 1–4 · havo 1–5 · vwo 1–6','12e editie','https://studygo.com/nl/alle-boeken/',20),
('wiskunde-getal-en-ruimte','Getal en Ruimte','vmbo-t, havo en vwo','vmbo-t 1–4 · havo 1–5 · vwo 1–6','13e editie','https://studygo.com/nl/alle-boeken/',30),
('engels-all-right','All right!','vmbo-t, havo en vwo','Alle leerjaren','2e editie','https://studygo.com/nl/alle-boeken/',10),
('engels-all-right','All right!','vmbo-t, havo en vwo','Alle leerjaren','3e editie','https://studygo.com/nl/alle-boeken/',20),
('engels-new-interface','New Interface','vmbo-t, havo en vwo','Onderbouw','3e editie','https://studygo.com/nl/alle-boeken/',10),
('engels-stepping-stones','Stepping Stones','vmbo-t, havo en vwo','Alle leerjaren','5e editie','https://studygo.com/nl/alle-boeken/',10),
('engels-stepping-stones','Stepping Stones','vmbo-t, havo en vwo','Alle leerjaren','6e editie','https://studygo.com/nl/alle-boeken/',20),
('engels-stepping-stones','Stepping Stones','vmbo-t, havo en vwo','Alle leerjaren','7e editie','https://studygo.com/nl/alle-boeken/',30),
('engels-of-course','Of Course!','havo en vwo','Bovenbouw','4e editie','https://studygo.com/nl/alle-boeken/',10),
('engels-of-course','Of Course!','havo en vwo','Bovenbouw','5e editie','https://studygo.com/nl/alle-boeken/',20),
('nederlands-nieuw-nederlands','Nieuw Nederlands','vmbo-t, havo en vwo','Alle leerjaren','6e editie','https://studygo.com/nl/alle-boeken/',10),
('nederlands-nieuw-nederlands','Nieuw Nederlands','vmbo-t, havo en vwo','Alle leerjaren','7e editie','https://studygo.com/nl/alle-boeken/',20),
('nederlands-talent','Talent','vmbo-t, havo en vwo','Alle leerjaren','3e editie','https://studygo.com/nl/alle-boeken/',10),
('nederlands-op-niveau','Op Niveau','vmbo-t, havo en vwo','Alle leerjaren','2e editie','https://studygo.com/nl/alle-boeken/',10),
('frans-daccord','D’accord!','vmbo-t, havo en vwo','Onderbouw','3e editie','https://studygo.com/nl/alle-boeken/',10),
('frans-grandes-lignes','Grandes Lignes','vmbo-t, havo en vwo','Onderbouw','6e editie','https://studygo.com/nl/alle-boeken/',10),
('frans-libre-service-junior','Libre Service','vmbo-t, havo en vwo','Onderbouw','1e editie','https://studygo.com/nl/alle-boeken/',10),
('biologie-biologie-voor-jou','Biologie voor jou','vmbo-t, havo en vwo','Alle leerjaren','7e editie','https://studygo.com/nl/alle-boeken/',10),
('biologie-biologie-voor-jou','Biologie voor jou','vmbo-t, havo en vwo','Alle leerjaren','8e editie','https://studygo.com/nl/alle-boeken/',20),
('biologie-nectar','Nectar','vmbo-t, havo en vwo','Alle leerjaren','4e editie','https://studygo.com/nl/alle-boeken/',10),
('biologie-nectar','Nectar','vmbo-t, havo en vwo','Alle leerjaren','5e editie','https://studygo.com/nl/alle-boeken/',20),
('nask-nova','Nova','vmbo-t, havo en vwo','Alle leerjaren','5e editie','https://studygo.com/nl/alle-boeken/',10),
('nask-overal-nask','Overal NaSk','vmbo-t, havo en vwo','Onderbouw','5e editie','https://studygo.com/nl/alle-boeken/',10),
('natuurkunde-overal','Overal natuurkunde','vmbo-t, havo en vwo','Alle leerjaren','5e editie','https://studygo.com/nl/alle-boeken/',10),
('natuurkunde-nova','Nova','havo en vwo','Leerjaar 3–4','5e editie','https://studygo.com/nl/alle-boeken/',10),
('economie-praktische-economie','Praktische Economie','havo en vwo','Bovenbouw','6e editie','https://studygo.com/nl/alle-boeken/',10),
('economie-lweo','LWEO','havo en vwo','Bovenbouw','1e editie','https://studygo.com/nl/alle-boeken/',10),
('economie-pincode','Pincode','vmbo-t','Bovenbouw','7e editie','https://studygo.com/nl/alle-boeken/',10),
('economie-economisch-bekeken','Economisch Bekeken','vmbo-t','Bovenbouw','7e editie','https://studygo.com/nl/alle-boeken/',10),
('economie-economisch-bekeken','Economisch Bekeken','vmbo-t','Bovenbouw','9e editie','https://studygo.com/nl/alle-boeken/',20),
('geschiedenis-geschiedeniswerkplaats','Geschiedeniswerkplaats','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','3e editie','https://studygo.com/nl/alle-boeken/',10),
('geschiedenis-memo','Memo','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','5e editie','https://studygo.com/nl/alle-boeken/',10),
('aardrijkskunde-buitenland','BuiteNLand','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','3e editie','https://studygo.com/nl/alle-boeken/',10),
('aardrijkskunde-buitenland','BuiteNLand','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','4e editie','https://studygo.com/nl/alle-boeken/',20),
('aardrijkskunde-buitenland','BuiteNLand','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','5e editie','https://studygo.com/nl/alle-boeken/',30),
('aardrijkskunde-de-geo','De Geo','vmbo-t, havo en vwo','vmbo-t 1–2 · havo 1–3 · vwo 1–3','10e editie','https://studygo.com/nl/alle-boeken/',10)
on conflict(method_id,education_level,grade_scope,edition) do update set title=excluded.title,source_url=excluded.source_url,sort_order=excluded.sort_order,is_active=true,updated_at=now();
