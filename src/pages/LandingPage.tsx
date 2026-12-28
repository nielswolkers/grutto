import {
  ArrowRight, BookOpenCheck, CalendarDays, CheckCircle2, ChevronDown,
  ChevronLeft, ChevronRight, Clock3, GraduationCap, Layers3, ListTodo,
  ShieldCheck, Sparkles, TrendingUp, Download,
} from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";

const navItems = [
  { label: "Overzicht", icon: BookOpenCheck },
  { label: "Agenda", icon: CalendarDays },
  { label: "Taken", icon: ListTodo },
  { label: "Cijfers", icon: TrendingUp },
  { label: "Studiesets", icon: Layers3 },
];

function AppSidebar({ active }: { active: string }) {
  return (
    <aside className="hidden w-[112px] shrink-0 border-r border-[#edf0ed] bg-white px-2.5 py-3 sm:block">
      <div className="mb-5 flex items-center gap-1.5 px-1">
        <img src={gruttoLogo} alt="" className="h-5 w-auto object-contain" />
        <span className="text-[11px] font-bold tracking-tight text-[#23372b]">Grutto</span>
      </div>
      <div className="space-y-1">
        {navItems.map(({ label, icon: Icon }) => (
          <div
            key={label}
            className={
              "flex items-center gap-1.5 rounded-lg px-2 py-2 text-[9px] font-medium " +
              (active === label
                ? "bg-[#edf6ef] text-[#277144]"
                : "text-[#7b887e]")
            }
          >
            <Icon className="h-3 w-3 shrink-0" />
            <span className="truncate">{label}</span>
          </div>
        ))}
      </div>
    </aside>
  );
}

function WindowChrome({ title }: { title: string }) {
  return (
    <div className="flex h-8 items-center gap-2 border-b border-[#e9ede9] bg-white px-3">
      <span className="h-2 w-2 rounded-full bg-[#f1aaa2]" />
      <span className="h-2 w-2 rounded-full bg-[#f1cf83]" />
      <span className="h-2 w-2 rounded-full bg-[#9bcda7]" />
      <div className="mx-auto max-w-[58%] truncate rounded-md bg-[#f5f7f5] px-5 py-1 text-[8px] text-[#9aa39b]">
        gruttostudy.pages.dev / {title.toLowerCase()}
      </div>
      <span className="w-7" />
    </div>
  );
}

