alter table public.scholar_threads
  add column if not exists mode text not null default 'general'
  check (mode in ('general', 'youtube'));

alter table public.scholar_threads
  add column if not exists youtube_video_id text;

create index if not exists scholar_threads_mode_video_idx
  on public.scholar_threads(user_id, mode, youtube_video_id, updated_at desc);
