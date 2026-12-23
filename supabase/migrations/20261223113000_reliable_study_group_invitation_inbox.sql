-- Reliable delivery and response handling for pending study-group invitations.
-- SECURITY DEFINER is used only with explicit auth.uid() ownership checks so
-- invitees can see and respond to their own pending invitations before they
-- have accepted membership in the group.

CREATE OR REPLACE FUNCTION public.get_my_pending_study_group_invites()
RETURNS TABLE (
  invitation_id uuid,
  group_id uuid,
  invited_by uuid,
  request_type text,
  group_name text,
  group_avatar_url text,
  inviter_full_name text,
  inviter_display_name text,
  inviter_username text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    gm.id AS invitation_id,
    gm.group_id,
    gm.invited_by,
    gm.request_type,
    sg.name AS group_name,
    sg.avatar_url AS group_avatar_url,
    p.full_name AS inviter_full_name,
    p.display_name AS inviter_display_name,
    p.username AS inviter_username
  FROM public.group_members AS gm
  JOIN public.study_groups AS sg
    ON sg.id = gm.group_id
  LEFT JOIN public.profiles AS p
    ON p.user_id = gm.invited_by
  WHERE auth.uid() IS NOT NULL
    AND gm.user_id = auth.uid()
    AND gm.status = 'pending'
    AND gm.request_type IS DISTINCT FROM 'request'
  ORDER BY gm.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_my_pending_study_group_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_pending_study_group_invites() TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_to_study_group_invite(
  p_invitation_id uuid,
  p_accept boolean
)
RETURNS TABLE (
  group_id uuid,
  group_name text,
  invited_by uuid,
  new_status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_group_id uuid;
  v_group_name text;
  v_invited_by uuid;
  v_responder_name text;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een uitnodiging te beantwoorden';
  END IF;

  SELECT gm.group_id, sg.name, gm.invited_by
    INTO v_group_id, v_group_name, v_invited_by
  FROM public.group_members AS gm
  JOIN public.study_groups AS sg
    ON sg.id = gm.group_id
  WHERE gm.id = p_invitation_id
    AND gm.user_id = auth.uid()
    AND gm.status = 'pending'
    AND gm.request_type IS DISTINCT FROM 'request'
  FOR UPDATE OF gm;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deze studiegroepuitnodiging is niet meer beschikbaar';
  END IF;

  v_new_status := CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END;

  UPDATE public.group_members
  SET status = v_new_status,
      responded_at = now()
  WHERE id = p_invitation_id
    AND user_id = auth.uid();

  -- Remove the matching inbox notification after the response.
  DELETE FROM public.notifications
  WHERE recipient_id = auth.uid()
    AND sender_id = v_invited_by
    AND type = 'group_invite'
    AND group_id = v_group_id;

  -- Notify the person who sent the invitation.
  SELECT COALESCE(
    NULLIF(p.display_name, ''),
    NULLIF(p.full_name, ''),
    'Iemand'
  )
  INTO v_responder_name
  FROM public.profiles AS p
  WHERE p.user_id = auth.uid();

  INSERT INTO public.notifications (
    recipient_id,
    sender_id,
    type,
    message,
    group_id
  )
  VALUES (
    v_invited_by,
    auth.uid(),
    'group_response',
    COALESCE(v_responder_name, 'Iemand')
      || ' heeft je uitnodiging voor de groep "'
      || v_group_name
      || '" '
      || CASE WHEN p_accept THEN 'geaccepteerd.' ELSE 'afgewezen.' END,
    v_group_id
  );

  RETURN QUERY
  SELECT v_group_id, v_group_name, v_invited_by, v_new_status;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_study_group_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_study_group_invite(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
