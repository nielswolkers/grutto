import {
  buildGradePresentation,
  isCapabilityOnlyAnswer,
  isGradePrompt,
  inferGradeQueryFilters,
  isStudySetCreationPrompt,
} from "./skills.ts";

Deno.test("recognizes Dutch compound grade prompts", () => {
  if (!isGradePrompt("Laat het verloop van mijn cijfergemiddelde zien")) {
    throw new Error("cijfergemiddelde should trigger data retrieval");
  }
});

Deno.test("returns the highest historical subject grade and a detail card", () => {
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [
        {
          label: "2024–2025",
          begin_date: "2024-08-01",
          end_date: "2025-07-31",
          grades: [{ course: "Natuurkunde", grade: "8,7", date: "2025-02-11", title: "Toets krachten", weight: "2", period: "3", pta: false }],
          course_averages: [{ course: "Natuurkunde", average: "7,9" }],
        },
        {
          label: "2025–2026",
          begin_date: "2025-08-01",
          end_date: "2026-07-31",
          grades: [{ course: "Natuurkunde", grade: "9,4", date: "2026-03-02", title: "Toets elektriciteit", weight: "1", period: "2", pta: true }],
          course_averages: [{ course: "Natuurkunde", average: "8,6" }],
        },
      ],
    },
  }], "Wat is mijn hoogste cijfer ooit voor natuurkunde?", new Date("2026-04-01T10:00:00Z"));

  if (result.status !== "ok" || !result.force_direct_answer) throw new Error("Expected an authoritative grade answer");
  if (!result.direct_answer?.includes("9,4") || !result.direct_answer.includes("Natuurkunde") || !result.direct_answer.includes("2025–2026")) {
    throw new Error("The direct answer must include grade, subject and school year");
  }
  if (result.direct_answer.includes("Behaald op") || result.direct_answer.includes("Toets elektriciteit")) {
    throw new Error("Unrequested date and assessment details should be omitted");
  }
  if (result.data_cards[0]?.value !== "9,4") throw new Error("Highest-grade card is missing");
  if (!result.data_cards[0]?.subtitle.includes("Natuurkunde") || !result.data_cards[0]?.subtitle.includes("2025–2026")) {
    throw new Error("The card must show subject and school year");
  }
  if (result.data_cards[0]?.details.length !== 0) {
    throw new Error("Unrequested grade metadata should not clutter the default card");
  }
});

Deno.test("adds date and assessment only when the user asks for details", () => {
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [{
        label: "2025–2026",
        begin_date: "2025-08-01",
        end_date: "2026-07-31",
        grades: [{ course: "Natuurkunde", grade: "9,4", date: "2026-03-02", title: "Toets elektriciteit" }],
        course_averages: [],
      }],
    },
  }], "Wat is mijn hoogste cijfer ooit voor natuurkunde, met datum en toets?", new Date("2026-04-01T10:00:00Z"));

  if (!result.direct_answer?.includes("2 maart 2026") || !result.direct_answer.includes("Toets elektriciteit")) {
    throw new Error("Explicitly requested grade details should be included");
  }
  const labels = result.data_cards[0]?.details.map((detail) => detail.label) || [];
  if (!labels.includes("Datum") || !labels.includes("Toets")) {
    throw new Error("The result card should include the requested date and assessment");
  }
});

Deno.test("builds a historical average line chart from real school years", () => {
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [
        { label: "2024–2025", begin_date: "2024-08-01", end_date: "2025-07-31", grades: [], course_averages: [{ course: "Wiskunde B", average: "7,2" }] },
        { label: "2025–2026", begin_date: "2025-08-01", end_date: "2026-07-31", grades: [], course_averages: [{ course: "Wiskunde B", average: "8,1" }] },
      ],
    },
  }], "Maak een grafiek van de ontwikkeling van mijn cijfergemiddelde voor Wiskunde B", new Date("2026-02-01T10:00:00Z"));

  if (result.charts.length !== 1 || result.charts[0].type !== "line") throw new Error("Expected a historical average line chart");
  if (result.charts[0].data.length !== 2) throw new Error("Expected both actual school-year averages");
});

