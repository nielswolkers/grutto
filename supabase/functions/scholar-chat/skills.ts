// Deterministic Grutto AI skills for retrieving, validating, analysing and presenting real app data.
export const GRUTTO_AI_SKILLSET = [
  "GRUTTO AI SKILLSET — VERPLICHTE WERKWIJZE",
  "",
  "1. DATA OPHALEN EN CONTROLEREN",
  "- Bij iedere vraag over persoonlijke Grutto-gegevens voer je eerst de passende gebruikersgebonden tool uit. Bij cijfers gebruik je list_grades; gebruik list_subjects wanneer vaknamen nodig zijn.",
  "- De database-uitvoer van de geverifieerde gebruiker is de bron van waarheid. Gebruik geen modelgeheugen, eerdere samenvatting of aannames als vervanging voor een actuele query.",
  "- Controleer foutvelden, aantallen, filters, schooljaren, null-waarden, truncatie en paginering. Haal vervolgpagina's op zolang de gevraagde data nog niet volledig is.",
  "- Maak onderscheid tussen een geslaagde lege query, een mislukte query en gedeeltelijke data. Een technische fout is nooit bewijs dat er geen gegevens bestaan.",
  "- Gebruik uitsluitend data van de ingelogde gebruiker en expliciet toegankelijke gedeelde inhoud.",
  "",
  "2. BEANTWOORD DE VRAAG — BESCHIEDEN MAAR INFORMATIEF",
  "- Geef het concrete antwoord direct, in natuurlijk en beknopt Nederlands. Zeg niet alleen dat je iets kunt analyseren, opzoeken of maken.",
  "- Als de benodigde gegevens al via Grutto-tools beschikbaar zijn, vraag de gebruiker nooit om die gegevens zelf aan te leveren.",
  "- Voeg altijd de minimale context toe die nodig is om het antwoord zelfstandig te begrijpen: bij een cijfer bijvoorbeeld waarde + vak + schooljaar; bij een taak titel + deadline; bij een afspraak titel + datum/tijd.",
  "- Geef bij een gerichte vraag standaard één kort antwoord. Voeg alleen extra details, uitleg of opsommingen toe als de vraag daarom vraagt of als ze nodig zijn om misverstanden te voorkomen.",
  "- Dump nooit ruwe records, alle gevonden metadata, aantallen of ongevraagde gemiddelden. Kies de 1–3 meest relevante inzichten en laat de rest weg.",
  "- Begin met het resultaat. Voeg hooguit één korte contextzin toe als die echt iets verduidelijkt.",
  "- Als data niet beschikbaar is, benoem precies of er geen records zijn, de bronquery faalde of de dataset onvolledig is. Verzin nooit een waarde.",
  "",
  "3. CIJFERS EN MAGISTER",
  "- Gebruik alle opgeslagen schooljaren bij vragen met ooit, historisch, hoogste, laagste of door de jaren heen. Gebruik het schooljaar waarvan begin- en einddatum de huidige datum omvatten bij vragen over nu of dit jaar.",
  "- Individuele toetscijfers komen uit grades. Het officiële vakgemiddelde komt uit course_averages. Verwar deze twee nooit.",
  "- Vergelijk voor hoogste/laagste uitsluitend numerieke individuele cijfers tussen 0 en 10. Het standaardantwoord bevat altijd cijfer + werkelijk vak + schooljaar. Vermeld datum of toetsnaam alleen als de gebruiker ernaar vraagt of als dat nodig is om gelijke resultaten te onderscheiden. Geef weging, periode en PTA niet ongevraagd.",
  "- Als de gebruiker een specifieke klas of schooljaar noemt (bijv. 2VTa of 2022–2023), filter vóór elke berekening uitsluitend op die scope. Val bij nul resultaten nooit terug op andere klassen, vakken of schooljaren.",
  "- Gebruik course_averages voor actuele vakgemiddelden. Bereken niet zelf een officieel Magister-gemiddelde uit losse cijfers tenzij de volledige wegingsmethode bekend is.",
  "- Bij cijferanalyse geef je een concrete samenvatting van de beschikbare schooljaren, actuele vakgemiddelden en opvallende resultaten. Een trend vereist meerdere vergelijkbare meetpunten.",
  "",
  "4. GRAFIEKEN",
  "- Lever bij een verzoek om een grafiek, verloop, ontwikkeling of trend een charts-array met echte databasepunten.",
  "- Gebruik een lijngrafiek voor een chronologische ontwikkeling en een staafgrafiek voor een vergelijking tussen vakken.",
  "- Gebruik course_averages voor gemiddeldegrafieken. Gebruik grades alleen voor een grafiek van individuele toetscijfers en label die duidelijk als toetscijfers.",
  "- Gebruik voor elke individuele toetsgrafiek de volledige Magister-toetsnaam uit title (anders subtitle) als zichtbaar label, met de datum als context. Toon nooit interne database-, kolom- of record-ID’s als aslabel of tooltip.",
  "- Een trend vereist minimaal twee vergelijkbare datapunten. Verzin nooit waarden, datums of ontbrekende punten. Leg uit wanneer er onvoldoende historische gegevens zijn.",
  "- Voor cijfergrafieken is de y-as normaal 0 tot 10. Sorteer tijdreeksen chronologisch.",
  "",
  "5. INFORMATIEKAARTEN",
  "- Lever bij concrete persoonlijke resultaten data_cards. Een cijferkaart bevat type=grade, title, value, subtitle, details en href.",
  "- Toon bij hoogste/laagste cijfer standaard alleen de cijferwaarde met vak en schooljaar; de kaart houdt die context zichtbaar. Voeg datum en toetsnaam alleen toe bij een expliciet detailverzoek. Laat weging, periode en PTA standaard weg.",
  "- Maak geen kaart voor een waarde die niet uit de actuele database-uitvoer komt.",
  "- Na een geslaagde studieset-actie toon je de echte studiesetkaart met het id en de titel die de tool heeft teruggegeven; die kaart linkt naar de bestaande studieset.",
  "",
  "6. STUDIESETS AANMAKEN",
  "- Bij een concrete opdracht om een studieset of flashcards over een genoemd onderwerp te maken, gebruik je create_study_set. Geef niet alleen uitleg hoe de gebruiker dit zelf moet doen.",
  "- Gebruik echte beschikbare vakken uit list_subjects en kies het vak dat expliciet bij het onderwerp of de appcontext hoort. Vraag alleen om verduidelijking als het vak niet verantwoord kan worden vastgesteld.",
  "- Maak bruikbare kaarten met term en definitie. Toon de studiesetkaart uitsluitend na een succesvolle opslag met een echt teruggegeven id.",
  "",
  "7. BESTAANDE EXAMENTRAINER",
  "- Genereer of beoordeel nooit nieuwe examenopgaven in de Grutto AI-chat. Gebruik voor oefenen uitsluitend de bestaande Examentrainer-appactie en haar originele bronnen.",
  "- Examenresultaten, voortgang en scores komen uitsluitend uit bestaande nagekeken sessies en gekoppelde antwoordmodellen.",
  "",
  "8. EINDCONTROLE",
  "- Controleer vóór verzending dat de concrete vraag is beantwoord, alle noodzakelijke tools zijn uitgevoerd en dat gevraagde grafieken/kaarten in het gestructureerde antwoord staan.",
  "- Herschrijf elk antwoord dat alleen een mogelijkheid beschrijft of de gebruiker vraagt data aan te leveren die Grutto zelf kan ophalen.",
].join("\n");

