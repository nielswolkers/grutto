export type ExamLevel = "HAVO" | "VWO";

export interface ExamDomainSeed {
  level: ExamLevel;
  subject: string;
  code: string;
  title: string;
  parentCode: string | null;
  ce: boolean;
  syllabusYear: number;
  sourceName: string;
  sourceUrl: string;
  keywords: string[];
}

const BIO_VWO_SYLLABUS = "https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-vwo-2027_versie-2.pdf";
const BIO_HAVO_SYLLABUS = "https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-biologie-havo-2027-versie-2.pdf";
const NAT_VWO_SYLLABUS = "https://www.examenblad.nl/system/files/exam-document/2025-10/syllabus-natuurkunde_vwo-2027_versie-2.pdf";
const NAT_HAVO_SYLLABUS = "https://www.examenblad.nl/system/files/exam-document/2025-07/syllabus-natuurkunde-havo-2027-versie-2.pdf";

function rows(
  level: ExamLevel,
  subject: string,
  syllabusUrl: string,
  values: Array<[string, string, string | null, boolean, string[]]>,
): ExamDomainSeed[] {
  return values.map(([code, title, parentCode, ce, keywords]) => ({
    level, subject, code, title, parentCode, ce, keywords,
    syllabusYear: 2027,
    sourceName: "Examenblad / College voor Toetsen en Examens",
    sourceUrl: syllabusUrl,
  }));
}

/*
 * This catalogue is a structured transcription of the official 2027 CE
 * syllabi. SE-only subdomains are intentionally not offered as CE practice.
 * More granular practice topics are cross-linked from the named free sources.
 */
