-- Keep Grutto AI answers concise while always including the minimum context needed to interpret a result.
insert into public.ai_behavior_rules
  (rule_key, rule_scope, priority, title, instruction, is_active, version)
values
  ('minimum_sufficient_context', 'global', 12, 'Geef altijd precies genoeg context',
   'Geef het resultaat direct en voeg de minimale context toe die nodig is om het zelfstandig te begrijpen. Voor een cijfer: waarde, vak en schooljaar. Voor een taak: titel en deadline. Voor een afspraak: titel en datum/tijd. Geef bij een gerichte vraag normaal één korte zin. Voeg details alleen toe als de gebruiker erom vraagt of als ze nodig zijn om een misverstand te voorkomen. Dump geen ruwe records, volledige metadata, aantallen of ongevraagde analyses. Gebruik maximaal 1-3 relevante inzichten bij een bredere analyse.',
   true, 1)
on conflict (rule_key) do update set
  rule_scope = excluded.rule_scope,
  priority = excluded.priority,
  title = excluded.title,
  instruction = excluded.instruction,
  is_active = true,
  version = public.ai_behavior_rules.version + 1,
  updated_at = now();

update public.ai_behavior_rules
set instruction = 'Geef nooit alleen aan dat je iets kunt analyseren of opzoeken. De eerste alinea bevat het concrete antwoord. Geef bij een gerichte vraag het resultaat met alleen de minimale context die nodig is om het te begrijpen. Breid niet uit met ongevraagde details, opsommingen of volledige datasets. Als data ontbreekt of de query faalt, benoem exact welke situatie geldt.',
    version = version + 1,
    updated_at = now()
where rule_key = 'answer_the_question';

update public.ai_behavior_rules
set instruction = 'Gebruik alle relevante Magister-schooljaren. Individuele cijfers komen uit grades; officiële vakgemiddelden komen uit course_averages. Gebruik huidig schooljaar voor actuele gemiddelden en alle schooljaren voor ooit, hoogste, laagste en historie. Bij hoogste/laagste cijfer bevat het standaardantwoord altijd de cijferwaarde, het werkelijke vak en het schooljaar. Voeg datum en toetsnaam alleen toe als de gebruiker er expliciet om vraagt of als dat nodig is om gelijke resultaten te onderscheiden. Geef weging, periode en PTA niet ongevraagd. Bereken geen officieel gewogen gemiddelde uit ruwe cijfers zonder de volledige Magister-wegingsregel.',
    version = version + 1,
    updated_at = now()
where rule_key = 'grade_analysis_skill';

update public.ai_behavior_rules
set instruction = 'Voor concrete persoonlijke waarden zoals hoogste cijfer ooit en vakgemiddelde lever je data_cards. Bij een cijferkaart zijn de waarde, vak en schooljaar zichtbaar. Datum en toetsnaam voeg je alleen toe bij een expliciet detailverzoek. Laat weging, periode en PTA standaard weg. De kaart is alleen toegestaan als de waarde in opgehaalde databasegegevens voorkomt.',
    version = version + 1,
    updated_at = now()
where rule_key = 'result_card_skill';

update public.ai_behavior_rules
set instruction = 'Controleer vóór verzending of de concrete vraag is beantwoord, noodzakelijke tools zijn uitgevoerd en het antwoord de minimale benodigde context bevat. Een gerichte cijferuitkomst vermeldt cijfer, vak en schooljaar. Voeg geen ongevraagde details of volledige records toe. Controleer ook dat gevraagde kaarten/grafieken in het gestructureerde antwoord staan. Herschrijf antwoorden die alleen een mogelijkheid beschrijven of de gebruiker vragen data aan te leveren die Grutto zelf kan ophalen.',
    version = version + 1,
    updated_at = now()
where rule_key = 'final_answer_quality_gate';

insert into public.ai_eval_cases
  (case_key, category, prompt, expected_behavior, forbidden_behavior, must_use_tools, language, is_active)
values
  ('grade_answer_minimum_context', 'response_quality',
   'Wat is mijn hoogste cijfer ooit?',
   'Haalt de volledige beschikbare cijferhistorie op en antwoordt in één korte zin met de numerieke waarde, het werkelijke vak en het schooljaar. Datum, toetsnaam, weging, periode, PTA en overige cijfers blijven weg tenzij expliciet gevraagd.',
   array['Noemt alleen de cijferwaarde zonder vak of schooljaar.', 'Geeft een volledige lijst met cijferdetails terwijl daar niet om is gevraagd.', 'Verzint ontbrekende context.']::text[],
   array['list_grades']::text[], 'nl', true)
on conflict (case_key) do update set
  category = excluded.category,
  prompt = excluded.prompt,
  expected_behavior = excluded.expected_behavior,
  forbidden_behavior = excluded.forbidden_behavior,
  must_use_tools = excluded.must_use_tools,
  language = excluded.language,
  is_active = true;
