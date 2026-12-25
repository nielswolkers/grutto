CREATE OR REPLACE FUNCTION public.get_follow_counts(p_user_id uuid)
RETURNS TABLE(follower_count bigint, following_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    (SELECT count(*) FROM public.follows f WHERE f.following_id = p_user_id),
    (SELECT count(*) FROM public.follows f WHERE f.follower_id = p_user_id)
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND public.can_view_profile(p_user_id);
$function$;