Deno.test("does not substitute another subject when the requested subject has no grades", () => {
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [{
        label: "2025–2026",
        begin_date: "2025-08-01",
        end_date: "2026-07-31",
        grades: [{ course: "Wiskunde B", grade: "9,8", date: "2026-01-10", title: "Toets" }],
        course_averages: [{ course: "Wiskunde B", average: "8,3" }],
      }],
    },
  }], "Wat is mijn hoogste cijfer ooit voor natuurkunde?", new Date("2026-02-01T10:00:00Z"));
  if (!result.direct_answer?.includes("geen numeriek cijfer voor Natuurkunde")) {
    throw new Error("A missing requested subject must not fall back to another subject's grade");
  }
  if (result.data_cards.length) throw new Error("No card may be shown for an unrelated subject");
});

Deno.test("distinguishes query errors from successful empty results", () => {
  const failed = buildGradePresentation([{ tool: "list_grades", result: { error: "database timeout" } }], "Analyseer mijn cijfers");
  const empty = buildGradePresentation([{ tool: "list_grades", result: { data: [] } }], "Analyseer mijn cijfers");
  if (failed.status !== "error") throw new Error("A query error must not be reported as empty data");
  if (empty.status !== "empty") throw new Error("Successful empty data must be reported separately");
});

Deno.test("recognizes concrete study-set creation but not tutorials", () => {
  if (!isStudySetCreationPrompt("Maak een studieset over elektromagnetisme")) throw new Error("Creation request not detected");
  if (isStudySetCreationPrompt("Hoe maak ik een studieset?")) throw new Error("Tutorial should not trigger a write action");
});

Deno.test("detects capability-only messages", () => {
  if (!isCapabilityOnlyAnswer("Ik kan je cijfers analyseren. Stuur ze maar door.")) {
    throw new Error("Capability-only answer should be flagged");
  }
});


Deno.test("keeps a requested class scope and never substitutes another school year", () => {
  const filters = inferGradeQueryFilters("Wat is mijn hoogste cijfer ooit voor natuurkunde in 2VTa?");
  if (filters.subject !== "Natuurkunde" || filters.school_year !== "2VTA") {
    throw new Error("Expected explicit Natuurkunde + 2VTa filters");
  }
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [
        {
          label: "Klas 2VTa · 2022–2023",
          begin_date: "2022-08-01",
          end_date: "2023-07-31",
          grades: [{ course: "Natuurkunde", grade: "9,2", date: "2023-04-05", title: "Po weather forecast" }],
          course_averages: [],
        },
        {
          label: "Klas 5Ve · 2025–2026",
          begin_date: "2025-08-01",
          end_date: "2026-07-31",
          grades: [{ course: "Natuurkunde", grade: "10,0", date: "2026-03-24", title: "Other class test" }],
          course_averages: [],
        },
      ],
    },
  }], "Wat is mijn hoogste cijfer ooit voor natuurkunde in 2VTa?", new Date("2026-04-01T10:00:00Z"));
  if (!result.direct_answer?.includes("9,2") || !result.direct_answer.includes("Klas 2VTa")) {
    throw new Error("The scoped answer must use the 2VTa record only");
  }
  if (result.direct_answer.includes("10")) throw new Error("A grade from another class leaked into the result");
  if (result.data_cards.length !== 1 || result.data_cards[0].value !== "9,2") {
    throw new Error("The grade card must match the explicitly requested class");
  }
});

Deno.test("uses full assessment names in individual grade chart labels", () => {
  const result = buildGradePresentation([{
    tool: "list_grades",
    result: {
      data: [{
        label: "Klas 2VTa · 2022–2023",
        begin_date: "2022-08-01",
        end_date: "2023-07-31",
        grades: [
          { course: "Natuurkunde", grade: "9,2", date: "2023-04-05T18:30:23Z", title: "Po weather forecast", column_id: 322781 },
          { course: "Natuurkunde", grade: "8,5", date: "2023-04-06T15:01:18Z", title: "Testweek2", column_id: 322782 },
        ],
        course_averages: [],
      }],
    },
  }], "Maak een grafiek van mijn cijferverloop voor natuurkunde in 2VTa", new Date("2026-04-01T10:00:00Z"));
  const chart = result.charts[0];
  if (!chart || chart.x_key !== "test_label" || chart.x_label !== "Toets") {
    throw new Error("The chart must use readable assessment labels");
  }
  const labels = chart.data.map((point) => String(point.test_label));
  if (!labels.some((label) => label.includes("Po weather forecast") && label.includes("5 april 2023"))) {
    throw new Error("The full original assessment title and date must be visible");
  }
  if (labels.some((label) => /32278[12]/.test(label))) {
    throw new Error("Database column ids must never be shown in charts");
  }
});