function CijfersPreview() {
  const bars = [
    { label: "NL", value: 7.8, height: "72%" },
    { label: "EN", value: 8.4, height: "82%" },
    { label: "WI", value: 7.2, height: "64%" },
    { label: "NA", value: 8.1, height: "77%" },
    { label: "SK", value: 7.6, height: "69%" },
    { label: "BI", value: 8.7, height: "87%" },
  ];
  const grades = [
    { subject: "Biologie", test: "Hoofdstuk 5 · Toets", grade: "8,7", active: true },
    { subject: "Engels", test: "Writing assignment", grade: "8,4" },
    { subject: "Natuurkunde", test: "Practicum", grade: "8,1" },
  ];

  return (
    <div className="overflow-hidden rounded-[18px] border border-[#e5eae5] bg-white shadow-[0_24px_70px_rgba(27,57,37,0.12)]">
      <WindowChrome title="cijfers" />
      <div className="flex min-h-[250px] bg-[#fafbfa]">
        <AppSidebar active="Cijfers" />
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <p className="text-[8px] font-semibold uppercase tracking-[0.14em] text-[#8b978d]">Mijn school</p>
              <h3 className="mt-0.5 text-sm font-semibold tracking-tight text-[#24352a] sm:text-base">Cijfers</h3>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-[#e7ebe7] bg-white px-2 py-1 text-[8px] text-[#69776c]">
              6 VWO <ChevronDown className="h-2.5 w-2.5" />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-[1.25fr_.85fr]">
            <section className="rounded-xl border border-[#e8ece8] bg-white p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[10px] font-semibold text-[#35463a]">Gemiddeldes</p>
                <span className="text-[8px] text-[#a0aaa2]">Per vak</span>
              </div>
              <div className="flex h-[106px] items-end justify-around gap-2 border-b border-[#edf0ed] px-1">
                {bars.map((bar) => (
                  <div key={bar.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="text-[7px] font-medium tabular-nums text-[#839087]">{bar.value.toFixed(1).replace(".", ",")}</span>
                    <div className="flex h-[74px] w-full items-end rounded-t-[4px] bg-[#f0f5f0]">
                      <div className="w-full rounded-t-[4px] bg-[#50a56c]" style={{ height: bar.height }} />
                    </div>
                    <span className="text-[7px] font-medium text-[#89958c]">{bar.label}</span>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between text-[8px] text-[#89958c]">
                <span>Schooljaar 2026–2027</span>
                <span className="font-medium text-[#398552]">Alle vakken</span>
              </div>
            </section>

            <section className="rounded-xl border border-[#e8ece8] bg-white p-3">
              <p className="mb-2 text-[10px] font-semibold text-[#35463a]">Laatste cijfers</p>
              <div className="space-y-2.5">
                {grades.map((grade) => (
                  <div key={grade.subject} className="flex items-center justify-between gap-1 border-b border-[#f0f2f0] pb-2 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-[9px] font-semibold text-[#3d4d41]">{grade.subject}</p>
                      <p className="truncate text-[7px] text-[#9aa49c]">{grade.test}</p>
                    </div>
                    <span className={"text-[12px] font-bold tabular-nums " + (grade.active ? "text-white bg-[#438f5c] rounded-md px-1.5 py-1" : "text-[#334638]")}>{grade.grade}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="mt-2 flex items-center justify-between rounded-xl border border-[#e8ece8] bg-white px-3 py-2">
            <div>
              <p className="text-[9px] font-semibold text-[#35463a]">Aanwezigheid</p>
              <p className="mt-0.5 text-[7px] text-[#929d94]">Dit schooljaar</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full p-[4px]" style={{ background: "conic-gradient(#4b9b66 0 94%, #edf1ed 94% 100%)" }}>
                <div className="flex h-full w-full items-center justify-center rounded-full bg-white text-[7px] font-bold text-[#3d8555]">94%</div>
              </div>
              <span className="text-[8px] text-[#77847a]">Aanwezig</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function TakenPreview() {
  const tasks = [
    { title: "Nederlands lezen", detail: "Hoofdstuk 4 en 5", time: "15:30", priority: "Hoog", checked: false },
    { title: "Natuurkunde", detail: "Opgaven § 3.2", time: "16:15", priority: "Normaal", checked: false },
    { title: "Biologie samenvatten", detail: "Cellen en weefsels", time: "17:00", priority: "Laag", checked: true },
  ];
  return (
    <div className="overflow-hidden rounded-[18px] border border-[#e5eae5] bg-white shadow-[0_18px_50px_rgba(27,57,37,0.12)]">
      <WindowChrome title="taken" />
      <div className="flex min-h-[190px] bg-[#fafbfa]">
        <AppSidebar active="Taken" />
        <div className="min-w-0 flex-1 p-3 sm:p-4">
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <p className="text-[8px] font-semibold uppercase tracking-[0.14em] text-[#8b978d]">Mijn planning</p>
              <h3 className="mt-0.5 text-sm font-semibold text-[#24352a] sm:text-base">Taken</h3>
              <p className="mt-0.5 text-[8px] capitalize text-[#98a299]">Vandaag · jouw planning</p>
            </div>
            <div className="flex items-center gap-1 rounded-full border border-[#e7ebe7] bg-white p-1 text-[#768278]">
              <span className="px-1 text-[7px]">Vandaag</span>
              <ChevronLeft className="h-3 w-3" />
              <ChevronRight className="h-3 w-3" />
            </div>
          </div>
          <div className="space-y-1.5">
            {tasks.map((task) => (
              <div key={task.title} className={"flex items-center gap-2 rounded-xl border bg-white px-2.5 py-2 " + (task.checked ? "border-[#edf0ed] opacity-60" : "border-[#e8ece8]")}>
                <span className={"flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border " + (task.checked ? "border-[#4b9b66] bg-[#4b9b66] text-white" : "border-[#cbd4cc]")}>
                  {task.checked && <CheckCircle2 className="h-3 w-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={"truncate text-[9px] font-semibold " + (task.checked ? "text-[#96a099] line-through" : "text-[#3b4c3f]")}>{task.title}</p>
                  <p className="truncate text-[7px] text-[#9aa49c]">{task.detail}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="flex items-center gap-0.5 text-[7px] text-[#89958c]"><Clock3 className="h-2.5 w-2.5" />{task.time}</span>
                  {task.priority !== "Normaal" && <span className={"rounded-full px-1.5 py-0.5 text-[7px] font-semibold " + (task.priority === "Hoog" ? "bg-[#fff0e9] text-[#b66542]" : "bg-[#f0f3f0] text-[#758078]")}>{task.priority}</span>}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between px-1 text-[7px] text-[#98a299]">
            <span>3 taken gepland</span>
            <span className="font-semibold text-[#438f5c]">Voortgang bekijken</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const features = [
  {
    icon: CalendarDays,
    title: "Weet wat je te doen staat",
    description: "Zet taken, deadlines en afspraken op een rij en houd grip op je planning.",
  },
  {
    icon: GraduationCap,
    title: "Zie hoe je ervoor staat",
    description: "Volg je cijfers per vak en krijg inzicht in je resultaten en aanwezigheid.",
  },
  {
    icon: Layers3,
    title: "Leer op een manier die werkt",
    description: "Oefen met studiesets, flashcards en bestaande examenopgaven.",
  },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#fbfcfa] text-[#1d2b21]">
      <header className="relative z-20 border-b border-[#e9eee9] bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8 lg:px-12">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Grutto startpagina">
            <img src={gruttoLogo} alt="Grutto" className="h-9 w-auto object-contain" />
          </Link>
          <nav className="hidden items-center gap-8 text-[13px] font-medium text-[#68756b] md:flex">
            <a href="#mogelijkheden" className="transition-colors hover:text-[#286b40]">Mogelijkheden</a>
            <a href="#inbeeld" className="transition-colors hover:text-[#286b40]">Bekijk de app</a>
            <Link to="/privacy" className="transition-colors hover:text-[#286b40]">Privacy</Link>
          </nav>
          <Link to="/auth" className="inline-flex items-center gap-2 rounded-full bg-[#286d43] px-5 py-2.5 text-[13px] font-semibold text-white shadow-sm transition hover:bg-[#205a37]">
            Inloggen <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      <section className="relative isolate">
        <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(ellipse_at_76%_18%,rgba(217,239,221,0.72),transparent_48%),linear-gradient(180deg,#f5faf5_0%,#fbfcfa_100%)]" />
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-16 sm:px-8 sm:pt-20 lg:grid-cols-[.82fr_1.18fr] lg:gap-10 lg:px-12 lg:pb-28 lg:pt-24">
          <div className="relative z-10 max-w-xl">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#dce9dd] bg-white/85 px-3.5 py-2 text-[11px] font-semibold text-[#477153] shadow-[0_2px_12px_rgba(36,74,45,0.04)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4b9b66]" />
              Alles voor school, op één plek
            </div>
            <h1 className="text-[42px] font-semibold leading-[1.07] tracking-[-0.055em] text-[#1e3526] sm:text-6xl lg:text-[66px]">
              Meer overzicht.
              <span className="mt-1 block text-[#4c9863]">Meer ruimte om te leren.</span>
            </h1>
            <p className="mt-6 max-w-lg text-[16px] leading-7 text-[#657368] sm:text-[17px]">
              Van je planning en taken tot je cijfers en studiesets. Grutto brengt je schoolwerk samen in één rustige, overzichtelijke omgeving.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/auth" className="inline-flex items-center gap-2 rounded-full bg-[#286d43] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(40,109,67,0.18)] transition hover:-translate-y-0.5 hover:bg-[#205a37]">
                Begin met Grutto <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#inbeeld" className="inline-flex items-center gap-2 rounded-full border border-[#dce6dd] bg-white/85 px-6 py-3.5 text-sm font-semibold text-[#405c47] transition hover:bg-[#f1f7f1]">
                Bekijk de app
              </a>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-[#819087]">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-[#579168]" /> Jouw schoolwerk op één plek</span>
              <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-[#579168]" /> AI-hulp is optioneel</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[700px] pb-14 lg:pb-4">
            <div className="absolute -inset-8 -z-10 rounded-[40px] bg-[radial-gradient(ellipse_at_50%_45%,rgba(188,224,195,0.48),transparent_68%)] blur-2xl" />
            <div className="relative z-0 w-[94%]">
              <CijfersPreview />
            </div>
            <div className="absolute -bottom-1 right-0 z-10 w-[65%] sm:-bottom-5 sm:right-[-1%] sm:w-[57%]">
              <TakenPreview />
            </div>
            <div className="absolute -left-2 bottom-6 z-20 hidden items-center gap-2 rounded-full border border-[#e8eee8] bg-white px-3 py-2 text-[10px] font-medium text-[#647367] shadow-[0_8px_30px_rgba(30,60,37,0.08)] sm:flex">
              <span className="h-2 w-2 rounded-full bg-[#54a66f]" /> Cijfers en taken in één app
            </div>
          </div>
          <p className="text-center text-[9px] text-[#a0aaa2] lg:col-start-2">Voorbeeldweergaven van Grutto · de getoonde gegevens zijn illustratief</p>
        </div>
      </section>

      <section id="mogelijkheden" className="border-y border-[#edf1ed] bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#4a9660]">Eén plek voor je schoolwerk</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#203627] sm:text-4xl">Rust in je hoofd. Grip op je schoolwerk.</h2>
            <p className="mt-4 text-sm leading-6 text-[#748177] sm:text-base">Alles wat je nodig hebt om te plannen, je voortgang te volgen en doelgericht te leren.</p>
          </div>
          <div className="mt-12 grid gap-3 md:grid-cols-3">
            {features.map(({ icon: Icon, title, description }, index) => (
              <article key={title} className="group rounded-[22px] border border-[#e9eee9] bg-[#fcfdfc] p-6 transition duration-200 hover:-translate-y-1 hover:border-[#d3e4d6] hover:shadow-[0_16px_40px_rgba(30,60,37,0.06)]">
                <div className="flex h-10 w-10 items-center justify-center rounded-[13px] bg-[#edf6ef] text-[#438b58] transition group-hover:bg-[#e2f0e5]">
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#a0aaa2]">0{index + 1}</p>
                <h3 className="mt-1 text-[16px] font-semibold tracking-tight text-[#2a3d2f]">{title}</h3>
                <p className="mt-2 text-[13px] leading-6 text-[#77847a]">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="inbeeld" className="bg-[#f6f9f6] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
          <div className="mb-10 flex flex-col gap-3 sm:mb-14 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-xl">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#4a9660]">Zo ziet overzicht eruit</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#203627] sm:text-4xl">Niet meer zoeken. Gewoon zien.</h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-[#758278]">Bekijk in één oogopslag je resultaten en wat er vandaag op je planning staat.</p>
          </div>

          <div className="grid items-center gap-8 lg:grid-cols-[1.08fr_.92fr] lg:gap-16">
            <div className="order-2 space-y-4 lg:order-1">
              <div className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#e7f2e9] text-[#438b58]"><TrendingUp className="h-5 w-5" /></div>
              <h3 className="text-2xl font-semibold tracking-[-0.035em] text-[#263b2b]">Je cijfers, helder in beeld.</h3>
              <p className="max-w-md text-sm leading-7 text-[#728075]">Bekijk gemiddelden per vak, recente resultaten en je aanwezigheid. Zo zie je hoe je ervoor staat en waar je aandacht naartoe kan.</p>
              <Link to="/auth" className="inline-flex items-center gap-2 pt-1 text-sm font-semibold text-[#34784a] transition hover:gap-3">Ontdek Grutto <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="order-1 lg:order-2">
              <CijfersPreview />
              <p className="mt-2 text-center text-[9px] text-[#a1aaa3]">Cijfers · voorbeeldgegevens</p>
            </div>
          </div>

          <div className="mt-16 grid items-center gap-8 lg:mt-24 lg:grid-cols-[.9fr_1.1fr] lg:gap-16">
            <div className="space-y-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[#e7f2e9] text-[#438b58]"><ListTodo className="h-5 w-5" /></div>
              <h3 className="text-2xl font-semibold tracking-[-0.035em] text-[#263b2b]">Je taken, zonder chaos.</h3>
              <p className="max-w-md text-sm leading-7 text-[#728075]">Zet opdrachten en deadlines overzichtelijk bij elkaar. Geef prioriteit aan wat belangrijk is en vink af wat je hebt afgerond.</p>
              <Link to="/auth" className="inline-flex items-center gap-2 pt-1 text-sm font-semibold text-[#34784a] transition hover:gap-3">Plan je schoolwerk <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div>
              <TakenPreview />
              <p className="mt-2 text-center text-[9px] text-[#a1aaa3]">Taken · voorbeeldgegevens</p>
            </div>
          </div>
        </div>
      </section>

      <section id="download" className="border-y border-[#e5eee6] bg-[#f7faf7] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#4a9660]">Grutto op je computer</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#203627] sm:text-4xl">Download Grutto Desktop.</h2>
            <p className="mt-4 text-sm leading-6 text-[#748177] sm:text-base">Gebruik Grutto als desktop-app op macOS of Windows. Download de nieuwste versie hieronder.</p>
          </div>
          <div className="mx-auto mt-10 grid max-w-3xl gap-3 sm:grid-cols-2">
            <a href="/downloads/Grutto-macOS.dmg" className="group flex items-center gap-4 rounded-[22px] border border-[#dce9de] bg-white p-5 shadow-[0_8px_28px_rgba(30,60,37,0.04)] transition hover:-translate-y-0.5 hover:border-[#bcd9c2] hover:shadow-[0_14px_36px_rgba(30,60,37,0.08)]">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[15px] bg-[#edf6ef] text-[#438b58]" aria-label="Apple-logo"><svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M16.37 1.43c0 1.14-.42 2.2-1.25 3.17-.99 1.14-2.19 1.8-3.48 1.69a3.7 3.7 0 0 1-.03-.46c0-1.1.48-2.27 1.32-3.22.42-.49.96-.9 1.62-1.23.66-.32 1.28-.5 1.86-.53.02.2.03.39.03.58ZM20.8 17.64c-.36.83-.79 1.6-1.3 2.31-.68.96-1.24 1.63-1.67 2.01-.67.62-1.39.94-2.16.96-.55 0-1.21-.16-1.98-.48-.77-.32-1.48-.48-2.13-.48-.68 0-1.41.16-2.19.48-.78.32-1.41.49-1.89.5-.74.03-1.48-.3-2.22-.99-.47-.42-1.05-1.12-1.74-2.1-.74-1.04-1.35-2.25-1.83-3.62-.51-1.48-.77-2.91-.77-4.3 0-1.59.34-2.96 1.03-4.11.54-.92 1.26-1.65 2.17-2.18.91-.53 1.9-.8 2.96-.82.58 0 1.34.18 2.29.54.95.36 1.56.54 1.83.54.2 0 .88-.21 2.04-.64 1.09-.4 2.01-.57 2.76-.51 2.04.16 3.57.97 4.59 2.44-1.82 1.1-2.72 2.64-2.7 4.62.02 1.54.58 2.82 1.69 3.83.5.47 1.06.83 1.68 1.08-.13.38-.28.75-.46 1.12Z"/></svg></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#2a3d2f]">Download voor macOS</span>
                <span className="mt-1 block text-[11px] text-[#849087]">DMG · Apple Silicon (M1, M2, M3, M4)</span>
              </span>
              <Download className="h-4 w-4 shrink-0 text-[#4a9660] transition group-hover:translate-y-0.5" />
            </a>
            <a href="/downloads/Grutto-Windows.exe" className="group flex items-center gap-4 rounded-[22px] border border-[#dce9de] bg-white p-5 shadow-[0_8px_28px_rgba(30,60,37,0.04)] transition hover:-translate-y-0.5 hover:border-[#bcd9c2] hover:shadow-[0_14px_36px_rgba(30,60,37,0.08)]">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[15px] bg-[#edf6ef] text-[#438b58]" aria-label="Windows-logo"><svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden="true"><path d="M2 4.2 10.7 3v8.4H2V4.2Zm10.1-1.4L22 1.3v10.1h-9.9V2.8ZM2 12.8h8.7v8.4L2 20V12.8Zm10.1 0H22v10.1l-9.9-1.4v-8.7Z"/></svg></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#2a3d2f]">Download voor Windows</span>
                <span className="mt-1 block text-[11px] text-[#849087]">EXE · Windows 10 en 11 (64-bit)</span>
              </span>
              <Download className="h-4 w-4 shrink-0 text-[#4a9660] transition group-hover:translate-y-0.5" />
            </a>
          </div>
          <p className="mt-5 text-center text-[10px] text-[#98a299]">De desktop-app gebruikt dezelfde Grutto-account als de webversie.</p>
        </div>
      </section>

      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-7 rounded-[28px] border border-[#e4ece5] bg-[radial-gradient(ellipse_at_90%_15%,rgba(209,234,214,0.75),transparent_44%),#f7faf7] px-6 py-10 sm:px-10 sm:py-12 lg:flex-row lg:items-center lg:px-14">
          <div className="max-w-2xl">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#4a9660]">Begin waar je bent</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-[#203627] sm:text-4xl">Maak ruimte om te leren.</h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#718076]">Gebruik de onderdelen die bij jouw manier van werken passen en houd je schoolwerk op één plek bij.</p>
          </div>
          <Link to="/auth" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#286d43] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#205a37]">
            Start met Grutto <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-[#e9eee9] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-7 text-[12px] text-[#849087] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <div className="flex items-center gap-2.5">
            <img src={gruttoLogo} alt="" className="h-7 w-auto object-contain" />
            <span>Jouw schoolwerk op één plek</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="font-medium text-[#536b58] transition hover:text-[#286d43]">Privacybeleid</Link>
            <Link to="/auth" className="font-medium text-[#536b58] transition hover:text-[#286d43]">Inloggen</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
