create table if not exists public.grutto_resource_shares (
  id uuid primary key default gen_random_uuid(),
  resource_type text not null check (resource_type in ('youtube_video', 'scholar_thread')),
  resource_id text,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid references auth.users(id) on delete cascade,
  group_id uuid references public.study_groups(id) on delete cascade,
  title text not null,
  payload jsonb not null default '{}'::jsonb,
  shared_at timestamptz not null default now(),
  constraint grutto_resource_shares_single_target check (
    (recipient_id is not null and group_id is null)
    or (recipient_id is null and group_id is not null)
  )
);

create index if not exists grutto_resource_shares_owner_idx
  on public.grutto_resource_shares(owner_id, shared_at desc);
create index if not exists grutto_resource_shares_recipient_idx
  on public.grutto_resource_shares(recipient_id, shared_at desc);
create index if not exists grutto_resource_shares_group_idx
  on public.grutto_resource_shares(group_id, shared_at desc);

alter table public.grutto_resource_shares enable row level security;

drop policy if exists "Owners can create Grutto resource shares" on public.grutto_resource_shares;
create policy "Owners can create Grutto resource shares"
on public.grutto_resource_shares for insert to authenticated
with check (
  owner_id = auth.uid()
  and (
    (
      recipient_id is not null
      and group_id is null
      and exists (
        select 1 from public.follows f1
        join public.follows f2 on f2.follower_id = f1.following_id and f2.following_id = f1.follower_id
        where f1.follower_id = auth.uid() and f1.following_id = recipient_id
      )
    )
    or
    (
      recipient_id is null
      and group_id is not null
      and (
        exists (select 1 from public.study_groups sg where sg.id = group_id and sg.owner_id = auth.uid())
        or exists (select 1 from public.group_members gm where gm.group_id = group_id and gm.user_id = auth.uid() and gm.status = 'accepted')
        or exists (select 1 from public.group_admins ga where ga.group_id = group_id and ga.user_id = auth.uid())
      )
    )
  )
);

drop policy if exists "Recipients and group members can read shared Grutto resources" on public.grutto_resource_shares;
create policy "Recipients and group members can read shared Grutto resources"
on public.grutto_resource_shares for select to authenticated
using (
  owner_id = auth.uid()
  or recipient_id = auth.uid()
  or (
    group_id is not null
    and (
      exists (select 1 from public.study_groups sg where sg.id = group_id and sg.owner_id = auth.uid())
      or exists (select 1 from public.group_members gm where gm.group_id = group_id and gm.user_id = auth.uid() and gm.status = 'accepted')
      or exists (select 1 from public.group_admins ga where ga.group_id = group_id and ga.user_id = auth.uid())
    )
  )
);

drop policy if exists "Owners can delete shared Grutto resources" on public.grutto_resource_shares;
create policy "Owners can delete shared Grutto resources"
on public.grutto_resource_shares for delete to authenticated
using (owner_id = auth.uid());

grant select, insert, delete on public.grutto_resource_shares to authenticated;
