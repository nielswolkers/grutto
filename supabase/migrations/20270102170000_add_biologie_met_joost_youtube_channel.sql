-- Add Biologie met Joost to the Grutto YouTube learning catalogue.
insert into public.youtube_channels (name, youtube_username, youtube_url, subject_names, sort_order)
select 'Biologie met Joost', '@BiologiemetJoost', 'https://www.youtube.com/@BiologiemetJoost', array['Biologie']::text[], 8
where not exists (
  select 1 from public.youtube_channels
  where youtube_url = 'https://www.youtube.com/@BiologiemetJoost'
     or lower(coalesce(youtube_username, '')) = '@biologiemetjoost'
);
