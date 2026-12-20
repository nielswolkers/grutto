-- Live study-set permissions, automatic subject matching, and group sharing.

ALTER TABLE public.study_set_shares
  ADD COLUMN IF NOT EXISTS can_edit boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.study_set_group_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  set_id uuid NOT NULL REFERENCES public.study_sets(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.study_groups(id) ON DELETE CASCADE,
  shared_by_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shared_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT study_set_group_shares_unique UNIQUE (set_id, group_id)
);

CREATE TABLE IF NOT EXISTS public.study_set_group_share_members (
  group_share_id uuid NOT NULL REFERENCES public.study_set_group_shares(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  can_edit boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_share_id, user_id)
);

ALTER TABLE public.group_messages
  ADD COLUMN IF NOT EXISTS study_set_id uuid REFERENCES public.study_sets(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS study_set_group_shares_group_idx
  ON public.study_set_group_shares (group_id, set_id);
CREATE INDEX IF NOT EXISTS study_set_group_members_user_idx
  ON public.study_set_group_share_members (user_id, group_share_id);
CREATE INDEX IF NOT EXISTS group_messages_study_set_idx
  ON public.group_messages (study_set_id)
  WHERE study_set_id IS NOT NULL;

ALTER TABLE public.study_set_group_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_set_group_share_members ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.study_set_group_shares TO authenticated;
GRANT SELECT ON public.study_set_group_share_members TO authenticated;

-- Security-definer membership checks avoid recursive RLS between the two
-- group-share tables and the shared source study set.
CREATE OR REPLACE FUNCTION public.is_study_set_group_share_owner(p_group_share_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.id = p_group_share_id
      AND s.owner_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.has_live_study_set_group_access(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_study_set_group_share_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.has_live_study_set_group_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_study_set_group_share_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_live_study_set_group_access(uuid) TO authenticated;

DROP POLICY IF EXISTS "study_set_group_shares_select_group_members" ON public.study_set_group_shares;
CREATE POLICY "study_set_group_shares_select_group_members"
  ON public.study_set_group_shares FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.study_set_group_share_members m
      WHERE m.group_share_id = study_set_group_shares.id
        AND m.user_id = auth.uid()
    )
    OR shared_by_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "study_set_group_share_members_select_participants" ON public.study_set_group_share_members;
CREATE POLICY "study_set_group_share_members_select_participants"
  ON public.study_set_group_share_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_study_set_group_share_owner(group_share_id)
  );

-- Compare subjects ignoring accents, case, spaces, punctuation and small typos.
CREATE OR REPLACE FUNCTION public.normalize_shared_subject_name(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(
    translate(
      lower(btrim(coalesce(p_name, ''))),
      'áàäâãåéèëêíìïîóòöôõúùüûñçýÿ',
      'aaaaaaeeeeiiiiooooouuuuncyy'
    ),
    '[^a-z0-9]',
    '',
    'g'
  );
$$;

CREATE OR REPLACE FUNCTION public.shared_subject_name_distance(a text, b text)
RETURNS integer
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_a text := coalesce(a, '');
  v_b text := coalesce(b, '');
  v_prev integer[];
  v_curr integer[];
  i integer;
  j integer;
  v_cost integer;
BEGIN
  IF length(v_a) = 0 THEN RETURN length(v_b); END IF;
  IF length(v_b) = 0 THEN RETURN length(v_a); END IF;

  v_prev := array_fill(0, ARRAY[length(v_b) + 1]);
  v_curr := array_fill(0, ARRAY[length(v_b) + 1]);

  FOR j IN 0..length(v_b) LOOP
    v_prev[j + 1] := j;
  END LOOP;

  FOR i IN 1..length(v_a) LOOP
    v_curr[1] := i;
    FOR j IN 1..length(v_b) LOOP
      v_cost := CASE WHEN substr(v_a, i, 1) = substr(v_b, j, 1) THEN 0 ELSE 1 END;
      v_curr[j + 1] := least(
        v_prev[j + 1] + 1,
        v_curr[j] + 1,
        v_prev[j] + v_cost
      );
    END LOOP;
    v_prev := v_curr;
  END LOOP;

  RETURN v_prev[length(v_b) + 1];
END;
$$;

CREATE OR REPLACE FUNCTION public.match_or_create_shared_subject(
  p_user_id uuid,
  p_subject_name text,
  p_subject_emoji text DEFAULT '📚'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text := nullif(btrim(coalesce(p_subject_name, '')), '');
  v_normalized text;
  v_subject_id uuid;
  v_sort_order integer;
  v_candidate record;
  v_distance integer;
  v_candidate_normalized text;
  v_best_distance integer := 2147483647;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Gebruiker ontbreekt';
  END IF;

  v_normalized := public.normalize_shared_subject_name(v_name);

  IF v_normalized <> '' THEN
    FOR v_candidate IN
      SELECT id, name
      FROM public.subjects
      WHERE user_id = p_user_id
    LOOP
      v_candidate_normalized := public.normalize_shared_subject_name(v_candidate.name);
      IF v_candidate_normalized <> v_normalized
         AND regexp_replace(v_candidate_normalized, '[ab]

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    -- Exact normalized names always match; allow one or two character
    -- differences on longer names to absorb ordinary spelling variations.
    IF v_subject_id IS NOT NULL
       AND v_best_distance <= CASE WHEN length(v_normalized) >= 14 THEN 2
                                   WHEN length(v_normalized) >= 7 THEN 1
                                   ELSE 0 END THEN
      RETURN v_subject_id;
    END IF;
  ELSE
    SELECT id INTO v_subject_id
    FROM public.subjects
    WHERE user_id = p_user_id
    ORDER BY sort_order NULLS LAST, created_at
    LIMIT 1;

    IF v_subject_id IS NOT NULL THEN
      RETURN v_subject_id;
    END IF;

    v_name := 'Algemeen';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1
    INTO v_sort_order
  FROM public.subjects
  WHERE user_id = p_user_id;

  INSERT INTO public.subjects (user_id, name, emoji, sort_order, source)
  VALUES (p_user_id, coalesce(v_name, 'Algemeen'), coalesce(nullif(p_subject_emoji, ''), '📚'), v_sort_order, 'manual')
  RETURNING id INTO v_subject_id;

  RETURN v_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_or_create_shared_subject(uuid, text, text) FROM PUBLIC;

-- Every direct Live share is added to the recipient's library automatically.
CREATE OR REPLACE FUNCTION public.sync_direct_live_study_set_library()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN
    RETURN NEW;
  END IF;

  SELECT sub.name, sub.emoji
    INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub
    ON sub.id = s.subject_id
   AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;

  v_subject_id := public.match_or_create_shared_subject(
    NEW.shared_with_user_id,
    v_subject_name,
    v_subject_emoji
  );

  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id)
  DO UPDATE SET subject_id = EXCLUDED.subject_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_direct_live_study_set_library ON public.study_set_shares;
CREATE TRIGGER sync_direct_live_study_set_library
AFTER INSERT OR UPDATE ON public.study_set_shares
FOR EACH ROW EXECUTE FUNCTION public.sync_direct_live_study_set_library();

-- Backfill library entries for existing direct Live shares.
DO $$
DECLARE
  v_share record;
  v_name text;
  v_emoji text;
  v_subject_id uuid;
BEGIN
  FOR v_share IN
    SELECT sh.shared_with_user_id, sh.set_id, s.owner_id, s.subject_id
    FROM public.study_set_shares sh
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.share_mode = 'live'
  LOOP
    SELECT name, emoji INTO v_name, v_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(v_share.shared_with_user_id, v_name, v_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_share.shared_with_user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
END
$$;

-- Grant editing only while the owner has left can_edit enabled.
CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sets s
    WHERE s.id = p_set_id AND s.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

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

-- Group shares are visible to accepted group members and are always Live.
CREATE OR REPLACE FUNCTION public.share_study_set_to_group(
  p_set_id uuid,
  p_group_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_group_owner uuid;
  v_is_public boolean;
  v_subject_name text;
  v_subject_emoji text;
  v_share_id uuid;
  v_message_id uuid;
  v_member record;
  v_subject_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een studieset te delen.';
  END IF;

  SELECT owner_id, subject_id INTO v_owner_id, v_subject_id
  FROM public.study_sets
  WHERE id = p_set_id;

  IF NOT FOUND OR v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'Alleen de maker kan deze studieset delen.';
  END IF;

  SELECT owner_id, coalesce(is_public, false)
    INTO v_group_owner, v_is_public
  FROM public.study_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Studiegroep niet gevonden.';
  END IF;

  IF v_group_owner <> v_user_id AND NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Je bent geen lid van deze studiegroep.';
  END IF;

  IF v_is_public
     AND v_group_owner <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.group_admins
       WHERE group_id = p_group_id AND user_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'Alleen beheerders kunnen in deze openbare groep posten.';
  END IF;

  SELECT name, emoji INTO v_subject_name, v_subject_emoji
  FROM public.subjects
  WHERE id = v_subject_id AND user_id = v_owner_id;

  INSERT INTO public.study_set_group_shares (set_id, group_id, shared_by_user_id)
  VALUES (p_set_id, p_group_id, v_user_id)
  ON CONFLICT (set_id, group_id)
  DO UPDATE SET shared_by_user_id = EXCLUDED.shared_by_user_id, shared_at = now()
  RETURNING id INTO v_share_id;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  VALUES (v_share_id, v_group_owner, true)
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  SELECT v_share_id, gm.user_id, true
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.status = 'accepted'
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  FOR v_member IN
    SELECT user_id
    FROM public.study_set_group_share_members
    WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(
      v_member.user_id,
      v_subject_name,
      v_subject_emoji
    );

    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.share_study_set_to_group(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

-- New accepted group members automatically receive existing Live group shares.
CREATE OR REPLACE FUNCTION public.sync_group_member_live_study_sets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share record;
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  FOR v_share IN
    SELECT gs.id AS group_share_id, gs.set_id, s.owner_id, s.subject_id
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.group_id = NEW.group_id
  LOOP
    INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
    VALUES (v_share.group_share_id, NEW.user_id, true)
    ON CONFLICT (group_share_id, user_id) DO NOTHING;

    SELECT name, emoji INTO v_subject_name, v_subject_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_group_member_live_study_sets ON public.group_members;
CREATE TRIGGER sync_group_member_live_study_sets
AFTER INSERT OR UPDATE OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_group_member_live_study_sets();

-- Owner can revoke Live edit rights for an individual, whether direct-shared or group-shared.
CREATE OR REPLACE FUNCTION public.revoke_study_set_live_edit(
  p_set_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sets
    WHERE id = p_set_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Alleen de maker kan bewerkrechten intrekken.';
  END IF;

  UPDATE public.study_set_shares
  SET can_edit = false
  WHERE set_id = p_set_id
    AND shared_by_user_id = auth.uid()
    AND shared_with_user_id = p_user_id
    AND share_mode = 'live';

  UPDATE public.study_set_group_share_members gm
  SET can_edit = false
  FROM public.study_set_group_shares gs
  WHERE gm.group_share_id = gs.id
    AND gs.set_id = p_set_id
    AND gs.shared_by_user_id = auth.uid()
    AND gm.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;

-- Restrict Live source access to the owner, a directly invited mutual follower,
-- or a member who received the set through a group.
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
    OR public.has_live_study_set_group_access(study_sets.id)
  );

-- Participant list powers the avatars in the overview and on the detail page.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text,
  can_edit boolean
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
          SELECT 1 FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid() AND f2.following_id = s.owner_id
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.study_set_group_shares gs
          JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
          WHERE gs.set_id = s.id AND gm.user_id = auth.uid()
        )
      )
  ),
  participants AS (
    SELECT a.id AS set_id, a.owner_id AS user_id, true AS can_edit
    FROM accessible_sets a

    UNION ALL

    SELECT sh.set_id, sh.shared_with_user_id AS user_id, sh.can_edit
    FROM public.study_set_shares sh
    JOIN accessible_sets a ON a.id = sh.set_id
    WHERE sh.shared_by_user_id = a.owner_id
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id AND f2.following_id = sh.shared_by_user_id
      )

    UNION ALL

    SELECT gs.set_id, gm.user_id, gm.can_edit
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN accessible_sets a ON a.id = gs.set_id
    WHERE gs.shared_by_user_id = a.owner_id
  )
  SELECT
    p.set_id,
    p.user_id,
    pr.username,
    pr.display_name,
    pr.full_name,
    pr.avatar_url,
    bool_or(p.can_edit) AS can_edit
  FROM participants p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id <> auth.uid()
  GROUP BY p.set_id, p.user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url
  ORDER BY p.set_id, pr.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Refresh PostgREST and expose group-share changes through Realtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_share_members'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_share_members';
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
, '') = regexp_replace(v_normalized, '[ab]

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    -- Exact normalized names always match; allow one or two character
    -- differences on longer names to absorb ordinary spelling variations.
    IF v_subject_id IS NOT NULL
       AND v_best_distance <= CASE WHEN length(v_normalized) >= 14 THEN 2
                                   WHEN length(v_normalized) >= 7 THEN 1
                                   ELSE 0 END THEN
      RETURN v_subject_id;
    END IF;
  ELSE
    SELECT id INTO v_subject_id
    FROM public.subjects
    WHERE user_id = p_user_id
    ORDER BY sort_order NULLS LAST, created_at
    LIMIT 1;

    IF v_subject_id IS NOT NULL THEN
      RETURN v_subject_id;
    END IF;

    v_name := 'Algemeen';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1
    INTO v_sort_order
  FROM public.subjects
  WHERE user_id = p_user_id;

  INSERT INTO public.subjects (user_id, name, emoji, sort_order, source)
  VALUES (p_user_id, coalesce(v_name, 'Algemeen'), coalesce(nullif(p_subject_emoji, ''), '📚'), v_sort_order, 'manual')
  RETURNING id INTO v_subject_id;

  RETURN v_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_or_create_shared_subject(uuid, text, text) FROM PUBLIC;

-- Every direct Live share is added to the recipient's library automatically.
CREATE OR REPLACE FUNCTION public.sync_direct_live_study_set_library()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN
    RETURN NEW;
  END IF;

  SELECT sub.name, sub.emoji
    INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub
    ON sub.id = s.subject_id
   AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;

  v_subject_id := public.match_or_create_shared_subject(
    NEW.shared_with_user_id,
    v_subject_name,
    v_subject_emoji
  );

  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id)
  DO UPDATE SET subject_id = EXCLUDED.subject_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_direct_live_study_set_library ON public.study_set_shares;
CREATE TRIGGER sync_direct_live_study_set_library
AFTER INSERT OR UPDATE ON public.study_set_shares
FOR EACH ROW EXECUTE FUNCTION public.sync_direct_live_study_set_library();

-- Backfill library entries for existing direct Live shares.
DO $$
DECLARE
  v_share record;
  v_name text;
  v_emoji text;
  v_subject_id uuid;
BEGIN
  FOR v_share IN
    SELECT sh.shared_with_user_id, sh.set_id, s.owner_id, s.subject_id
    FROM public.study_set_shares sh
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.share_mode = 'live'
  LOOP
    SELECT name, emoji INTO v_name, v_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(v_share.shared_with_user_id, v_name, v_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_share.shared_with_user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
END
$$;

-- Grant editing only while the owner has left can_edit enabled.
CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sets s
    WHERE s.id = p_set_id AND s.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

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

-- Group shares are visible to accepted group members and are always Live.
CREATE OR REPLACE FUNCTION public.share_study_set_to_group(
  p_set_id uuid,
  p_group_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_group_owner uuid;
  v_is_public boolean;
  v_subject_name text;
  v_subject_emoji text;
  v_share_id uuid;
  v_message_id uuid;
  v_member record;
  v_subject_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een studieset te delen.';
  END IF;

  SELECT owner_id, subject_id INTO v_owner_id, v_subject_id
  FROM public.study_sets
  WHERE id = p_set_id;

  IF NOT FOUND OR v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'Alleen de maker kan deze studieset delen.';
  END IF;

  SELECT owner_id, coalesce(is_public, false)
    INTO v_group_owner, v_is_public
  FROM public.study_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Studiegroep niet gevonden.';
  END IF;

  IF v_group_owner <> v_user_id AND NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Je bent geen lid van deze studiegroep.';
  END IF;

  IF v_is_public
     AND v_group_owner <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.group_admins
       WHERE group_id = p_group_id AND user_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'Alleen beheerders kunnen in deze openbare groep posten.';
  END IF;

  SELECT name, emoji INTO v_subject_name, v_subject_emoji
  FROM public.subjects
  WHERE id = v_subject_id AND user_id = v_owner_id;

  INSERT INTO public.study_set_group_shares (set_id, group_id, shared_by_user_id)
  VALUES (p_set_id, p_group_id, v_user_id)
  ON CONFLICT (set_id, group_id)
  DO UPDATE SET shared_by_user_id = EXCLUDED.shared_by_user_id, shared_at = now()
  RETURNING id INTO v_share_id;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  VALUES (v_share_id, v_group_owner, true)
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  SELECT v_share_id, gm.user_id, true
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.status = 'accepted'
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  FOR v_member IN
    SELECT user_id
    FROM public.study_set_group_share_members
    WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(
      v_member.user_id,
      v_subject_name,
      v_subject_emoji
    );

    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.share_study_set_to_group(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

-- New accepted group members automatically receive existing Live group shares.
CREATE OR REPLACE FUNCTION public.sync_group_member_live_study_sets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share record;
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  FOR v_share IN
    SELECT gs.id AS group_share_id, gs.set_id, s.owner_id, s.subject_id
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.group_id = NEW.group_id
  LOOP
    INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
    VALUES (v_share.group_share_id, NEW.user_id, true)
    ON CONFLICT (group_share_id, user_id) DO NOTHING;

    SELECT name, emoji INTO v_subject_name, v_subject_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_group_member_live_study_sets ON public.group_members;
CREATE TRIGGER sync_group_member_live_study_sets
AFTER INSERT OR UPDATE OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_group_member_live_study_sets();

-- Owner can revoke Live edit rights for an individual, whether direct-shared or group-shared.
CREATE OR REPLACE FUNCTION public.revoke_study_set_live_edit(
  p_set_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sets
    WHERE id = p_set_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Alleen de maker kan bewerkrechten intrekken.';
  END IF;

  UPDATE public.study_set_shares
  SET can_edit = false
  WHERE set_id = p_set_id
    AND shared_by_user_id = auth.uid()
    AND shared_with_user_id = p_user_id
    AND share_mode = 'live';

  UPDATE public.study_set_group_share_members gm
  SET can_edit = false
  FROM public.study_set_group_shares gs
  WHERE gm.group_share_id = gs.id
    AND gs.set_id = p_set_id
    AND gs.shared_by_user_id = auth.uid()
    AND gm.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;

-- Restrict Live source access to the owner, a directly invited mutual follower,
-- or a member who received the set through a group.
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
    OR public.has_live_study_set_group_access(study_sets.id)
  );

-- Participant list powers the avatars in the overview and on the detail page.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text,
  can_edit boolean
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
          SELECT 1 FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid() AND f2.following_id = s.owner_id
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.study_set_group_shares gs
          JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
          WHERE gs.set_id = s.id AND gm.user_id = auth.uid()
        )
      )
  ),
  participants AS (
    SELECT a.id AS set_id, a.owner_id AS user_id, true AS can_edit
    FROM accessible_sets a

    UNION ALL

    SELECT sh.set_id, sh.shared_with_user_id AS user_id, sh.can_edit
    FROM public.study_set_shares sh
    JOIN accessible_sets a ON a.id = sh.set_id
    WHERE sh.shared_by_user_id = a.owner_id
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id AND f2.following_id = sh.shared_by_user_id
      )

    UNION ALL

    SELECT gs.set_id, gm.user_id, gm.can_edit
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN accessible_sets a ON a.id = gs.set_id
    WHERE gs.shared_by_user_id = a.owner_id
  )
  SELECT
    p.set_id,
    p.user_id,
    pr.username,
    pr.display_name,
    pr.full_name,
    pr.avatar_url,
    bool_or(p.can_edit) AS can_edit
  FROM participants p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id <> auth.uid()
  GROUP BY p.set_id, p.user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url
  ORDER BY p.set_id, pr.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Refresh PostgREST and expose group-share changes through Realtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_share_members'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_share_members';
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
, '')
         AND (v_candidate_normalized ~ '[ab]

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    -- Exact normalized names always match; allow one or two character
    -- differences on longer names to absorb ordinary spelling variations.
    IF v_subject_id IS NOT NULL
       AND v_best_distance <= CASE WHEN length(v_normalized) >= 14 THEN 2
                                   WHEN length(v_normalized) >= 7 THEN 1
                                   ELSE 0 END THEN
      RETURN v_subject_id;
    END IF;
  ELSE
    SELECT id INTO v_subject_id
    FROM public.subjects
    WHERE user_id = p_user_id
    ORDER BY sort_order NULLS LAST, created_at
    LIMIT 1;

    IF v_subject_id IS NOT NULL THEN
      RETURN v_subject_id;
    END IF;

    v_name := 'Algemeen';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1
    INTO v_sort_order
  FROM public.subjects
  WHERE user_id = p_user_id;

  INSERT INTO public.subjects (user_id, name, emoji, sort_order, source)
  VALUES (p_user_id, coalesce(v_name, 'Algemeen'), coalesce(nullif(p_subject_emoji, ''), '📚'), v_sort_order, 'manual')
  RETURNING id INTO v_subject_id;

  RETURN v_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_or_create_shared_subject(uuid, text, text) FROM PUBLIC;

-- Every direct Live share is added to the recipient's library automatically.
CREATE OR REPLACE FUNCTION public.sync_direct_live_study_set_library()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN
    RETURN NEW;
  END IF;

  SELECT sub.name, sub.emoji
    INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub
    ON sub.id = s.subject_id
   AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;

  v_subject_id := public.match_or_create_shared_subject(
    NEW.shared_with_user_id,
    v_subject_name,
    v_subject_emoji
  );

  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id)
  DO UPDATE SET subject_id = EXCLUDED.subject_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_direct_live_study_set_library ON public.study_set_shares;
