
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER FUNCTION public.normalize_shared_subject_name(text)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.shared_subject_name_distance(text, text)
  SET search_path = public, pg_temp;
