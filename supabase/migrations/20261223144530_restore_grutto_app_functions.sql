SET search_path = public, extensions;
SET check_function_bodies = false;

CREATE FUNCTION public.add_owner_to_library() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.owner_id, NEW.id, NEW.subject_id)
  ON CONFLICT (user_id, set_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.can_edit_study_set(p_set_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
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
    JOIN public.study_sets s ON s.id = sh.set_id
    WHERE sh.set_id = p_set_id
      AND sh.shared_by_user_id = s.owner_id
      AND sh.shared_with_user_id = auth.uid()
      AND sh.share_mode = 'live'
      AND sh.can_edit = true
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

CREATE FUNCTION public.can_view_profile(p_profile_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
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

CREATE FUNCTION public.consume_login_attempt(bucket_key text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE attempt_count integer;
BEGIN
INSERT INTO public.login_rate_limits AS limits (key) VALUES (bucket_key)
ON CONFLICT (key) DO UPDATE SET attempts = CASE WHEN limits.window_started_at < now() - interval '15 minutes' THEN 1 ELSE limits.attempts + 1 END, window_started_at = CASE WHEN limits.window_started_at < now() - interval '15 minutes' THEN now() ELSE limits.window_started_at END
RETURNING attempts INTO attempt_count;
RETURN attempt_count <= 10;
END; $$;

CREATE FUNCTION public.convert_one_way_followers_to_requests() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF OLD.is_private = false AND NEW.is_private = true THEN
    INSERT INTO public.follow_requests (requester_id, target_id, status, created_at)
    SELECT f.follower_id, NEW.user_id, 'pending', now()
    FROM public.follows f
    JOIN auth.users requester_account ON requester_account.id = f.follower_id
    WHERE f.following_id = NEW.user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.follows reciprocal
        WHERE reciprocal.follower_id = NEW.user_id
          AND reciprocal.following_id = f.follower_id
      )
    ON CONFLICT (requester_id, target_id)
    DO UPDATE SET status = 'pending', created_at = now();

    INSERT INTO public.notifications (recipient_id, sender_id, type, message, created_at, read_status)
    SELECT fr.target_id, fr.requester_id, 'follow_request',
           'heeft je een volgverzoek gestuurd', now(), false
    FROM public.follow_requests fr
    WHERE fr.target_id = NEW.user_id
      AND fr.status = 'pending'
      AND NOT EXISTS (
        SELECT 1 FROM public.notifications n
        WHERE n.recipient_id = fr.target_id
          AND n.sender_id = fr.requester_id
          AND n.type = 'follow_request'
      );

    DELETE FROM public.follows f
    WHERE f.following_id = NEW.user_id
      AND NOT EXISTS (
        SELECT 1 FROM public.follows reciprocal
        WHERE reciprocal.follower_id = NEW.user_id
          AND reciprocal.following_id = f.follower_id
      );
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.get_follow_counts(p_user_id uuid) RETURNS TABLE(follower_count bigint, following_count bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT
    (SELECT count(*) FROM public.follows f WHERE f.following_id = p_user_id),
    (SELECT count(*) FROM public.follows f WHERE f.follower_id = p_user_id)
  WHERE (select auth.uid()) IS NOT NULL;
$$;

CREATE FUNCTION public.get_my_pending_study_group_invites() RETURNS TABLE(invitation_id uuid, group_id uuid, invited_by uuid, request_type text, group_name text, group_avatar_url text, inviter_full_name text, inviter_display_name text, inviter_username text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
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

CREATE FUNCTION public.get_study_set_live_participants(p_set_ids uuid[]) RETURNS TABLE(set_id uuid, user_id uuid, username text, display_name text, full_name text, avatar_url text, can_edit boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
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
          WHERE gs.set_id = s.id
            AND gs.shared_by_user_id = s.owner_id
            AND gm.user_id = auth.uid()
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

CREATE FUNCTION public.has_live_study_set_group_access(p_set_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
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

CREATE FUNCTION public.is_group_member(_user_id uuid, _group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_members
    WHERE user_id = _user_id
      AND group_id = _group_id
      AND status = 'accepted'
  )
$$;

CREATE FUNCTION public.is_group_owner(_user_id uuid, _group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_groups
    WHERE id = _group_id
      AND owner_id = _user_id
  )
$$;

CREATE FUNCTION public.is_study_set_group_share_owner(p_group_share_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_set_group_shares gs
    JOIN public.study_sets s ON s.id = gs.set_id
    WHERE gs.id = p_group_share_id
      AND s.owner_id = auth.uid()
  );
$$;

CREATE FUNCTION public.is_study_set_owner(p_set_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.study_sets s
    WHERE s.id = p_set_id
      AND s.owner_id = auth.uid()
  );
$$;

CREATE FUNCTION public.match_or_create_shared_subject(p_user_id uuid, p_subject_name text, p_subject_emoji text DEFAULT '📚'::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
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
         AND regexp_replace(v_candidate_normalized, '[ab]$', '') = regexp_replace(v_normalized, '[ab]$', '')
         AND (v_candidate_normalized ~ '[ab]$' OR v_normalized ~ '[ab]$') THEN
        v_distance := 2147483646;
      ELSE
        v_distance := public.shared_subject_name_distance(v_candidate_normalized, v_normalized);
      END IF;

      IF v_distance < v_best_distance THEN
        v_best_distance := v_distance;
        v_subject_id := v_candidate.id;
      END IF;
    END LOOP;

    IF v_subject_id IS NOT NULL
       AND (
         (length(v_normalized) >= 14 AND v_best_distance <= 2)
         OR (length(v_normalized) >= 7 AND v_best_distance <= 1)
         OR (length(v_normalized) < 7 AND v_best_distance = 0)
       ) THEN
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
$_$;

CREATE FUNCTION public.normalize_shared_subject_name(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE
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

CREATE FUNCTION public.notify_study_group_post() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_name text;
BEGIN
  SELECT sg.name
    INTO v_group_name
  FROM public.study_groups sg
  WHERE sg.id = NEW.group_id;

  INSERT INTO public.notifications (
    recipient_id,
    sender_id,
    type,
    message,
    group_id,
    group_message_id
  )
  SELECT
    recipients.user_id,
    NEW.sender_id,
    'group_post',
    'heeft een nieuw bericht geplaatst in "' || COALESCE(v_group_name, 'je studiegroep') || '".',
    NEW.group_id,
    NEW.id
  FROM (
    SELECT sg.owner_id AS user_id
    FROM public.study_groups sg
    WHERE sg.id = NEW.group_id
    UNION
    SELECT gm.user_id
    FROM public.group_members gm
    WHERE gm.group_id = NEW.group_id AND gm.status = 'accepted'
    UNION
    SELECT ga.user_id
    FROM public.group_admins ga
    WHERE ga.group_id = NEW.group_id
  ) AS recipients
  WHERE recipients.user_id IS NOT NULL AND recipients.user_id <> NEW.sender_id
  ON CONFLICT (recipient_id, group_message_id)
    WHERE group_message_id IS NOT NULL
    DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE FUNCTION public.respond_to_follow_request(p_request_id uuid, p_accept boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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

CREATE FUNCTION public.respond_to_study_group_invite(p_invitation_id uuid, p_accept boolean) RETURNS TABLE(group_id uuid, group_name text, invited_by uuid, new_status text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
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
  WHERE id = p_invitation_id AND user_id = auth.uid();

  DELETE FROM public.notifications
  WHERE recipient_id = auth.uid()
    AND sender_id = v_invited_by
    AND type = 'group_invite'
    AND group_id = v_group_id;

  SELECT COALESCE(NULLIF(p.display_name, ''), NULLIF(p.full_name, ''), 'Iemand')
    INTO v_responder_name
  FROM public.profiles AS p
  WHERE p.user_id = auth.uid();

  INSERT INTO public.notifications (recipient_id, sender_id, type, message, group_id)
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

  RETURN QUERY SELECT v_group_id, v_group_name, v_invited_by, v_new_status;
END;
$$;

CREATE FUNCTION public.revoke_study_set_live_edit(p_set_id uuid, p_user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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

CREATE FUNCTION public.search_profiles_for_group_invite(p_query text, p_limit integer DEFAULT 50) RETURNS TABLE(user_id uuid, username text, full_name text, display_name text, avatar_url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT p.user_id, p.username, p.full_name, p.display_name, p.avatar_url
  FROM public.profiles AS p
  WHERE auth.uid() IS NOT NULL
    AND p.user_id <> auth.uid()
    AND length(trim(COALESCE(p_query, ''))) >= 2
    AND (
      position(lower(trim(p_query)) IN lower(COALESCE(p.username, ''))) > 0
      OR position(lower(trim(p_query)) IN lower(COALESCE(p.display_name, ''))) > 0
      OR position(lower(trim(p_query)) IN lower(COALESCE(p.full_name, ''))) > 0
    )
  ORDER BY
    CASE WHEN lower(COALESCE(p.username, '')) = lower(trim(p_query))
      THEN 0 ELSE 1 END,
    lower(COALESCE(p.display_name, p.full_name, p.username, ''))
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
$$;

CREATE FUNCTION public.share_study_set_to_group(p_set_id uuid, p_group_id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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

  IF v_is_public AND v_group_owner <> v_user_id
     AND NOT EXISTS (SELECT 1 FROM public.group_admins WHERE group_id = p_group_id AND user_id = v_user_id) THEN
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

  FOR v_member IN SELECT user_id FROM public.study_set_group_share_members WHERE group_share_id = v_share_id
  LOOP
    v_subject_id := public.match_or_create_shared_subject(v_member.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (v_member.user_id, p_set_id, v_subject_id)
    ON CONFLICT (user_id, set_id) DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;

  INSERT INTO public.group_messages (group_id, sender_id, content, study_set_id)
  VALUES (p_group_id, v_user_id, 'heeft een Live-studieset gedeeld.', p_set_id)
  RETURNING id INTO v_message_id;

  RETURN v_message_id;
END;
$$;

CREATE FUNCTION public.shared_subject_name_distance(a text, b text) RETURNS integer
    LANGUAGE plpgsql IMMUTABLE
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
  FOR j IN 0..length(v_b) LOOP v_prev[j + 1] := j; END LOOP;
  FOR i IN 1..length(v_a) LOOP
    v_curr[1] := i;
    FOR j IN 1..length(v_b) LOOP
      v_cost := CASE WHEN substr(v_a, i, 1) = substr(v_b, j, 1) THEN 0 ELSE 1 END;
      v_curr[j + 1] := least(v_prev[j + 1] + 1, v_curr[j] + 1, v_prev[j] + v_cost);
    END LOOP;
    v_prev := v_curr;
  END LOOP;
  RETURN v_prev[length(v_b) + 1];
END;
$$;

CREATE FUNCTION public.sync_direct_live_study_set_library() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_subject_name text;
  v_subject_emoji text;
  v_subject_id uuid;
BEGIN
  IF NEW.share_mode <> 'live' THEN RETURN NEW; END IF;
  SELECT sub.name, sub.emoji INTO v_subject_name, v_subject_emoji
  FROM public.study_sets s
  LEFT JOIN public.subjects sub ON sub.id = s.subject_id AND sub.user_id = s.owner_id
  WHERE s.id = NEW.set_id;
  v_subject_id := public.match_or_create_shared_subject(NEW.shared_with_user_id, v_subject_name, v_subject_emoji);
  INSERT INTO public.study_set_library (user_id, set_id, subject_id)
  VALUES (NEW.shared_with_user_id, NEW.set_id, v_subject_id)
  ON CONFLICT (user_id, set_id) DO UPDATE SET subject_id = EXCLUDED.subject_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.sync_group_member_live_study_sets() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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
    WHERE gm.group_share_id = gs.id AND gs.group_id = OLD.group_id
      AND gm.user_id = OLD.user_id
      AND gm.user_id <> (SELECT owner_id FROM public.study_groups WHERE id = OLD.group_id);
    RETURN OLD;
  END IF;
  IF NEW.status <> 'accepted' THEN
    DELETE FROM public.study_set_group_share_members gm
    USING public.study_set_group_shares gs
    WHERE gm.group_share_id = gs.id AND gs.group_id = NEW.group_id
      AND gm.user_id = NEW.user_id
      AND gm.user_id <> (SELECT owner_id FROM public.study_groups WHERE id = NEW.group_id);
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
    FROM public.subjects WHERE id = v_share.subject_id AND user_id = v_share.owner_id;
    v_subject_id := public.match_or_create_shared_subject(NEW.user_id, v_subject_name, v_subject_emoji);
    INSERT INTO public.study_set_library (user_id, set_id, subject_id)
    VALUES (NEW.user_id, v_share.set_id, v_subject_id)
    ON CONFLICT (user_id, set_id) DO UPDATE SET subject_id = EXCLUDED.subject_id;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.update_updated_at_column() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

SET check_function_bodies = true;
