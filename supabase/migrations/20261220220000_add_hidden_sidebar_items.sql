ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS sidebar_hidden_items text[] NOT NULL DEFAULT ARRAY[]::text[];
