ALTER TABLE public.study_sessions
ADD COLUMN IF NOT EXISTS is_pomodoro boolean NOT NULL DEFAULT false;

-- Preserve recognition of older active Pomodoro sessions that used subject_name = 'Pomodoro'.
UPDATE public.study_sessions
SET is_pomodoro = true
WHERE subject_name = 'Pomodoro' AND is_pomodoro = false;
