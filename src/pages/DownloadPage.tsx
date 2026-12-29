import { ArrowLeft, ArrowRight, Check, Download, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";
import "./MarketingPages.css";

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "https://xkdzglssefrlzkbnzerd.supabase.co").replace(/\/+$/, "");
const downloadsBase = supabaseUrl + "/storage/v1/object/public/grutto-downloads/";
const macFile = "Grutto-macOS.dmg";
const windowsFile = "Grutto-Windows.exe";
const macDownloadUrl = downloadsBase + encodeURIComponent(macFile) + "?download=" + encodeURIComponent(macFile);
const windowsDownloadUrl = downloadsBase + encodeURIComponent(windowsFile) + "?download=" + encodeURIComponent(windowsFile);

function BrandHeader() {
  return (
    <header className="marketing-header">
      <div className="marketing-container marketing-header-inner">
        <Link to="/" className="marketing-brand" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
        <nav className="marketing-nav" aria-label="Hoofdnavigatie">
          <Link to="/">Over Grutto</Link>
          <a href="#downloads">Installatie</a>
          <Link to="/privacy">Privacy</Link>
        </nav>
        <div className="marketing-header-actions">
          <Link to="/auth" className="marketing-login">Inloggen</Link>
          <a href="#downloads" className="marketing-button marketing-button-dark">Download nu <ArrowRight size={16} /></a>
        </div>
      </div>
    </header>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 24 24" role="img" aria-label="Apple-logo" className="download-platform-logo">
      <defs>
        <linearGradient id="apple-rainbow" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#e65a4f" />
          <stop offset="22%" stopColor="#ed9b42" />
          <stop offset="42%" stopColor="#e8c94b" />
          <stop offset="62%" stopColor="#68ae71" />
          <stop offset="80%" stopColor="#4a8cc7" />
          <stop offset="100%" stopColor="#8b6db3" />
        </linearGradient>
      </defs>
      <path fill="url(#apple-rainbow)" d="M16.37 1.43c0 1.14-.42 2.2-1.25 3.17-.99 1.14-2.19 1.8-3.48 1.69a3.7 3.7 0 0 1-.03-.46c0-1.1.48-2.27 1.32-3.22.42-.49.96-.9 1.62-1.23.66-.32 1.28-.5 1.86-.53.02.2.03.39.03.58ZM20.8 17.64c-.36.83-.79 1.6-1.3 2.31-.68.96-1.24 1.63-1.67 2.01-.67.62-1.39.94-2.16.96-.55 0-1.21-.16-1.98-.48-.77-.32-1.48-.48-2.13-.48-.68 0-1.41.16-2.19.48-.78.32-1.41.49-1.89.5-.74.03-1.48-.3-2.22-.99-.47-.42-1.05-1.12-1.74-2.1-.74-1.04-1.35-2.25-1.83-3.62-.51-1.48-.77-2.91-.77-4.3 0-1.59.34-2.96 1.03-4.11.54-.92 1.26-1.65 2.17-2.18.91-.53 1.9-.8 2.96-.82.58 0 1.34.18 2.29.54.95.36 1.56.54 1.83.54.2 0 .88-.21 2.04-.64 1.09-.4 2.01-.57 2.76-.51 2.04.16 3.57.97 4.59 2.44-1.82 1.1-2.72 2.64-2.7 4.62.02 1.54.58 2.82 1.69 3.83.5.47 1.06.83 1.68 1.08-.13.38-.28.75-.46 1.12Z" />
    </svg>
  );
}

function WindowsLogo() {
  return (
    <svg viewBox="0 0 32 32" role="img" aria-label="Microsoft Windows-logo" className="download-platform-logo windows-logo">
      <path fill="#F25022" d="M1 4.1 14.2 2.3v12.2H1z" />
      <path fill="#7FBA00" d="M16 2.05 31 0v14.5H16z" />
      <path fill="#00A4EF" d="M1 16h13.2v12.2L1 26.4z" />
      <path fill="#FFB900" d="M16 16H31v14.5l-15-2.1z" />
    </svg>
  );
}

function PlatformCard({
  platform,
  description,
  details,
  href,
  children,
}: {
  platform: string;
  description: string;
  details: string[];
  href: string;
  children: React.ReactNode;
}) {
  return (
    <article className="download-card">
      <div className="download-card-top">
        <div className="download-logo-tile">{children}</div>
        <span className="download-card-kicker">GRUTTO DESKTOP</span>
      </div>
      <h2>{platform}</h2>
      <p className="download-card-description">{description}</p>
      <ul className="download-detail-list">
        {details.map((detail) => <li key={detail}><Check size={15} /> {detail}</li>)}
      </ul>
      <a href={href} className="marketing-button marketing-button-dark download-button" download>
        <Download size={17} /> Download voor {platform}
      </a>
      <p className="download-card-footnote">Installatiebestand · Direct downloaden</p>
    </article>
  );
}

export default function DownloadPage() {
  return (
    <main className="marketing-page download-page">
      <BrandHeader />

      <section className="download-hero">
        <div className="marketing-container">
          <Link to="/" className="download-back-link"><ArrowLeft size={15} /> Terug naar Grutto</Link>
          <div className="download-intro">
            <div className="marketing-eyebrow"><span /> GRUTTO DESKTOP</div>
            <h1>Jouw schoolwerk.<br /><em>Ook op je computer.</em></h1>
            <p>Download Grutto voor macOS of Windows. Log daarna in met hetzelfde account dat je ook in de webapp gebruikt.</p>
          </div>

          <div className="download-grid" id="downloads">
            <PlatformCard
              platform="macOS"
              description="Een rustige plek voor je schoolwerk, direct op je Mac."
              details={["Apple Silicon: M1, M2, M3 en M4", "DMG-installatiebestand", "Voor recente macOS-versies"]}
              href={macDownloadUrl}
            >
              <AppleLogo />
            </PlatformCard>
            <PlatformCard
              platform="Windows"
              description="Al je planning, cijfers en leermateriaal in één desktop-app."
              details={["Windows 10 en Windows 11", "64-bit EXE-installatiebestand", "Eenvoudig te installeren"]}
              href={windowsDownloadUrl}
            >
              <WindowsLogo />
            </PlatformCard>
          </div>

          <div className="download-assurance">
            <span><ShieldCheck size={17} /> Dezelfde beveiligde Grutto-account</span>
            <span><Check size={16} /> Je gegevens blijven gesynchroniseerd</span>
          </div>
        </div>
      </section>

      <section className="download-help">
        <div className="marketing-container download-help-inner">
          <div>
            <div className="marketing-eyebrow"><span /> LIEVER GEEN INSTALLATIE?</div>
            <h2>Grutto werkt ook<br /><em>gewoon in je browser.</em></h2>
          </div>
          <div>
            <p>Je kunt altijd verder via de webapp. Gebruik hetzelfde account en je vindt je schoolwerk terug waar je ook inlogt.</p>
            <Link to="/auth" className="marketing-text-link">Open de webapp <ArrowRight size={15} /></Link>
          </div>
        </div>
      </section>

      <footer className="marketing-footer">
        <div className="marketing-container marketing-footer-inner">
          <Link to="/" className="marketing-footer-brand" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
          <span>Meer overzicht. Meer ruimte om te leren.</span>
          <div><Link to="/">Over Grutto</Link><Link to="/privacy">Privacy</Link><Link to="/auth">Inloggen</Link></div>
        </div>
      </footer>
    </main>
  );
}
