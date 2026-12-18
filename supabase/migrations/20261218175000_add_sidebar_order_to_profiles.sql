ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS sidebar_order text[] NOT NULL
DEFAULT ARRAY[
  'home',
  'agenda',
  'study',
  'grades',
  'tasks',
  'flashcards',
  'files',
  'notes',
  'communities',
  'ai'
]::text[];
