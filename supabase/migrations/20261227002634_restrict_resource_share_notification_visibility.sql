drop policy if exists notifications_shared_only_while_mutual on public.notifications;
create policy notifications_shared_only_while_mutual
on public.notifications
for select
to authenticated
using (
  type <> all (array['file_share'::text, 'file_shared'::text, 'studyset_share'::text, 'grade_share'::text, 'meeting_invite'::text, 'grutto_resource_share'::text])
  or (
    exists (select 1 from public.follows f1 where f1.follower_id = notifications.sender_id and f1.following_id = notifications.recipient_id)
    and exists (select 1 from public.follows f2 where f2.follower_id = notifications.recipient_id and f2.following_id = notifications.sender_id)
  )
  or (
    type = 'grutto_resource_share'
    and notifications.recipient_id = (select auth.uid())
    and exists (
      select 1
      from public.grutto_resource_shares rs
      where rs.id = notifications.resource_share_id
        and (
          rs.recipient_id = (select auth.uid())
          or (
            rs.group_id is not null
            and (
              exists (select 1 from public.study_groups sg where sg.id = rs.group_id and sg.owner_id = (select auth.uid()))
              or exists (select 1 from public.group_members gm where gm.group_id = rs.group_id and gm.user_id = (select auth.uid()) and gm.status = 'accepted')
              or exists (select 1 from public.group_admins ga where ga.group_id = rs.group_id and ga.user_id = (select auth.uid()))
            )
          )
        )
    )
  )
);
