import {
  ArrowRight, BookOpen, CalendarDays, CheckCircle2, GraduationCap,
  Layers3, ListTodo, Sparkles, TrendingUp, UsersRound,
} from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";
import "./MarketingPages.css";

const features = [
  {
    number: "01",
    icon: CalendarDays,
    title: "Plan met overzicht",
    text: "Agenda, deadlines en taken komen samen. Je ziet wat aandacht vraagt en wat al geregeld is.",
  },
  {
    number: "02",
    icon: TrendingUp,
    title: "Volg je voortgang",
    text: "Houd cijfers, gemiddelden en aanwezigheid per vak bij. Zo weet je waar je staat.",
  },
  {
    number: "03",
    icon: Layers3,
    title: "Leer doelgericht",
    text: "Oefen met je eigen studiesets, flashcards en bestaande examenopgaven.",
  },
  {
    number: "04",
    icon: UsersRound,
    title: "Werk samen",
    text: "Deel materiaal, leer in studiegroepen en houd elkaar op weg.",
  },
];

function BrandHeader() {
  return (
    <header className="marketing-header">
      <div className="marketing-container marketing-header-inner">
        <Link to="/" className="marketing-brand" aria-label="Grutto startpagina">
          <img src={gruttoLogo} alt="Grutto" />
        </Link>
        <nav className="marketing-nav" aria-label="Hoofdnavigatie">
          <a href="#mogelijkheden">Mogelijkheden</a>
          <a href="#werkwijze">Zo werkt het</a>
          <Link to="/privacy">Privacy</Link>
        </nav>
        <div className="marketing-header-actions">
          <Link to="/auth" className="marketing-login">Inloggen</Link>
          <Link to="/download" className="marketing-button marketing-button-dark">
            Download nu <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </header>
  );
}

