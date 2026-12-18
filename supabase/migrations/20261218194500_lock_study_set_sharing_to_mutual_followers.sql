-- Share study sets only with mutual followers. The permission follows the
-- recipient even when a shared URL is copied elsewhere.
CREATE TABLE IF NOT EXISTS public.study_set_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id uuid NOT NULL REFERENCES public.study_sets(id) ON DELETE CASCADE,
  shared_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_with_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_set_shares_distinct_users CHECK (shared_by_user_id <> shared_with_user_id),
  CONSTRAINT study_set_shares_unique_recipient UNIQUE (set_id, shared_by_user_id, shared_with_user_id)
);

CREATE INDEX IF NOT EXISTS study_set_shares_recipient_idx
  ON public.study_set_shares (shared_with_user_id, set_id);

ALTER TABLE public.study_set_shares ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.study_set_shares TO authenticated;

DROP POLICY IF EXISTS "study_set_shares_select_participants" ON public.study_set_shares;
CREATE POLICY "study_set_shares_select_participants"
  ON public.study_set_shares FOR SELECT TO authenticated
  USING (auth.uid() = shared_by_user_id OR auth.uid() = shared_with_user_id);

DROP POLICY IF EXISTS "study_set_shares_insert_mutual" ON public.study_set_shares;
CREATE POLICY "study_set_shares_insert_mutual"
  ON public.study_set_shares FOR INSERT TO authenticated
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
    AND EXISTS (
      SELECT 1 FROM public.study_sets s
      WHERE s.id = set_id
    )
  );

DROP POLICY IF EXISTS "study_set_shares_delete_sender" ON public.study_set_shares;
CREATE POLICY "study_set_shares_delete_sender"
  ON public.study_set_shares FOR DELETE TO authenticated
  USING (auth.uid() = shared_by_user_id);

-- Keep a copied / forwarded URL from bypassing the mutual-follow requirement.
DROP POLICY IF EXISTS "study_sets_require_owner_or_mutual_share" ON public.study_sets;
CREATE POLICY "study_sets_require_owner_or_mutual_share"
  ON public.study_sets AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR (
      EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = owner_id
          AND f1.following_id = auth.uid()
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = auth.uid()
          AND f2.following_id = owner_id
      )
    )
    OR EXISTS (
      SELECT 1
      FROM public.study_set_shares sh
      WHERE sh.set_id = study_sets.id
        AND sh.shared_with_user_id = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.follows f1
          WHERE f1.follower_id = sh.shared_by_user_id
            AND f1.following_id = auth.uid()
        )
        AND EXISTS (
          SELECT 1 FROM public.follows f2
          WHERE f2.follower_id = auth.uid()
            AND f2.following_id = sh.shared_by_user_id
        )
    )
  );

DROP POLICY IF EXISTS "study_cards_require_access_to_parent_set" ON public.study_cards;
CREATE POLICY "study_cards_require_access_to_parent_set"
  ON public.study_cards AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.study_sets s
      WHERE s.id = study_cards.set_id
    )
  );

-- Preserve old shared URLs where the original sender and recipient still
-- mutually follow each other.
INSERT INTO public.study_set_shares (set_id, shared_by_user_id, shared_with_user_id)
SELECT DISTINCT s.id, n.sender_id, n.recipient_id
FROM public.notifications n
JOIN public.study_sets s
  ON position('/studieset/' || s.id::text in n.message) > 0
-- Ignore legacy notifications whose sender or recipient account was deleted.
JOIN auth.users sender_account ON sender_account.id = n.sender_id
JOIN auth.users recipient_account ON recipient_account.id = n.recipient_id
WHERE n.type = 'studyset_share'
  AND EXISTS (
    SELECT 1 FROM public.follows f1
    WHERE f1.follower_id = n.sender_id
      AND f1.following_id = n.recipient_id
  )
  AND EXISTS (
    SELECT 1 FROM public.follows f2
    WHERE f2.follower_id = n.recipient_id
      AND f2.following_id = n.sender_id
  )
ON CONFLICT (set_id, shared_by_user_id, shared_with_user_id) DO NOTHING;
