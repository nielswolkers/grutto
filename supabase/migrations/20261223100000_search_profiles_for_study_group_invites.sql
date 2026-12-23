-- Allow authenticated users to find non-connected users when inviting them
-- to a study group. Only the minimum public profile fields required by the
-- member picker are returned; no email or private account data is exposed.

CREATE OR REPLACE FUNCTION public.search_profiles_for_group_invite(
  p_query text,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  user_id uuid,
  username text,
  full_name text,
  display_name text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    p.user_id,
    p.username,
    p.full_name,
    p.display_name,
    p.avatar_url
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
    CASE WHEN lower(COALESCE(p.username, '')) = lower(trim(p_query)) THEN 0 ELSE 1 END,
    lower(COALESCE(p.display_name, p.full_name, p.username, ''))
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.search_profiles_for_group_invite(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_profiles_for_group_invite(text, integer) TO authenticated;

COMMENT ON FUNCTION public.search_profiles_for_group_invite(text, integer)
IS 'Search minimal profile fields for adding authenticated Grutto users to study groups, including users without a mutual follow connection.';
