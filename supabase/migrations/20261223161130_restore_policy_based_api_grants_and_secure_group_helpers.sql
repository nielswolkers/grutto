
BEGIN;

-- Keep future public-schema objects inaccessible until explicitly granted.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- Start from a known, least-privilege ACL state for current public objects.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public
  FROM PUBLIC, anon, authenticated, service_role;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Server-side Edge Functions use the service role. It bypasses RLS; keep it
-- server-only and do not expose its key in the browser.
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- Tighten the two SECURITY DEFINER helpers that are referenced by group RLS
-- policies. They must never trust an arbitrary user id supplied by a caller.
CREATE OR REPLACE FUNCTION public.is_group_member(_user_id uuid, _group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _user_id = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.group_members gm
       WHERE gm.user_id = _user_id
         AND gm.group_id = _group_id
         AND gm.status = 'accepted'
     );
$function$;

CREATE OR REPLACE FUNCTION public.is_group_owner(_user_id uuid, _group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _user_id = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.study_groups sg
       WHERE sg.id = _group_id
         AND sg.owner_id = _user_id
     );
$function$;

-- Explicitly put pg_temp last for every SECURITY DEFINER function in public.
DO $$
DECLARE
  f record;
  arg_types text;
BEGIN
  FOR f IN
    SELECT p.oid, n.nspname, p.proname, p.proargtypes
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef
  LOOP
    SELECT coalesce(string_agg(format_type(x.type_oid, NULL), ', ' ORDER BY x.ordinality), '')
      INTO arg_types
    FROM unnest(f.proargtypes::oid[]) WITH ORDINALITY AS x(type_oid, ordinality);

    EXECUTE format(
      'ALTER FUNCTION %I.%I(%s) SET search_path = public, pg_temp',
      f.nspname, f.proname, arg_types
    );
  END LOOP;
END $$;

-- Derive table grants from the restored RLS policy verbs:
-- policies for PUBLIC map to anon + authenticated; authenticated-only
-- policies map only to authenticated. Tables without policies get no
-- Data API privileges (notably public.login_rate_limits).
DO $$
DECLARE
  p record;
  target_role text;
  grant_roles text[];
  grant_privileges text[];
BEGIN
  FOR p IN
    SELECT tablename,
           policy_role,
           array_agg(DISTINCT cmd) AS commands
    FROM (
      SELECT tablename, cmd, unnest(roles)::text AS policy_role
      FROM pg_policies
      WHERE schemaname = 'public'
    ) policy_rows
    GROUP BY tablename, policy_role
  LOOP
    IF p.policy_role = 'public' THEN
      grant_roles := ARRAY['anon', 'authenticated'];
    ELSIF p.policy_role = 'authenticated' THEN
      grant_roles := ARRAY['authenticated'];
    ELSE
      CONTINUE;
    END IF;

    grant_privileges := ARRAY[]::text[];
    IF 'ALL' = ANY(p.commands) OR 'SELECT' = ANY(p.commands) THEN
      grant_privileges := array_append(grant_privileges, 'SELECT');
    END IF;
    IF 'ALL' = ANY(p.commands) OR 'INSERT' = ANY(p.commands) THEN
      grant_privileges := array_append(grant_privileges, 'INSERT');
    END IF;
    IF 'ALL' = ANY(p.commands) OR 'UPDATE' = ANY(p.commands) THEN
      grant_privileges := array_append(grant_privileges, 'UPDATE');
    END IF;
    IF 'ALL' = ANY(p.commands) OR 'DELETE' = ANY(p.commands) THEN
      grant_privileges := array_append(grant_privileges, 'DELETE');
    END IF;

    IF cardinality(grant_privileges) > 0 THEN
      FOREACH target_role IN ARRAY grant_roles LOOP
        EXECUTE format(
          'GRANT %s ON TABLE public.%I TO %I',
          array_to_string(grant_privileges, ', '),
          p.tablename,
          target_role
        );
      END LOOP;
    END IF;
  END LOOP;
END $$;

-- Helpers invoked by policies on tables whose policies target PUBLIC must
-- also be executable by anon; their auth.uid() guard returns false for anon.
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_group_owner(uuid, uuid) TO anon, authenticated;

-- Authenticated RPC surface. No SECURITY DEFINER RPC is exposed to anon.
GRANT EXECUTE ON FUNCTION public.can_edit_study_set(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_follow_counts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_pending_study_group_invites() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_study_set_live_participants(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_live_study_set_group_access(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_study_set_group_share_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_study_set_owner(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_follow_request(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_to_study_group_invite(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_study_set_live_edit(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_profiles_for_group_invite(text, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.share_study_set_to_group(uuid, uuid) TO authenticated;

COMMIT;
