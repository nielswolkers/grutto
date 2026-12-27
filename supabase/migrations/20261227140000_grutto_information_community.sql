do $$
declare
  v_owner_id uuid;
begin
  select user_id
    into v_owner_id
  from public.profiles
  where lower(username) = 'grutto'
  order by user_id
  limit 1;

  if v_owner_id is null then
    raise exception 'Grutto admin profile was not found; cannot create official community';
  end if;

  if not exists (
    select 1 from public.study_groups
    where lower(name) = 'grutto informatie'
  ) then
    insert into public.study_groups (name, owner_id, is_public, bio)
    values (
      'Grutto Informatie',
      v_owner_id,
      true,
      'De officiële community voor nieuws, updates en informatie over Grutto.'
    );
  end if;
end
$$;

create or replace function public.ensure_grutto_information_membership(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_group_id uuid;
  v_owner_id uuid;
begin
  select id, owner_id
    into v_group_id, v_owner_id
  from public.study_groups
  where lower(name) = 'grutto informatie'
  order by created_at asc
  limit 1;

  if v_group_id is null or p_user_id = v_owner_id then
    return;
  end if;

  insert into public.group_members (
    group_id, user_id, status, invited_by, responded_at, request_type
  )
  values (
    v_group_id, p_user_id, 'accepted', p_user_id, now(), 'invite'
  )
  on conflict (group_id, user_id) do update
    set status = 'accepted',
        responded_at = coalesce(public.group_members.responded_at, now()),
        request_type = 'invite';
end;
$$;

create or replace function public.add_new_users_to_grutto_information()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  perform public.ensure_grutto_information_membership(new.id);
  return new;
end;
$$;

drop trigger if exists add_new_users_to_grutto_information on auth.users;
create trigger add_new_users_to_grutto_information
after insert on auth.users
for each row
execute function public.add_new_users_to_grutto_information();

do $$
declare
  v_user_id uuid;
begin
  for v_user_id in select id from auth.users loop
    perform public.ensure_grutto_information_membership(v_user_id);
  end loop;
end
$$;

create or replace function public.prevent_grutto_information_self_leave()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_group_id uuid;
begin
  select id into v_group_id
  from public.study_groups
  where lower(name) = 'grutto informatie'
  order by created_at asc
  limit 1;

  if old.group_id = v_group_id and auth.uid() = old.user_id then
    if tg_op = 'DELETE' then
      raise exception 'Je kunt de officiële Grutto Informatie-community niet verlaten.';
    end if;

    if new.group_id is distinct from old.group_id
       or new.user_id is distinct from old.user_id
       or new.status is distinct from 'accepted' then
      raise exception 'Je kunt het verplichte lidmaatschap van Grutto Informatie niet wijzigen.';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_grutto_information_self_leave on public.group_members;
create trigger prevent_grutto_information_self_leave
before delete or update of group_id, user_id, status
on public.group_members
for each row
execute function public.prevent_grutto_information_self_leave();