function AppPreview() {
  return (
    <div className="marketing-visual">
      <div className="marketing-visual-glow" />
      <div className="marketing-preview-window">
        <div className="preview-topbar">
          <div className="preview-window-dots" aria-hidden="true">
            <span /><span /><span />
          </div>
          <div className="preview-address">grutto · jouw leeromgeving</div>
          <div className="preview-avatar">G</div>
        </div>
        <div className="preview-app">
          <aside className="preview-sidebar">
            <div className="preview-brand">
              <img src={gruttoLogo} alt="" />
            </div>
            <div className="preview-nav-label">WERKRUIMTE</div>
            <div className="preview-nav-item preview-nav-active"><BookOpen size={15} /> Overzicht</div>
            <div className="preview-nav-item"><CalendarDays size={15} /> Agenda</div>
            <div className="preview-nav-item"><ListTodo size={15} /> Taken</div>
            <div className="preview-nav-item"><TrendingUp size={15} /> Cijfers</div>
            <div className="preview-nav-item"><Layers3 size={15} /> Studiesets</div>
            <div className="preview-sidebar-bottom">
              <span className="preview-user-dot">J</span>
              <span>Mijn werkruimte</span>
            </div>
          </aside>
          <div className="preview-main">
            <div className="preview-overline">JOUW OVERZICHT</div>
            <div className="preview-heading-row">
              <div>
                <h2>Goed bezig.</h2>
                <p>Alles voor vandaag op één plek.</p>
              </div>
              <span className="preview-date">WO 30 DEC</span>
            </div>
            <div className="preview-stat-grid">
              <div className="preview-stat-card">
                <span>Gemiddelde</span>
                <strong>7,8</strong>
                <small><TrendingUp size={11} /> Dit schooljaar</small>
              </div>
              <div className="preview-stat-card preview-stat-card-green">
                <span>Leertijd deze week</span>
                <strong>6u 20m</strong>
                <small><CheckCircle2 size={11} /> Goed op weg</small>
              </div>
            </div>
            <div className="preview-lower-grid">
              <div className="preview-agenda-card">
                <div className="preview-card-heading">
                  <strong>Vandaag</strong>
                  <span>Mijn planning</span>
                </div>
                <div className="preview-agenda-item">
                  <i className="preview-agenda-mark mark-green" />
                  <div><b>Natuurkunde</b><small>Opgaven · hoofdstuk 4</small></div>
                  <time>14:30</time>
                </div>
                <div className="preview-agenda-item">
                  <i className="preview-agenda-mark mark-yellow" />
                  <div><b>Engels</b><small>Woordjes oefenen</small></div>
                  <time>15:15</time>
                </div>
                <div className="preview-agenda-item">
                  <i className="preview-agenda-mark mark-blue" />
                  <div><b>Biologie</b><small>Flashcards · cellen</small></div>
                  <time>16:00</time>
                </div>
              </div>
              <div className="preview-progress-card">
                <div className="preview-card-heading">
                  <strong>Deze week</strong>
                  <span>Doelen</span>
                </div>
                <div className="preview-progress-number">4 <small>/ 5 afgerond</small></div>
                <div className="preview-progress-track"><span /></div>
                <p>Je ligt op schema. Nog één stap.</p>
                <div className="preview-check-list">
                  <span><CheckCircle2 size={12} /> Planning bijgewerkt</span>
                  <span><CheckCircle2 size={12} /> Studieset herhaald</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="marketing-float-note">
        <span className="marketing-float-icon"><Sparkles size={16} /></span>
        <span><b>Alles verbonden</b><small>Van planning tot resultaat</small></span>
      </div>
      <div className="marketing-orbit-label">PLAN · LEER · GROEI</div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <main className="marketing-page">
      <BrandHeader />

      <section className="marketing-hero">
        <div className="marketing-container marketing-hero-grid">
          <div className="marketing-hero-copy">
            <div className="marketing-eyebrow"><span /> JOUW SCHOOL, ÉÉN OVERZICHT</div>
            <h1>School op orde.<br /><em>Ruimte in je hoofd.</em></h1>
            <p className="marketing-hero-text">
              Van agenda en cijfers tot flashcards en examentraining. Grutto brengt je schoolwerk samen, zodat jij weet wat je moet doen en verder kunt.
            </p>
            <div className="marketing-hero-actions">
              <Link to="/download" className="marketing-button marketing-button-dark">
                Download Grutto <ArrowRight size={17} />
              </Link>
              <Link to="/auth" className="marketing-text-link">
                Open de webapp <ArrowRight size={15} />
              </Link>
            </div>
            <div className="marketing-hero-footnote">
              <span><CheckCircle2 size={15} /> Eén plek voor je schoolwerk</span>
              <span><Sparkles size={15} /> AI-hulp wanneer jij dat wilt</span>
            </div>
          </div>
          <AppPreview />
        </div>
        <div className="marketing-hero-bottom" aria-hidden="true">
          <span>GRIP OP JE DAG</span><i /><span>RUIMTE OM TE LEREN</span><i /><span>ALLES BIJ ELKAAR</span>
        </div>
      </section>

      <section className="marketing-intro" id="mogelijkheden">
        <div className="marketing-container">
          <div className="marketing-section-heading">
            <div>
              <div className="marketing-eyebrow"><span /> MINDER SCHAKELEN, MEER DOEN</div>
              <h2>Alles wat je nodig hebt.<br /><em>Niets wat in de weg zit.</em></h2>
            </div>
            <p>Je schoolwerk staat niet op zichzelf. Je planning, voortgang en manier van leren horen bij elkaar. In Grutto komen ze samen.</p>
          </div>
          <div className="marketing-feature-grid">
            {features.map(({ number, icon: Icon, title, text }) => (
              <article className="marketing-feature-card" key={number}>
                <div className="marketing-feature-top">
                  <span>{number}</span>
                  <div className="marketing-feature-icon"><Icon size={20} strokeWidth={1.8} /></div>
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
                <div className="marketing-card-line" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="marketing-spotlight" id="werkwijze">
        <div className="marketing-container marketing-spotlight-grid">
          <div className="marketing-spotlight-copy">
            <div className="marketing-eyebrow marketing-eyebrow-light"><span /> ÉÉN OMGEVING, JOUW MANIER</div>
            <h2>Niet nóg een lijstje.<br /><em>Een systeem dat samenwerkt.</em></h2>
            <p>
              Plan je werk, houd je resultaten bij en oefen met materiaal dat je al hebt. Gebruik alleen de onderdelen die voor jou werken. Grutto groeit mee met jouw manier van leren.
            </p>
            <Link to="/auth" className="marketing-button marketing-button-light">
              Ontdek Grutto <ArrowRight size={16} />
            </Link>
          </div>
          <div className="marketing-spotlight-art" aria-label="Voorbeeld van studiemateriaal in Grutto">
            <div className="spotlight-card spotlight-card-back">
              <span className="spotlight-card-tag">STUDIESET</span>
              <strong>Biologie</strong>
              <span>Cellen & weefsels</span>
              <div className="spotlight-flashcards"><i /><i /><i /><i /></div>
            </div>
            <div className="spotlight-card spotlight-card-front">
              <div className="spotlight-card-row"><span className="spotlight-card-tag">VANDAAG</span><span className="spotlight-card-status"><CheckCircle2 size={12} /> Op schema</span></div>
              <strong>Je volgende stap</strong>
              <p>Herhaal je flashcards en werk daarna je planning bij.</p>
              <div className="spotlight-task"><span><CheckCircle2 size={15} /> Flashcards herhalen</span><b>10 min</b></div>
              <div className="spotlight-task"><span><CalendarDays size={15} /> Planning bijwerken</span><b>5 min</b></div>
            </div>
            <div className="spotlight-stamp"><Sparkles size={18} /><span>STAP VOOR STAP<br />VOORUIT</span></div>
          </div>
        </div>
      </section>

      <section className="marketing-final-cta">
        <div className="marketing-container marketing-final-inner">
          <div>
            <div className="marketing-eyebrow"><span /> KLAAR VOOR MEER OVERZICHT?</div>
            <h2>Maak ruimte voor<br /><em>wat echt telt.</em></h2>
          </div>
          <div className="marketing-final-action">
            <p>Begin op je computer of open Grutto direct in je browser. Je gebruikt gewoon hetzelfde account.</p>
            <Link to="/download" className="marketing-button marketing-button-dark">
              Download nu <ArrowRight size={17} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="marketing-footer">
        <div className="marketing-container marketing-footer-inner">
          <Link to="/" className="marketing-footer-brand" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
          <span>Meer overzicht. Meer ruimte om te leren.</span>
          <div><Link to="/download">Download</Link><Link to="/privacy">Privacy</Link><Link to="/auth">Inloggen</Link></div>
        </div>
      </footer>
    </main>
  );
}
