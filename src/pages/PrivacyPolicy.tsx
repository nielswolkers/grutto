import { ArrowLeft, ArrowRight, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import gruttoLogo from "@/assets/grutto-logo.png";
import "./MarketingPages.css";

const updated = "2 januari 2027";
const sections = [
  "Wie is verantwoordelijk?","Welke gegevens verwerken we?","Gegevens uit gekoppelde diensten",
  "Grutto AI en externe verwerkers","Waarom en op welke grondslag?","Met wie delen we gegevens?",
  "Delen met andere gebruikers","Bewaartermijnen en verwijderen","Beveiliging","Jouw privacyrechten",
  "Cookies en lokale opslag","Wijzigingen"
];

function BrandHeader() {
  return (
    <header className="brand-header">
      <div className="brand-header-inner">
        <Link to="/" className="brand-logo" aria-label="Grutto startpagina"><img src={gruttoLogo} alt="Grutto" /></Link>
        <nav className="brand-nav" aria-label="Hoofdnavigatie"><Link to="/">Over Grutto</Link><Link to="/download">Download</Link><Link to="/privacy">Privacy</Link></nav>
        <div className="brand-actions"><Link to="/auth" className="brand-login">Inloggen</Link><Link to="/download" className="brand-download">Download nu <ArrowRight size={16} /></Link></div>
      </div>
    </header>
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

export default function PrivacyPolicy() {
  return (
    <main className="brand-site privacy-site">
      <BrandHeader />
      <section className="privacy-hero">
        <div className="privacy-hero-inner">
          <div className="editorial-kicker"><span /> PRIVACY & GEGEVENSBESCHERMING</div>
          <h1>Privacy is<br /><em>persoonlijk.</em></h1>
          <p>We leggen helder uit welke gegevens Grutto verwerkt, waarom we dat doen en welke keuzes en rechten je hebt.</p>
          <div className="privacy-meta-line"><span>PRIVACYVERKLARING</span><i /><span>LAATST BIJGEWERKT: {updated.toUpperCase()}</span></div>
        </div>
      </section>
      <div className="privacy-layout">
        <nav className="privacy-index" aria-label="Inhoudsopgave privacyverklaring">
          <span>IN DEZE VERKLARING</span>
          {sections.map((section,i)=><a href={"#privacy-" + (i+1)} key={section}><span>{String(i+1).padStart(2,"0")}</span>{section}</a>)}
        </nav>
        <article className="privacy-document">
          <div className="privacy-document-top"><span>GRUTTO APPS U.A. / PRIVACY</span><span><ShieldCheck size={13} /> TRANSPARANT & BEVEILIGD</span></div>
          <div className="privacy-policy-copy">
<h2 id="privacy-1">1. Wie is verantwoordelijk?</h2>
          <p>
            De verwerkingsverantwoordelijke voor Grutto Study App is:
          </p>
          <ul>
            <li><strong>Naam/organisatie:</strong> Grutto Apps U.A.</li>
            <li><strong>Correspondentieadres:</strong> Beethovenplein 2, 1077 WM Amsterdam, Nederland</li>
            <li><strong>Privacycontact:</strong> <a href="mailto:appert318@gmail.com">appert318@gmail.com</a></li>
          </ul>
          <p>
            In deze verklaring betekent “Grutto”, “we” of “wij” de beheerder van de Grutto Study App. Grutto is een digitale studieomgeving voor het organiseren van schoolwerk, cijfers, agenda’s, studiemateriaal en samenwerking.
          </p>

          <h2 id="privacy-2">2. Welke gegevens verwerken we?</h2>
          <p>Afhankelijk van de functies die je gebruikt, kunnen we de volgende categorieën gegevens verwerken:</p>
          <ul>
            <li><strong>Account- en profielgegevens:</strong> e-mailadres, account-ID, gebruikersnaam, naam, weergavenaam, eventueel schoolnaam, profielfoto en je keuze voor een openbaar of privéprofiel.</li>
            <li><strong>School- en studiegegevens:</strong> je gekozen onderwijsinstelling en, wanneer je een schoolaccount koppelt, de BRIN-/instellingscode, schoolnaam, Microsoft-accountidentificatie en tenantgegevens; daarnaast vakken, cijfers en resultaten, schooljaren, examendoelen en voortgang, taken, deadlines, studie-uren, notities, studiesets, flashcards en whiteboards.</li>
            <li><strong>Bestanden:</strong> bestanden en afbeeldingen die je uploadt, plus de bestandsnaam en gegevens die nodig zijn om het bestand op te slaan en weer te geven.</li>
            <li><strong>Sociale gegevens:</strong> gevolgde accounts, volgers, lidmaatschap van studiegroepen, groepsberichten, gedeelde studiesets, posts en meldingen.</li>
            <li><strong>Agenda-informatie:</strong> afspraken die je in Grutto maakt, deadlines en gegevens uit agenda’s die je zelf koppelt via een ICS-feed, Google Agenda of Microsoft Outlook.</li>
            <li><strong>Technische gegevens:</strong> sessie- en authenticatiegegevens, instellingen die in je browser worden bewaard en technische informatie die nodig is om de dienst, beveiliging en foutopsporing te laten werken.</li>
          </ul>
          <p>Je bepaalt zelf welke inhoud je toevoegt en, waar de functie dat ondersteunt, met wie je die deelt. Plaats geen wachtwoorden, bijzondere persoonsgegevens of andere zeer gevoelige informatie in notities, bestanden, groepsberichten of AI-prompts.</p>

          <h2 id="privacy-3">3. Gegevens uit gekoppelde diensten</h2>
          <h3>Inloggen met Google</h3>
          <p>
            Je kunt ook een Grutto-account aanmaken of inloggen met je Google-account. Als je hiervoor kiest, gebruikt Grutto Google voor het verifiëren van je identiteit. De aanmelding vraagt uitsluitend de basisidentiteitsgegevens <code>openid</code>, <code>email</code> en <code>profile</code>, zoals je Google-e-mailadres, naam en eventueel profielfoto. Deze gegevens worden gebruikt om je Grutto-account aan te maken of aan te melden en je Grutto-profiel in te richten.
          </p>
          <p>
            Google-inloggen geeft Grutto op zichzelf geen toegang tot je Google Agenda, contacten, bestanden of andere Google-diensten. Toegang tot Google Agenda is een afzonderlijke, optionele koppeling waarvoor je apart toestemming geeft via de Google Agenda-knop in je account. Je kunt Google-toegang beheren of intrekken via de beveiligingsinstellingen van je Google-account.
          </p>
          <h3>Schoolaccount en Microsoft 365</h3>
          <p>
            Als je bij het inloggen je school selecteert en via Microsoft 365 aanmeldt, gebruikt Grutto Microsoft Entra ID via Supabase Auth om je identiteit te verifiëren. Grutto slaat de gekozen instelling, BRIN-/instellingscode, Microsoft-accountidentificatie, het account-e-mailadres en, indien beschikbaar, de tenant-ID op om de schoolidentiteit aan je Grutto-account te koppelen. De schoolkeuze wordt niet als officieel geverifieerd aangemerkt zolang Grutto de tenant-ID niet met de instelling heeft kunnen vergelijken. De directory wordt dagelijks bijgewerkt vanuit het DUO RIO LOD-register (PO, SO/VSO, VO, VAVO, MBO en hoger onderwijs).
          </p>
          <p>
            Voor de directe Outlook-import vraagt Grutto via Microsoft Graph om de gedelegeerde rechten <code>User.Read</code> en <code>Calendars.Read</code>. Daarmee kan Grutto je Microsoft-profiel identificeren en je agenda’s en afspraken lezen. Grutto vraagt geen recht om Outlook-afspraken aan te maken, te wijzigen of te verwijderen. De import omvat standaard de afgelopen 30 dagen en de komende 180 dagen. Afspraakgegevens zoals titel, begin- en eindtijd, duur van de hele dag, locatie, korte beschrijving en agendanaam worden in je Grutto-agenda opgeslagen.
          </p>
          <p>
            Het Microsoft-toegangstoken wordt tijdens de import tijdelijk gebruikt om Microsoft Graph aan te roepen en wordt niet in de Grutto-database bewaard. Grutto bewaart wel de school/accountkoppeling en de geïmporteerde afspraakgegevens zodat ze in Grutto beschikbaar blijven. Je kunt de Microsoft-toestemming intrekken via de beveiligings- of appmachtigingsinstellingen van je Microsoft-account. Verwijdering van de Grutto-schoolkoppeling en geïmporteerde Outlook-afspraken kun je aanvragen via het privacycontact.
          </p>
          <p>
            Niet iedere school heeft al een actieve Grutto-loginprovider. Voor scholen die via Kennisnet Entree Federatie of Microsoft 365 aanmelden, moet de betreffende school- en dienstverlenerskoppeling eerst officieel worden geconfigureerd. Grutto vraagt je nooit om je schoolwachtwoord.
          </p>

          <h3>Google Agenda</h3>
          <p>
            Als je Google Agenda zelf koppelt, vraagt Grutto via Google OAuth om de volgende rechten:
          </p>
          <ul>
            <li><code>https://www.googleapis.com/auth/calendar.readonly</code>: de agenda’s en afspraken kunnen lezen; Grutto kan hiermee geen afspraken aanmaken, wijzigen of verwijderen in Google Agenda.</li>
            <li><code>https://www.googleapis.com/auth/userinfo.email</code> en <code>https://www.googleapis.com/auth/userinfo.profile</code>: je Google-e-mailadres en basisprofielgegevens ophalen om de koppeling te identificeren.</li>
          </ul>
          <p>
            Grutto haalt agenda-overzichten en afspraakgegevens op om ze in de Grutto-agenda te tonen. De opgehaalde afspraakgegevens die Grutto in de agenda gebruikt omvatten onder meer titel, begin- en eindtijd, of een afspraak de hele dag duurt en de naam en kleur van de agenda. De koppeling bewaart het Google-e-mailadres en de naam, samen met een OAuth-toegangstoken en vernieuwingstoken, in de Grutto-backend. De tokens worden uitsluitend gebruikt om de koppeling in stand te houden en de gevraagde agenda-informatie bij Google op te halen.
          </p>
          <p>
            <strong>Google Agenda-afspraken worden niet opgenomen in prompts aan Grutto AI en worden niet doorgestuurd naar de AI-gateway.</strong> Grutto gebruikt Google API-gegevens niet voor advertenties, verkoop, profilering voor commerciële doeleinden of het trainen, ontwikkelen of verbeteren van algemene AI- of machinelearningmodellen. Google Agenda-gegevens worden alleen gebruikt voor de agenda-functionaliteit die je zelf activeert.
          </p>
          <p>
            Je kunt de koppeling in je Grutto-account ontkoppelen. Bij een geslaagde ontkoppeling verwijdert Grutto de opgeslagen koppeling en tokens uit de actieve database. Je kunt daarnaast de toegang van Grutto intrekken via de beveiligingsinstellingen van je Google-account. Meer informatie: <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>.
          </p>

          <h3>Spotify</h3>
          <p>
            Als je Spotify koppelt, kan Grutto op basis van de door jou verleende Spotify-rechten account- en profielinformatie, e-mailadres, recent afgespeelde muziek, top-items en actuele afspeelstatus ophalen om de Spotify-integratie en spelerfuncties te leveren. OAuth-tokens worden gebruikt om de verbinding te onderhouden. Je kunt Spotify in je account ontkoppelen en de toegang ook bij Spotify intrekken.
          </p>

          <h3>Magister en andere agenda’s</h3>
          <p>
            In de desktop-app kun je Magister koppelen om schooljaren, vakken en cijfers te synchroniseren. De daarvoor benodigde koppelinformatie en geïmporteerde schoolgegevens worden aan je Grutto-account gekoppeld. Je kunt de Magister-koppeling vanuit Grutto verbreken. Voor andere agenda’s kun je, waar beschikbaar, een ICS-adres invoeren. Zo’n adres kan toegang geven tot je agenda en wordt daarom als vertrouwelijke koppelingsinformatie behandeld.
          </p>

          <h3>YouTube-lesmateriaal</h3>
          <p>
            In de Lesmateriaal-sectie toont Grutto openbare kanaal- en videogegevens via de YouTube Data API, zoals kanaalnamen, profielfoto’s, videotitels, beschrijvingen, publicatiedatums en thumbnails. Video’s worden rechtstreeks door YouTube in de Grutto-app ingebed; Grutto downloadt of bewaart geen videobestanden. Grutto bewaart wel je eigen thematoewijzingen en filters, zodat je gekozen vakken en thema’s op video’s kunt toepassen.
          </p>
          <p>
            Als je bij een video zelf een ondertitelbestand toevoegt om Grutto AI te helpen, wordt de tekst daarvan als context meegestuurd wanneer je Grutto AI over die video bevraagt. Het bestand wordt niet als video of blijvende transcriptbibliotheek opgeslagen. Grutto haalt niet zelfstandig de gesproken tekst van openbare video's op: YouTube geeft de captiontekst via de publieke Data API niet vrij aan algemene derde partijen; de downloadmethode vereist toestemming om de ondertitels van die video te bewerken. Zie <a href="https://developers.google.com/youtube/data/reference/rest/v3/captions/list" target="_blank" rel="noreferrer">YouTube captions.list</a> en <a href="https://developers.google.com/youtube/data/reference/rest/v3/captions/download" target="_blank" rel="noreferrer">captions.download</a>.
          </p>
          <p>
            YouTube-inhoud wordt afgespeeld via de YouTube-embedspeler en valt mede onder de <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube-voorwaarden</a> en <a href="https://www.youtube.com/howyoutubeworks/our-commitments/protecting-user-data/" target="_blank" rel="noreferrer">Google/YouTube-privacyinformatie</a>.
          </p>

          <h2 id="privacy-4">4. Grutto AI en externe verwerkers</h2>
          <p>
            Grutto AI is een optionele functie. Wanneer je de assistent gebruikt, worden je prompt en relevante gespreksgeschiedenis verwerkt om een antwoord te maken. Afhankelijk van je vraag kan Grutto ook relevante Grutto-informatie meesturen, zoals taken, eigen Grutto-agenda-afspraken, gekoppelde ICS-agenda-informatie, studiesets, flashcards of whiteboard-inhoud. Bestanden of afbeeldingen die je zelf aan een AI-gesprek toevoegt, worden eveneens verwerkt voor dat gesprek.
          </p>
          <p>
            De huidige AI-aanroep loopt via Cloudflare Workers AI en gebruikt het model <code>@cf/zai-org/glm-4.7-flash</code>. Cloudflare verwerkt de prompt, relevante gespreksgeschiedenis en geselecteerde Grutto-context die nodig zijn om het antwoord te genereren. Raadpleeg de actuele <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer">Cloudflare Privacy Policy</a> en <a href="https://www.cloudflare.com/service-specific-terms/" target="_blank" rel="noreferrer">Cloudflare Service-Specific Terms</a> voor de voorwaarden van deze verwerking.
          </p>
          <p>
            Wanneer je de aparte YouTube-modus van Grutto AI opent, gebruikt die variant uitsluitend de ondertiteltekst die je voor de video zelf hebt toegevoegd. De inhoudelijke antwoorden worden niet gevoed met algemene Grutto-gegevens, je profiel, cijfers, Magister, agenda, studiesets, bestanden, de Grutto-kennisbank of externe zoekresultaten. De modus kan alleen op jouw uitdrukkelijke verzoek een studieset aanmaken op basis van dat transcript of de bestaande Examentrainer openen. Zonder transcript vraagt deze modus eerst om een .srt-, .vtt- of .txt-ondertitelbestand. Grutto haalt de gesproken tekst van openbare video's niet zelfstandig op.
          </p>
          <p>
            Je kunt een YouTube-video of een Grutto AI-gesprek vanuit Grutto delen met een vriend of studiegroep. Gedeelde onderdelen worden opgeslagen als Grutto-deelitem en zijn zichtbaar voor de gekozen vriend of voor leden van de gekozen studiegroep. De ontvanger opent het item binnen Grutto. Bij het delen van een YouTube AI-gesprek kan ook het bijbehorende transcript worden meegedeeld, zodat de ontvanger dezelfde videocontext kan gebruiken.
          </p>
          <p>
            Google Agenda-gegevens die via de Google Calendar API zijn verkregen, worden uitdrukkelijk uitgesloten van de AI-context. Grutto gebruikt zulke gegevens niet om algemene AI-modellen te trainen of te verbeteren. De AI-assistent kan wel gegevens verwerken die je zelf in Grutto hebt geplaatst of uit andere agenda-integraties hebt geïmporteerd, voor zover die gegevens nodig zijn om je vraag te beantwoorden.
          </p>

          <h2 id="privacy-5">5. Waarom en op welke grondslag gebruiken we gegevens?</h2>
          <ul>
            <li><strong>De dienst leveren:</strong> om je account te beheren en functies zoals agenda, cijfers, taken, bestanden, studiesets, groepen en meldingen te laten werken.</li>
            <li><strong>Door jou gevraagde koppelingen uitvoeren:</strong> om Google Agenda, Microsoft Outlook, Spotify, Magister of andere agenda’s te verbinden en de functies te leveren die je activeert.</li>
            <li><strong>AI-antwoorden leveren:</strong> om een antwoord te maken wanneer je Grutto AI zelf gebruikt.</li>
            <li><strong>Beveiliging en betrouwbaarheid:</strong> om misbruik te voorkomen, storingen te onderzoeken en de dienst te beveiligen.</li>
            <li><strong>Wettelijke verplichtingen:</strong> wanneer we gegevens moeten bewaren of verstrekken om aan de wet te voldoen.</li>
          </ul>
          <p>
            Afhankelijk van de verwerking baseren we dit op de uitvoering van de overeenkomst of van een door jou gevraagde functie, jouw toestemming voor optionele koppelingen, ons gerechtvaardigd belang bij een veilige en goed werkende dienst, of een wettelijke verplichting. Wanneer verwerking op toestemming berust, kun je die toestemming intrekken; dat heeft geen terugwerkende kracht.
          </p>

          <h2 id="privacy-6">6. Met wie delen we gegevens?</h2>
          <p>
            We verkopen je persoonsgegevens niet. We delen gegevens alleen voor zover dat nodig is om de door jou gebruikte functies te leveren, de dienst te beveiligen of aan de wet te voldoen. Dit kan onder meer betekenen:
          </p>
          <ul>
            <li><strong>Supabase:</strong> authenticatie, database, bestandsopslag en serverfuncties van Grutto.</li>
            <li><strong>Cloudflare Workers AI:</strong> prompts en geselecteerde Grutto-context voor Grutto AI, wanneer je die functie gebruikt.</li>
            <li><strong>Google/YouTube:</strong> OAuth en Google Calendar API voor Google Agenda en de YouTube Data API voor kanaal- en videogegevens in Lesmateriaal.</li>
            <li><strong>Microsoft:</strong> Microsoft Entra ID voor schoolaccountaanmelding en Microsoft Graph voor de Outlook-agenda wanneer je die koppeling activeert.</li>
            <li><strong>Spotify:</strong> de Spotify API wanneer je Spotify koppelt.</li>
            <li><strong>Magister en agenda-aanbieders:</strong> voor synchronisatie die je zelf start of activeert.</li>
            <li><strong>Onderzoeksdiensten:</strong> Grutto AI kan OpenAlex gebruiken voor wetenschappelijke zoekresultaten en Firecrawl voor webzoekopdrachten. Je vraag en zoektermen kunnen daarvoor worden verwerkt.</li>
          </ul>
          <p>
            Deze dienstverleners verwerken gegevens volgens hun eigen voorwaarden en, waar van toepassing, afspraken voor gegevensverwerking. Als gegevens buiten de Europese Economische Ruimte worden verwerkt, moeten de daarvoor vereiste wettelijke waarborgen worden toegepast.
          </p>

          <h2 id="privacy-7">7. Delen met andere Grutto-gebruikers</h2>
          <p>
            Afhankelijk van je privacyinstellingen kunnen andere gebruikers bepaalde profielgegevens zien, je volgen, je groepslidmaatschap zien of inhoud bekijken die je in een studiegroep, community of gedeelde studieset plaatst. Deel alleen materiaal dat je met die personen wilt delen. Inhoud die je zelf openbaar maakt of met een groep deelt, kan door leden van die groep worden ingezien.
          </p>

          <h2 id="privacy-8">8. Bewaartermijnen en verwijderen</h2>
          <p>
            We bewaren account- en studiegegevens zolang dat nodig is om je account en de bijbehorende functies te leveren. Berichten, bestanden, resultaten en andere inhoud blijven beschikbaar zolang ze onderdeel zijn van je account of gedeelde activiteiten, tenzij je ze verwijdert of om verwijdering vraagt. Koppelingsgegevens worden verwijderd wanneer je de betreffende koppeling succesvol verbreekt of wanneer we een geldig verwijderverzoek verwerken. Geïmporteerde Outlook-afspraken blijven in Grutto staan totdat je ze verwijdert of om verwijdering vraagt. Sommige gegevens kunnen langer worden bewaard wanneer dat noodzakelijk is voor beveiliging, geschilafhandeling of een wettelijke verplichting. Technische back-ups kunnen nog tijdelijk gegevens bevatten voordat ze volgens de normale back-upcyclus worden overschreven.
          </p>
          <p>
            Voor inzage, correctie of verwijdering kun je mailen naar <a href="mailto:appert318@gmail.com">appert318@gmail.com</a>. Vermeld daarbij het e-mailadres van je Grutto-account en beschrijf je verzoek. We kunnen je vragen je identiteit te bevestigen voordat we gegevens verstrekken of verwijderen.
          </p>

          <h2 id="privacy-9">9. Beveiliging</h2>
          <p>
            Grutto gebruikt HTTPS voor netwerkverbindingen en toegangsbeperkingen om gegevens per account te scheiden. OAuth-tokens worden alleen opgeslagen wanneer de betreffende integratie dat noodzakelijk maakt; het Microsoft Graph-toegangstoken voor de Outlook-import wordt bijvoorbeeld niet blijvend opgeslagen. Geen enkele online dienst kan absolute veiligheid garanderen; houd je wachtwoord geheim en meld vermoedelijke beveiligingsproblemen via <a href="mailto:appert318@gmail.com">appert318@gmail.com</a>.
          </p>

          <h2 id="privacy-10">10. Jouw privacyrechten</h2>
          <p>
            Onder de AVG kun je, afhankelijk van de omstandigheden, verzoeken om inzage, correctie, verwijdering, beperking van verwerking, overdraagbaarheid van gegevens of bezwaar maken tegen verwerking. Wanneer we gegevens op basis van toestemming verwerken, kun je die toestemming intrekken. Je hebt ook het recht een klacht in te dienen bij de <a href="https://www.autoriteitpersoonsgegevens.nl/" target="_blank" rel="noreferrer">Autoriteit Persoonsgegevens</a>.
          </p>

          <h2 id="privacy-11">11. Cookies en lokale opslag</h2>
          <p>
            Grutto gebruikt browseropslag voor noodzakelijke sessie- en authenticatiegegevens, voorkeuren en de werking van functies die je activeert. Voorbeelden zijn de weergavevoorkeuren, de status van Grutto AI en technische gegevens van gekoppelde diensten. Verwijdering van browsergegevens kan ervoor zorgen dat je opnieuw moet inloggen of koppelingen opnieuw moet instellen.
          </p>

          <h2 id="privacy-12">12. Wijzigingen</h2>
          <p>
            We kunnen deze privacyverklaring bijwerken wanneer Grutto verandert of wanneer wet- en regelgeving dat vereist. De datum bovenaan geeft aan wanneer de verklaring voor het laatst is bijgewerkt. Bij wezenlijke wijzigingen in het gebruik van gekoppelde Google-gegevens informeren we je en vragen we waar nodig opnieuw om toestemming voordat we die nieuwe verwerking starten.
          </p>
        </div>
          <Link to="/" className="privacy-back"><ArrowLeft size={15} /> Terug naar Grutto</Link>
        </article>
      </div>
      <BrandFooter />
    </main>
  );
}
