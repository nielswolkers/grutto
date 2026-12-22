import {
  durationFromOfficialTimevak,
  findOfficialCategoryPages,
  findOfficialSubjectPage,
} from "./official-duration.ts";

Deno.test("official duration parser reads the requested CSE timevak", () => {
  const html = `
    <h2>CSE 1e tijdvak</h2>
    <p>Donderdag 15 mei 2025 13:30 - 16:30 Nederlands havo</p>
    <h2>CSE 2e tijdvak</h2>
    <p>Woensdag 18 juni 2025 09:00 - 11:30 Nederlands havo</p>
  `;
  if (durationFromOfficialTimevak(html, 1) !== 180) throw new Error("Timevak 1 must be 180 minutes");
  if (durationFromOfficialTimevak(html, 2) !== 150) throw new Error("Timevak 2 must be 150 minutes");
});

Deno.test("official duration parser supports dot-separated times and ignores times outside a timevak", () => {
  const html = `
    <p>Openingstijden 08:00 - 17:00</p>
    <h3>CSE 1e tijdvak</h3>
    <p>09.00 - 11.30 uur</p>
  `;
  if (durationFromOfficialTimevak(html, 1) !== 150) throw new Error("Expected 150-minute exam duration");
  if (durationFromOfficialTimevak(html, 2) !== null) throw new Error("Missing timevak must stay unknown");
});

Deno.test("subject lookup matches exact labels and allows soft hyphens", () => {
  const html = '<a href="/2025/havo/vakken/maatschappijvakken/maatschappijwetenschappen-havo">Maatschappij&shy;wetenschappen havo</a>';
  const result = findOfficialSubjectPage(html, "https://www.examenblad.nl/2025/havo/vakken/maatschappijvakken", "HAVO", "Maatschappijwetenschappen");
  if (result !== "https://www.examenblad.nl/2025/havo/vakken/maatschappijvakken/maatschappijwetenschappen-havo") {
    throw new Error("Exact subject page was not found");
  }
});

Deno.test("category discovery only returns pages in the requested official year and level", () => {
  const html = `
    <a href="/2025/havo/vakken/talen">Talen</a>
    <a href="/2025/havo/vakken/exacte-vakken">Exacte vakken</a>
    <a href="/2024/havo/vakken/talen">Previous year</a>
    <a href="https://example.test/2025/havo/vakken/talen">External</a>
  `;
  const urls = findOfficialCategoryPages(html, "https://www.examenblad.nl/2025/havo/vakken", 2025, "HAVO");
  if (JSON.stringify(urls) !== JSON.stringify([
    "https://www.examenblad.nl/2025/havo/vakken/talen",
    "https://www.examenblad.nl/2025/havo/vakken/exacte-vakken",
  ])) {
    throw new Error("Unexpected category pages: " + JSON.stringify(urls));
  }
});
