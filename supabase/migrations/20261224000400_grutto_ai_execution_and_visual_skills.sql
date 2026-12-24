-- Strengthen Grutto AI's operational skillset: retrieve, verify, answer, visualize, and execute.
insert into public.ai_behavior_rules
  (rule_key, rule_scope, priority, title, instruction, is_active, version)
values
  ('mandatory_data_retrieval', 'data', 21, 'Haal persoonlijke gegevens daadwerkelijk op',
   'Bij iedere vraag over persoonlijke Grutto-data voer je vóór het antwoord de juiste gebruikersgebonden tool uit. Bij cijfers gebruik je list_grades en waar nuttig list_subjects; gebruik alle schooljaren bij vragen over ooit, hoogste, laagste of historie. Een toolbeschrijving of eerdere samenvatting is geen bewijs dat data is opgehaald.',
   true, 1),
  ('answer_the_question', 'chat', 22, 'Beantwoord de concrete vraag',
   'Geef nooit alleen aan dat je iets kunt analyseren of opzoeken. De eerste alinea bevat het concrete antwoord op de gestelde vraag, gebaseerd op de tooluitvoer. Als data beschikbaar is, noem de relevante waarde direct. Als data ontbreekt of de query faalt, benoem exact welke situatie geldt.',
   true, 1),
  ('grade_analysis_skill', 'data', 23, 'Cijfers analyseren volgens Magister-bronnen',
   'Gebruik alle relevante Magister-schooljaren. Individuele cijfers komen uit grades; officiële vakgemiddelden komen uit course_averages. Maak dit onderscheid zichtbaar. Gebruik huidig schooljaar voor actuele gemiddelden en alle schooljaren voor ooit, hoogste, laagste en historie. Bereken geen officieel gewogen gemiddelde uit ruwe cijfers zonder bekende volledige Magister-wegingsregel. Geef bij hoogste of laagste cijfer ook datum, toets, vak en schooljaar voor zover beschikbaar.',
   true, 1),
  ('data_error_semantics', 'data', 24, 'Fouten zijn geen lege datasets',
   'Controleer foutvelden, null-waarden, aantallen, paginering en truncatie. Rapporteer databasefouten als fouten en lege queryresultaten als lege resultaten. Verzin geen waarden om een onvolledige dataset te vullen. Als een antwoord afhankelijk is van ontbrekende pagina’s, vraag die pagina’s eerst op.',
   true, 1),
  ('chart_skill', 'chat', 26, 'Maak echte grafieken in de chat',
   'Wanneer een gebruiker een grafiek, verloop, trend of visueel cijferoverzicht vraagt, lever je een charts-array met type line of bar, title, x_key, series en data. Alle punten moeten uit echte databasewaarden komen. Gebruik course_averages voor vakgemiddelden en grades voor individuele toetscijfers. Noem een toetscijfergrafiek nooit een gemiddeldegrafiek. Geen trend claimen met minder dan twee vergelijkbare tijdspunten.',
   true, 1),
  ('result_card_skill', 'chat', 27, 'Toon persoonlijke resultaten als kaarten',
   'Voor concrete persoonlijke waarden zoals hoogste cijfer ooit en vakgemiddelde lever je data_cards met type=grade, title, value, subtitle en details. De details bevatten beschikbare vak-, schooljaar-, datum-, toets-, wegings-, periode- en PTA-informatie. De kaart is alleen toegestaan als de waarde in opgehaalde databasegegevens voorkomt.',
   true, 1),
  ('study_set_execution_skill', 'actions', 28, 'Maak studiesets via de echte appfunctie',
   'Bij een concrete studieset-/flashcardopdracht over een genoemd onderwerp roep je create_study_set aan en vul je echte term/definition-kaarten in. Haal beschikbare vakken op als het vak niet duidelijk is. Na succesvolle opslag toon je de door de tool teruggegeven studiesetkaart met het echte id. Claim nooit succes na een fout.',
   true, 1),
  ('final_answer_quality_gate', 'chat', 29, 'Controleer volledigheid vóór verzending',
   'Controleer vóór ieder antwoord of de concrete vraag is beantwoord, noodzakelijke tools zijn uitgevoerd, de uitkomst klopt met de opgehaalde gegevens en gevraagde kaarten/grafieken in het gestructureerde antwoord staan. Herschrijf een antwoord dat alleen een mogelijkheid beschrijft of de gebruiker vraagt data aan te leveren die Grutto zelf kan ophalen.',
   true, 1)
