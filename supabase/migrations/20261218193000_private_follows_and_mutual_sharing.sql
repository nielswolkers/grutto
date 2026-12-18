-- Private person accounts, accepted follow requests, and mutual-follow-only sharing.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_private boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.follow_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT follow_requests_distinct_users CHECK (requester_id <> target_id),
  CONSTRAINT follow_requests_unique_pair UNIQUE (requester_id, target_id)
);

CREATE INDEX IF NOT EXISTS follow_requests_target_pending_idx
  ON public.follow_requests (target_id, created_at DESC)
  WHERE status = 'pending';

-- Convert legacy one-way follows to pending requests for private accounts.
-- Existing mutual relationships remain accepted in both directions.
INSERT INTO public.follow_requests (requester_id, target_id, status, created_at)
SELECT f.follower_id, f.following_id, 'pending', now()
FROM public.follows f
JOIN public.profiles target_profile ON target_profile.user_id = f.following_id
-- Ignore legacy follow rows whose user accounts were deleted from auth.users.
JOIN auth.users requester_account ON requester_account.id = f.follower_id
JOIN auth.users target_account ON target_account.id = f.following_id
WHERE target_profile.is_private = true
  AND NOT EXISTS (
    SELECT 1 FROM public.follows reciprocal
    WHERE reciprocal.follower_id = f.following_id
      AND reciprocal.following_id = f.follower_id
  )
ON CONFLICT (requester_id, target_id) DO NOTHING;

INSERT INTO public.notifications (recipient_id, sender_id, type, message, created_at, read_status)
SELECT fr.target_id, fr.requester_id, 'follow_request',
       'heeft je een volgverzoek gestuurd', fr.created_at, false
FROM public.follow_requests fr
WHERE fr.status = 'pending'
  AND NOT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.recipient_id = fr.target_id
      AND n.sender_id = fr.requester_id
      AND n.type = 'follow_request'
  );

DELETE FROM public.follows f
USING public.profiles target_profile
WHERE target_profile.user_id = f.following_id
  AND target_profile.is_private = true
  AND NOT EXISTS (
    SELECT 1 FROM public.follows reciprocal
    WHERE reciprocal.follower_id = f.following_id
      AND reciprocal.following_id = f.follower_id
  );

ALTER TABLE public.follow_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.follow_requests TO authenticated;

DROP POLICY IF EXISTS "follow_requests_select_participants" ON public.follow_requests;
CREATE POLICY "follow_requests_select_participants" ON public.follow_requests FOR SELECT TO authenticated
  USING (auth.uid() = requester_id OR auth.uid() = target_id);

DROP POLICY IF EXISTS "follow_requests_insert_private_targets" ON public.follow_requests;
CREATE POLICY "follow_requests_insert_private_targets" ON public.follow_requests FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = requester_id
    AND status = 'pending'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = target_id AND p.is_private = true
    )
  );

DROP POLICY IF EXISTS "follow_requests_delete_requester" ON public.follow_requests;
CREATE POLICY "follow_requests_delete_requester" ON public.follow_requests FOR DELETE TO authenticated
  USING (auth.uid() = requester_id);

-- Keep a single active relationship per direction.
DELETE FROM public.follows a
USING public.follows b
WHERE a.ctid > b.ctid
  AND a.follower_id = b.follower_id
  AND a.following_id = b.following_id;

CREATE UNIQUE INDEX IF NOT EXISTS follows_unique_relationship_idx
  ON public.follows (follower_id, following_id);

ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "follow_relationship_select_participants" ON public.follows;
CREATE POLICY "follow_relationship_select_participants" ON public.follows FOR SELECT TO authenticated
  USING (auth.uid() = follower_id OR auth.uid() = following_id);

DROP POLICY IF EXISTS "follow_relationship_insert_self" ON public.follows;
CREATE POLICY "follow_relationship_insert_self" ON public.follows FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = follower_id);

DROP POLICY IF EXISTS "follow_relationship_delete_self" ON public.follows;
CREATE POLICY "follow_relationship_delete_self" ON public.follows FOR DELETE TO authenticated
  USING (auth.uid() = follower_id);

-- A client may directly follow only public profiles. Private-profile follows
-- are created atomically by the acceptance function below.
DROP POLICY IF EXISTS "follow_public_profile_insert_only" ON public.follows;
CREATE POLICY "follow_public_profile_insert_only" ON public.follows AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    follower_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = following_id AND p.is_private = false
    )
  );

CREATE OR REPLACE FUNCTION public.respond_to_follow_request(
  p_request_id uuid,
  p_accept boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request record;
BEGIN
  SELECT requester_id, target_id
    INTO v_request
  FROM public.follow_requests
  WHERE id = p_request_id
    AND target_id = auth.uid()
    AND status = 'pending'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Volgverzoek niet gevonden of al afgehandeld';
  END IF;

  UPDATE public.follow_requests
  SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END
  WHERE id = p_request_id;

  IF p_accept THEN
    -- Acceptance creates a mutual connection: both users follow each other.
    INSERT INTO public.follows (follower_id, following_id)
    VALUES
      (v_request.requester_id, v_request.target_id),
      (v_request.target_id, v_request.requester_id)
    ON CONFLICT (follower_id, following_id) DO NOTHING;
  END IF;

  DELETE FROM public.notifications
  WHERE recipient_id = v_request.target_id
    AND sender_id = v_request.requester_id
    AND type = 'follow_request';
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_follow_request(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_to_follow_request(uuid, boolean) TO authenticated;

-- Every direct share is available only while both directions of the follow
-- relationship exist. Restrictive policies also narrow any older permissive
-- policies that may still exist in the database.
DROP POLICY IF EXISTS "file_shares_mutual_visibility" ON public.file_shares;
CREATE POLICY "file_shares_mutual_visibility" ON public.file_shares AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = shared_by_user_id
        AND f1.following_id = shared_with_user_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = shared_with_user_id
        AND f2.following_id = shared_by_user_id
    )
  );

