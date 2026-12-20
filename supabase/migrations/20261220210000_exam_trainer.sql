
-- Shared, source-attributed official CE domains. Only exam-year 2027 CE content is seeded here.
CREATE TABLE IF NOT EXISTS public.exam_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level text NOT NULL CHECK (level IN ('HAVO','VWO')),
  subject text NOT NULL,
  code text NOT NULL,
  title text NOT NULL,
  parent_code text,
  ce boolean NOT NULL DEFAULT true,
  syllabus_year integer NOT NULL,
  source_name text NOT NULL,
  source_url text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}'::text[],
  UNIQUE (level, subject, code, syllabus_year)
);
ALTER TABLE public.exam_domains ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.exam_domains TO authenticated;
DROP POLICY IF EXISTS "exam_domains_read_authenticated" ON public.exam_domains;
CREATE POLICY "exam_domains_read_authenticated" ON public.exam_domains
  FOR SELECT TO authenticated USING (true);

CREATE TABLE IF NOT EXISTS public.exam_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level text NOT NULL CHECK (level IN ('HAVO','VWO')),
  subject text NOT NULL,
  topic text NOT NULL,
  section text,
  source_name text NOT NULL,
  source_url text NOT NULL,
  source_page_url text,
  kind text NOT NULL DEFAULT 'topic',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (level, subject, topic, source_url)
);
ALTER TABLE public.exam_topics ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.exam_topics TO authenticated;
DROP POLICY IF EXISTS "exam_topics_read_authenticated" ON public.exam_topics;
CREATE POLICY "exam_topics_read_authenticated" ON public.exam_topics
  FOR SELECT TO authenticated USING (true);