CREATE TRIGGER sync_direct_live_study_set_library
AFTER INSERT OR UPDATE ON public.study_set_shares
FOR EACH ROW EXECUTE FUNCTION public.sync_direct_live_study_set_library();

-- Backfill library entries for existing direct Live shares.
DO $$
DECLARE
  v_share record;
  v_name text;
  v_emoji text;
  v_subject_id uuid;
BEGIN
  FOR v_share IN
    SELECT sh.shared_with_user_id, sh.set_id, s.owner_id, s.subject_id
    FROM public.study_set_shares sh
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.share_mode = 'live'
  LOOP
    SELECT name, emoji INTO v_name, v_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(v_share.shared_with_user_id, v_name, v_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_share.shared_with_user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
END
$$;

-- Grant editing only while the owner has left can_edit enabled.
CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sets s
    WHERE s.id = p_set_id AND s.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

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

-- Group shares are visible to accepted group members and are always Live.
CREATE OR REPLACE FUNCTION public.share_study_set_to_group(
  p_set_id uuid,
  p_group_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_group_owner uuid;
  v_is_public boolean;
  v_subject_name text;
  v_subject_emoji text;
  v_share_id uuid;
  v_message_id uuid;
  v_member record;
  v_subject_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een studieset te delen.';
  END IF;

  SELECT owner_id, subject_id INTO v_owner_id, v_subject_id
  FROM public.study_sets
  WHERE id = p_set_id;

  IF NOT FOUND OR v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'Alleen de maker kan deze studieset delen.';
  END IF;

  SELECT owner_id, coalesce(is_public, false)
    INTO v_group_owner, v_is_public
  FROM public.study_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Studiegroep niet gevonden.';
  END IF;

  IF v_group_owner <> v_user_id AND NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Je bent geen lid van deze studiegroep.';
  END IF;

  IF v_is_public
     AND v_group_owner <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.group_admins
       WHERE group_id = p_group_id AND user_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'Alleen beheerders kunnen in deze openbare groep posten.';
  END IF;

  SELECT name, emoji INTO v_subject_name, v_subject_emoji
  FROM public.subjects
  WHERE id = v_subject_id AND user_id = v_owner_id;

  INSERT INTO public.study_set_group_shares (set_id, group_id, shared_by_user_id)
  VALUES (p_set_id, p_group_id, v_user_id)
  ON CONFLICT (set_id, group_id)
  DO UPDATE SET shared_by_user_id = EXCLUDED.shared_by_user_id, shared_at = now()
  RETURNING id INTO v_share_id;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  VALUES (v_share_id, v_group_owner, true)
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  SELECT v_share_id, gm.user_id, true
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.status = 'accepted'
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  FOR v_member IN
    SELECT user_id
    FROM public.study_set_group_share_members
    WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(
      v_member.user_id,
      v_subject_name,
      v_subject_emoji
    );

    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.share_study_set_to_group(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

-- New accepted group members automatically receive existing Live group shares.
CREATE OR REPLACE FUNCTION public.sync_group_member_live_study_sets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share record;
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  FOR v_share IN
    SELECT gs.id AS group_share_id, gs.set_id, s.owner_id, s.subject_id
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.group_id = NEW.group_id
  LOOP
    INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
    VALUES (v_share.group_share_id, NEW.user_id, true)
    ON CONFLICT (group_share_id, user_id) DO NOTHING;

    SELECT name, emoji INTO v_subject_name, v_subject_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_group_member_live_study_sets ON public.group_members;
CREATE TRIGGER sync_group_member_live_study_sets
AFTER INSERT OR UPDATE OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_group_member_live_study_sets();

-- Owner can revoke Live edit rights for an individual, whether direct-shared or group-shared.
CREATE OR REPLACE FUNCTION public.revoke_study_set_live_edit(
  p_set_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sets
    WHERE id = p_set_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Alleen de maker kan bewerkrechten intrekken.';
  END IF;

  UPDATE public.study_set_shares
  SET can_edit = false
  WHERE set_id = p_set_id
    AND shared_by_user_id = auth.uid()
    AND shared_with_user_id = p_user_id
    AND share_mode = 'live';

  UPDATE public.study_set_group_share_members gm
  SET can_edit = false
  FROM public.study_set_group_shares gs
  WHERE gm.group_share_id = gs.id
    AND gs.set_id = p_set_id
    AND gs.shared_by_user_id = auth.uid()
    AND gm.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;

-- Restrict Live source access to the owner, a directly invited mutual follower,
-- or a member who received the set through a group.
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
    OR public.has_live_study_set_group_access(study_sets.id)
  );

-- Participant list powers the avatars in the overview and on the detail page.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text,
  can_edit boolean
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
          SELECT 1 FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid() AND f2.following_id = s.owner_id
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.study_set_group_shares gs
          JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
          WHERE gs.set_id = s.id AND gm.user_id = auth.uid()
        )
      )
  ),
  participants AS (
    SELECT a.id AS set_id, a.owner_id AS user_id, true AS can_edit
    FROM accessible_sets a

    UNION ALL

    SELECT sh.set_id, sh.shared_with_user_id AS user_id, sh.can_edit
    FROM public.study_set_shares sh
    JOIN accessible_sets a ON a.id = sh.set_id
    WHERE sh.shared_by_user_id = a.owner_id
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id AND f2.following_id = sh.shared_by_user_id
      )

    UNION ALL

    SELECT gs.set_id, gm.user_id, gm.can_edit
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN accessible_sets a ON a.id = gs.set_id
    WHERE gs.shared_by_user_id = a.owner_id
  )
  SELECT
    p.set_id,
    p.user_id,
    pr.username,
    pr.display_name,
    pr.full_name,
    pr.avatar_url,
    bool_or(p.can_edit) AS can_edit
  FROM participants p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id <> auth.uid()
  GROUP BY p.set_id, p.user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url
  ORDER BY p.set_id, pr.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Refresh PostgREST and expose group-share changes through Realtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_share_members'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_share_members';
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
 OR v_normalized ~ '[ab]

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    -- Exact normalized names always match; allow one or two character
    -- differences on longer names to absorb ordinary spelling variations.
    IF v_subject_id IS NOT NULL
       AND v_best_distance <= CASE WHEN length(v_normalized) >= 14 THEN 2
                                   WHEN length(v_normalized) >= 7 THEN 1
                                   ELSE 0 END THEN
      RETURN v_subject_id;
    END IF;
  ELSE
    SELECT id INTO v_subject_id
    FROM public.subjects
    WHERE user_id = p_user_id
    ORDER BY sort_order NULLS LAST, created_at
    LIMIT 1;

    IF v_subject_id IS NOT NULL THEN
      RETURN v_subject_id;
    END IF;

    v_name := 'Algemeen';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1
    INTO v_sort_order
  FROM public.subjects
  WHERE user_id = p_user_id;

  INSERT INTO public.subjects (user_id, name, emoji, sort_order, source)
  VALUES (p_user_id, coalesce(v_name, 'Algemeen'), coalesce(nullif(p_subject_emoji, ''), '📚'), v_sort_order, 'manual')
  RETURNING id INTO v_subject_id;

  RETURN v_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_or_create_shared_subject(uuid, text, text) FROM PUBLIC;

