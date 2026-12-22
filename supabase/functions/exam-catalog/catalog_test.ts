import { selectCompletePapers } from "./catalog.ts";

Deno.test("catalogus behoudt alle complete examens in bronvolgorde", () => {
  const papers = [
    { id: "first", question_url: "https://example.test/first.pdf", marking_url: "https://example.test/first-correction.pdf" },
    { id: "second", question_url: "https://example.test/second.pdf", marking_url: "https://example.test/second-correction.pdf" },
    { id: "incomplete", question_url: "https://example.test/third.pdf", marking_url: null },
  ];
  const actual = selectCompletePapers(papers).map((paper) => paper.id);
  if (JSON.stringify(actual) !== JSON.stringify(["first", "second"])) {
    throw new Error(`De volledige catalogus is niet behouden: ${JSON.stringify(actual)}`);
  }
});