DROP POLICY IF EXISTS "file_shares_mutual_insert" ON public.file_shares;
CREATE POLICY "file_shares_mutual_insert" ON public.file_shares AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    shared_by_user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = shared_by_user_id
        AND f1.following_id = shared_with_user_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = shared_with_user_id
        AND f2.following_id = shared_by_user_id
    )
  );

DROP POLICY IF EXISTS "files_shared_only_while_mutual" ON public.files;
CREATE POLICY "files_shared_only_while_mutual" ON public.files AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.file_shares fs
      WHERE fs.file_id = files.id
        AND fs.shared_with_user_id = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.follows f1
          WHERE f1.follower_id = fs.shared_by_user_id
            AND f1.following_id = fs.shared_with_user_id
        )
        AND EXISTS (
          SELECT 1 FROM public.follows f2
          WHERE f2.follower_id = fs.shared_with_user_id
            AND f2.following_id = fs.shared_by_user_id
        )
    )
  );

DROP POLICY IF EXISTS "notifications_shared_only_while_mutual" ON public.notifications;
CREATE POLICY "notifications_shared_only_while_mutual" ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    type NOT IN ('file_share', 'file_shared', 'studyset_share', 'grade_share', 'meeting_invite')
    OR (
      EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sender_id AND f1.following_id = recipient_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = recipient_id AND f2.following_id = sender_id
      )
    )
  );

DROP POLICY IF EXISTS "notifications_share_insert_requires_mutual" ON public.notifications;
CREATE POLICY "notifications_share_insert_requires_mutual" ON public.notifications AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    (
      type NOT IN ('file_share', 'file_shared', 'studyset_share', 'grade_share', 'meeting_invite')
      OR (
        EXISTS (
          SELECT 1 FROM public.follows f1
          WHERE f1.follower_id = sender_id AND f1.following_id = recipient_id
        )
        AND EXISTS (
          SELECT 1 FROM public.follows f2
          WHERE f2.follower_id = recipient_id AND f2.following_id = sender_id
        )
      )
    )
    AND (
      type <> 'follow_request'
      OR EXISTS (
        SELECT 1 FROM public.follow_requests fr
        WHERE fr.requester_id = sender_id
          AND fr.target_id = recipient_id
          AND fr.status = 'pending'
      )
    )
  );

DROP POLICY IF EXISTS "publications_private_profile_visibility" ON public.publications;
CREATE POLICY "publications_private_profile_visibility" ON public.publications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = publications.user_id AND p.is_private = false
    )
    OR (
      EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = auth.uid() AND f1.following_id = publications.user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = publications.user_id AND f2.following_id = auth.uid()
      )
    )
  );

-- Meeting invitations are direct sharing, so they also require mutual follows.
DROP POLICY IF EXISTS "event_invitations_mutual_visibility" ON public.event_invitations;
CREATE POLICY "event_invitations_mutual_visibility" ON public.event_invitations AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = inviter_id AND f1.following_id = invitee_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = invitee_id AND f2.following_id = inviter_id
    )
  );

DROP POLICY IF EXISTS "event_invitations_mutual_insert" ON public.event_invitations;
CREATE POLICY "event_invitations_mutual_insert" ON public.event_invitations AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    inviter_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = inviter_id AND f1.following_id = invitee_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = invitee_id AND f2.following_id = inviter_id
    )
  );

DROP POLICY IF EXISTS "event_invitations_mutual_update" ON public.event_invitations;
CREATE POLICY "event_invitations_mutual_update" ON public.event_invitations AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    invitee_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = inviter_id AND f1.following_id = invitee_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = invitee_id AND f2.following_id = inviter_id
    )
  )
  WITH CHECK (
    invitee_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = inviter_id AND f1.following_id = invitee_id
    )
    AND EXISTS (
      SELECT 1 FROM public.follows f2
      WHERE f2.follower_id = invitee_id AND f2.following_id = inviter_id
    )
  );

-- Comments on private publications follow the visibility of their parent post.
DROP POLICY IF EXISTS "publication_comments_follow_parent_visibility" ON public.publication_comments;
CREATE POLICY "publication_comments_follow_parent_visibility" ON public.publication_comments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.publications p
      WHERE p.id = publication_id
    )
  );

DROP POLICY IF EXISTS "publication_comments_require_parent_visibility" ON public.publication_comments;
CREATE POLICY "publication_comments_require_parent_visibility" ON public.publication_comments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.publications p
      WHERE p.id = publication_id
    )
  );