-- Every direct Live share is added to the recipient's library automatically.
CREATE OR REPLACE FUNCTION public.sync_direct_live_study_set_library()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN
    RETURN NEW;
  END IF;

  SELECT sub.name, sub.emoji
    INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub
    ON sub.id = s.subject_id
   AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;

  v_subject_id := public.match_or_create_shared_subject(
    NEW.shared_with_user_id,
    v_subject_name,
    v_subject_emoji
  );

  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id)
  DO UPDATE SET subject_id = EXCLUDED.subject_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_direct_live_study_set_library ON public.study_set_shares;
CREATE TRIGGER sync_direct_live_study_set_library
AFTER INSERT OR UPDATE ON public.study_set_shares
FOR EACH ROW EXECUTE FUNCTION public.sync_direct_live_study_set_library();

-- Backfill library entries for existing direct Live shares.
DO $$
DECLARE
  v_share record;
  v_name text;
  v_emoji text;
  v_subject_id uuid;
BEGIN
  FOR v_share IN
    SELECT sh.shared_with_user_id, sh.set_id, s.owner_id, s.subject_id
    FROM public.study_set_shares sh
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.share_mode = 'live'
  LOOP
    SELECT name, emoji INTO v_name, v_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(v_share.shared_with_user_id, v_name, v_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_share.shared_with_user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
END
$$;

-- Grant editing only while the owner has left can_edit enabled.
CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sets s
    WHERE s.id = p_set_id AND s.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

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

-- Group shares are visible to accepted group members and are always Live.
CREATE OR REPLACE FUNCTION public.share_study_set_to_group(
  p_set_id uuid,
  p_group_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_group_owner uuid;
  v_is_public boolean;
  v_subject_name text;
  v_subject_emoji text;
  v_share_id uuid;
  v_message_id uuid;
  v_member record;
  v_subject_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een studieset te delen.';
  END IF;

  SELECT owner_id, subject_id INTO v_owner_id, v_subject_id
  FROM public.study_sets
  WHERE id = p_set_id;

  IF NOT FOUND OR v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'Alleen de maker kan deze studieset delen.';
  END IF;

  SELECT owner_id, coalesce(is_public, false)
    INTO v_group_owner, v_is_public
  FROM public.study_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Studiegroep niet gevonden.';
  END IF;

  IF v_group_owner <> v_user_id AND NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Je bent geen lid van deze studiegroep.';
  END IF;

  IF v_is_public
     AND v_group_owner <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.group_admins
       WHERE group_id = p_group_id AND user_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'Alleen beheerders kunnen in deze openbare groep posten.';
  END IF;

  SELECT name, emoji INTO v_subject_name, v_subject_emoji
  FROM public.subjects
  WHERE id = v_subject_id AND user_id = v_owner_id;

  INSERT INTO public.study_set_group_shares (set_id, group_id, shared_by_user_id)
  VALUES (p_set_id, p_group_id, v_user_id)
  ON CONFLICT (set_id, group_id)
  DO UPDATE SET shared_by_user_id = EXCLUDED.shared_by_user_id, shared_at = now()
  RETURNING id INTO v_share_id;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  VALUES (v_share_id, v_group_owner, true)
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  SELECT v_share_id, gm.user_id, true
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.status = 'accepted'
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  FOR v_member IN
    SELECT user_id
    FROM public.study_set_group_share_members
    WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(
      v_member.user_id,
      v_subject_name,
      v_subject_emoji
    );

    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.share_study_set_to_group(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

-- New accepted group members automatically receive existing Live group shares.
CREATE OR REPLACE FUNCTION public.sync_group_member_live_study_sets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share record;
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  FOR v_share IN
    SELECT gs.id AS group_share_id, gs.set_id, s.owner_id, s.subject_id
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.group_id = NEW.group_id
  LOOP
    INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
    VALUES (v_share.group_share_id, NEW.user_id, true)
    ON CONFLICT (group_share_id, user_id) DO NOTHING;

    SELECT name, emoji INTO v_subject_name, v_subject_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_group_member_live_study_sets ON public.group_members;
CREATE TRIGGER sync_group_member_live_study_sets
AFTER INSERT OR UPDATE OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_group_member_live_study_sets();

-- Owner can revoke Live edit rights for an individual, whether direct-shared or group-shared.
CREATE OR REPLACE FUNCTION public.revoke_study_set_live_edit(
  p_set_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sets
    WHERE id = p_set_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Alleen de maker kan bewerkrechten intrekken.';
  END IF;

  UPDATE public.study_set_shares
  SET can_edit = false
  WHERE set_id = p_set_id
    AND shared_by_user_id = auth.uid()
    AND shared_with_user_id = p_user_id
    AND share_mode = 'live';

  UPDATE public.study_set_group_share_members gm
  SET can_edit = false
  FROM public.study_set_group_shares gs
  WHERE gm.group_share_id = gs.id
    AND gs.set_id = p_set_id
    AND gs.shared_by_user_id = auth.uid()
    AND gm.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;

-- Restrict Live source access to the owner, a directly invited mutual follower,
-- or a member who received the set through a group.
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
    OR public.has_live_study_set_group_access(study_sets.id)
  );

-- Participant list powers the avatars in the overview and on the detail page.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text,
  can_edit boolean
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
          SELECT 1 FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid() AND f2.following_id = s.owner_id
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.study_set_group_shares gs
          JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
          WHERE gs.set_id = s.id AND gm.user_id = auth.uid()
        )
      )
  ),
  participants AS (
    SELECT a.id AS set_id, a.owner_id AS user_id, true AS can_edit
    FROM accessible_sets a

    UNION ALL

    SELECT sh.set_id, sh.shared_with_user_id AS user_id, sh.can_edit
    FROM public.study_set_shares sh
    JOIN accessible_sets a ON a.id = sh.set_id
    WHERE sh.shared_by_user_id = a.owner_id
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id AND f2.following_id = sh.shared_by_user_id
      )

    UNION ALL

    SELECT gs.set_id, gm.user_id, gm.can_edit
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN accessible_sets a ON a.id = gs.set_id
    WHERE gs.shared_by_user_id = a.owner_id
  )
  SELECT
    p.set_id,
    p.user_id,
    pr.username,
    pr.display_name,
    pr.full_name,
    pr.avatar_url,
    bool_or(p.can_edit) AS can_edit
  FROM participants p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id <> auth.uid()
  GROUP BY p.set_id, p.user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url
  ORDER BY p.set_id, pr.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Refresh PostgREST and expose group-share changes through Realtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_share_members'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_share_members';
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
) THEN
        -- Keep distinct school-course variants such as Wiskunde A and B separate.
        v_distance := 2147483646;
      ELSE
        v_distance := public.shared_subject_name_distance(v_candidate_normalized, v_normalized);
      END IF;

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    -- Exact normalized names always match; allow one or two character
    -- differences on longer names to absorb ordinary spelling variations.
    IF v_subject_id IS NOT NULL
       AND v_best_distance <= CASE WHEN length(v_normalized) >= 14 THEN 2
                                   WHEN length(v_normalized) >= 7 THEN 1
                                   ELSE 0 END THEN
      RETURN v_subject_id;
    END IF;
  ELSE
    SELECT id INTO v_subject_id
    FROM public.subjects
    WHERE user_id = p_user_id
    ORDER BY sort_order NULLS LAST, created_at
    LIMIT 1;

    IF v_subject_id IS NOT NULL THEN
      RETURN v_subject_id;
    END IF;

    v_name := 'Algemeen';
  END IF;

  SELECT coalesce(max(sort_order), -1) + 1
    INTO v_sort_order
  FROM public.subjects
  WHERE user_id = p_user_id;

  INSERT INTO public.subjects (user_id, name, emoji, sort_order, source)
  VALUES (p_user_id, coalesce(v_name, 'Algemeen'), coalesce(nullif(p_subject_emoji, ''), '📚'), v_sort_order, 'manual')
  RETURNING id INTO v_subject_id;

  RETURN v_subject_id;
