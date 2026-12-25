import { ArrowRight, BookOpenCheck, CalendarDays, GraduationCap, Layers3, MessageCircle, Sparkles, Users } from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";

const features = [
  {
    icon: CalendarDays,
    title: "Plan je schoolwerk",
    description: "Breng lessen, afspraken, deadlines en taken samen in één overzichtelijke agenda.",
  },
  {
    icon: GraduationCap,
    title: "Houd grip op cijfers",
    description: "Bekijk je resultaten per vak en schooljaar en houd zicht op je voortgang.",
  },
  {
    icon: Layers3,
    title: "Leer op jouw manier",
    description: "Maak studiesets en flashcards en oefen gericht met examentraining.",
  },
  {
    icon: Users,
    title: "Leer samen",
    description: "Werk in studiegroepjes, deel leermateriaal en bespreek vragen met elkaar.",
  },
  {
    icon: MessageCircle,
    title: "Blijf verbonden",
    description: "Volg updates van je studiegroepen en houd belangrijke meldingen bij elkaar.",
  },
  {
    icon: Sparkles,
    title: "Krijg hulp van Grutto AI",
    description: "Gebruik de optionele AI-assistent voor uitleg, onderzoek en hulp bij plannen en leren.",
  },
];

export default function LandingPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#f7faf7] text-[#18261d]">
      <header className="relative z-10 border-b border-[#e5ece6] bg-white/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4 lg:px-10">
          <Link to="/" className="flex items-center gap-3" aria-label="Grutto startpagina">
            <img src={gruttoLogo} alt="Grutto" className="h-9 w-auto object-contain" />
            <span className="text-sm font-semibold tracking-tight text-[#23372b]">Grutto</span>
          </Link>
          <nav className="hidden items-center gap-8 text-sm text-[#526258] md:flex">
            <a href="#mogelijkheden" className="transition hover:text-[#173d25]">Mogelijkheden</a>
            <a href="#hoe-het-werkt" className="transition hover:text-[#173d25]">Hoe het werkt</a>
            <Link to="/privacy" className="transition hover:text-[#173d25]">Privacy</Link>
          </nav>
          <Link to="/auth" className="inline-flex items-center gap-2 rounded-full bg-[#1f6b3b] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#185831]">
            Inloggen <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <section className="relative">
        <div className="pointer-events-none absolute -right-36 -top-32 h-[34rem] w-[34rem] rounded-full bg-[#d9f0df] blur-3xl opacity-70" />
        <div className="pointer-events-none absolute -left-40 bottom-0 h-80 w-80 rounded-full bg-[#e6f4ef] blur-3xl" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-6 py-20 lg:grid-cols-[1.05fr_.95fr] lg:px-10 lg:py-28">
          <div className="max-w-2xl">
            <div className="mb-6 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#cfe3d3] bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-[#28633c] shadow-sm">
                <span className="h-2 w-2 rounded-full bg-[#45a76a]" />
                Jouw schoolwerk, overzichtelijk bij elkaar
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-[#e7e7e7] bg-white px-3 py-1.5 shadow-sm" aria-label="Beveiligd door Cloudflare">
                <svg viewBox="0 0 24 24" className="h-[17px] w-[17px] shrink-0" role="img" aria-label="Cloudflare">
                  <path fill="#F38020" d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.161.0-.238.0112-.056 0-.105.0415-.127.0976l-.3378 1.1744c-.1475.5068-.091.9707.1543 1.3164.225.3164.605.4989 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.028.043.035.107.0214.1562-.028.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.158.8867-2.5527 1.914l-.1406.3585c-.028.071.0215.1416.0986.1416h6.5977c.077 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"/>
                </svg>
                <span className="text-xs font-medium text-[#555555]">Beveiligd door Cloudflare</span>
              </div>
            </div>
            <h1 className="text-5xl font-semibold leading-[1.06] tracking-[-0.045em] text-[#173322] sm:text-6xl lg:text-7xl">
              Meer overzicht.
              <span className="mt-2 block text-[#33814d]">Slimmer leren.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-[#5b6c60]">
              Grutto brengt je schoolplanning, cijfers en leermateriaal samen. Plan je werk, volg je voortgang en leer zelfstandig of met anderen.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link to="/auth" className="inline-flex items-center gap-2 rounded-full bg-[#1f6b3b] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#1f6b3b]/15 transition hover:-translate-y-0.5 hover:bg-[#185831]">
                Aan de slag <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#mogelijkheden" className="rounded-full border border-[#d6e2d8] bg-white px-6 py-3.5 text-sm font-semibold text-[#34513d] transition hover:bg-[#f1f7f2]">
                Ontdek Grutto
              </a>
            </div>
            <p className="mt-5 text-xs text-[#829087]">Je kunt de publieke informatiepagina’s bekijken zonder account.</p>
          </div>

          <div className="relative mx-auto w-full max-w-[550px]" aria-label="Voorbeeld van het Grutto-dashboard">
            <div className="absolute -inset-5 rounded-[2.5rem] bg-gradient-to-br from-[#d9f1df] via-[#e7f2ed] to-[#e0ecf8] opacity-90 blur-2xl" />
            <div className="relative rounded-[2rem] border border-white bg-white p-5 shadow-[0_30px_90px_rgba(27,65,41,0.12)] sm:p-7">
              <div className="flex items-center justify-between border-b border-[#edf1ed] pb-5">
                <div>
                  <p className="text-xs font-medium text-[#87958b]">GRUTTO OVERZICHT</p>
                  <p className="mt-1 text-xl font-semibold tracking-tight text-[#20372a]">Alles op een rij</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#e8f5eb] text-[#2e8047]">
                  <BookOpenCheck className="h-5 w-5" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 py-5">
                <div className="rounded-2xl bg-[#f2f8f3] p-4">
                  <CalendarDays className="h-5 w-5 text-[#3d8b54]" />
                  <p className="mt-4 text-sm font-semibold text-[#294533]">Agenda & taken</p>
                  <p className="mt-1 text-xs leading-5 text-[#77877b]">Weet wat eraan komt</p>
                </div>
                <div className="rounded-2xl bg-[#f3f6fb] p-4">
                  <GraduationCap className="h-5 w-5 text-[#5277a9]" />
                  <p className="mt-4 text-sm font-semibold text-[#294055]">Cijfers</p>
                  <p className="mt-1 text-xs leading-5 text-[#778391]">Volg je voortgang</p>
                </div>
                <div className="rounded-2xl bg-[#fbf7ed] p-4">
                  <Layers3 className="h-5 w-5 text-[#b88738]" />
                  <p className="mt-4 text-sm font-semibold text-[#51432a]">Studiesets</p>
                  <p className="mt-1 text-xs leading-5 text-[#8e826b]">Oefen actief</p>
                </div>
                <div className="rounded-2xl bg-[#f6f1fa] p-4">
                  <Users className="h-5 w-5 text-[#8b66a8]" />
                  <p className="mt-4 text-sm font-semibold text-[#453553]">Studiegroepen</p>
                  <p className="mt-1 text-xs leading-5 text-[#897e92]">Leer samen</p>
                </div>
              </div>
              <div className="rounded-2xl border border-[#e7eee8] bg-white px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#e7f4e9] text-[#35804b]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#2d4433]">Grutto AI</p>
                    <p className="mt-0.5 text-xs text-[#829087]">Extra hulp wanneer jij die nodig hebt</p>
                  </div>
                  <span className="rounded-full bg-[#edf6ef] px-2.5 py-1 text-[10px] font-semibold text-[#428153]">Optioneel</span>
                </div>
              </div>
              <p className="mt-3 text-center text-[10px] text-[#a0aaa2]">Schematische weergave van functies in Grutto</p>
            </div>
          </div>
        </div>
      </section>

      <section id="mogelijkheden" className="relative bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-6 lg:px-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#4a9660]">Eén plek voor je schoolwerk</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight text-[#1d3525] sm:text-4xl">Alles wat je nodig hebt om verder te komen</h2>
            <p className="mt-4 text-base leading-7 text-[#718076]">Van dagelijkse planning tot samen voorbereiden op toetsen en examens.</p>
          </div>
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-3xl border border-[#e8eee8] bg-[#fbfdfb] p-6 transition hover:-translate-y-1 hover:border-[#cfe2d2] hover:shadow-lg hover:shadow-[#204b2d]/5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#eaf5ec] text-[#37804c]">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-lg font-semibold text-[#263b2b]">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#718076]">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="hoe-het-werkt" className="bg-[#eff6f0] py-16 sm:py-20">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 px-6 md:flex-row md:items-center lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#4a9660]">Begin waar je bent</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#1d3525]">Maak ruimte in je hoofd voor het leren.</h2>
            <p className="mt-3 text-sm leading-6 text-[#718076]">Gebruik de functies die bij jouw manier van werken passen en houd je schoolwerk op één plek bij.</p>
          </div>
          <Link to="/auth" className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#1f6b3b] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-[#185831]">
            Open Grutto <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-[#e5ece6] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-6 py-7 text-sm text-[#748178] sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <div className="flex items-center gap-3">
            <img src={gruttoLogo} alt="" className="h-7 w-auto object-contain" />
            <span>Grutto · Jouw schoolwerk op één plek</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/privacy" className="font-medium text-[#45634d] hover:text-[#1f6b3b]">Privacybeleid</Link>
            <Link to="/auth" className="font-medium text-[#45634d] hover:text-[#1f6b3b]">Inloggen</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
