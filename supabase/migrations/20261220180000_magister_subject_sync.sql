-- Persist all subjects returned by Magister and distinguish them
-- from timer defaults and subjects created explicitly in Studiesets.

ALTER TABLE public.magister_connections
  ADD COLUMN IF NOT EXISTS courses text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE public.magister_years
  ADD COLUMN IF NOT EXISTS courses jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.subjects
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

-- The previous timer created these standard options as Studiesets subjects
-- when a timer session started. Mark those old automatic rows so they are not
-- treated as explicitly managed subjects for a connected Magister account.
UPDATE public.subjects
SET source = 'legacy_timer'
WHERE lower(btrim(name)) IN (
  'natuurkunde', 'wiskunde', 'scheikunde', 'biologie', 'economie',
  'bedrijfseconomie', 'geschiedenis', 'bsm', 'engels', 'duits',
  'frans', 'nederlands', 'spaans', 'informatica',
  'maatschappijwetenschappen', 'aardrijkskunde'
)
AND source = 'manual';

ALTER TABLE public.subjects
  DROP CONSTRAINT IF EXISTS subjects_source_check;

ALTER TABLE public.subjects
  ADD CONSTRAINT subjects_source_check
  CHECK (source IN ('manual', 'magister', 'legacy_timer'));

CREATE INDEX IF NOT EXISTS subjects_user_source_idx
  ON public.subjects (user_id, source);