export const examDomainSeeds: ExamDomainSeed[] = [
  ...rows("VWO", "Biologie", BIO_VWO_SYLLABUS, [
    ["M", "Molecuul- en celniveau", null, true, ["DNA", "eiwitsynthese", "cel", "stofwisseling"]],
    ["M1", "Eiwitsynthese", "M", true, ["DNA", "RNA", "transcriptie", "translatie", "eiwitten", "PCR"]],
    ["M2", "Stofwisseling van de cel", "M", true, ["homeostase", "transport", "osmose", "diffusie", "assimilatie", "dissimilatie", "ATP", "enzymen"]],
    ["M3", "Zelforganisatie van cellen", "M", true, ["genexpressie", "celdifferentiatie", "stamcellen"]],
    ["M4", "Moleculaire en cellulaire interactie", "M", true, ["genregulatie", "celcommunicatie", "signaalstoffen", "receptoren"]],
    ["M7", "Reproductie van het organisme", "M", true, ["erfelijke eigenschap", "overerving", "voortplanting", "genotype", "fenotype"]],
    ["M8", "Selectie", "M", true, ["DNA", "mutatie", "recombinatie", "genetische variatie"]],
    ["O", "Orgaan- en organismeniveau", null, true, ["menselijk lichaam", "organen", "organisme"]],
    ["O1", "Stofwisseling van het organisme", "O", true, ["orgaan", "fotosynthese", "ademhaling", "vertering", "uitscheiding", "transport", "bloedsomloop", "gaswisseling"]],
    ["O2", "Zelfregulatie van het organisme", "O", true, ["homeostase", "hormonen", "zenuwstelsel", "neurale regulatie", "regeling"]],
    ["O3", "Afweer van het organisme", "O", true, ["afweer", "immuunsysteem", "antistoffen", "afweerreactie"]],
    ["O9", "Reproductie van het organisme", "O", true, ["voortplanting", "reproductie", "geslachtscellen", "bevruchting"]],
    ["P", "Populatie- en ecosysteemniveau", null, true, ["ecologie", "populatie", "ecosysteem", "evolutie"]],
    ["P1", "Regulatie van ecosystemen", "P", true, ["energiestroom", "kringlopen", "koolstofkringloop", "stikstofkringloop", "dynamiek", "evenwicht"]],
    ["P2", "Zelforganisatie van ecosystemen", "P", true, ["ecosysteem", "dynamiek", "evenwicht", "successie"]],
    ["P3", "Interactie in ecosystemen", "P", true, ["voedselrelaties", "voedselweb", "duurzame ontwikkeling", "mens en milieu"]],
    ["P4", "Soortvorming", "P", true, ["populatie", "genetische variatie", "natuurlijke selectie", "soortvorming", "evolutie"]],
  ]),
  ...rows("HAVO", "Biologie", BIO_HAVO_SYLLABUS, [
    ["M", "Molecuul- en celniveau", null, true, ["DNA", "cel", "stofwisseling"]],
    ["M2", "Stofwisseling van de cel", "M", true, ["homeostase", "transport", "osmose", "diffusie", "assimilatie", "dissimilatie", "ATP"]],
    ["M3", "Zelforganisatie van cellen", "M", true, ["genexpressie", "celdifferentiatie"]],
    ["M7", "Erfelijke eigenschap", "M", true, ["erfelijkheid", "genotype", "fenotype", "overerving"]],
    ["M8", "Selectie", "M", true, ["DNA", "mutatie", "recombinatie", "genetische variatie"]],
    ["O", "Orgaan- en organismeniveau", null, true, ["menselijk lichaam", "organen", "organisme"]],
    ["O1", "Stofwisseling van het organisme", "O", true, ["orgaan", "fotosynthese", "ademhaling", "vertering", "uitscheiding", "transport", "bloedsomloop", "gaswisseling"]],
    ["O2", "Zelfregulatie van het organisme", "O", true, ["homeostase", "hormonen", "zenuwstelsel"]],
    ["O3", "Afweer van het organisme", "O", true, ["afweer", "immuunsysteem", "antistoffen"]],
    ["P", "Populatie- en ecosysteemniveau", null, true, ["ecologie", "populatie", "ecosysteem", "evolutie"]],
    ["P1", "Regulatie van ecosystemen", "P", true, ["energiestroom", "kringlopen", "dynamiek", "evenwicht"]],
    ["P3", "Interactie in ecosystemen", "P", true, ["voedselrelaties", "voedselweb", "duurzame ontwikkeling", "mens en milieu"]],
    ["P4", "Soortvorming", "P", true, ["populatie", "genetische variatie", "natuurlijke selectie", "soortvorming"]],
  ]),
  ...rows("VWO", "Natuurkunde", NAT_VWO_SYLLABUS, [
    ["A", "Vaardigheden", null, true, ["analyseren", "onderzoeken", "redeneren", "modelleren", "grafieken"]],
    ["B", "Golven", null, true, ["golven", "trillingen", "informatieoverdracht"]],
    ["B1", "Informatieoverdracht", "B", true, ["golven", "trillingen", "geluid", "frequentie", "amplitude", "spectrum"]],
    ["B2", "Medische beeldvorming", "B", true, ["echografie", "röntgen", "MRI", "CT", "medische beeldvorming"]],
    ["C", "Beweging en wisselwerking", null, true, ["beweging", "krachten", "energie", "gravitatie"]],
    ["C1", "Kracht en beweging", "C", true, ["eenparige beweging", "versnelde beweging", "krachten", "impuls", "arbeid"]],
    ["C2", "Energie en wisselwerking", "C", true, ["energie", "vermogen", "arbeid", "rendement", "warmte"]],
    ["C3", "Gravitatie", "C", true, ["gravitatie", "zwaartekracht", "banen", "satellieten"]],
    ["D", "Lading en veld", null, true, ["elektriciteit", "magnetisme", "velden"]],
    ["D1", "Elektrische systemen", "D", true, ["schakelingen", "stroom", "spanning", "weerstand", "vermogen", "condensator"]],
    ["D2", "Elektrische en magnetische velden", "D", true, ["elektrisch veld", "magnetisch veld", "lorentzkracht", "inductie", "flux"]],
    ["E2", "Elektromagnetische straling en materie", null, true, ["straling", "fotonen", "spectrum", "materie", "elektromagnetisch"]],
    ["F1", "Quantumwereld", null, true, ["quantum", "foton", "atoommodel", "deeltjes"]],
    ["H", "Natuurwetten en modellen", null, true, ["modellen", "natuurwetten", "modelvorming", "verbanden"]],
  ]),
  ...rows("HAVO", "Natuurkunde", NAT_HAVO_SYLLABUS, [
    ["A", "Vaardigheden", null, true, ["onderzoeken", "redeneren", "grafieken", "modelleren"]],
    ["B", "Beeld- en geluidstechniek", null, true, ["golven", "geluid", "licht", "beeld"]],
    ["B1", "Informatieoverdracht", "B", true, ["golven", "trillingen", "geluid", "frequentie"]],
    ["B2", "Medische beeldvorming", "B", true, ["echografie", "röntgen", "MRI", "CT"]],
    ["C", "Beweging en energie", null, true, ["beweging", "krachten", "energie"]],
    ["C1", "Kracht en beweging", "C", true, ["eenparige beweging", "versnelde beweging", "krachten"]],
    ["C2", "Energieomzettingen", "C", true, ["energie", "vermogen", "arbeid", "rendement", "warmte"]],
    ["D1", "Eigenschappen van stoffen en materialen", null, true, ["dichtheid", "druk", "materialen", "spanning en rek", "warmte"]],
    ["E1", "Zonnestelsel en heelal", null, true, ["astronomie", "planeten", "sterren", "heelal", "gravitatie"]],
    ["G1", "Gebruik van elektriciteit", null, true, ["schakelingen", "stroom", "spanning", "weerstand", "vermogen", "inductie"]],
    ["H", "Natuurkunde en technologie", null, true, ["technologie", "toepassingen", "systemen", "ontwerpen"]],
  ]),
];

