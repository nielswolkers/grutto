-- Add the official long-form subject names that Magister uses in school imports.
update public.study_textbook_subjects
set magister_aliases = array['Engels', 'Engelse taal en literatuur']::text[],
    updated_at = now()
where id = 'engels';

update public.study_textbook_subjects
set magister_aliases = array['Frans', 'Franse taal en literatuur']::text[],
    updated_at = now()
where id = 'frans';

update public.study_textbook_subjects
set magister_aliases = array['Nederlands', 'Nederlandse taal en literatuur']::text[],
    updated_at = now()
where id = 'nederlands';

update public.study_textbook_subjects
set magister_aliases = array['Duits', 'Duitse taal en literatuur']::text[],
    updated_at = now()
where id = 'duits';

update public.subjects sub
set study_textbook_subject_id = s.id
from public.study_textbook_subjects s
where s.is_active
  and (
    lower(btrim(sub.name)) = lower(btrim(s.subject_name))
    or exists (
      select 1
      from unnest(s.magister_aliases) as alias_name
      where lower(btrim(alias_name)) = lower(btrim(sub.name))
    )
  )
  and sub.study_textbook_subject_id is distinct from s.id;
