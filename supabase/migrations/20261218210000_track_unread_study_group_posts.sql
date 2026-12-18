-- Track when each user has last read the Posts feed in each study group.
-- IF NOT EXISTS makes this safe to re-run if an earlier SQL Editor attempt
-- applied some DDL statements before failing during the initial seed.
CREATE TABLE IF NOT EXISTS public.study_group_post_reads (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES public.study_groups(id) ON DELETE CASCADE,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, group_id)
);

CREATE INDEX IF NOT EXISTS idx_study_group_post_reads_group
  ON public.study_group_post_reads (group_id);

ALTER TABLE public.study_group_post_reads ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.study_group_post_reads TO authenticated;

DROP POLICY IF EXISTS "Users can view their own study group post read markers"
  ON public.study_group_post_reads;

CREATE POLICY "Users can view their own study group post read markers"
  ON public.study_group_post_reads
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Existing groups start as already read, so this feature does not suddenly
-- mark every historical post as new when it is first enabled.
-- Some legacy group/member records can outlive their auth.users row; exclude
-- those orphaned IDs rather than letting them fail the foreign-key check.
INSERT INTO public.study_group_post_reads (user_id, group_id, last_read_at)
SELECT g.owner_id, g.id, now()
FROM public.study_groups g
WHERE EXISTS (
  SELECT 1
  FROM auth.users u
  WHERE u.id = g.owner_id
)
UNION
SELECT gm.user_id, gm.group_id, now()
FROM public.group_members gm
WHERE gm.status = 'accepted'
  AND EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = gm.user_id
  )
ON CONFLICT (user_id, group_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.get_unread_study_group_post_groups()
RETURNS TABLE (group_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  WITH my_groups AS (
    SELECT
      g.id,
      COALESCE(
        r.last_read_at,
        CASE WHEN g.owner_id = auth.uid() THEN g.created_at ELSE gm.created_at END,
        g.created_at
      ) AS read_after
    FROM public.study_groups g
    LEFT JOIN public.group_members gm
      ON gm.group_id = g.id
      AND gm.user_id = auth.uid()
      AND gm.status = 'accepted'
    LEFT JOIN public.study_group_post_reads r
      ON r.group_id = g.id
      AND r.user_id = auth.uid()
    WHERE g.owner_id = auth.uid()
       OR gm.user_id = auth.uid()
  )
  SELECT DISTINCT mg.id AS group_id
  FROM my_groups mg
  WHERE EXISTS (
    SELECT 1
    FROM public.group_messages m
    WHERE m.group_id = mg.id
      AND m.sender_id <> auth.uid()
      AND m.created_at > mg.read_after
  )
  OR EXISTS (
    SELECT 1
    FROM public.polls p
    WHERE p.group_id = mg.id
      AND p.created_by <> auth.uid()
      AND p.created_at > mg.read_after
  );
$$;

CREATE OR REPLACE FUNCTION public.mark_study_group_posts_read(_group_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.study_groups g
    LEFT JOIN public.group_members gm
      ON gm.group_id = g.id
      AND gm.user_id = auth.uid()
      AND gm.status = 'accepted'
    WHERE g.id = _group_id
      AND (g.owner_id = auth.uid() OR gm.user_id = auth.uid())
  ) THEN
    RAISE EXCEPTION 'Not a member of this study group'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.study_group_post_reads (user_id, group_id, last_read_at)
  VALUES (auth.uid(), _group_id, now())
  ON CONFLICT (user_id, group_id)
  DO UPDATE SET last_read_at = GREATEST(
    public.study_group_post_reads.last_read_at,
    EXCLUDED.last_read_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_unread_study_group_post_groups() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mark_study_group_posts_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_unread_study_group_post_groups() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_study_group_posts_read(UUID) TO authenticated;

-- Keep the feed, polls, and read indicators in sync across open sessions/devices.
DO $realtime$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.group_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$realtime$;

DO $realtime$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.polls;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$realtime$;

DO $realtime$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.study_group_post_reads;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$realtime$;
