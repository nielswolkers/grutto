-- Make direct Live and group-share edit permissions effective for recipients.
-- Visibility of a shared set is still separately constrained by the existing
-- mutual-follow restrictive SELECT policy on study_sets.

ALTER TABLE public.study_set_shares
  ALTER COLUMN can_edit SET DEFAULT true;

CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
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
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    WHERE gs.set_id = p_set_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

GRANT UPDATE ON public.study_sets TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.study_cards TO authenticated;

DROP POLICY IF EXISTS "study_sets_live_shared_edit" ON public.study_sets;
CREATE POLICY "study_sets_live_shared_edit"
  ON public.study_sets FOR UPDATE TO authenticated
  USING (public.can_edit_study_set(id))
  WITH CHECK (public.can_edit_study_set(id));

DROP POLICY IF EXISTS "study_cards_live_shared_insert" ON public.study_cards;
CREATE POLICY "study_cards_live_shared_insert"
  ON public.study_cards FOR INSERT TO authenticated
  WITH CHECK (public.can_edit_study_set(set_id));

DROP POLICY IF EXISTS "study_cards_live_shared_update" ON public.study_cards;
CREATE POLICY "study_cards_live_shared_update"
  ON public.study_cards FOR UPDATE TO authenticated
  USING (public.can_edit_study_set(set_id))
  WITH CHECK (public.can_edit_study_set(set_id));

DROP POLICY IF EXISTS "study_cards_live_shared_delete" ON public.study_cards;
CREATE POLICY "study_cards_live_shared_delete"
  ON public.study_cards FOR DELETE TO authenticated
  USING (public.can_edit_study_set(set_id));

-- Even if an older permissive DELETE policy exists, only the set maker
-- may delete the complete study set (flashcards are deleted by cascade).
DROP POLICY IF EXISTS "study_sets_delete_only_owner_live_shared" ON public.study_sets;
CREATE POLICY "study_sets_delete_only_owner_live_shared"
  ON public.study_sets AS RESTRICTIVE
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

NOTIFY pgrst, 'reload schema';