END;
$$;

REVOKE ALL ON FUNCTION public.match_or_create_shared_subject(uuid, text, text) FROM PUBLIC;

-- Every direct Live share is added to the recipient's library automatically.
CREATE OR REPLACE FUNCTION public.sync_direct_live_study_set_library()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN
    RETURN NEW;
  END IF;

  SELECT sub.name, sub.emoji
    INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub
    ON sub.id = s.subject_id
   AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;

  v_subject_id := public.match_or_create_shared_subject(
    NEW.shared_with_user_id,
    v_subject_name,
    v_subject_emoji
  );

  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id)
  DO UPDATE SET subject_id = EXCLUDED.subject_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_direct_live_study_set_library ON public.study_set_shares;
CREATE TRIGGER sync_direct_live_study_set_library
AFTER INSERT OR UPDATE ON public.study_set_shares
FOR EACH ROW EXECUTE FUNCTION public.sync_direct_live_study_set_library();

-- Backfill library entries for existing direct Live shares.
DO $$
DECLARE
  v_share record;
  v_name text;
  v_emoji text;
  v_subject_id uuid;
BEGIN
  FOR v_share IN
    SELECT sh.shared_with_user_id, sh.set_id, s.owner_id, s.subject_id
    FROM public.study_set_shares sh
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.share_mode = 'live'
  LOOP
    SELECT name, emoji INTO v_name, v_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(v_share.shared_with_user_id, v_name, v_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_share.shared_with_user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
END
$$;

-- Grant editing only while the owner has left can_edit enabled.
CREATE OR REPLACE FUNCTION public.can_edit_study_set(p_set_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.study_sets s
    WHERE s.id = p_set_id AND s.owner_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1
    FROM public.study_set_shares sh
    WHERE sh.set_id = p_set_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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
  OR EXISTS (
    SELECT 1
    FROM public.study_set_group_share_members gm
    JOIN public.study_set_group_shares gs ON gs.id = gm.group_share_id
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.set_id = p_set_id
      AND gs.shared_by_user_id = s.owner_id
      AND gm.user_id = auth.uid()
      AND gm.can_edit = true
  );
$$;

REVOKE ALL ON FUNCTION public.can_edit_study_set(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;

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

-- Group shares are visible to accepted group members and are always Live.
CREATE OR REPLACE FUNCTION public.share_study_set_to_group(
  p_set_id uuid,
  p_group_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_owner_id uuid;
  v_group_owner uuid;
  v_is_public boolean;
  v_subject_name text;
  v_subject_emoji text;
  v_share_id uuid;
  v_message_id uuid;
  v_member record;
  v_subject_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Je moet ingelogd zijn om een studieset te delen.';
  END IF;

  SELECT owner_id, subject_id INTO v_owner_id, v_subject_id
  FROM public.study_sets
  WHERE id = p_set_id;

  IF NOT FOUND OR v_owner_id <> v_user_id THEN
    RAISE EXCEPTION 'Alleen de maker kan deze studieset delen.';
  END IF;

  SELECT owner_id, coalesce(is_public, false)
    INTO v_group_owner, v_is_public
  FROM public.study_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Studiegroep niet gevonden.';
  END IF;

  IF v_group_owner <> v_user_id AND NOT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = p_group_id AND user_id = v_user_id AND status = 'accepted'
  ) THEN
    RAISE EXCEPTION 'Je bent geen lid van deze studiegroep.';
  END IF;

  IF v_is_public
     AND v_group_owner <> v_user_id
     AND NOT EXISTS (
       SELECT 1 FROM public.group_admins
       WHERE group_id = p_group_id AND user_id = v_user_id
     ) THEN
    RAISE EXCEPTION 'Alleen beheerders kunnen in deze openbare groep posten.';
  END IF;

  SELECT name, emoji INTO v_subject_name, v_subject_emoji
  FROM public.subjects
  WHERE id = v_subject_id AND user_id = v_owner_id;

  INSERT INTO public.study_set_group_shares (set_id, group_id, shared_by_user_id)
  VALUES (p_set_id, p_group_id, v_user_id)
  ON CONFLICT (set_id, group_id)
  DO UPDATE SET shared_by_user_id = EXCLUDED.shared_by_user_id, shared_at = now()
  RETURNING id INTO v_share_id;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  VALUES (v_share_id, v_group_owner, true)
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
  SELECT v_share_id, gm.user_id, true
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id AND gm.status = 'accepted'
  ON CONFLICT (group_share_id, user_id) DO NOTHING;

  FOR v_member IN
    SELECT user_id
    FROM public.study_set_group_share_members
    WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(
      v_member.user_id,
      v_subject_name,
      v_subject_emoji
    );

    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

REVOKE ALL ON FUNCTION public.share_study_set_to_group(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

-- New accepted group members automatically receive existing Live group shares.
CREATE OR REPLACE FUNCTION public.sync_group_member_live_study_sets()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_share record;
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id;
    RETURN OLD;
  END IF;

  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id
      AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id;
    RETURN NEW;
  END IF;

  FOR v_share IN
    SELECT gs.id AS group_share_id, gs.set_id, s.owner_id, s.subject_id
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.group_id = NEW.group_id
  LOOP
    INSERT INTO public.study_set_group_share_members (group_share_id, user_id, can_edit)
    VALUES (v_share.group_share_id, NEW.user_id, true)
    ON CONFLICT (group_share_id, user_id) DO NOTHING;

    SELECT name, emoji INTO v_subject_name, v_subject_emoji
    FROM public.subjects
    WHERE id = v_share.subject_id AND user_id = v_share.owner_id;

    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id)
    DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_group_member_live_study_sets ON public.group_members;
CREATE TRIGGER sync_group_member_live_study_sets
AFTER INSERT OR UPDATE OR DELETE ON public.group_members
FOR EACH ROW EXECUTE FUNCTION public.sync_group_member_live_study_sets();

-- Owner can revoke Live edit rights for an individual, whether direct-shared or group-shared.
CREATE OR REPLACE FUNCTION public.revoke_study_set_live_edit(
  p_set_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.study_sets
    WHERE id = p_set_id AND owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Alleen de maker kan bewerkrechten intrekken.';
  END IF;

  UPDATE public.study_set_shares
  SET can_edit = false
  WHERE set_id = p_set_id
    AND shared_by_user_id = auth.uid()
    AND shared_with_user_id = p_user_id
    AND share_mode = 'live';

  UPDATE public.study_set_group_share_members gm
  SET can_edit = false
  FROM public.study_set_group_shares gs
  WHERE gm.group_share_id = gs.id
    AND gs.set_id = p_set_id
    AND gs.shared_by_user_id = auth.uid()
    AND gm.user_id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;

-- Restrict Live source access to the owner, a directly invited mutual follower,
-- or a member who received the set through a group.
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
    OR public.has_live_study_set_group_access(study_sets.id)
  );

-- Participant list powers the avatars in the overview and on the detail page.
CREATE OR REPLACE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[])
RETURNS TABLE (
  set_id uuid,
  user_id uuid,
  username text,
  display_name text,
  full_name text,
  avatar_url text,
  can_edit boolean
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
          SELECT 1 FROM public.study_set_shares mine
          WHERE mine.set_id = s.id
            AND mine.shared_by_user_id = s.owner_id
            AND mine.shared_with_user_id = auth.uid()
            AND mine.share_mode = 'live'
            AND EXISTS (
              SELECT 1 FROM public.follows f1
              WHERE f1.follower_id = s.owner_id AND f1.following_id = auth.uid()
            )
            AND EXISTS (
              SELECT 1 FROM public.follows f2
              WHERE f2.follower_id = auth.uid() AND f2.following_id = s.owner_id
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.study_set_group_shares gs
          JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
          WHERE gs.set_id = s.id AND gm.user_id = auth.uid()
        )
      )
  ),
  participants AS (
    SELECT a.id AS set_id, a.owner_id AS user_id, true AS can_edit
    FROM accessible_sets a

    UNION ALL

    SELECT sh.set_id, sh.shared_with_user_id AS user_id, sh.can_edit
    FROM public.study_set_shares sh
    JOIN accessible_sets a ON a.id = sh.set_id
    WHERE sh.shared_by_user_id = a.owner_id
      AND sh.share_mode = 'live'
      AND EXISTS (
        SELECT 1 FROM public.follows f1
        WHERE f1.follower_id = sh.shared_by_user_id AND f1.following_id = sh.shared_with_user_id
      )
      AND EXISTS (
        SELECT 1 FROM public.follows f2
        WHERE f2.follower_id = sh.shared_with_user_id AND f2.following_id = sh.shared_by_user_id
      )

    UNION ALL

    SELECT gs.set_id, gm.user_id, gm.can_edit
    FROM public.study_set_group_shares gs
    JOIN public.study_set_group_share_members gm ON gm.group_share_id = gs.id
    JOIN accessible_sets a ON a.id = gs.set_id
    WHERE gs.shared_by_user_id = a.owner_id
  )
  SELECT
    p.set_id,
    p.user_id,
    pr.username,
    pr.display_name,
    pr.full_name,
    pr.avatar_url,
    bool_or(p.can_edit) AS can_edit
  FROM participants p
  JOIN public.profiles pr ON pr.user_id = p.user_id
  WHERE p.user_id <> auth.uid()
  GROUP BY p.set_id, p.user_id, pr.username, pr.display_name, pr.full_name, pr.avatar_url
  ORDER BY p.set_id, pr.username;
$$;

REVOKE ALL ON FUNCTION public.get_study_set_live_participants(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;

-- Refresh PostgREST and expose group-share changes through Realtime.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_shares'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_shares';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'study_set_group_share_members'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.study_set_group_share_members';
    END IF;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';