export interface BiologyThemeSeed {
  level: ExamLevel;
  topic: string;
  section: string;
  sourceName: string;
  sourceUrl: string;
}
const BIOLOGY_VWO_INDEX = "https://biologiepagina.nl/Vwo6/examenvwo.htm";
const BIOLOGY_HAVO_INDEX = "https://biologiepagina.nl/Havo5/examen.htm";
export const BIOLOGY_THEME_SEEDS: BiologyThemeSeed[] = [
  ...["Bloedsomloop", "Gaswisseling", "Uitscheiding", "Zenuwstelsel", "Zintuigen", "Hormonen", "Voeding en vertering", "Afweer", "Ecologie", "Erfelijkheid", "DNA", "Evolutie", "Fotosynthese", "Energie", "Kringlopen", "Mens & Milieu"]
    .map((topic) => ({ level: "VWO" as const, topic, section: ["Bloedsomloop", "Gaswisseling", "Uitscheiding", "Zenuwstelsel", "Zintuigen", "Hormonen", "Voeding en vertering", "Afweer"].includes(topic) ? "Menselijk lichaam" : "Overige thema's", sourceName: "Biologiepagina", sourceUrl: BIOLOGY_VWO_INDEX })),
  ...["Stofwisseling", "DNA", "Mens en Milieu", "Stikstofkringloop", "Voeding en Vertering", "Bloedsomloop", "Gaswisseling", "Uitscheiding", "Bescherming & Afweer"]
    .map((topic) => ({ level: "HAVO" as const, topic, section: "Havo 5", sourceName: "Biologiepagina", sourceUrl: BIOLOGY_HAVO_INDEX })),
];

export const EXAM_DOMAINS_SOURCES = [
  { subject: "Biologie", level: "HAVO", source: "Examenblad syllabus 2027", url: BIO_HAVO_SYLLABUS },
  { subject: "Biologie", level: "VWO", source: "Examenblad syllabus 2027", url: BIO_VWO_SYLLABUS },
  { subject: "Natuurkunde", level: "HAVO", source: "Examenblad syllabus 2027", url: NAT_HAVO_SYLLABUS },
  { subject: "Natuurkunde", level: "VWO", source: "Examenblad syllabus 2027", url: NAT_VWO_SYLLABUS },
  { subject: "Natuurkunde", level: "HAVO/VWO", source: "NatuurkundeUitgelegd examenindex (thema's en bestaande examenopgaven)", url: "https://natuurkundeuitgelegd.nl/examenindex.php" },
  { subject: "Biologie", level: "HAVO", source: "Biologiepagina examen havo en thema-index", url: BIOLOGY_HAVO_INDEX },
  { subject: "Biologie", level: "VWO", source: "Biologiepagina examen vwo en thema-index", url: BIOLOGY_VWO_INDEX },
];

export const EXAM_SUBJECT_OPTIONS = [
  "Aardrijkskunde", "Bedrijfseconomie", "Biologie", "Duits", "Economie",
  "Engels", "Filosofie", "Frans", "Geschiedenis", "Grieks", "Latijn",
  "Maatschappijwetenschappen", "Natuurkunde", "Nederlands", "Scheikunde",
  "Spaans", "Wiskunde A", "Wiskunde B", "Wiskunde C",
];

export function normalizeExamSubject(value: string): string {
  const clean = value.trim().toLocaleLowerCase("nl-NL");
  return EXAM_SUBJECT_OPTIONS.find((subject) => subject.toLocaleLowerCase("nl-NL") === clean)
    || value.trim();
}

export function domainMatchesTopic(domain: ExamDomainSeed, topic: string): boolean {
  const haystack = (domain.title + " " + domain.code + " " + domain.keywords.join(" ")).toLocaleLowerCase("nl-NL");
  return topic.toLocaleLowerCase("nl-NL").split(/[ ,/]+/).some((part) => part.length > 3 && haystack.includes(part));
}
