ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS show_education_info boolean NOT NULL DEFAULT true;

ALTER TABLE public.magister_years
  ADD COLUMN IF NOT EXISTS profile text;

CREATE TABLE IF NOT EXISTS public.profile_education (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_name text,
  education_profile text,
  synced_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_education_profile_check
    CHECK (education_profile IS NULL OR education_profile IN ('NT', 'NG', 'EM', 'CM')),
  CONSTRAINT profile_education_school_name_length_check
    CHECK (school_name IS NULL OR char_length(btrim(school_name)) BETWEEN 1 AND 180)
);

ALTER TABLE public.profile_education ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view permitted profile education" ON public.profile_education;
CREATE POLICY "Users can view permitted profile education"
ON public.profile_education
FOR SELECT
TO authenticated
USING (
  (select auth.uid()) = user_id
  OR (
    public.can_view_profile(user_id)
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = profile_education.user_id
        AND p.show_education_info = true
    )
  )
);

DROP POLICY IF EXISTS "Users can insert their own profile education" ON public.profile_education;
CREATE POLICY "Users can insert their own profile education"
ON public.profile_education
FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update their own profile education" ON public.profile_education;
CREATE POLICY "Users can update their own profile education"
ON public.profile_education
FOR UPDATE
TO authenticated
USING ((select auth.uid()) = user_id)
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete their own profile education" ON public.profile_education;
CREATE POLICY "Users can delete their own profile education"
ON public.profile_education
FOR DELETE
TO authenticated
USING ((select auth.uid()) = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profile_education TO authenticated;
