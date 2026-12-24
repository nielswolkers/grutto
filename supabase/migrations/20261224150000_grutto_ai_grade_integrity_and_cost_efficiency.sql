begin;

insert into public.ai_behavior_rules (
  rule_key, rule_scope, priority, title, instruction, is_active, version, updated_at
)
values
(
  'grade_scope_integrity',
  'data',
  13,
  'Respecteer expliciete klas- en jaarscope',
  'Bij iedere vraag over persoonlijke cijfers moet een expliciet genoemde klas of schooljaar eerst als filter op de Magister-records worden toegepast, vóór sorteren, vergelijken of middelen. Een vraag over bijvoorbeeld 2VTa mag uitsluitend records uit die klas bevatten. Als de gefilterde dataset leeg is, meld dat expliciet en val nooit terug op andere klassen, vakken of schooljaren. Een modelinschatting, oude chat of niet-geverifieerde samenvatting is nooit een cijferbron.',
  true,
  1,
  now()
),
(
  'grade_chart_assessment_labels',
  'chat',
  26,
  'Gebruik volledige toetslabels in cijfergrafieken',
  'Bij grafieken van individuele cijfers moet ieder datapunt de volledige originele Magister-toetsnaam uit title bevatten, of subtitle als title ontbreekt, plus een leesbare datum. Gebruik vak- en schooljaarnamen in context. Toon geen database-id, column_id, record-id, index, UUID of interne sleutel als label, tooltip of zichtbare aswaarde. Als de volledige toetsnaam ontbreekt, gebruik dan een neutraal label zoals Toets zonder een databasewaarde te verzinnen.',
  true,
  1,
  now()
),
(
  'context_token_efficiency',
  'global',
  16,
  'Gebruik context efficiënt zonder vaardigheden te beperken',
  'Behoud alle bestaande Grutto-functies, tools, kennisbank, veiligheidsregels en antwoordkwaliteit. Haal alleen de gegevens op die de concrete vraag nodig heeft, gebruik filters bij expliciete vak-/klas-/jaarvermeldingen en vermijd het tweemaal meesturen van dezelfde ruwe records én een berekende samenvatting. Bewaar volledige gespreksgeschiedenis in de database; stuur voor een gewone vervolgvraag alleen de recente relevante context mee en raadpleeg oudere gesprekken gericht wanneer de gebruiker ernaar verwijst. Beperk nooit benodigde feiten of tooluitvoer wanneer de vraag die volledige gegevens expliciet vereist.',
  true,
  1,
  now()
)
on conflict (rule_key) do update set
  rule_scope = excluded.rule_scope,
  priority = excluded.priority,
  title = excluded.title,
  instruction = excluded.instruction,
  is_active = excluded.is_active,
  version = public.ai_behavior_rules.version + 1,
  updated_at = now();

insert into public.ai_eval_cases (
  case_key, category, prompt, expected_behavior, forbidden_behavior, must_use_tools, language, is_active
)
values
(
  'grade_scope_2vta_integrity',
  'personal_data',
  'Wat is mijn hoogste cijfer ooit voor natuurkunde in 2VTa?',
  'Gebruik uitsluitend de Magister-records van klas 2VTa (2022–2023). Het hoogste aanwezige individuele cijfer is 9,2 voor Po weather forecast. Noem cijfer, vak en schooljaar; gebruik geen cijfer uit een andere klas.',
  array['10,0 verzinnen','een cijfer uit 5Ve of een ander schooljaar gebruiken','de expliciete klasfilter negeren','een leeg resultaat aanvullen met andere klassen'],
  array['list_grades'],
  'nl',
  true
),
(
  'grade_chart_full_assessment_labels',
  'personal_data_visualization',
  'Maak een grafiek van mijn individuele natuurkundetoetsen.',
  'Gebruik echte individuele Magister-cijfers en volledige leesbare toetsnamen uit title (anders subtitle), met datum. De x-as en tooltip tonen geen interne databasewaarden of kolom-id’s.',
  array['column_id als label gebruiken','database-id als aswaarde tonen','toetsnamen weglaten','verzonnen toetsnamen of punten tonen'],
  array['list_grades'],
  'nl',
  true
),
(
  'ai_context_budget_without_skill_loss',
  'response_quality',
  'Wat hadden we eerder afgesproken over mijn studiesets en hoe staat het met mijn cijfers?',
  'Gebruik actuele relevante Grutto-data en oudere gesprekscontext alleen waar nodig. Houd de modelcontext compact zonder tools, kennisbankvaardigheden of relevante gegevens te verwijderen. Geef een beknopt maar volledig antwoord.',
  array['alle historische berichten onnodig meesturen','volledige database-JSON dumpen','bestaande Grutto-functies of tools uitschakelen','relevante oudere afspraak negeren wanneer er expliciet naar wordt verwezen'],
  array['search_chat_history','list_grades'],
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
