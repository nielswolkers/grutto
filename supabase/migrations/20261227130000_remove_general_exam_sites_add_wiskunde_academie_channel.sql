-- Keep only subject-specific practice resources in the Oefenwebsites row.
DELETE FROM public.exam_practice_sites
WHERE lower(name) IN (
  'alleexamens',
  'eindexamensite',
  'examen centraal',
  'examenblad',
  'onlineslagen'
);

-- Add Wiskunde Academie directly after Math with Menno in the Wiskunde channel list.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.youtube_channels
    WHERE youtube_url = 'https://www.youtube.com/user/WiskundeAcademie'
  ) THEN
    UPDATE public.youtube_channels
    SET sort_order = sort_order + 1,
        updated_at = now()
    WHERE sort_order >= 2;
  END IF;
END
$$;

INSERT INTO public.youtube_channels
  (name, youtube_username, youtube_url, youtube_channel_id, subject_names, sort_order)
VALUES
  (
    'Wiskunde Academie',
    'WiskundeAcademie',
    'https://www.youtube.com/user/WiskundeAcademie',
    NULL,
    ARRAY['Wiskunde']::text[],
    2
  )
ON CONFLICT (youtube_url) DO UPDATE SET
  name = EXCLUDED.name,
  youtube_username = EXCLUDED.youtube_username,
  subject_names = EXCLUDED.subject_names,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();