INSERT INTO public.exam_domains (level,subject,code,title,parent_code,ce,syllabus_year,source_name,source_url,keywords) VALUES
('VWO','Biologie','M1','Eiwitsynthese','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['DNA','RNA','transcriptie','translatie','eiwitten','PCR']::text[]),
('VWO','Biologie','M2','Stofwisseling van de cel','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['homeostase','transport','osmose','diffusie','assimilatie','dissimilatie','ATP','enzymen']::text[]),
('VWO','Biologie','M3','Zelforganisatie van cellen','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['genexpressie','celdifferentiatie','stamcellen']::text[]),
('VWO','Biologie','M4','Moleculaire en cellulaire interactie','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['genregulatie','celcommunicatie','signaalstoffen','receptoren']::text[]),
('VWO','Biologie','M7','Reproductie van het organisme','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['erfelijke eigenschap','overerving','voortplanting','genotype','fenotype']::text[]),
('VWO','Biologie','M8','Selectie','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['DNA','mutatie','recombinatie','genetische variatie']::text[]),
('VWO','Biologie','O1','Stofwisseling van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['orgaan','fotosynthese','ademhaling','vertering','uitscheiding','transport','bloedsomloop','gaswisseling']::text[]),
('VWO','Biologie','O2','Zelfregulatie van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['homeostase','hormonen','zenuwstelsel','neurale regulatie']::text[]),
('VWO','Biologie','O3','Afweer van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['afweer','immuunsysteem','antistoffen','afweerreactie']::text[]),
('VWO','Biologie','O9','Reproductie van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['voortplanting','reproductie','geslachtscellen','bevruchting']::text[]),
('VWO','Biologie','P1','Regulatie van ecosystemen','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['energiestroom','kringlopen','koolstofkringloop','stikstofkringloop','dynamiek','evenwicht']::text[]),
('VWO','Biologie','P2','Zelforganisatie van ecosystemen','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['ecosysteem','dynamiek','evenwicht','successie']::text[]),
('VWO','Biologie','P3','Interactie in ecosystemen','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['voedselrelaties','voedselweb','duurzame ontwikkeling','mens en milieu']::text[]),
('VWO','Biologie','P4','Soortvorming','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf',ARRAY['populatie','genetische variatie','natuurlijke selectie','soortvorming','evolutie']::text[]),
('HAVO','Biologie','M2','Stofwisseling van de cel','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['homeostase','transport','osmose','diffusie','assimilatie','dissimilatie','ATP']::text[]),
('HAVO','Biologie','M3','Zelforganisatie van cellen','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['genexpressie','celdifferentiatie']::text[]),
('HAVO','Biologie','M7','Erfelijke eigenschap','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['erfelijkheid','genotype','fenotype','overerving']::text[]),
('HAVO','Biologie','M8','Selectie','M',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['DNA','mutatie','recombinatie','genetische variatie']::text[]),
('HAVO','Biologie','O1','Stofwisseling van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['orgaan','fotosynthese','ademhaling','vertering','uitscheiding','transport','bloedsomloop','gaswisseling']::text[]),
('HAVO','Biologie','O2','Zelfregulatie van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['homeostase','hormonen','zenuwstelsel']::text[]),
('HAVO','Biologie','O3','Afweer van het organisme','O',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['afweer','immuunsysteem','antistoffen']::text[]),
('HAVO','Biologie','P1','Regulatie van ecosystemen','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['energiestroom','kringlopen','dynamiek','evenwicht']::text[]),
('HAVO','Biologie','P3','Interactie in ecosystemen','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['voedselrelaties','voedselweb','duurzame ontwikkeling','mens en milieu']::text[]),
('HAVO','Biologie','P4','Soortvorming','P',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf',ARRAY['populatie','genetische variatie','natuurlijke selectie','soortvorming']::text[]),
('VWO','Natuurkunde','A','Vaardigheden',NULL,true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['analyseren','onderzoeken','redeneren','modelleren','grafieken']::text[]),
('VWO','Natuurkunde','B1','Informatieoverdracht','B',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['golven','trillingen','geluid','frequentie','amplitude','spectrum']::text[]),
('VWO','Natuurkunde','B2','Medische beeldvorming','B',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['echografie','röntgen','MRI','CT','medische beeldvorming']::text[]),
('VWO','Natuurkunde','C1','Kracht en beweging','C',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['eenparige beweging','versnelde beweging','krachten','impuls','arbeid']::text[]),
('VWO','Natuurkunde','C2','Energie en wisselwerking','C',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['energie','vermogen','arbeid','rendement','warmte']::text[]),
('VWO','Natuurkunde','C3','Gravitatie','C',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['gravitatie','zwaartekracht','banen','satellieten']::text[]),
('VWO','Natuurkunde','D1','Elektrische systemen','D',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['schakelingen','stroom','spanning','weerstand','vermogen','condensator']::text[]),
('VWO','Natuurkunde','D2','Elektrische en magnetische velden','D',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['elektrisch veld','magnetisch veld','lorentzkracht','inductie','flux']::text[]),
('VWO','Natuurkunde','E2','Elektromagnetische straling en materie','E',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['straling','fotonen','spectrum','materie','elektromagnetisch']::text[]),
('VWO','Natuurkunde','F1','Quantumwereld','F',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['quantum','foton','atoommodel','deeltjes']::text[]),
('VWO','Natuurkunde','H','Natuurwetten en modellen',NULL,true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf',ARRAY['modellen','natuurwetten','modelvorming','verbanden']::text[]),
('HAVO','Natuurkunde','A','Vaardigheden',NULL,true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['onderzoeken','redeneren','grafieken','modelleren']::text[]),
('HAVO','Natuurkunde','B1','Informatieoverdracht','B',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['golven','trillingen','geluid','frequentie']::text[]),
('HAVO','Natuurkunde','B2','Medische beeldvorming','B',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['echografie','röntgen','MRI','CT']::text[]),
('HAVO','Natuurkunde','C1','Kracht en beweging','C',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['eenparige beweging','versnelde beweging','krachten']::text[]),
('HAVO','Natuurkunde','C2','Energieomzettingen','C',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['energie','vermogen','arbeid','rendement','warmte']::text[]),
('HAVO','Natuurkunde','D1','Eigenschappen van stoffen en materialen','D',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['dichtheid','druk','materialen','spanning en rek','warmte']::text[]),
('HAVO','Natuurkunde','E1','Zonnestelsel en heelal','E',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['astronomie','planeten','sterren','heelal','gravitatie']::text[]),
('HAVO','Natuurkunde','G1','Gebruik van elektriciteit','G',true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['schakelingen','stroom','spanning','weerstand','vermogen','inductie']::text[]),
('HAVO','Natuurkunde','H','Natuurkunde en technologie',NULL,true,2027,'Examenblad / CvTE 2027','https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf',ARRAY['technologie','toepassingen','systemen','ontwerpen']::text[])
ON CONFLICT (level,subject,code,syllabus_year) DO UPDATE SET
 title=EXCLUDED.title,parent_code=EXCLUDED.parent_code,ce=EXCLUDED.ce,
 source_name=EXCLUDED.source_name,source_url=EXCLUDED.source_url,keywords=EXCLUDED.keywords;

INSERT INTO public.exam_topics (level,subject,topic,section,source_name,source_url,source_page_url,kind) VALUES
('VWO','Biologie','Bloedsomloop','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Gaswisseling','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Uitscheiding','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Zenuwstelsel','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Zintuigen','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Hormonen','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Voeding en vertering','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Afweer','Menselijk lichaam','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Ecologie','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Erfelijkheid','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','DNA','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Evolutie','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Fotosynthese','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Energie','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Kringlopen','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('VWO','Biologie','Mens & Milieu','Overige thema''s','Biologiepagina','https://biologiepagina.nl/Vwo6/examenvwo.htm','https://biologiepagina.nl/Vwo6/examenvwo.htm','topic_index'),
('HAVO','Biologie','Stofwisseling','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','DNA','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Mens en Milieu','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Stikstofkringloop','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Voeding en Vertering','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Bloedsomloop','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Gaswisseling','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Uitscheiding','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index'),
('HAVO','Biologie','Bescherming & Afweer','Havo 5','Biologiepagina','https://biologiepagina.nl/Havo5/examen.htm','https://biologiepagina.nl/Havo5/examen.htm','topic_index')
ON CONFLICT (level,subject,topic,source_url) DO UPDATE SET
 section=EXCLUDED.section,source_name=EXCLUDED.source_name,
 source_page_url=EXCLUDED.source_page_url,kind=EXCLUDED.kind;
CREATE INDEX IF NOT EXISTS exam_domains_level_subject_idx ON public.exam_domains (level,subject,syllabus_year);
CREATE INDEX IF NOT EXISTS exam_topics_level_subject_idx ON public.exam_topics (level,subject);

-- Exam trainer: personal profile, composed sessions and domain-level progress.
-- Original exam PDFs remain hosted by their publishers; Grutto stores source links
-- and student progress, not copies of third-party exam documents.

CREATE TABLE IF NOT EXISTS public.exam_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('HAVO', 'VWO')),
  exam_year integer NOT NULL DEFAULT 2027 CHECK (exam_year BETWEEN 2026 AND 2035),
  selected_subjects text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('HAVO', 'VWO')),
  subject text NOT NULL,
  title text NOT NULL,
  mode text NOT NULL DEFAULT 'practice' CHECK (mode IN ('practice', 'mixed', 'full')),
  topic_code text,
  topic_title text,
  source_name text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  earned_points numeric,
  total_points numeric,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.exam_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  level text NOT NULL CHECK (level IN ('HAVO', 'VWO')),
  subject text NOT NULL,
  domain_code text NOT NULL,
  domain_title text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  scored_attempts integer NOT NULL DEFAULT 0,
  earned_points numeric NOT NULL DEFAULT 0,
  total_points numeric NOT NULL DEFAULT 0,
  last_practiced_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, level, subject, domain_code)
);

ALTER TABLE public.exam_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_progress ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_progress TO authenticated;

DROP POLICY IF EXISTS "exam_profiles_own" ON public.exam_profiles;
CREATE POLICY "exam_profiles_own" ON public.exam_profiles
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "exam_sessions_own" ON public.exam_sessions;
CREATE POLICY "exam_sessions_own" ON public.exam_sessions
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "exam_progress_own" ON public.exam_progress;
CREATE POLICY "exam_progress_own" ON public.exam_progress
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS exam_sessions_user_updated_idx
  ON public.exam_sessions (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS exam_progress_user_subject_idx
  ON public.exam_progress (user_id, level, subject, updated_at DESC);

DROP TRIGGER IF EXISTS update_exam_profiles_updated_at ON public.exam_profiles;
CREATE TRIGGER update_exam_profiles_updated_at
  BEFORE UPDATE ON public.exam_profiles FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_exam_sessions_updated_at ON public.exam_sessions;
CREATE TRIGGER update_exam_sessions_updated_at
  BEFORE UPDATE ON public.exam_sessions FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_exam_progress_updated_at ON public.exam_progress;
CREATE TRIGGER update_exam_progress_updated_at
  BEFORE UPDATE ON public.exam_progress FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
