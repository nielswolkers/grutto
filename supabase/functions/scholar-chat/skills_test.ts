import {
  buildGradePresentation,
  isCapabilityOnlyAnswer,
  isGradePrompt,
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
  if (!result.direct_answer?.includes("9,4")) throw new Error("Highest grade was not calculated");
  if (result.data_cards[0]?.value !== "9,4") throw new Error("Highest-grade card is missing");
  if (!result.data_cards[0]?.details.some((detail) => detail.label === "PTA" && detail.value === "Ja")) {
    throw new Error("PTA detail is missing");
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
