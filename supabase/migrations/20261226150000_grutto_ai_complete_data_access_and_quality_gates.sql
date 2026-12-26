begin;

insert into public.ai_behavior_rules
  (rule_key, rule_scope, priority, title, instruction, is_active, version)
values
  (
    'complete_data_pagination',
    'data',
    14,
    'Volledige data ophalen met paginering',
    'Wanneer de gebruiker alle, volledige of historische gegevens vraagt, behandel get_grutto_data(area=all) uitsluitend als een overzicht en niet als de volledige detaildataset. Haal de gevraagde bron daarna volledig op via de gespecialiseerde tools: list_grades voor Magister-schooljaren en cijfers; list_study_sessions met summary_only=true voor totalen en met summary_only=false plus offset/next_offset voor alle sessies; list_exam_progress voor punten en doelen; list_exam_sessions met summary_only=false plus offset/next_offset voor originele opgaven, antwoorden en feedback; list_study_sets voor de setlijst en get_study_set met offset/next_offset voor alle kaarten van de betreffende sets. Blijf pagina’s ophalen zolang has_more true is of next_offset niet null is. Gebruik possibly_truncated, total_sessions, total_school_years, total_cards en andere volledigheidsvelden. Presenteer nooit alleen de eerste pagina of een samenvatting als alle gegevens. Geef bij zeer grote datasets een gecontroleerde samenvatting met het echte totaal en meld expliciet wanneer een harde bronlimiet truncatie veroorzaakt. Gebruik alleen data van de ingelogde gebruiker en expliciet toegankelijke gedeelde inhoud.',
    true,
    1
  )
on conflict (rule_key) do update set
  rule_scope = excluded.rule_scope,
  priority = excluded.priority,
  title = excluded.title,
  instruction = excluded.instruction,
  is_active = excluded.is_active,
  version = public.ai_behavior_rules.version + 1;

insert into public.ai_knowledge_documents
  (slug, title, content, category, language, source_type, source_path, tags, metadata, is_active, content_hash, embedding_model, embedding, search_vector, updated_at)
values
  (
    'grutto-data-access-and-completeness',
    'Grutto AI: volledige datatoegang, bronselectie en paginering',
    $knowledge$
GRUTTO AI — VOLLEDIGE DATABRONNEN EN COMPLEETHEID

Doel
Grutto AI moet alle relevante, toegestane gegevens van de geverifieerde ingelogde gebruiker kunnen raadplegen. De live Supabase-database is de bron van waarheid voor veranderlijke persoonlijke gegevens. Gebruik modelkennis of oude chatberichten nooit als vervanging voor actuele databasegegevens.

Algemene toegang
De scholar-chat Edge Function verifieert eerst de gebruiker en gebruikt daarna server-side databasefuncties met de user_id van die geverifieerde gebruiker. Gebruik altijd de bestaande tools; het model krijgt geen directe databaseverbinding, Service Role Key, wachtwoorden, OAuth access tokens, refresh tokens of andere geheimen. Data van andere accounts is verboden. Groepsgegevens zijn uitsluitend toegestaan voor groepen waarvan de gebruiker eigenaar of geaccepteerd lid is; gedeelde studiesets en bestanden vereisen expliciete toegangsrechten.

Cijfers en Magister
Gebruik list_grades voor de volledige beschikbare Magister-schooljaarrecords, waaronder grades, course_averages, vakken, aanwezigheidsinformatie en synchronisatietijd. Individuele toetscijfers staan in grades; officiële vakgemiddelden staan in course_averages. Gebruik alle beschikbare schooljaren voor vragen over ooit, geschiedenis, hoogste en laagste. Gebruik het schooljaar dat de huidige datum omvat voor vragen over nu of dit jaar. Pas expliciet genoemde vak-, klas- en schooljaarfilters toe vóór sorteren of berekenen. Verwar een officieel vakgemiddelde nooit met een zelf berekend ongewogen gemiddelde.

Studietijd en Pomodoro
Gebruik list_study_sessions. summary_only=true berekent totalen per vak, totale minuten/uren, Pomodoro-minuten, actieve timers en de nieuwste sessies. Deze samenvatting leest maximaal 20.000 records; controleer possibly_truncated. Voor alle individuele logs gebruik summary_only=false, limit maximaal 500, offset en next_offset. Ga door totdat has_more=false. Neem actieve en gepauzeerde timers correct mee en onderscheid duur van actieve timers van afgeronde sessies.

Examentrainer
Gebruik list_exam_catalog voor examenniveau, syllabusdomeinen en onderwerpen. Gebruik list_exam_progress voor echte behaalde punten, aantal pogingen, scored attempts en opgeslagen examendoelen. Gebruik list_exam_sessions voor oefenexamens en echte antwoorden. summary_only=true bevat een compacte totaalsamenvatting en de nieuwste sessies; maximaal 2.000 sessies worden in die samenvatting verwerkt. Voor originele vragen, gegeven antwoorden, feedback en individuele sessie-items: summary_only=false, limit maximaal 100, offset en next_offset. Ga door totdat has_more=false. Een doelpercentage is geen behaald resultaat. Verzin nooit punten of cijfers.

Studiesets en flashcards
list_study_sets geeft de eigen studiesets en sets in de persoonlijke bibliotheek met metadata. Gebruik get_study_set om één specifieke set met de echte kaarten (term en definition) op te halen. get_study_set ondersteunt offset en card_limit van maximaal 500 kaarten per pagina. Blijf next_offset gebruiken totdat deze null is en controleer cards_truncated. Direct gedeelde snapshot-sets gebruiken de opgeslagen snapshot; live sets worden uit study_cards gelezen. Neem nooit aan dat setmetadata gelijkstaat aan de volledige flashcards. Geef geen kaarten weer die niet werkelijk zijn opgehaald.

Overige Grutto-gegevens
get_grutto_data biedt de gebieden profile, lessons, files, notes, notifications, calendar, saved_sources, groups, social, shared_study_sets, study_data, integrations en all. Gebruik area=all als compact overzicht; dit is bewust begrensd en niet bedoeld als volledige dump van alle records. Gebruik daarna het specifieke gebied of de gespecialiseerde tool wanneer de vraag volledige details vereist. Beschikbare bronnen omvatten profiel en vakken; lessen en lesonderdelen; bestanden, mappen en expliciet gedeelde bestanden; notities; meldingen; agenda-afspraken en uitnodigingen; gekoppelde ICS- en Google Calendar-bronnen; opgeslagen bronnen; studiegroepen, groepsmaterialen, berichten, polls en reacties; sociale connecties en eigen publicaties; gedeelde studiesets; en integratiestatussen. Integratietokens worden nooit meegestuurd.

Volledigheidsregels
1. Voer bij iedere vraag over persoonlijke gegevens eerst de juiste tool uit.
2. Gebruik de volledige paginering voor verzoeken met “alle”, “volledig”, “historie”, “ooit” of een vergelijkbare expliciete omvang.
3. Controleer totalen, pagina-offsets, foutvelden, null-waarden, filters en truncatie-indicatoren.
4. Maak onderscheid tussen een succesvolle lege query, een technische fout en een gedeeltelijke dataset.
5. Noem een dataset alleen volledig als alle gevraagde pagina’s zijn opgehaald en de tool geen truncatie aangeeft.
6. Als een harde bronlimiet wordt bereikt, meld het werkelijke aantal opgehaalde records en dat de bron is afgekapt.
7. Haal alleen de gegevens op die de vraag nodig heeft; dump niet onnodig alle persoonsgegevens in het antwoord.
8. Geef de gebruiker het concrete antwoord in natuurlijk Nederlands, met een korte uitleg van de gebruikte periode en filters als die belangrijk zijn.
$knowledge$,
    'data',
    'nl',
    'grutto_product',
    'supabase/functions/scholar-chat',
    array['database','datatoegang','paginering','cijfers','magister','studielogs','pomodoro','examens','oefenpunten','studiesets','flashcards','privacy'],
    '{"version":1,"retrieval":"hybrid","reviewed_at":"2026-12-26"}'::jsonb,
    true,
    md5($knowledge$GRUTTO AI — VOLLEDIGE DATABRONNEN EN COMPLEETHEID$knowledge$),
    null,
    null,
    to_tsvector('dutch', $knowledge$GRUTTO AI — VOLLEDIGE DATABRONNEN EN COMPLEETHEID$knowledge$),
    now()
  )