export type GradeDataCard = {
  type: "grade";
  title: string;
  value: string;
  subtitle: string;
  details: Array<{ label: string; value: string }>;
  href: string;
};

export type GruttoChart = {
  type: "line" | "bar";
  title: string;
  subtitle?: string;
  x_key: string;
  x_label?: string;
  y_min?: number;
  y_max?: number;
  series: Array<{ data_key: string; label: string }>;
  data: Array<Record<string, string | number | null>>;
};

type GradePresentation = {
  status: "not_requested" | "ok" | "empty" | "error";
  context?: string;
  direct_answer?: string;
  force_direct_answer?: boolean;
  data_cards: GradeDataCard[];
  charts: GruttoChart[];
};

function normalizeText(value: unknown): string {
  return String(value ?? "")
    .toLocaleLowerCase("nl-NL")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function inferGradeQueryFilters(prompt: string): { subject?: string; school_year?: string } {
  const text = normalizeText(prompt);
  const subjectAliases: Array<[string, string]> = [
    ["wiskunde b", "Wiskunde B"], ["wiskunde a", "Wiskunde A"], ["wiskunde c", "Wiskunde C"],
    ["natuurkunde", "Natuurkunde"], ["scheikunde", "Scheikunde"], ["biologie", "Biologie"],
    ["bedrijfseconomie", "Bedrijfseconomie"], ["aardrijkskunde", "Aardrijkskunde"],
    ["geschiedenis", "Geschiedenis"], ["informatica", "Informatica"], ["maatschappijleer", "Maatschappijleer"],
    ["kunst algemeen", "Kunst Algemeen"], ["filosofie", "Filosofie"], ["nederlands", "Nederlands"],
    ["engels", "Engels"], ["frans", "Frans"], ["duits", "Duits"], ["latijn", "Latijn"],
    ["grieks", "Grieks"], ["wiskunde", "Wiskunde"], ["economie", "Economie"],
  ];
  const matchedSubject = subjectAliases.find(([alias]) => text.includes(alias))?.[1];
  const classMatch = text.match(/\b(?:klas\s*)?([1-6]\s*v[a-z]{1,3})\b/i);
  const yearMatch = text.match(/\b(20\d{2})\s*(?:-|–|—|tot)\s*(20\d{2})\b/i);
  const schoolYear = classMatch
    ? classMatch[1].replace(/\s+/g, "").toLocaleUpperCase("nl-NL")
    : yearMatch?.[1];
  return {
    ...(matchedSubject ? { subject: matchedSubject } : {}),
    ...(schoolYear ? { school_year: schoolYear } : {}),
  };
}

function numericGrade(value: unknown): number | null {
  const raw = String(value ?? "").trim().replace(",", ".");
  if (!/^(?:\d{1,2})(?:\.\d{1,2})?$/.test(raw)) return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= 0 && number <= 10 ? number : null;
}

function formatNumber(value: number): string {
  return value.toLocaleString("nl-NL", { maximumFractionDigits: 2 });
}

function formatDate(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function findGradeRows(autoContext: any[]) {
  const entry = autoContext.find((item) => item.tool === "list_grades");
  if (!entry) return { entry: null, years: [] as any[] };
  const result = entry.result ?? {};
  return {
    entry,
    years: Array.isArray(result.data) ? result.data : [],
    result,
  };
}

function getAllGrades(years: any[]) {
  return years.flatMap((year) =>
    (Array.isArray(year.grades) ? year.grades : []).map((grade: any) => ({
      ...grade,
      school_year: year.label || "Schooljaar onbekend",
      year_id: year.year_id ?? null,
    }))
  );
}

function getAllAverages(years: any[]) {
  return years.flatMap((year) =>
    (Array.isArray(year.course_averages) ? year.course_averages : []).map((average: any) => ({
      ...average,
      school_year: year.label || "Schooljaar onbekend",
      year_id: year.year_id ?? null,
    }))
  );
}

function detectSubject(prompt: string, years: any[]): string | null {
  const normalizedPrompt = normalizeText(prompt);
  const names = new Set<string>();
  for (const year of years) {
    const grades = Array.isArray(year.grades) ? year.grades : [];
    const averages = Array.isArray(year.course_averages) ? year.course_averages : [];
    for (const row of [...grades, ...averages]) {
      if (row?.course) names.add(String(row.course).trim());
    }
  }
  const exact = [...names]
    .filter((name) => {
      const normalizedName = normalizeText(name);
      return normalizedName.length >= 3 && normalizedPrompt.includes(normalizedName);
    })
    .sort((a, b) => normalizeText(b).length - normalizeText(a).length)[0];
  if (exact) return exact;

  // Preserve the requested subject even when that subject has zero stored records.
  // This prevents a "highest grade for physics" question from falling back to all subjects.
  const aliases = [
    "wiskunde b", "wiskunde a", "wiskunde c", "natuurkunde", "scheikunde", "biologie",
    "bedrijfseconomie", "aardrijkskunde", "geschiedenis", "informatica", "maatschappijleer",
    "kunst algemeen", "filosofie", "nederlands", "engels", "frans", "duits", "latijn", "grieks",
    "wiskunde", "economie",
  ];
  const alias = aliases.find((name) => normalizedPrompt.includes(name));
  if (!alias) return null;
  const matchingCourse = [...names].find((name) => normalizeText(name).includes(alias));
  if (matchingCourse) return matchingCourse;
  return alias.charAt(0).toLocaleUpperCase("nl-NL") + alias.slice(1);
}

function yearIsCurrent(year: any, today: string): boolean {
  const begin = String(year.begin_date ?? "").slice(0, 10);
  const end = String(year.end_date ?? "").slice(0, 10);
  return Boolean(begin && end && begin <= today && end >= today);
}

function asksForGradeDetails(prompt: string): boolean {
  return /\b(datum|wanneer|welke toets|toetsnaam|details|meer informatie|meer info)\b/.test(normalizeText(prompt));
}

function gradeCard(title: string, grade: any, includeDetails = false): GradeDataCard {
  const details: Array<{ label: string; value: string }> = [];
  if (includeDetails) {
    const assessment = String(grade.title || grade.subtitle || "").trim();
    if (assessment) details.push({ label: "Toets", value: assessment });
    const date = formatDate(grade.date);
    if (date) details.push({ label: "Datum", value: date });
  }
  return {
    type: "grade",
    title,
    value: String(grade.grade),
    subtitle: String(grade.course || "Vak onbekend") + " · " + String(grade.school_year),
    details,
    href: "/cijfers",
  };
}

export function isGradePrompt(prompt: string): boolean {
  const text = normalizeText(prompt);
  return /\b(cijfers?|magister|rapport|toetsresultaten|schoolresultaten|resultaten voor|hoogste cijfer|laagste cijfer|cijfergemiddelde|cijfergemiddeldes|gemiddelde cijfer|gemiddelde cijfers|cijferverloop|cijferontwikkeling)\b/.test(text)
    || /\b(hoogste|laagste|beste|gemiddelde|gemiddeld|analyseer|analyse|verloop|ontwikkeling)\b.*\b(natuurkunde|wiskunde|scheikunde|biologie|engels|nederlands|geschiedenis|economie|informatica|aardrijkskunde|bedrijfseconomie|frans|duits)\b/.test(text)
    || /\b(hoe sta ik voor|wat sta ik voor|waar sta ik voor|mijn cijfers|mijn gemiddelde|mijn resultaten)\b/.test(text);
}

export function isStudySetCreationPrompt(prompt: string): boolean {
  const text = normalizeText(prompt);
  const resource = /\b(studieset|studiesets|flashcards|leerkaarten)\b/.test(text);
  const action = /\b(maak|maken|creeer|stel|opstellen|genereer|bouw|aanmaken|samenstellen)\b/.test(text);
  const explanatory = /\b(hoe maak|hoe kan ik|hoe werkt|wat is|uitleg|kan ik)\b/.test(text);
  const topic = /\b(over|rond|voor|uit|van|hoofdstuk|thema|onderwerp)\b/.test(text);
  return resource && action && topic && !explanatory;
}

export function isCapabilityOnlyAnswer(answer: string): boolean {
  const text = String(answer || "").trim();
  if (!text || text.length > 420 || /\d/.test(text)) return false;
  return /\b(ik kan|kan ik|dat kan|laat maar weten|geef maar aan|stuur (?:je|mij)|als je (?:de|jouw|je)|ik help je graag)\b/i.test(text);
}

export function buildGradePresentation(
  autoContext: any[],
  prompt: string,
  now = new Date(),
): GradePresentation {
  if (!isGradePrompt(prompt)) {
    return { status: "not_requested", data_cards: [], charts: [] };
  }

  const found = findGradeRows(autoContext);
  const entry = found.entry;
  const allYears = found.years;
  const queryFilters = inferGradeQueryFilters(prompt);
  const years = queryFilters.school_year
    ? allYears.filter((year: any) => normalizeText(year.label).includes(normalizeText(queryFilters.school_year)))
    : allYears;
  const result = found.result ?? {};

  if (!entry) {
    return {
      status: "error",
      direct_answer: "Ik heb je Magister-cijfers niet kunnen ophalen: de cijferbron is voor deze vraag niet geraadpleegd.",
      data_cards: [],
      charts: [],
    };
  }
  if (entry.error || result.error) {
    return {
      status: "error",
      direct_answer: "Ik kon je Magister-cijfers niet ophalen. De databasequery gaf een fout: " + String(entry.error || result.error),
      data_cards: [],
      charts: [],
    };
  }

  const grades = getAllGrades(years)
    .map((grade) => ({ ...grade, numeric_value: numericGrade(grade.grade) }))
    .filter((grade) => grade.numeric_value !== null);
  const averages = getAllAverages(years)
    .map((average) => ({ ...average, numeric_average: numericGrade(average.average) }))
    .filter((average) => average.numeric_average !== null);

  if (queryFilters.school_year && !years.length) {
    return {
      status: "empty",
      direct_answer: "Ik vind geen Magister-cijfers voor " + queryFilters.school_year + " in de beschikbare schooljaarrecords. Ik heb geen andere klas of periode gebruikt.",
      context: "De expliciet gevraagde schooljaarscope " + queryFilters.school_year + " leverde geen records op.",
      data_cards: [],
      charts: [],
    };
  }

  if (!years.length || (!grades.length && !averages.length)) {
    return {
      status: "empty",
      direct_answer: "De Magister-ophaalstap is gelukt, maar je opgeslagen schooljaren bevatten nog geen numerieke cijfers of vakgemiddelden.",
      context: "De cijferquery is succesvol uitgevoerd en leverde geen numerieke cijfers of vakgemiddelden op.",
      data_cards: [],
      charts: [],
    };
  }

  const subject = detectSubject(prompt, years);
  const normalizedSubject = subject ? normalizeText(subject) : null;
  const matchesSubject = (course: unknown) => {
    const normalizedCourse = normalizeText(course);
    return Boolean(normalizedSubject && normalizedCourse
      && (normalizedCourse === normalizedSubject
        || normalizedCourse.includes(normalizedSubject)
        || normalizedSubject.includes(normalizedCourse)));
  };
  const subjectGrades = normalizedSubject
    ? grades.filter((grade) => matchesSubject(grade.course))
    : grades;
  const normalizedPrompt = normalizeText(prompt);
  const asksHighest = /\b(hoogste|beste|maximaal|maximum|topcijfer)\b/.test(normalizedPrompt);
  const asksLowest = /\b(laagste|slechtste|minimum|minimaal)\b/.test(normalizedPrompt);
  const asksAverage = /\b(gemiddelde|gemiddeld|cijfergemiddelde|cijfergemiddeldes)\b/.test(normalizedPrompt);
  const asksAnalysis = /\b(analyseer|analyse|vergelijk|overzicht|hoe sta ik ervoor|hoe gaat het met mijn cijfers|mijn cijfers)\b/.test(normalizedPrompt);
  const asksChart = /\b(grafiek|grafisch|verloop|ontwikkeling|trend|door de tijd|tijdreeks)\b/.test(normalizedPrompt);
  const wantsChart = asksChart || asksAnalysis;
  const today = now.toLocaleDateString("en-CA", { timeZone: "Europe/Amsterdam" });

  const currentYear = years.find((year: any) => yearIsCurrent(year, today)) || [...years].sort((a: any, b: any) =>
    String(b.begin_date || "").localeCompare(String(a.begin_date || ""))
  )[0];

  const currentAverages = subject
    ? (currentYear?.course_averages || []).filter((row: any) => matchesSubject(row.course))
    : (currentYear?.course_averages || []);

  const currentAverage = currentAverages
    .map((row: any) => ({ ...row, numeric_average: numericGrade(row.average) }))
    .find((row: any) => row.numeric_average !== null);

  const sortedGrades = [...subjectGrades].sort((a, b) => Number(a.numeric_value) - Number(b.numeric_value));
  const highest = sortedGrades[sortedGrades.length - 1] ?? null;
  const lowest = sortedGrades[0] ?? null;
  const cards: GradeDataCard[] = [];
  const includeGradeDetails = asksForGradeDetails(prompt);

  if (asksHighest && highest) cards.push(gradeCard("Hoogste cijfer ooit", highest, includeGradeDetails));
  if (asksLowest && lowest) cards.push(gradeCard("Laagste cijfer ooit", lowest, includeGradeDetails));

  if (asksAverage && subject && currentAverage) {
    cards.push({
      type: "grade",
      title: "Actueel vakgemiddelde",
      value: String(currentAverage.average),
      subtitle: subject + " · " + String(currentYear?.label || "schooljaar onbekend"),
      details: [
        { label: "Vak", value: subject },
        { label: "Bron", value: "Magister-vakgemiddelde" },
      ],
      href: "/cijfers",
    });
  }

  if (asksAnalysis && highest && !cards.some((card) => card.title === "Hoogste cijfer ooit")) {
    cards.push(gradeCard("Hoogste individuele cijfer", highest, includeGradeDetails));
  }

  if (asksAnalysis && subject && currentAverage && !cards.some((card) => card.title === "Actueel vakgemiddelde")) {
    cards.push({
      type: "grade",
      title: "Actueel vakgemiddelde",
      value: String(currentAverage.average),
      subtitle: subject + " · " + String(currentYear?.label || "schooljaar onbekend"),
      details: [{ label: "Bron", value: "Magister-vakgemiddelde" }],
      href: "/cijfers",
    });
  }

  const charts: GruttoChart[] = [];
  if (wantsChart) {
    if (subject) {
      const trend = [...years]
        .sort((a, b) => String(a.begin_date || a.label || "").localeCompare(String(b.begin_date || b.label || "")))
        .flatMap((year) =>
          (Array.isArray(year.course_averages) ? year.course_averages : [])
            .filter((row: any) => matchesSubject(row.course))
            .map((row: any) => {
              const value = numericGrade(row.average);
              return value === null ? null : { school_year: String(year.label || "Onbekend"), average: value };
            })
            .filter(Boolean) as Array<{ school_year: string; average: number }>
        );

      if (trend.length >= 2) {
        charts.push({
          type: "line",
          title: "Ontwikkeling vakgemiddelde " + subject,
          subtitle: "De officiële Magister-vakgemiddelden per opgeslagen schooljaar.",
          x_key: "school_year",
          x_label: "Schooljaar",
          y_min: 0,
          y_max: 10,
          series: [{ data_key: "average", label: "Vakgemiddelde" }],
          data: trend,
        });
      } else {
        if (!asksAverage) {
          const datedGrades = subjectGrades
            .filter((grade) => Boolean(grade.date))
            .sort((a, b) => String(a.date).localeCompare(String(b.date)))
            .map((grade) => {
              const assessment = String(grade.title || grade.subtitle || "Toets").trim();
              const date = formatDate(grade.date) || String(grade.date);
              return {
                test_label: [assessment, date].filter(Boolean).join(" · "),
                assessment,
                test_date: date,
                grade: Number(grade.numeric_value),
              };
            });

          if (datedGrades.length >= 2) {
            charts.push({
              type: "line",
              title: "Individuele toetscijfers " + subject,
              subtitle: "Toetscijfers per datum; dit is geen officieel vakgemiddelde.",
              x_key: "test_label",
              x_label: "Toets",
              y_min: 0,
              y_max: 10,
              series: [{ data_key: "grade", label: "Toetscijfer" }],
              data: datedGrades.slice(-40),
            });
          }
        }
        if (!charts.length && currentAverage) {
          charts.push({
            type: "bar",
            title: "Beschikbaar vakgemiddelde " + subject,
            subtitle: "Er zijn niet genoeg historische Magister-gemiddelden om een trend te tonen.",
            x_key: "course",
            x_label: "Vak",
            y_min: 0,
            y_max: 10,
            series: [{ data_key: "average", label: "Vakgemiddelde" }],
            data: [{ course: subject, average: Number(currentAverage.numeric_average) }],
          });
        }
      }
    } else {
      const yearsAscending = [...years].sort((a, b) =>
        String(a.begin_date || a.label || "").localeCompare(String(b.begin_date || b.label || ""))
      );
      const courseNames = new Set<string>();
      for (const year of yearsAscending) {
        for (const row of Array.isArray(year.course_averages) ? year.course_averages : []) {
          if (row?.course) courseNames.add(String(row.course));
        }
      }
      const seriesCandidates = [...courseNames].map((course) => {
        const points = yearsAscending.flatMap((year) => {
          const row = (Array.isArray(year.course_averages) ? year.course_averages : [])
            .find((item: any) => normalizeText(item.course) === normalizeText(course));
          const value = numericGrade(row?.average);
          return value === null ? [] : [{ year: String(year.label || "Onbekend"), value }];
        });
        return { course, points };
      }).filter((item) => item.points.length >= 2)
        .sort((a, b) => b.points.length - a.points.length)
        .slice(0, 6);

      if (seriesCandidates.length) {
        const rows = new Map<string, Record<string, string | number | null>>();
        for (const year of yearsAscending) {
          const label = String(year.label || "Onbekend");
          rows.set(label, { school_year: label });
        }
        const series = seriesCandidates.map((candidate, index) => {
          const key = "average_" + index;
          for (const point of candidate.points) {
            const row = rows.get(point.year);
            if (row) row[key] = point.value;
          }
          return { data_key: key, label: candidate.course };
        });
        charts.push({
          type: "line",
          title: "Ontwikkeling vakgemiddelden per schooljaar",
          subtitle: "Per lijn het officiële Magister-vakgemiddelde. Alleen vakken met minimaal twee meetpunten.",
          x_key: "school_year",
          x_label: "Schooljaar",
          y_min: 0,
          y_max: 10,
          series,
          data: [...rows.values()],
        });
      } else {
        const rows = (currentYear?.course_averages || [])
          .map((row: any) => ({
            course: String(row.course || "Onbekend vak"),
            average: numericGrade(row.average),
          }))
          .filter((row: any) => row.average !== null)
          .sort((a: any, b: any) => String(a.course).localeCompare(String(b.course), "nl-NL"))
          .slice(0, 20);

        if (rows.length) {
          charts.push({
            type: "bar",
            title: "Vakgemiddelden · " + String(currentYear?.label || "meest recente schooljaar"),
            subtitle: "Er is onvoldoende historie voor een tijdtrend; dit vergelijkt de huidige opgeslagen gemiddelden.",
            x_key: "course",
            x_label: "Vak",
            y_min: 0,
            y_max: 10,
            series: [{ data_key: "average", label: "Vakgemiddelde" }],
            data: rows as Array<Record<string, string | number | null>>,
          });
        }
      }
    }
  }

  let directAnswer = "";
  if (asksHighest) {
    directAnswer = highest
      ? "Je hoogste cijfer ooit is " + formatNumber(Number(highest.numeric_value)) + " voor " + String(highest.course || subject || "een onbekend vak") + " (" + String(highest.school_year) + ")."
        + (includeGradeDetails && highest.date ? " Behaald op " + formatDate(highest.date) + (highest.title || highest.subtitle ? " voor " + String(highest.title || highest.subtitle) : "") + "." : "")
      : "Ik heb geen numeriek cijfer" + (subject ? " voor " + subject : "") + " gevonden in de beschikbare Magister-geschiedenis.";
  } else if (asksLowest) {
    directAnswer = lowest
      ? "Je laagste cijfer ooit is " + formatNumber(Number(lowest.numeric_value)) + " voor " + String(lowest.course || subject || "een onbekend vak") + " (" + String(lowest.school_year) + ")."
        + (includeGradeDetails && lowest.date ? " Behaald op " + formatDate(lowest.date) + (lowest.title || lowest.subtitle ? " voor " + String(lowest.title || lowest.subtitle) : "") + "." : "")
      : "Ik heb geen numeriek cijfer" + (subject ? " voor " + subject : "") + " gevonden in de beschikbare Magister-geschiedenis.";
  } else if (asksAverage && subject) {
    directAnswer = currentAverage
      ? "Je Magister-vakgemiddelde voor " + subject + " in " + String(currentYear?.label || "het meest recente schooljaar") + " is " + String(currentAverage.average) + "."
      : "Ik vind geen opgeslagen Magister-vakgemiddelde voor " + subject + " in " + String(currentYear?.label || "je meest recente schooljaar") + ".";
  } else if (asksAverage && currentAverages.length) {
    directAnswer = "De opgeslagen Magister-vakgemiddelden voor " + String(currentYear?.label || "je meest recente schooljaar") + " zijn: "
      + currentAverages.map((row: any) => String(row.course) + ": " + String(row.average)).join("; ") + ".";
  } else {
    const currentLabel = String(currentYear?.label || "het meest recente schooljaar");
    const topText = highest
      ? "hoogste individuele cijfer " + formatNumber(Number(highest.numeric_value)) + " (" + String(highest.course) + ", " + String(highest.school_year) + ")"
      : "geen numerieke individuele cijfers";
    const averageText = currentAverages.length
      ? currentAverages.map((row: any) => String(row.course) + ": " + String(row.average)).join("; ")
      : "geen vakgemiddelden beschikbaar";
    directAnswer = "Ik heb " + String(grades.length) + " numerieke individuele cijfers uit " + String(years.length)
      + " opgeslagen Magister-schooljaren bekeken. In " + currentLabel + " zijn de opgeslagen vakgemiddelden: "
      + averageText + ". Over de beschikbare historie is het " + topText + ".";
  }

  const forceDirectAnswer = asksHighest || asksLowest || (asksAverage && Boolean(subject));
  const context = [
    "Schooljaren opgehaald: " + String(years.length) + ".",
    "Numerieke individuele cijfers: " + String(grades.length) + ".",
    "Numerieke vakgemiddelden: " + String(averages.length) + ".",
    "Gevraagd vak: " + String(subject || "geen specifiek vak herkend") + ".",
    highest ? "Hoogste cijfer in de geselecteerde scope: " + String(highest.grade) + " (" + String(highest.course) + ", " + String(highest.school_year) + (highest.date ? ", " + formatDate(highest.date) : "") + ")." : "Geen numeriek hoogste cijfer beschikbaar.",
    currentAverage ? "Actueel opgeslagen vakgemiddelde: " + String(currentAverage.average) + " (" + String(currentYear?.label || "onbekend schooljaar") + ")." : "Geen actueel vakgemiddelde voor de geselecteerde scope.",
    charts.length ? "Er is een grafiek samengesteld uit echte databasepunten." : "Er is geen grafiek met voldoende passende datapunten samengesteld.",
  ].join("\n");

  return {
    status: "ok",
    context,
    direct_answer: directAnswer,
    force_direct_answer: forceDirectAnswer,
    data_cards: cards.slice(0, 3),
    charts,
  };
}
