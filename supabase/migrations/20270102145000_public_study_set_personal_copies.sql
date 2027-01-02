alter table public.study_sets
  add column if not exists copied_from_set_id uuid
  references public.study_sets(id) on delete set null;

create index if not exists study_sets_copied_from_idx
  on public.study_sets(copied_from_set_id)
  where copied_from_set_id is not null;

create unique index if not exists study_sets_owner_source_copy_unique
  on public.study_sets(owner_id, copied_from_set_id)
  where copied_from_set_id is not null;

create or replace function public.save_public_study_set_copy(p_source_set_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_source public.study_sets%rowtype;
  v_copy_id uuid;
begin
  if v_user_id is null then raise exception 'Je moet ingelogd zijn om een studieset te bewaren.' using errcode = '42501'; end if;
  select * into v_source from public.study_sets where id = p_source_set_id and is_public = true for share;
  if not found then raise exception 'Deze openbare studieset is niet (meer) beschikbaar.' using errcode = 'P0002'; end if;
  if v_source.owner_id = v_user_id then raise exception 'Je bent al eigenaar van deze studieset.'; end if;
  select id into v_copy_id from public.study_sets where owner_id = v_user_id and copied_from_set_id = p_source_set_id;
  if v_copy_id is not null then return v_copy_id; end if;
  if (select count(*) from public.study_cards where set_id = p_source_set_id) < 2 then
    raise exception 'Deze studieset bevat niet genoeg kaarten om te bewaren.';
  end if;

  insert into public.study_sets (
    owner_id, title, description, emoji, color, subject_id, is_public, method_id, textbook_id, copied_from_set_id
  ) values (
    v_user_id, v_source.title, coalesce(v_source.description, ''), coalesce(v_source.emoji, '📚'),
    coalesce(v_source.color, 'indigo'), null, false, v_source.method_id, v_source.textbook_id, p_source_set_id
  )
  on conflict (owner_id, copied_from_set_id) where copied_from_set_id is not null
  do nothing returning id into v_copy_id;

  if v_copy_id is null then
    select id into v_copy_id from public.study_sets where owner_id = v_user_id and copied_from_set_id = p_source_set_id;
    return v_copy_id;
  end if;

  insert into public.study_cards (set_id, term, definition, position)
  select v_copy_id, term, definition, position from public.study_cards where set_id = p_source_set_id order by position;
  return v_copy_id;
end;
$$;

create or replace function public.sync_study_set_copies(p_source_set_id uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user_id uuid := auth.uid();
  v_source public.study_sets%rowtype;
  v_copy record;
  v_synced integer := 0;
begin
  if v_user_id is null then raise exception 'Je moet ingelogd zijn.' using errcode = '42501'; end if;
  select * into v_source from public.study_sets where id = p_source_set_id and owner_id = v_user_id for share;
  if not found then raise exception 'Alleen de eigenaar kan kopieën bijwerken.' using errcode = '42501'; end if;

  for v_copy in select id from public.study_sets where copied_from_set_id = p_source_set_id loop
    update public.study_sets set title = v_source.title, description = coalesce(v_source.description, ''),
      emoji = coalesce(v_source.emoji, '📚'), color = coalesce(v_source.color, 'indigo'),
      method_id = v_source.method_id, textbook_id = v_source.textbook_id
    where id = v_copy.id;
    delete from public.study_cards where set_id = v_copy.id;
    insert into public.study_cards (set_id, term, definition, position)
    select v_copy.id, term, definition, position from public.study_cards
    where set_id = p_source_set_id order by position;
    v_synced := v_synced + 1;
  end loop;
  return v_synced;
end;
$$;

revoke all on function public.save_public_study_set_copy(uuid) from public, anon;
grant execute on function public.save_public_study_set_copy(uuid) to authenticated;
revoke all on function public.sync_study_set_copies(uuid) from public, anon;
grant execute on function public.sync_study_set_copies(uuid) to authenticated;
