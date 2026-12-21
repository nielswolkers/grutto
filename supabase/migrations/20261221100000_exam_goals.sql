-- Persistent exam topics and individual mastery targets managed through Grutto AI.
CREATE TABLE IF NOT EXISTS public.exam_goals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('HAVO', 'VWO')),
  subject text NOT NULL,
  topic text NOT NULL,
  section text,
  is_exam_topic boolean NOT NULL DEFAULT true,
  target_percentage integer NOT NULL DEFAULT 80 CHECK (target_percentage BETWEEN 0 AND 100),
  target_date date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, level, subject, topic)
);

ALTER TABLE public.exam_goals ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_goals TO authenticated;

DROP POLICY IF EXISTS "exam_goals_select_own" ON public.exam_goals;
CREATE POLICY "exam_goals_select_own" ON public.exam_goals
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "exam_goals_insert_own" ON public.exam_goals;
CREATE POLICY "exam_goals_insert_own" ON public.exam_goals
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "exam_goals_update_own" ON public.exam_goals;
CREATE POLICY "exam_goals_update_own" ON public.exam_goals
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "exam_goals_delete_own" ON public.exam_goals;
CREATE POLICY "exam_goals_delete_own" ON public.exam_goals
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS exam_goals_user_level_subject_idx
  ON public.exam_goals (user_id, level, subject);
