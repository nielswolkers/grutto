CREATE OR REPLACE FUNCTION public.can_view_profile(p_profile_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT (select auth.uid()) IS NOT NULL AND (
    p_profile_user_id = (select auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = p_profile_user_id
        AND p.is_private = false
    )
    OR EXISTS (
      SELECT 1
      FROM public.follows f
      WHERE (
        f.follower_id = (select auth.uid())
        AND f.following_id = p_profile_user_id
      ) OR (
        f.follower_id = p_profile_user_id
        AND f.following_id = (select auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.follow_requests fr
      WHERE (
        fr.requester_id = (select auth.uid())
        AND fr.target_id = p_profile_user_id
      ) OR (
        fr.requester_id = p_profile_user_id
        AND fr.target_id = (select auth.uid())
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.group_members mine
      JOIN public.group_members theirs
        ON theirs.group_id = mine.group_id
       AND theirs.status = 'accepted'
      WHERE mine.user_id = (select auth.uid())
        AND mine.status = 'accepted'
        AND theirs.user_id = p_profile_user_id
    )
    OR EXISTS (
      SELECT 1
      FROM public.group_members theirs
      JOIN public.study_groups sg ON sg.id = theirs.group_id
      WHERE theirs.user_id = p_profile_user_id
        AND theirs.status = 'accepted'
        AND sg.owner_id = (select auth.uid())
    )
    OR EXISTS (
      SELECT 1
      FROM public.study_groups sg
      WHERE sg.owner_id = p_profile_user_id
        AND (
          sg.is_public = true
          OR sg.owner_id = (select auth.uid())
          OR public.is_group_member((select auth.uid()), sg.id)
        )
    )
  );
$$;

REVOKE EXECUTE ON FUNCTION public.can_view_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_follow_counts(p_user_id uuid)
RETURNS TABLE (follower_count bigint, following_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT count(*) FROM public.follows f WHERE f.following_id = p_user_id),
    (SELECT count(*) FROM public.follows f WHERE f.follower_id = p_user_id)
  WHERE (select auth.uid()) IS NOT NULL;
$$;

REVOKE EXECUTE ON FUNCTION public.get_follow_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_follow_counts(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can search other profiles" ON public.profiles;
CREATE POLICY "Users can view permitted profiles"
ON public.profiles
FOR SELECT
TO authenticated
USING (public.can_view_profile(user_id));

DROP POLICY IF EXISTS "Authenticated users can view follows" ON public.follows;

DROP POLICY IF EXISTS "Signed-in users can view group admins" ON public.group_admins;
CREATE POLICY "Group admins visible with their groups"
ON public.group_admins
FOR SELECT
TO authenticated
USING (
  user_id = (select auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.study_groups sg
    WHERE sg.id = group_admins.group_id
  )
);

DROP POLICY IF EXISTS "Authenticated users can view publications" ON public.publications;
CREATE POLICY "Users can view permitted publications"
ON public.publications
FOR SELECT
TO authenticated
USING (
  user_id = (select auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.user_id = publications.user_id
      AND p.is_private = false
  )
  OR (
    EXISTS (
      SELECT 1
      FROM public.follows f1
      WHERE f1.follower_id = (select auth.uid())
        AND f1.following_id = publications.user_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.follows f2
      WHERE f2.follower_id = publications.user_id
        AND f2.following_id = (select auth.uid())
    )
  )
);

DROP POLICY IF EXISTS "Authenticated users can view comments" ON public.publication_comments;
CREATE POLICY "Users can view comments on visible publications"
ON public.publication_comments
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.publications p
    WHERE p.id = publication_comments.publication_id
  )
);

DROP POLICY IF EXISTS "Anyone authenticated can view study sets" ON public.study_sets;
CREATE POLICY "Users can view owned and live shared study sets"
ON public.study_sets
FOR SELECT
TO authenticated
USING (
  owner_id = (select auth.uid())
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = study_sets.id
      AND sh.shared_by_user_id = study_sets.owner_id
      AND sh.shared_with_user_id = (select auth.uid())
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1
        FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id
          AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1
        FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id
          AND f2.following_id = sh.shared_by_user_id
      )
  )
  OR public.has_live_study_set_group_access(id)
);

DROP POLICY IF EXISTS "Anyone authenticated can view cards" ON public.study_cards;
CREATE POLICY "Users can view cards of accessible study sets"
ON public.study_cards
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.study_sets s
    WHERE s.id = study_cards.set_id
  )
);

DROP POLICY IF EXISTS "exam_domains_read_authenticated" ON public.exam_domains;
CREATE POLICY "exam_domains_read_supported_levels"
ON public.exam_domains
FOR SELECT
TO authenticated
USING (level IN ('HAVO', 'VWO'));

DROP POLICY IF EXISTS "exam_topics_read_authenticated" ON public.exam_topics;
CREATE POLICY "exam_topics_read_supported_levels"
ON public.exam_topics
FOR SELECT
TO authenticated
USING (level IN ('HAVO', 'VWO'));

CREATE INDEX IF NOT EXISTS follows_following_follower_idx
ON public.follows (following_id, follower_id);
CREATE INDEX IF NOT EXISTS follow_requests_target_requester_idx
ON public.follow_requests (target_id, requester_id);
CREATE INDEX IF NOT EXISTS group_members_user_group_idx
ON public.group_members (user_id, group_id);
CREATE INDEX IF NOT EXISTS group_admins_user_group_idx
ON public.group_admins (user_id, group_id);
CREATE INDEX IF NOT EXISTS publications_user_created_idx
ON public.publications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS publication_comments_publication_created_idx
ON public.publication_comments (publication_id, created_at);
CREATE INDEX IF NOT EXISTS study_sets_owner_idx
ON public.study_sets (owner_id);