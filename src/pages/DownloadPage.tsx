import { ArrowLeft, ArrowRight, Check, Download, LaptopMinimal, ShieldCheck } from "lucide-react";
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
    <header className="brand-header">
      <div className="brand-header-inner">
        <Link to="/" className="brand-logo" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
        <nav className="brand-nav" aria-label="Hoofdnavigatie">
          <Link to="/">Over Grutto</Link><a href="#platforms">Installatie</a><Link to="/privacy">Privacy</Link>
        </nav>
        <div className="brand-actions"><Link to="/auth" className="brand-login">Inloggen</Link><a href="#platforms" className="brand-download">Download nu <ArrowRight size={16} /></a></div>
      </div>
    </header>
  );
}

function WindowsLogo() {
  return (
    <svg viewBox="0 0 32 32" role="img" aria-label="Microsoft Windows-logo" className="platform-logo windows-logo">
      <path fill="#F25022" d="M1 4.1 14.2 2.3v12.2H1z" /><path fill="#7FBA00" d="M16 2.05 31 0v14.5H16z" />
      <path fill="#00A4EF" d="M1 16h13.2v12.2L1 26.4z" /><path fill="#FFB900" d="M16 16H31v14.5l-15-2.1z" />
    </svg>
  );
}

function PlatformCard({
  platform,
  description,
  details,
  href,
  children,
  number,
}: {
  platform: string;
  description: string;
  details: string[];
  href: string;
  children: React.ReactNode;
  number: string;
}) {
  return (
    <article className="platform-card">
      <div className="platform-card-top"><span>{number} / DESKTOP APP</span><div className="platform-logo-tile">{children}</div></div>
      <h2>{platform}</h2>
      <p className="platform-description">{description}</p>
      <ul className="platform-detail-list">{details.map((detail) => <li key={detail}><Check size={15} />{detail}</li>)}</ul>
      <a href={href} className="platform-download-button" download><Download size={17} /> Download voor {platform} <ArrowRight size={16} /></a>
      <p className="platform-footnote">Installatiebestand · Direct downloaden</p>
    </article>
  );
}

function BrandFooter() {
  return (
    <footer className="brand-footer">
      <div className="brand-footer-main">
        <div className="brand-footer-identity"><Link to="/" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link><p>Meer overzicht.<br />Meer ruimte om te leren.</p></div>
        <div className="brand-footer-links">
          <div><span>ONTDEK</span><Link to="/">Over Grutto</Link><Link to="/download">Desktop-app</Link></div>
          <div><span>ACCOUNT</span><Link to="/auth">Inloggen</Link></div>
          <div><span>INFORMATIE</span><Link to="/privacy">Privacyverklaring</Link></div>
        </div>
      </div>
      <div className="brand-footer-bottom"><span>© {new Date().getFullYear()} Grutto Apps U.A.</span><span>Gemaakt om ruimte te maken.</span></div>
    </footer>
  );
}

export default function DownloadPage() {
  return (
    <main className="brand-site download-site">
      <BrandHeader />
      <section className="download-editorial-hero">
        <div className="download-editorial-copy">
          <Link to="/" className="download-back"><ArrowLeft size={15} /> TERUG NAAR GRUTTO</Link>
          <div className="editorial-kicker"><span /> GRUTTO DESKTOP</div>
          <h1>Jouw schoolwerk.<br /><em>Altijd dichtbij.</em></h1>
          <p>Werk met Grutto op je Mac of Windows-computer. Download de desktop-app en log in met je bestaande account.</p>
          <div className="download-editorial-note"><ShieldCheck size={18} /><span>Dezelfde account. Dezelfde gegevens.<br />Automatisch gesynchroniseerd.</span></div>
        </div>
        <div className="download-editorial-art">
          <div className="download-art-panel download-art-panel-back"><span>GRUTTO STUDY</span><b>PLAN<br />LEER<br />GROEI</b></div>
          <div className="download-art-panel download-art-panel-front">
            <span>JOUW WERKRUIMTE</span><div className="download-art-bars"><i /><i /><i /><i /><i /></div>
            <b>Alles<br />op orde.</b>
          </div>
          <div className="download-art-caption">01 / GRUTTO DESKTOP</div>
        </div>
      </section>

      <section className="download-platforms" id="platforms">
        <div className="download-platforms-heading">
          <div><div className="editorial-kicker"><span /> KIES JE PLATFORM</div><h2>Download.<br /><em>Log in. Klaar.</em></h2></div>
          <p>De desktop-app geeft je direct toegang tot je eigen Grutto-omgeving. Kies hieronder de versie voor jouw computer.</p>
        </div>
        <div className="platform-grid">
          <PlatformCard number="01" platform="macOS" description="Grutto op je Mac. Een vertrouwde werkplek voor alles wat met school te maken heeft." details={["Apple Silicon: M1, M2, M3 en M4", "DMG-installatiebestand", "Voor recente macOS-versies"]} href={macDownloadUrl}>
            <LaptopMinimal className="platform-macos-glyph" strokeWidth={1.45} />
          </PlatformCard>
          <PlatformCard number="02" platform="Windows" description="Al je planning, cijfers en leermateriaal overzichtelijk op je Windows-pc." details={["Windows 10 en Windows 11", "64-bit EXE-installatiebestand", "Eenvoudig te installeren"]} href={windowsDownloadUrl}>
            <WindowsLogo />
          </PlatformCard>
        </div>
        <p className="download-legal-note">macOS- en Windows-installers gebruiken hetzelfde Grutto-account als de webapp.</p>
      </section>

      <section className="download-browser-strip">
        <div><span>OOK ZONDER INSTALLATIE</span><h2>Liever in je browser?</h2><p>Grutto werkt ook online. Je schoolwerk en instellingen blijven beschikbaar via dezelfde account.</p></div>
        <Link to="/auth" className="editorial-button editorial-button-light">Open de webapp <ArrowRight size={16} /></Link>
      </section>
      <BrandFooter />
    </main>
  );
}
