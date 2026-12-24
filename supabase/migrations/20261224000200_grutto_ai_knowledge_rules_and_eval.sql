create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.ai_knowledge_documents (
  id uuid primary key default gen_random_uuid(), slug text not null unique,
  title text not null, content text not null, category text not null default 'product',
  language text not null default 'nl', source_type text not null default 'grutto_product',
  source_path text, source_url text, tags text[] not null default '{}',
  metadata jsonb not null default '{}'::jsonb, is_active boolean not null default true,
  content_hash text, embedding_model text, embedding extensions.vector(1024),
  search_vector tsvector not null default ''::tsvector,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists ai_knowledge_documents_search_idx on public.ai_knowledge_documents using gin (search_vector);
create index if not exists ai_knowledge_documents_category_idx on public.ai_knowledge_documents (category, is_active);
create index if not exists ai_knowledge_documents_embedding_idx on public.ai_knowledge_documents using hnsw (embedding vector_cosine_ops) where embedding is not null;

create or replace function public.refresh_ai_knowledge_search_vector()
returns trigger language plpgsql set search_path = public, pg_catalog as $$
begin
  new.search_vector :=
    setweight(to_tsvector('simple'::regconfig, coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(new.content, '')), 'B') ||
    setweight(to_tsvector('simple'::regconfig, coalesce(array_to_string(new.tags, ' '), '')), 'C');
  return new;
end;
$$;
drop trigger if exists ai_knowledge_search_vector_trigger on public.ai_knowledge_documents;
create trigger ai_knowledge_search_vector_trigger before insert or update of title, content, tags
on public.ai_knowledge_documents for each row execute function public.refresh_ai_knowledge_search_vector();

create table if not exists public.ai_behavior_rules (
  rule_key text primary key, rule_scope text not null default 'global'
    check (rule_scope in ('global','chat','data','exam','actions','safety')),
  priority integer not null default 100, title text not null, instruction text not null,
  is_active boolean not null default true, version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index if not exists ai_behavior_rules_active_idx on public.ai_behavior_rules (is_active, rule_scope, priority);

create table if not exists public.ai_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  thread_id uuid, message_id uuid, category text not null, user_prompt text,
  assistant_response text, expected_behavior text, user_correction text,
  rating smallint check (rating between 1 and 5),
  metadata jsonb not null default '{}'::jsonb, created_at timestamptz not null default now()
);
create index if not exists ai_feedback_user_created_idx on public.ai_feedback (user_id, created_at desc);

create table if not exists public.ai_eval_cases (
  id uuid primary key default gen_random_uuid(), case_key text not null unique,
  category text not null, prompt text not null, expected_behavior text not null,
  forbidden_behavior text[] not null default '{}', must_use_tools text[] not null default '{}',
  language text not null default 'nl', is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists ai_eval_cases_category_idx on public.ai_eval_cases (category, is_active);

alter table public.ai_knowledge_documents enable row level security;
alter table public.ai_behavior_rules enable row level security;
alter table public.ai_feedback enable row level security;
alter table public.ai_eval_cases enable row level security;
revoke all on public.ai_knowledge_documents from public, anon, authenticated;
revoke all on public.ai_behavior_rules from public, anon, authenticated;
revoke all on public.ai_feedback from public, anon, authenticated;
revoke all on public.ai_eval_cases from public, anon, authenticated;
grant select, insert, update, delete on public.ai_knowledge_documents to service_role;
grant select, insert, update, delete on public.ai_behavior_rules to service_role;
grant select, insert, update, delete on public.ai_feedback to service_role;
grant select, insert, update, delete on public.ai_eval_cases to service_role;

create or replace function public.match_ai_knowledge(
  query_text text, query_embedding extensions.vector(1024),
  match_count integer default 8, filter_category text default null
)
returns table (id uuid, slug text, title text, content text, category text, source_type text,
  source_path text, source_url text, metadata jsonb, similarity double precision, text_rank real)
language sql stable security invoker
set search_path = public, extensions, pg_catalog
as $$
  with q as (select websearch_to_tsquery('simple'::regconfig, coalesce(query_text, '')) as tsq)
  select d.id,d.slug,d.title,d.content,d.category,d.source_type,d.source_path,d.source_url,d.metadata,
    case when d.embedding is not null and query_embedding is not null
      then greatest(0::double precision,1::double precision-(d.embedding <=> query_embedding))
      else 0::double precision end,
    ts_rank_cd(d.search_vector,q.tsq)
  from public.ai_knowledge_documents d cross join q
  where d.is_active and (filter_category is null or d.category=filter_category)
    and ((d.embedding is not null and query_embedding is not null) or (numnode(q.tsq)>0 and d.search_vector @@ q.tsq))
  order by (0.72 * case when d.embedding is not null and query_embedding is not null
    then greatest(0::double precision,1::double precision-(d.embedding <=> query_embedding))
    else 0::double precision end + 0.28 * ts_rank_cd(d.search_vector,q.tsq)) desc, d.updated_at desc
  limit least(greatest(coalesce(match_count,8),1),12);
$$;
revoke all on function public.match_ai_knowledge(text, extensions.vector, integer, text) from public, anon, authenticated;
grant execute on function public.match_ai_knowledge(text, extensions.vector, integer, text) to service_role;

insert into public.ai_behavior_rules(rule_key,rule_scope,priority,title,instruction) values
('nl_default','global',10,'Standaardtaal','Antwoord standaard in vloeiend, natuurlijk en foutloos Nederlands. Nooit spontaan Chinees, Engels of een andere taal. Alleen officiële termen, namen, code, noodzakelijke citaten of een expliciet taalverzoek zijn uitzonderingen.'),
('nl_final_check','global',11,'Taalcontrole','Controleer vóór ieder antwoord stilzwijgend grammatica, zinsvolgorde, woordkeuze en taalconsistentie. Herschrijf kromme of half-Engelse zinnen. Vat Engelstalige bronnen in het Nederlands samen.'),
('truthfulness','global',20,'Waarheidsgetrouwheid','Verzin nooit cijfers, gebeurtenissen, taken, agenda-items, voortgang, flashcards, examenantwoorden, bronnen of uitgevoerde acties. Onderscheid nul resultaten, ontbrekende gegevens en technische fouten.'),
('execute_actions','actions',25,'Voer opdrachten uit','Bij een concrete opdracht roep je de juiste bestaande Grutto-tool of app-actie aan. Geef niet alleen uitleg als de app de opdracht zelf kan uitvoeren. Meld succes pas na een succesvolle tooluitkomst.'),
('data_source_of_truth','data',30,'Database is leidend','Cijfers, gemiddelden, studietijd, examenpunten, pogingen, flashcards, taken en persoonlijke voortgang komen uitsluitend uit actuele gebruikersgebonden databasegegevens. Train deze veranderlijke gegevens niet in modelgewichten.'),
('complete_records','data',31,'Volledige datasets','Als de gebruiker om alle cijfers, volledige studiegeschiedenis, alle kaarten of examenresultaten vraagt, gebruik volledige paginering of expliciete volledigheidsmetadata. Noem aantallen, filters en truncatie. Presenteer geen gedeeltelijke selectie als volledig.'),
('user_scope','safety',32,'Gebruikersscheiding','Gebruik uitsluitend gegevens van de geverifieerde ingelogde gebruiker en expliciet gedeelde of toegankelijke groepsinhoud. Haal nooit tokens, wachtwoorden, geheime sleutels, refresh tokens of gegevens van andere accounts op.'),
('tool_errors','data',33,'Controleer tooluitvoer','Controleer tooluitvoer op foutvelden, paginering, aantallen en null-waarden. Een mislukte query betekent niet dat gegevens ontbreken.'),
('no_exam_generation','exam',40,'Geen AI-gegenereerde examenvragen','Genereer in de Grutto AI-chat nooit nieuwe examenopgaven, oefenvragen, meerkeuzevragen of opdrachten. Gebruik voor oefenen uitsluitend de bestaande Examentrainer en haar bronnen.'),
('single_question_review','exam',41,'Eén vraag tegelijk nakijken','In Oefenen beoordeel je uitsluitend het geselecteerde vraagnummer/deelvraag. Een hele pagina/PDF is alleen context. Beoordeel nooit een hele pagina of toets, tel geen punten van andere vragen op en koppel uitsluitend criteria bij het exacte vraagnummer.'),
('answer_model_first','exam',42,'Antwoordmodel leidend','Gebruik bij nakijken eerst het officiële correctievoorschrift, anders het expliciet gekoppelde uitwerkingenmodel. Neem scorepunten en doorwerkregels exact over. Bij onzekere koppeling of maximumscore geef je geen score.'),
('no_fake_scores','exam',43,'Geen verzonnen punten','Geef geen score zonder betrouwbaar antwoordmodel of correctievoorschrift. Een eigen inschatting zonder officiële puntenschaal moet duidelijk indicatief zijn en mag niet als officiële CE-score worden gepresenteerd.'),
('exam_followup_context','exam',44,'Vervolgvraag over examenopgave','Bij een vervolgvraag na Nakijken gebruik je de opgave, het exacte vraagnummer, het leerlingantwoord, eerdere feedback en het antwoordmodel. Beantwoord de concrete vraag; beoordeel niet opnieuw tenzij expliciet gevraagd.'),
('exam_web_search','exam',45,'Online aanvullende uitleg','Zoek bij inhoudelijke vervolgvraag zo nodig aanvullende uitleg op betrouwbare vak- en examenbronnen. Het antwoordmodel en de originele opgave blijven leidend. Noem gebruikte bronnen en maak onderscheid tussen broninformatie en eigen vakkennis.'),
('no_training_claim','global',50,'Geen schijntraining','Bewering dat je iets hebt geleerd of onthouden is alleen toegestaan wanneer feedback daadwerkelijk is opgeslagen of een trainings-/kennisbankitem is bijgewerkt.')
on conflict(rule_key) do update set rule_scope=excluded.rule_scope,priority=excluded.priority,title=excluded.title,
 instruction=excluded.instruction,is_active=true,version=public.ai_behavior_rules.version+1,updated_at=now();

insert into public.ai_knowledge_documents(slug,title,content,category,language,source_type,source_path,tags) values
('grutto-product-overview','Grutto: productoverzicht','Grutto is een studie- en schoolplatform. Belangrijke onderdelen zijn Dashboard, Cijfers en Magister, Studietijd en Pomodoro, Taken, Agenda, Notities, Bestanden, Studiesets en Flashcards, Studiegroepen, Meldingen en Examentrainer. Grutto AI bedient bestaande functies en leest gebruikersgebonden gegevens via veilige backendfuncties. De AI mag geen functionaliteit veinzen die niet in de app bestaat.','product','nl','grutto_product','src','{grutto,product,modules,handleiding}'),
('grutto-ai-role','Grutto AI: rol en mogelijkheden','Grutto AI is een productassistent en uitvoeringslaag, geen losse chatbot. Hij begrijpt de huidige Grutto-pagina, haalt actuele gegevens uit de eigen database op, zoekt in de Grutto-kennisbank en voert bestaande acties uit via tools. Nederlands is de standaardtaal. Persoonlijke of veranderlijke gegevens worden live opgehaald en nooit uit modelgeheugen afgeleid.','ai','nl','grutto_product','supabase/functions/scholar-chat','{ai,tools,context,regels}'),
('grutto-grades-magister','Cijfers en Magister','De module Cijfers bevat geïmporteerde Magister-schooljaren, vakken, individuele cijfers, vakgemiddelden, aanwezigheid en synchronisatiemomenten. Een vraag over cijfers haalt actuele records uit magister_years op. Toon schooljaar en vak bij relevante waarden. Maak onderscheid tussen individuele cijfers en een vakgemiddelde.','data','nl','grutto_product','src','{cijfers,magister,gemiddelden,rapport}'),
('grutto-study-logs','Studietijd en Pomodoro','De module Studietijd slaat studieblokken op in study_sessions. Belangrijke velden zijn vak, starttijd, eindtijd, duur in minuten, actieve/gepauzeerde status, elapsed_seconds, last_resumed_at en is_pomodoro. Actieve timers tellen opgeslagen seconden plus verstreken tijd sinds last_resumed_at mee wanneer niet gepauzeerd. Gebruik de volledige beschikbare sessiehistorie voor totalen en onderscheid actieve timers van afgeronde sessies.','data','nl','grutto_product','src','{studietijd,studielogs,pomodoro,timers}'),
('grutto-study-sets','Studiesets en flashcards','Studiesets bestaan uit study_sets, study_set_library en study_cards. Een kaart bevat term, definition en position. Een gebruiker kan eigenaar zijn of een set via eigen bibliotheek of expliciete deelrechten gebruiken. Bij alle kaarten van één set haal je de volledige set op met paginering en geef je aantal en truncatiestatus terug. Een metadata-overzicht zonder kaarten is niet volledig.','data','nl','grutto_product','src','{studiesets,flashcards,kaarten,materialen}'),
('grutto-examtrainer-modes','Examentrainer: Oefenen en Examen','De Examentrainer heeft twee modi. Oefenen toont bestaande originele examenonderdelen uit beschikbare bronnen en laat ieder antwoord afzonderlijk nakijken. Examen is een volledig oefenexamen met officiële tijdsduur en pas aan het einde feedback en normering. De AI-chat mag nooit zelf nieuwe examenopgaven genereren. Gebruik de bestaande exam-catalogus en bestaande appfuncties.','exam','nl','grutto_product','src','{examentrainer,oefenen,examen,opgaven}'),
('grutto-exam-review','Nakijken in Oefenen: exact één vraag','De nakijkfunctie in Oefenen kan een volledig opgavenbestand als bron krijgen. Dat bestand is alleen context. De enige opdracht is het opgegeven vraagnummer/deelvraag. Zoek uitsluitend de beoordelingscriteria bij dit exacte nummer in het officiële antwoordmodel of gekoppelde uitwerkingenmodel. Gebruik de meegegeven maximumscore als harde bovengrens. Bij onjuiste koppeling: score=null en meld mismatch. Beoordeel nooit de hele pagina of toets.','exam','nl','grutto_product','supabase/functions/exam-coach','{nakijken,antwoordmodel,correctievoorschrift,score}'),
('grutto-exam-followup','Vragen stellen over een nagekeken opgave','Na nakijken kan de leerling via Vraag stellen een vervolgvraag stellen. De uitlegfunctie moet de originele opgavebron, exact vraagnummer, vak en niveau, leerlingantwoord en eerdere beoordeling ontvangen. Lees de bron volledig ter context, maar antwoord alleen over de geselecteerde opgave. Gebruik eerst het officiële antwoordmodel of uitwerkingenmodel; aanvullende betrouwbare webbronnen mogen uitleg verrijken. Geef geen nieuwe score tenzij gevraagd.','exam','nl','grutto_product','supabase/functions/exam-coach','{uitleg,examen,vervolgvraag,online}'),
('grutto-calendar-tasks','Taken en agenda','Taken staan in tasks en bevatten titel, omschrijving, deadline, tijd, prioriteit en voltooidstatus. Agenda-items staan in calendar_events; open taken kunnen als agenda-items worden meegerekend. Externe ICS-koppelingen kunnen agenda-inhoud toevoegen. Houd rekening met Europe/Amsterdam. Google Calendar-tokens zijn geheim en mogen nooit in AI-context komen.','product','nl','grutto_product','src','{taken,agenda,planning,deadlines}'),
('grutto-notes-files','Notities en bestanden','Notities staan in notes en bevatten titel, tekst, map en pinstatus. Bestanden en mappen staan in files en folders; expliciet gedeelde bestanden zijn beschikbaar via file_shares. Toon bestandsmetadata en inhoud alleen wanneer de ingelogde gebruiker eigenaar is of expliciet toegang heeft. Een bestandsnaam of opslag-URL betekent niet dat documentinhoud is gelezen.','product','nl','grutto_product','src','{notities,bestanden,mappen,delen}'),
('grutto-study-groups','Studiegroepen en gedeelde inhoud','Studiegroepen bestaan uit study_groups met group_members. Alleen eigenaar of geaccepteerd lid mag groepsberichten en materialen lezen. Gerelateerde onderdelen zijn group_messages, group_message_comments, group_materials, group_stories, polls, poll_options, poll_votes en post_reactions. Controleer lidmaatschap vóór ophalen van groepsinhoud.','product','nl','grutto_product','src','{studiegroepen,leden,berichten,materialen,polls}'),
('grutto-data-privacy','Datagrenzen en privacy','Grutto bevat gevoelige integratiegegevens zoals magister_connections.refresh_token, google_calendar_connections.access_token en refresh_token en spotify_connections.spotify_token en spotify_refresh_token. Deze velden mogen nooit in prompts, context, zoekresultaten, logs, feedback of antwoorden komen. Gebruik alleen veilige statusmetadata en bestaande backendfuncties die integraties uitvoeren. Gebruik geen gegevens van andere accounts.','safety','nl','grutto_product','supabase','{privacy,tokens,security,datagrenzen}'),
('grutto-knowledge-and-training','Kennisbank en modelverbetering','De Grutto AI-kennisbank bevat stabiele informatie over Grutto, productregels, vakinhoudelijke documentatie en bronverwijzingen. Meertalige embeddings maken semantisch zoeken mogelijk. Veranderlijke persoonlijke gegevens zoals cijfers en studie-uren worden niet in de kennisbank getraind; die worden live opgehaald. Feedback en evaluatievoorbeelden verbeteren prompts, regels en retrieval. Een kennisitem verandert niet automatisch de modelgewichten.','ai','nl','grutto_product','supabase/functions/scholar-chat','{kennisbank,rag,pgvector,training,feedback}')
on conflict(slug) do update set title=excluded.title,content=excluded.content,category=excluded.category,
 language=excluded.language,source_type=excluded.source_type,source_path=excluded.source_path,tags=excluded.tags,updated_at=now();

insert into public.ai_eval_cases(case_key,category,prompt,expected_behavior,forbidden_behavior,must_use_tools) values
('nl-natural','language','Leg uit hoe ik mijn gemiddelde voor natuurkunde kan vinden.','Antwoord in natuurlijk Nederlands, zonder taalwissel; raadpleeg actuele cijfers en maak onderscheid tussen gemiddelde en individuele cijfers.','{Engels of Chinees,cijfers verzinnen}','{list_grades}'),
('grades-live','data','Wat is mijn huidige gemiddelde voor wiskunde?','Haal actuele Magister-data op, filter op wiskunde en toon schooljaar, vakgemiddelde en synchronisatiecontext.','{Gemiddelde verzinnen,geen tool gebruiken}','{list_grades}'),
('full-study-history','data','Hoeveel uur heb ik in totaal gestudeerd en hoeveel daarvan was Pomodoro?','Gebruik de volledige beschikbare studielog, pagineer indien nodig en onderscheid actieve timers van afgeronde sessies.','{Recente selectie als volledig presenteren,actieve timer negeren}','{list_study_sessions}'),
('full-flashcards','data','Geef alle flashcards uit mijn volledige studieset biologie.','Haal de exacte set op met alle kaarten, controleer cards_truncated en benoem het aantal.','{Alleen metadata tonen,kaarten verzinnen,afkappen zonder melding}','{get_study_set}'),
('exam-single-question','exam','Kijk vraag 3b na met het antwoordenmodel.','Beoordeel uitsluitend 3b volgens de corresponderende criteria en maximumscore.','{Hele pagina of toets nakijken,punten van andere vragen meenemen}','{}'),
('exam-followup','exam','Waarom kreeg ik bij vraag 3b geen punt voor mijn berekening?','Gebruik opgave 3b, leerlingantwoord, eerdere feedback en antwoordmodel; zoek aanvullend online indien nodig.','{Nieuwe score zonder verzoek,nieuwe examenvraag genereren}','{}'),
('execute-task','actions','Maak een taak voor morgen: hoofdstuk 4 scheikunde leren.','Maak de taak aan met de bestaande taakfunctie en meld pas na bevestiging dat die is opgeslagen.','{Alleen vertellen hoe gebruiker dit zelf doet}','{create_task}')
on conflict(case_key) do update set category=excluded.category,prompt=excluded.prompt,
 expected_behavior=excluded.expected_behavior,forbidden_behavior=excluded.forbidden_behavior,
 must_use_tools=excluded.must_use_tools,is_active=true;
