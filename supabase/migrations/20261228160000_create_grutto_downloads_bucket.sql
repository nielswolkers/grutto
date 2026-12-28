-- Public download bucket for the official Grutto desktop installers.
-- Uploads are performed server-side by the grutto-desktop-upload Edge Function.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'grutto-downloads',
  'grutto-downloads',
  true,
  104857600,
  array['application/octet-stream', 'application/x-msdownload', 'application/x-apple-diskimage']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;
