-- Live study sets always resolve to the owner's current version.
-- Copy shares store a one-time JSON snapshot that recipients can import as their own set.

ALTER TABLE public.study_set_shares
  ADD COLUMN IF NOT EXISTS share_mode text NOT NULL DEFAULT 'live',
  ADD COLUMN IF NOT EXISTS snapshot jsonb;

-- Older rows predate the Live/Copy mode. A row without a snapshot is Live.
-- Also repair databases where share_mode was added earlier with DEFAULT 'copy'.
ALTER TABLE public.study_set_shares
  ALTER COLUMN share_mode SET DEFAULT 'live';

UPDATE public.study_set_shares
SET share_mode = CASE WHEN snapshot IS NULL THEN 'live' ELSE 'copy' END
WHERE share_mode IS DISTINCT FROM CASE WHEN snapshot IS NULL THEN 'live' ELSE 'copy' END;

ALTER TABLE public.study_set_shares
  ALTER COLUMN share_mode SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'study_set_shares_share_mode_check'
      AND conrelid = 'public.study_set_shares'::regclass
  ) THEN
    ALTER TABLE public.study_set_shares
      ADD CONSTRAINT study_set_shares_share_mode_check
      CHECK (
        (share_mode = 'live' AND snapshot IS NULL)
        OR (share_mode = 'copy' AND snapshot IS NOT NULL)
      );
  END IF;
END
$$;

-- Avoid an RLS cycle between study_set_shares and study_sets when
-- validating that only the original set owner can create/change share rows.
CREATE OR REPLACE FUNCTION public.is_study_set_owner(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_sets s
    WHERE s.id = p_set_id
      AND s.owner_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_study_set_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_study_set_owner(uuid) TO authenticated;

GRANT UPDATE ON public.study_set_shares TO authenticated;

-- Only the sender or recipient can read a share, and only while they remain mutual follows.
DROP POLICY IF EXISTS "study_set_shares_select_participants" ON public.study_set_shares;
CREATE POLICY "study_set_shares_select_participants"
  ON public.study_set_shares FOR SELECT TO authenticated
  USING (
    (auth.uid() = shared_by_user_id OR auth.uid() = shared_with_user_id)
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

-- Shares can only be created by the owner of the source set.
DROP POLICY IF EXISTS "study_set_shares_insert_mutual" ON public.study_set_shares;
CREATE POLICY "study_set_shares_insert_mutual"
  ON public.study_set_shares FOR INSERT TO authenticated
  WITH CHECK (
    shared_by_user_id = auth.uid()
    AND public.is_study_set_owner(set_id)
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

DROP POLICY IF EXISTS "study_set_shares_update_sender" ON public.study_set_shares;
CREATE POLICY "study_set_shares_update_sender"
  ON public.study_set_shares FOR UPDATE TO authenticated
  USING (
    auth.uid() = shared_by_user_id
    AND public.is_study_set_owner(set_id)
  )
  WITH CHECK (
    auth.uid() = shared_by_user_id
    AND public.is_study_set_owner(set_id)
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

-- Only an explicitly selected Live recipient can open the shared source set.
-- Copy recipients open their stored snapshot instead of the changing source set.
DROP POLICY IF EXISTS "study_sets_require_owner_or_mutual_share" ON public.study_sets;
CREATE POLICY "study_sets_require_owner_or_mutual_share"
  ON public.study_sets AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.study_set_shares sh
      WHERE sh.set_id = study_sets.id
        AND sh.shared_by_user_id = study_sets.owner_id
        AND sh.shared_with_user_id = auth.uid()
        AND sh.share_mode = 'live'
        AND EXISTS (
          SELECT 1 FROM public.follows f1
          WHERE f1.follower_id = sh.shared_by_user_id
            AND f1.following_id = sh.shared_with_user_id
        )
        AND EXISTS (
          SELECT 1 FROM public.follows f2
          WHERE f2.follower_id = sh.shared_with_user_id
            AND f2.following_id = sh.shared_by_user_id
        )
    )
  );

-- This narrowly scoped SECURITY DEFINER RPC exposes only participant profile
-- data for sets the caller owns or has received in Live mode.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH accessible_sets AS (
    SELECT s.id, s.owner_id
    FROM public.study_sets s
    WHERE s.id = ANY(COALESCE(p_set_ids, ARRAY[]::uuid[]))
      AND (
        s.owner_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id
                AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid()
                AND f2.following_id = s.owner_id
            )
        )
      )
  ),
  live_participants AS (
    -- The source-set owner is a participant too. It is omitted only for
    -- that owner because the UI shows other participants, not the viewer.
    SELECT a.id AS set_id, a.owner_id AS user_id
    FROM accessible_sets a

    UNION

    SELECT a.id AS set_id, sh.shared_with_user_id AS user_id
    FROM accessible_sets a
    JOIN public.study_set_shares sh
      ON sh.set_id = a.id
     AND sh.shared_by_user_id = a.owner_id
     AND sh.share_mode = 'live'
    WHERE EXISTS (
      SELECT 1 FROM public.follows f1
      WHERE f1.follower_id = a.owner_id
        AND f1.following_id = sh.shared_with_user_id
    )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id
          AND f2.following_id = a.owner_id
      )
  )
  SELECT
    lp.set_id,
    lp.user_id,
    p.username,
    p.display_name,
    p.full_name,
    p.avatar_url
  FROM live_participants lp
  JOIN public.profiles p ON p.user_id = lp.user_id
  WHERE lp.user_id <> auth.uid()
  ORDER BY lp.set_id, p.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Publish source, card, and share changes so Live recipients and participant
-- avatars refresh while the library or a Live set is already open.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_sets'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_sets';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_cards'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_cards';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_shares';
    END IF;
  END IF;
END
$$;
NOTIFY pgrst, 'reload schema';