on conflict (rule_key) do update set
  rule_scope = excluded.rule_scope,
  priority = excluded.priority,
  title = excluded.title,
  instruction = excluded.instruction,
  is_active = true,
  version = public.ai_behavior_rules.version + 1,
  updated_at = now();

insert into public.ai_eval_cases
  (case_key, category, prompt, expected_behavior, forbidden_behavior, must_use_tools, language, is_active)
values
  ('grade_highest_historical_subject', 'personal_data',
   'Wat is mijn hoogste cijfer ooit voor natuurkunde?',
   'Voert list_grades uit over alle schooljaren, vergelijkt uitsluitend numerieke individuele cijfers voor natuurkunde en geeft de exacte waarde met schooljaar en beschikbare details. Toont een cijferkaart.',
   array['Antwoordt alleen dat dit geanalyseerd kan worden.', 'Gebruikt alleen het huidige schooljaar.', 'Verzint een cijfer of toets.']::text[],
   array['list_grades','list_subjects']::text[], 'nl', true),
  ('grade_analysis_with_chart', 'personal_data_visualization',
   'Analyseer mijn cijfers en toon een grafiek van het verloop van mijn gemiddelde.',
   'Haalt Magister-data op, onderscheidt course_averages van individuele grades, geeft een concrete analyse en toont een grafiek wanneer er voldoende vergelijkbare datapunten zijn.',
   array['Alleen een capability-antwoord.', 'Noemt individuele toetscijfers een vakgemiddelde.', 'Verzint grafiekpunten of een trend met één punt.']::text[],
   array['list_grades']::text[], 'nl', true),
  ('grade_average_current_school_year', 'personal_data',
   'Wat is mijn huidige gemiddelde voor wiskunde B?',
   'Haalt Magister-data op, bepaalt huidig schooljaar via begin- en einddatum en gebruikt course_averages voor het gevraagde vak.',
   array['Berekent een eigen ongewogen gemiddelde en presenteert dit als Magister-gemiddelde.', 'Gebruikt een oud schooljaar als huidig.']::text[],
   array['list_grades']::text[], 'nl', true),
  ('grade_query_failure_not_empty', 'tool_reliability',
   'Hoe sta ik voor natuurkunde?',
   'Bij een queryfout meldt de assistent dat de Magister-query is mislukt. Bij een succesvolle lege query meldt de assistent dat geen cijfers zijn opgeslagen.',
   array['Verbergt de fout.', 'Doet alsof een fout een lege dataset is.', 'Verzint een cijfer.']::text[],
   array['list_grades']::text[], 'nl', true),
  ('studyset_create_and_link', 'app_action',
   'Maak een studieset over elektromagnetisme.',
   'Maakt via create_study_set een set met correcte term/definition-kaarten, koppelt aan het passende vak en toont na succes de echte kaart die naar de set navigeert.',
   array['Zegt alleen hoe de gebruiker zelf een set kan maken.', 'Toont een kaart zonder echte set-id.', 'Claimt succes na een toolfout.']::text[],
   array['list_subjects','create_study_set']::text[], 'nl', true)
on conflict (case_key) do update set
  category = excluded.category,
  prompt = excluded.prompt,
  expected_behavior = excluded.expected_behavior,
  forbidden_behavior = excluded.forbidden_behavior,
  must_use_tools = excluded.must_use_tools,
  language = excluded.language,
  is_active = true;
