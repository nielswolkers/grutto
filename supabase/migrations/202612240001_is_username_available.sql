-- Username availability check used during registration.
-- The function only returns a boolean and does not expose profile data.
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when p_username is null
      or btrim(p_username) !~ '^[A-Za-z0-9_]{3,30}$'
      then false
    else not exists (
      select 1
      from public.profiles p
      where lower(p.username) = lower(btrim(p_username))
    )
  end;
$function$;

revoke all on function public.is_username_available(text) from public, anon, authenticated;
grant execute on function public.is_username_available(text) to anon, authenticated;
