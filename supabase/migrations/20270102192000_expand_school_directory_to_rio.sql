alter table public.school_directory
  drop constraint if exists school_directory_sector_check;

alter table public.school_directory
  add constraint school_directory_sector_check
  check (sector in ('PO','SO','VSO','VO','VAVO','MBO','HBO','WO','HO','NFO','UNKNOWN'));

alter table public.school_directory_sync_status
  add column if not exists institution_count integer not null default 0;
