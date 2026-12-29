import {
  ArrowRight, BookOpen, CalendarDays, CheckCircle2, GraduationCap,
  Layers3, ListTodo, Sparkles, TrendingUp, UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";
import "./MarketingPages.css";

const photos = {
  hero: "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=1800&q=88",
  together: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1500&q=88",
  books: "https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?auto=format&fit=crop&w=1400&q=88",
};

const features = [
  {
    number: "01",
    icon: CalendarDays,
    title: "Plan je schooldag",
    text: "Agenda, taken en deadlines staan bij elkaar. Je ziet wat eraan komt en waar je vandaag aan kunt werken.",
  },
  {
    number: "02",
    icon: TrendingUp,
    title: "Houd overzicht",
    text: "Volg je cijfers, gemiddelden en aanwezigheid. Je voortgang wordt inzichtelijk, zonder te hoeven zoeken.",
  },
  {
    number: "03",
    icon: Layers3,
    title: "Leer op jouw manier",
    text: "Oefen met flashcards, studiesets en bestaande examenopgaven. Alles op één plek bij de hand.",
  },
  {
    number: "04",
    icon: UsersRound,
    title: "Doe het samen",
    text: "Deel materiaal, leer in studiegroepen en help elkaar verder wanneer dat handig is.",
  },
];

function BrandHeader() {
  return (
    <header className="brand-header">
      <div className="brand-header-inner">
        <Link to="/" className="brand-logo" aria-label="Grutto startpagina">
          <img src={gruttoLogo} alt="Grutto" />
        </Link>
        <nav className="brand-nav" aria-label="Hoofdnavigatie">
          <a href="#mogelijkheden">Mogelijkheden</a>
          <a href="#over-grutto">Over Grutto</a>
          <Link to="/privacy">Privacy</Link>
        </nav>
        <div className="brand-actions">
          <Link to="/auth" className="brand-login">Inloggen</Link>
          <Link to="/download" className="brand-download">Download nu <ArrowRight size={16} /></Link>
        </div>
      </div>
    </header>
  );
}

function BrandFooter() {
  return (
    <footer className="brand-footer">
      <div className="brand-footer-main">
        <div className="brand-footer-identity">
          <Link to="/" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
          <p>Meer overzicht.<br />Meer ruimte om te leren.</p>
        </div>
        <div className="brand-footer-links">
          <div><span>ONTDEK</span><Link to="/">Over Grutto</Link><a href="#mogelijkheden">Mogelijkheden</a><Link to="/download">Desktop-app</Link></div>
          <div><span>ACCOUNT</span><Link to="/auth">Inloggen</Link><Link to="/auth">Registreren</Link></div>
          <div><span>INFORMATIE</span><Link to="/privacy">Privacyverklaring</Link></div>
        </div>
      </div>
      <div className="brand-footer-bottom"><span>© {new Date().getFullYear()} Grutto Apps U.A.</span><span>Gemaakt om ruimte te maken.</span></div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <main className="brand-site">
      <BrandHeader />

      <section className="editorial-hero">
        <div className="editorial-hero-copy">
          <div className="editorial-kicker"><span /> GRUTTO STUDY APP</div>
          <h1>Meer grip op school.<br /><em>Meer ruimte voor jou.</em></h1>
          <p>Van je agenda en cijfers tot flashcards en examentraining. Grutto brengt je schoolwerk samen in één overzichtelijke omgeving.</p>
          <div className="editorial-hero-actions">
            <Link to="/download" className="editorial-button editorial-button-dark">Ontdek Grutto <ArrowRight size={17} /></Link>
            <Link to="/auth" className="editorial-inline-link">Open de webapp <ArrowRight size={15} /></Link>
          </div>
          <div className="editorial-hero-note"><CheckCircle2 size={16} /> Jouw schoolwerk, op één plek.</div>
        </div>
        <div className="editorial-hero-media">
          <img src={photos.hero} alt="Een rustige studieplek met boeken, aantekeningen en een laptop" fetchPriority="high" />
          <div className="editorial-photo-caption"><span>01 / 03</span><span>FOCUS OP WAT VOOR JOU BELANGRIJK IS</span></div>
          <div className="editorial-photo-stamp"><Sparkles size={17} /><span>PLAN<br />LEER<br />GROEI</span></div>
        </div>
        <div className="editorial-hero-index"><span>01</span><span>ALLES BEGINT MET OVERZICHT</span><i /></div>
      </section>

      <div className="editorial-ribbon" aria-label="Grutto mogelijkheden">
        <span>AGENDA</span><i /><span>TAKEN</span><i /><span>CIJFERS</span><i /><span>FLASHCARDS</span><i /><span>EXAMENTRAINING</span><i /><span>SAMEN LEREN</span>
      </div>

      <section className="editorial-intro" id="over-grutto">
        <div className="editorial-intro-label"><span>02</span><span>ÉÉN OMGEVING, VEEL MOGELIJKHEDEN</span></div>
        <div className="editorial-intro-content">
          <h2>Je schoolwerk hoort bij elkaar.<br /><em>Dus waarom zou jij steeds schakelen?</em></h2>
          <div>
            <p>Je planning, resultaten en leermateriaal beïnvloeden elkaar. Grutto brengt ze samen, zodat je minder tijd kwijt bent aan organiseren en meer tijd overhoudt om echt te leren.</p>
            <Link to="/download" className="editorial-inline-link">Ontdek de desktop-app <ArrowRight size={15} /></Link>
          </div>
        </div>
      </section>

      <section className="editorial-features" id="mogelijkheden">
        <div className="editorial-section-heading">
          <div><div className="editorial-kicker"><span /> WAT JE NODIG HEBT</div><h2>Van de eerste planning<br /><em>tot het laatste examen.</em></h2></div>
          <p>Gebruik de onderdelen die bij jouw manier van werken passen. Alles blijft overzichtelijk verbonden.</p>
        </div>
        <div className="editorial-feature-grid">
          {features.map(({ number, icon: Icon, title, text }) => (
            <article key={number} className="editorial-feature">
              <div className="editorial-feature-top"><span>{number}</span><Icon size={22} strokeWidth={1.7} /></div>
              <h3>{title}</h3>
              <p>{text}</p>
              <div className="editorial-feature-rule" />
            </article>
          ))}
        </div>
      </section>

      <section className="editorial-image-story">
        <div className="editorial-story-image">
          <img src={photos.together} alt="Studenten die samen aan schoolwerk en een opdracht werken" loading="lazy" />
          <span className="editorial-image-number">03 / SAMEN VERDER</span>
        </div>
        <div className="editorial-story-copy">
          <div className="editorial-kicker"><span /> SAMEN LEREN, SAMEN DELEN</div>
          <h2>Niet alles<br />hoef je <em>alleen</em><br />te doen.</h2>
          <p>Deel studiesets en lesmateriaal, werk samen in studiegroepen en houd elkaar op weg. Je kiest zelf wat je deelt en met wie.</p>
          <Link to="/auth" className="editorial-inline-link">Ontdek de mogelijkheden <ArrowRight size={15} /></Link>
          <div className="editorial-story-aside"><UsersRound size={19} /><span>JOUW WERKRUIMTE.<br />JOUW SAMENWERKING.</span></div>
        </div>
      </section>

      <section className="editorial-learning">
        <div className="editorial-learning-copy">
          <div className="editorial-kicker"><span /> MAKEN, OEFENEN, HERHALEN</div>
          <h2>Van losse aantekeningen<br /><em>naar een helder plan.</em></h2>
          <p>Maak studiesets, herhaal met flashcards en oefen met bestaande examenopgaven. Je houdt je materiaal bij elkaar en werkt stap voor stap naar je doelen.</p>
          <ul>
            <li><BookOpen size={17} /> Studiesets en flashcards</li>
            <li><ListTodo size={17} /> Taken en voortgang</li>
            <li><GraduationCap size={17} /> Examentraining</li>
          </ul>
          <Link to="/auth" className="editorial-button editorial-button-light">Start met Grutto <ArrowRight size={16} /></Link>
        </div>
        <div className="editorial-learning-image">
          <img src={photos.books} alt="Open boeken, notitieboeken en studiemateriaal op een bureau" loading="lazy" />
          <div className="editorial-learning-tag"><span>GRUTTO</span><b>Alles bij de hand.<br />Ruimte om vooruit te gaan.</b></div>
        </div>
      </section>

      <section className="editorial-final">
        <div className="editorial-final-number">04 / BEGIN VANDAAG</div>
        <div className="editorial-final-copy"><h2>Maak ruimte voor<br /><em>wat echt telt.</em></h2><p>Open Grutto in je browser of download de desktop-app. Je gebruikt gewoon hetzelfde account.</p></div>
        <Link to="/download" className="editorial-button editorial-button-dark">Download nu <ArrowRight size={17} /></Link>
      </section>

      <BrandFooter />
    </main>
  );
}
