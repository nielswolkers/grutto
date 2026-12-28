-- Public download bucket for the official Grutto desktop installers.
-- Free Supabase projects currently cap individual files at 50 MB.
-- Uploads are performed server-side by the grutto-desktop-upload Edge Function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'grutto-downloads',
  'grutto-downloads',
  true,
  52428800,
  array['application/octet-stream', 'application/x-msdownload', 'application/x-apple-diskimage']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
