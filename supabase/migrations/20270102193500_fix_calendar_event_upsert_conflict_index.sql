-- PostgREST upsert uses ON CONFLICT on these three columns.
-- A partial unique index cannot be inferred without a matching WHERE clause.
-- NULL external IDs remain distinct under a normal PostgreSQL unique index.
drop index if exists public.calendar_events_external_unique;

create unique index if not exists calendar_events_external_unique
  on public.calendar_events (user_id, external_provider, external_event_id);
