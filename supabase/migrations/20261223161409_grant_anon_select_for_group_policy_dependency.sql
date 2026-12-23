BEGIN;

-- RLS policies on group_admin_requests, group_admins, group_members and
-- group_stories read public.study_groups. Grant the SQL-level SELECT needed
-- to evaluate those policies for anon; RLS on study_groups has no anon
-- SELECT policy, so anon still sees zero rows from study_groups itself.
GRANT SELECT ON TABLE public.study_groups TO anon;

COMMIT;