
-- Direct clients may not mint group-post or mention notifications.
-- These are emitted by SECURITY DEFINER triggers after a real message insert.
DROP POLICY IF EXISTS "Users can create notifications for verified actions" ON public.notifications;
CREATE POLICY "Users can create notifications for verified actions"
ON public.notifications
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (select auth.uid())
  AND CASE type
    WHEN 'group_invite' THEN EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = notifications.group_id
        AND gm.user_id = notifications.recipient_id
        AND gm.invited_by = notifications.sender_id
        AND gm.status = 'pending'
        AND gm.request_type IS DISTINCT FROM 'request'
    )
    WHEN 'group_added' THEN EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = notifications.group_id
        AND gm.user_id = notifications.recipient_id
        AND gm.invited_by = notifications.sender_id
        AND gm.status = 'accepted'
    )
    WHEN 'group_response' THEN EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = notifications.group_id
        AND gm.user_id = notifications.sender_id
        AND gm.invited_by = notifications.recipient_id
        AND gm.status IN ('accepted','declined')
    )
    WHEN 'group_post' THEN false
    WHEN 'mention' THEN false
    WHEN 'follow_request' THEN EXISTS (
      SELECT 1 FROM public.follow_requests fr
      WHERE fr.requester_id = notifications.sender_id
        AND fr.target_id = notifications.recipient_id
        AND fr.status = 'pending'
    )
    WHEN 'new_follower' THEN EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = notifications.sender_id
        AND f.following_id = notifications.recipient_id
    )
    WHEN 'file_share' THEN EXISTS (
      SELECT 1 FROM public.file_shares fs
      JOIN public.files f ON f.id = fs.file_id
      WHERE fs.file_id = notifications.file_id
        AND fs.shared_by_user_id = notifications.sender_id
        AND fs.shared_with_user_id = notifications.recipient_id
        AND f.owner_id = notifications.sender_id
    )
    WHEN 'file_shared' THEN EXISTS (
      SELECT 1 FROM public.file_shares fs
      JOIN public.files f ON f.id = fs.file_id
      WHERE fs.file_id = notifications.file_id
        AND fs.shared_by_user_id = notifications.sender_id
        AND fs.shared_with_user_id = notifications.recipient_id
        AND f.owner_id = notifications.sender_id
    )
    WHEN 'studyset_share' THEN EXISTS (
      SELECT 1 FROM public.study_set_shares ss
      WHERE ss.shared_by_user_id = notifications.sender_id
        AND ss.shared_with_user_id = notifications.recipient_id
    )
    WHEN 'grade_share' THEN (
      EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = notifications.sender_id AND f1.following_id = notifications.recipient_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = notifications.recipient_id AND f2.following_id = notifications.sender_id
      )
    )
    WHEN 'meeting_invite' THEN EXISTS (
      SELECT 1 FROM public.event_invitations ei
      WHERE ei.inviter_id = notifications.sender_id
        AND ei.invitee_id = notifications.recipient_id
        AND ei.status = 'pending'
    )
    WHEN 'meeting_response' THEN EXISTS (
      SELECT 1 FROM public.event_invitations ei
      WHERE ei.invitee_id = notifications.sender_id
        AND ei.inviter_id = notifications.recipient_id
        AND ei.status IN ('accepted','declined')
    )
    WHEN 'admin_request' THEN EXISTS (
      SELECT 1 FROM public.group_admin_requests ar
      WHERE ar.requester_id = notifications.sender_id
        AND ar.target_admin_id = notifications.recipient_id
        AND ar.status = 'pending'
    )
    WHEN 'calendar_connected' THEN notifications.recipient_id = notifications.sender_id
    WHEN 'spotify_connected' THEN notifications.recipient_id = notifications.sender_id
    ELSE false
  END
);
NOTIFY pgrst, 'reload schema';
