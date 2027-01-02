insert into public.school_directory (
  sector, institution_code, institution_name, province, street_name,
  house_number, postal_code, city, phone, website, education_structure,
  source_name, source_resource_id, source_updated_at, last_synced_at, is_active, updated_at
)
values (
  'VO', '14SE', 'St. Nicolaaslyceum voor havo en vwo', 'Noord-Holland',
  'Beethovenplein', '2', '1077 WM', 'Amsterdam', '+31 20 644 5151',
  'https://www.nicolaas.nl', 'HAVO/VWO',
  'DUO Open Onderwijsdata', 'VO-14SE', date '2027-01-02', now(), true, now()
)
on conflict (sector, institution_code) do update set
  institution_name = excluded.institution_name,
  province = excluded.province,
  street_name = excluded.street_name,
  house_number = excluded.house_number,
  postal_code = excluded.postal_code,
  city = excluded.city,
  phone = excluded.phone,
  website = excluded.website,
  education_structure = excluded.education_structure,
  is_active = true,
  updated_at = now();

insert into public.school_auth_methods (
  school_id, provider, display_name, status, tenant_id, scopes, notes, updated_at
)
select
  id,
  'azure',
  'Microsoft 365',
  'pending_setup',
  null,
  array[
    'email','openid','profile','offline_access',
    'https://graph.microsoft.com/User.Read',
    'https://graph.microsoft.com/Calendars.Read'
  ],
  'Microsoft 365 is confirmed for this school. Grutto still needs its Entra app registration and the SVOAZ tenant ID from the Microsoft administrator. Login is activated only after Supabase Azure Auth is configured.',
  now()
from public.school_directory
where sector = 'VO' and institution_code = '14SE'
on conflict (school_id, provider) do update set
  display_name = excluded.display_name,
  status = case
    when public.school_auth_methods.status = 'active' then 'active'
    else 'pending_setup'
  end,
  scopes = excluded.scopes,
  notes = excluded.notes,
  updated_at = now();