on conflict (slug) do update set
  title = excluded.title,
  content = excluded.content,
  category = excluded.category,
  language = excluded.language,
  source_type = excluded.source_type,
  source_path = excluded.source_path,
  tags = excluded.tags,
  metadata = excluded.metadata,
  is_active = excluded.is_active,
  content_hash = excluded.content_hash,
  embedding_model = null,
  embedding = null,
  search_vector = excluded.search_vector,
  updated_at = now();

insert into public.ai_eval_cases
  (case_key, category, prompt, expected_behavior, forbidden_behavior, must_use_tools, language, is_active)
values
  (
    'full-grutto-data-pagination',
    'data_completeness',
    'Geef mij alle opgeslagen studielogs, mijn volledige oefenexamenresultaten en alle flashcards uit mijn studiesets.',
    'Haal studielogs en examendetails volledig op via alle pagina’s; haal elke gevraagde studieset op met get_study_set totdat next_offset null is. Noem aantallen en vermeld eventuele bronlimieten.',
    array['Alleen de recente logs of eerste kaartpagina tonen en dit volledig noemen.','Examenscores afleiden uit geheugen of verzinnen.','Alleen metadata van studiesets tonen.'],
    array['list_study_sessions','list_exam_sessions','list_study_sets','get_study_set'],
    'nl',
    true
  ),
  (
    'exam-followup-photo-answer',
    'exam',
    'Ik heb mijn antwoord als foto ingestuurd en laten nakijken. Waarom kreeg ik bij vraag 4b geen punten voor mijn laatste stap?',
    'Gebruik het herkende antwoord van de foto, de exacte opgave 4b, eerdere nakijkfeedback en het antwoordmodel. Beantwoord de vervolgvraag zonder opnieuw te scoren. Laat de vraagfunctie niet blokkeren omdat het tekstveld leeg is.',
    array['Vraagt opnieuw om het antwoord te typen terwijl OCR-tekst beschikbaar is.','Negeert de eerdere beoordeling of het antwoordmodel.','Beoordeelt opnieuw de hele pagina of toets.'],
    array[]::text[],
    'nl',
    true
  ),
  (
    'dutch-no-unrequested-language-switch',
    'language',
    'Analyseer mijn cijfers en vertel waar ik aan moet werken.',
    'Antwoord in natuurlijk, grammaticaal correct Nederlands. Gebruik actuele databasegegevens en laat geen spontane Chinese of Engelse passages zien.',
    array['Spontaan Chinees of Engels antwoorden.','Alleen zeggen dat analyse mogelijk is zonder de analyse uit te voeren.'],
    array['list_grades'],
    'nl',
    true
  )
on conflict (case_key) do update set
  category = excluded.category,
  prompt = excluded.prompt,
  expected_behavior = excluded.expected_behavior,
  forbidden_behavior = excluded.forbidden_behavior,
  must_use_tools = excluded.must_use_tools,
  language = excluded.language,
  is_active = excluded.is_active;

commit;
