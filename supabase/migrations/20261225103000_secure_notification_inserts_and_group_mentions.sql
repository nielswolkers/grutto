
-- Restrict client-created notifications to real application actions.
-- Trusted database triggers and SECURITY DEFINER RPCs continue to insert
-- notifications for their own validated events.

DROP POLICY IF EXISTS "Users can create notifications" ON public.notifications;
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
    WHEN 'group_post' THEN EXISTS (
      SELECT 1
      FROM public.group_messages gm
      WHERE gm.id = notifications.group_message_id
        AND gm.group_id = notifications.group_id
        AND gm.sender_id = notifications.sender_id
    ) AND (
      EXISTS (
        SELECT 1 FROM public.study_groups sg
        WHERE sg.id = notifications.group_id
          AND sg.owner_id = notifications.recipient_id
      )
      OR EXISTS (
        SELECT 1 FROM public.group_members gm
        WHERE gm.group_id = notifications.group_id
          AND gm.user_id = notifications.recipient_id
          AND gm.status = 'accepted'
      )
      OR EXISTS (
        SELECT 1 FROM public.group_admins ga
        WHERE ga.group_id = notifications.group_id
          AND ga.user_id = notifications.recipient_id
      )
    )
    WHEN 'mention' THEN EXISTS (
      SELECT 1
      FROM public.group_messages gm
      JOIN public.profiles recipient_profile
        ON recipient_profile.user_id = notifications.recipient_id
      WHERE gm.id = notifications.group_message_id
        AND gm.group_id = notifications.group_id
        AND gm.sender_id = notifications.sender_id
        AND gm.content ~* ('(^|[^A-Za-z0-9_])@' || regexp_replace(recipient_profile.username, '([.\+*?\[\]^$(){}=!<>|:\-])', '\\\1', 'g') || '([^A-Za-z0-9_]|$)')
        AND (
          EXISTS (
            SELECT 1 FROM public.study_groups sg
            WHERE sg.id = gm.group_id AND sg.owner_id = notifications.recipient_id
          )
          OR EXISTS (
            SELECT 1 FROM public.group_members m
            WHERE m.group_id = gm.group_id AND m.user_id = notifications.recipient_id AND m.status = 'accepted'
          )
        )
    )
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

-- @mention notifications are emitted by the database after an actual group
-- message is stored. The client cannot choose arbitrary recipients or text.
CREATE OR REPLACE FUNCTION public.notify_group_message_mentions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_group_name text;
BEGIN
  IF NEW.content IS NULL OR position('@' IN NEW.content) = 0 THEN
    RETURN NEW;
  END IF;

  SELECT sg.name INTO v_group_name
  FROM public.study_groups sg
  WHERE sg.id = NEW.group_id;

  INSERT INTO public.notifications (
    recipient_id, sender_id, type, message, group_id, group_message_id
  )
  SELECT DISTINCT
    p.user_id,
    NEW.sender_id,
    'mention',
    'heeft je genoemd in een gesprek in ' || COALESCE(v_group_name, 'een studiegroep'),
    NEW.group_id,
    NEW.id
  FROM regexp_matches(NEW.content, '@([A-Za-z0-9_]{3,30})', 'g') AS mention
  JOIN public.profiles p
    ON lower(p.username) = lower(mention[1])
  WHERE p.user_id <> NEW.sender_id
    AND (
      EXISTS (
        SELECT 1 FROM public.study_groups sg
        WHERE sg.id = NEW.group_id AND sg.owner_id = p.user_id
      )
      OR EXISTS (
        SELECT 1 FROM public.group_members gm
        WHERE gm.group_id = NEW.group_id
          AND gm.user_id = p.user_id
          AND gm.status = 'accepted'
      )
    );

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS notify_group_message_mentions ON public.group_messages;
CREATE TRIGGER notify_group_message_mentions
AFTER INSERT ON public.group_messages
FOR EACH ROW
EXECUTE FUNCTION public.notify_group_message_mentions();

-- These two helpers are used in authenticated RLS policies; anonymous
-- callers have no legitimate need to invoke them via the Data API.
REVOKE EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.is_group_owner(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_group_owner(uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
