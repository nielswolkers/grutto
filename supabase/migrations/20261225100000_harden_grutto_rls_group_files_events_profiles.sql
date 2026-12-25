-- Grutto RLS hardening: group membership, file sharing, event invitations,
-- and private-profile discoverability. Existing public-group joins and
-- owner-issued invitations remain supported.

DROP POLICY IF EXISTS "Group owners can invite members" ON public.group_members;
CREATE POLICY "Group owners can invite members"
ON public.group_members
FOR INSERT TO authenticated
WITH CHECK (
  invited_by = (select auth.uid())
  AND status = 'pending'
  AND COALESCE(request_type, 'invite') = 'invite'
  AND EXISTS (
    SELECT 1 FROM public.study_groups sg
    WHERE sg.id = group_members.group_id
      AND sg.owner_id = (select auth.uid())
  )
);

DROP POLICY IF EXISTS "Users can join public study groups" ON public.group_members;
CREATE POLICY "Users can join public study groups"
ON public.group_members
FOR INSERT TO authenticated
WITH CHECK (
  user_id = (select auth.uid())
  AND invited_by = (select auth.uid())
  AND status = 'accepted'
  AND request_type = 'join'
  AND EXISTS (
    SELECT 1 FROM public.study_groups sg
    WHERE sg.id = group_members.group_id
      AND sg.is_public IS TRUE
  )
);

DROP POLICY IF EXISTS "Invitees can update their membership status" ON public.group_members;

DROP POLICY IF EXISTS "Users can create shares for their files" ON public.file_shares;
CREATE POLICY "Users can create shares for their files"
ON public.file_shares
FOR INSERT TO authenticated
WITH CHECK (
  shared_by_user_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.files f
    WHERE f.id = file_shares.file_id
      AND f.owner_id = (select auth.uid())
      AND f.deleted_at IS NULL
  )
);

DROP POLICY IF EXISTS "Users can view shared files" ON public.files;
CREATE POLICY "Users can view shared files"
ON public.files
FOR SELECT TO authenticated
USING (
  deleted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.file_shares fs
    WHERE fs.file_id = files.id
      AND fs.shared_with_user_id = (select auth.uid())
      AND fs.shared_by_user_id = files.owner_id
  )
);

DROP POLICY IF EXISTS "Users can create invitations for their events" ON public.event_invitations;
CREATE POLICY "Users can create invitations for their events"
ON public.event_invitations
FOR INSERT TO authenticated
WITH CHECK (
  inviter_id = (select auth.uid())
  AND status = 'pending'
  AND EXISTS (
    SELECT 1 FROM public.calendar_events ce
    WHERE ce.id = event_invitations.event_id
      AND ce.user_id = (select auth.uid())
  )
);

DROP POLICY IF EXISTS "event_invitations_mutual_update" ON public.event_invitations;
CREATE POLICY "event_invitations_mutual_update"
ON public.event_invitations
AS RESTRICTIVE
FOR UPDATE TO authenticated
USING (
  invitee_id = (select auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.follows f1
    WHERE f1.follower_id = event_invitations.inviter_id
      AND f1.following_id = event_invitations.invitee_id
  )
  AND EXISTS (
    SELECT 1 FROM public.follows f2
    WHERE f2.follower_id = event_invitations.invitee_id
      AND f2.following_id = event_invitations.inviter_id
  )
)
WITH CHECK (
  invitee_id = (select auth.uid())
  AND status IN ('accepted', 'declined')
  AND EXISTS (
    SELECT 1 FROM public.calendar_events ce
    WHERE ce.id = event_invitations.event_id
      AND ce.user_id = event_invitations.inviter_id
  )
  AND EXISTS (
    SELECT 1 FROM public.follows f1
    WHERE f1.follower_id = event_invitations.inviter_id
      AND f1.following_id = event_invitations.invitee_id
  )
  AND EXISTS (
    SELECT 1 FROM public.follows f2
    WHERE f2.follower_id = event_invitations.invitee_id
      AND f2.following_id = event_invitations.inviter_id
  )
);

CREATE OR REPLACE FUNCTION public.search_profiles_for_group_invite(
  p_query text,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  user_id uuid,
  username text,
  full_name text,
  display_name text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT p.user_id, p.username, p.full_name, p.display_name, p.avatar_url
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND p.user_id <> auth.uid()
    AND length(trim(COALESCE(p_query, ''))) >= 2
    AND (
      position(lower(trim(p_query)) IN lower(COALESCE(p.username, ''))) > 0
      OR position(lower(trim(p_query)) IN lower(COALESCE(p.display_name, ''))) > 0
      OR position(lower(trim(p_query)) IN lower(COALESCE(p.full_name, ''))) > 0
    )
    AND (
      COALESCE(p.is_private, false) = false
      OR (
        EXISTS (
          SELECT 1 FROM public.follows f1
          WHERE f1.follower_id = auth.uid()
            AND f1.following_id = p.user_id
        )
        AND EXISTS (
          SELECT 1 FROM public.follows f2
          WHERE f2.follower_id = p.user_id
            AND f2.following_id = auth.uid()
        )
      )
    )
  ORDER BY
    CASE WHEN lower(COALESCE(p.username, '')) = lower(trim(p_query)) THEN 0 ELSE 1 END,
    lower(COALESCE(p.display_name, p.full_name, p.username, ''))
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
$function$;

REVOKE ALL ON FUNCTION public.search_profiles_for_group_invite(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles_for_group_invite(text, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
