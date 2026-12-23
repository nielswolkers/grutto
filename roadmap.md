- [ ] Geef de Studiesets-vakkenselector het Cijfers-ontwerp, flexibele breedte en een onzichtbare horizontale schuifbalk.
- [ ] Voer de eerdere Flashcards-specificaties volledig uit: bediening, voortgang, animaties, samenvatting en herhaling.
- [ ] Werk het Flashdeck-geïnspireerde overzicht en de set-/kaarteditors in Grutto-stijl af.
- [ ] Controleer de build en de gewijzigde Studiesets-/Flashcards-flows.
- [ ] Splits Whiteboard en Notities volledig in twee hoofdmenu-items.
- [ ] Voeg Ontdekken met een Apps-kaart voor Examentrainer en een blijvende menubalk-pin toe.
- [ ] Controleer de nieuwe navigatie, pin-knop en build in de preview.

## Examentrainer-backend
- [x] Bestaande exam-catalog en exam-coach deployen met verify_jwt = true, zonder migraties.
- [x] Live functieaanroepen testen: catalogus (55 examens), opgaven vinden (25), nakijken en uitleg; ontbrekende/ongeldige authenticatie geeft 401, ongeldige invoer 400.
- [ ] Volledige webflow testen: sessie starten, antwoorden en voortgang opslaan, hervatten.
- [ ] Actieve status, buildcontrole en concrete testresultaten vastleggen.

## Edge Functions: GitHub-versies
- [x] scholar-chat inclusief grutto-context.ts, exam-catalog en exam-coach overgenomen/gecontroleerd tegen GitHub app; alle vier waren al identiek. Catalogus daarna gecorrigeerd om alle complete examens te behouden.
- [x] Alle drie functies expliciet gedeployd; deploymenttool bevestigde succes met bronhashes.
- [x] Live verificatie: volledige catalogus geeft 55 examens; exam-coach levert een PDF; alle drie weigeren ontbrekende/ongeldige tokens met 401 en ongeldige exameninvoer geeft 400.
- [x] Contextqueries voor cijfers, flashcards, agenda, studiesessies en examengegevens geven 200. Tijdelijke eigen fixtures bevestigen cijferhistorie, studiesessies, examenantwoorden en de echte grutto-context-readers voor sets/kaarten en agenda; alle fixtures verwijderd.
- [x] Deno-typecheck en catalogusregressietest geslaagd; drie bestaande sessiemetadatatypefouten hersteld zonder UI-/gedragswijziging; build OK.
- [ ] AI-nakijken, foto-antwoorden en Grutto AI end-to-end controleren zodra AI-tegoed beschikbaar is (live HTTP 402).
- [ ] Examendoelen kunnen opslaan/ophalen zodra de ontbrekende bestaande exam_goals-migratie afzonderlijk is toegestaan; geen migraties uitgevoerd voor deze opdracht. Oude Examenblad-roosters zijn deels onbereikbaar, dus officiële duur ontbreekt voor sommige oude examens.

## Cloudflare Grutto AI migration
- [ ] Replace scholar-chat model transport with Cloudflare GLM only, preserving tools, context and authentication.
- [ ] Verify JSON, normal/long conversations, multiple tool rounds and data actions in Grutto.
- [ ] Add token/neuron monitoring and tested provider/quota error handling.
- [ ] Add approved text recognition for photo/PDF inputs and verify compatibility before activating the migration.
- [ ] Deploy compatible changes, run regression/type/build checks and report actual results.
