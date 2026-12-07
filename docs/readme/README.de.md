<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Local-First Browser-Erweiterung für eine saubere High-Signal-Timeline &amp; Antworten auf X (Twitter)</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Hinzufügen-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=de"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
    <a href="https://x.com/linheitu"><img src="https://img.shields.io/badge/X-%40linheitu-000000?style=flat-square&logo=x&logoColor=white" alt="X @linheitu" /></a>
    <a href="https://30s.to/@linmo"><img src="https://img.shields.io/badge/30s.to-%40linmo-13865F?style=flat-square" alt="30s.to/@linmo" /></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" /></a>
    <a href="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml"><img src="https://github.com/KeepXClean/keepxclean/actions/workflows/deploy.yml/badge.svg" alt="CI & Auto Deploy" /></a>
  </p>

  <p>
    <a href="../../README.md">English</a> ·
    <a href="./README.zh-CN.md">简体中文</a> ·
    <a href="./README.zh-TW.md">繁體中文</a> ·
    <a href="./README.ja.md">日本語</a> ·
    <a href="./README.ko.md">한국어</a> ·
    <a href="./README.es.md">Español</a> ·
    <a href="./README.pt.md">Português</a> ·
    <a href="./README.fr.md">Français</a> ·
    <strong>Deutsch</strong> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** verarbeitet den GraphQL-Stream von X (`x.com`) lokal in unter **1 ms** — und vereint Spam-/Bot-/Imitator-Abwehr, **Post X-Ray mit lokalem 48h-Signal-Radar** sowie **Rechtsklick Quick Peek mit 0ms schwebendem Split-Theatre-Video** bei weiterhin nur 2 Berechtigungen (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/?lang=de#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="KeepXClean v0.7 Demo-GIF: Rechtsklick Quick Peek, 0ms schwebendes Video und Split-Theatre-Modus" />
  </a>
  <p><a href="https://keepxclean.com/?lang=de#video"><strong>▶ Vollständiges 42-Sekunden-Promovideo auf keepxclean.com ansehen</strong></a></p>

</div>

## Highlights

- **Quick Peek 2.5 — Vollständiges X-Cockpit, `.md`-Export, AI-Slop-Schutz & UI-Bereinigung (`v0.8.0` – `v0.9.0`)**: Native X-Aktionen (Antworten, Reposten, Liken, Lesezeichen, Zitieren, Folgen), durchgängiges `J`/`K`-Blättern und vollständiger X-Articles-Reader sowie **Community Notes** (mit automatischem Top-Signal-Veto), Umfragen und Link-Karten ohne Zusatzabfragen. Dazu `0.75×–2×` Videogeschwindigkeit, Einzeltasten-Kurzbefehle (`L/B/T/R/C/S/W/M/F/?`), `.md`-Download mit YAML-Frontmatter & 48h-Digest, lokaler Schutz vor KI-Floskel-Antworten (im Modus Streng aktiv) sowie optionale Bereinigung für linke Navigation, Standard-Tab „Folge ich“ und reine Reposts.
- **Rechtsklick Quick Peek, `0,0ms` Schwebendes Video & Split-Theatre (`v0.7.0` – `v0.7.1`)**: Rechtsklick auf jeden Beitrag oder jede eingeklappte Zeile (`Umschalt+Rechtsklick` behält das Browsermenü) öffnet den vollständigen Beitrag inkl. 4K-Original-Lightbox, bereinigten Antworten und 1-Klick-Thread-Kopie ohne Scroll-Verlust. Beim Scrollen in die Antworten schwebt derselbe `<video>`-Knoten unterbrechungsfrei (`0,0ms`) nach links mit voller **Split-Theatre**-Ansicht, Vollbild, Rechtsklick-Schließen auf Medien sowie Klick- & Stumm-Schutz für den Feed.
- **Klick-Post X-Ray, Lokaler 48h-Signal-Radar & Feed-Reiniger (`v0.6.0` – `v0.7.0`)**: Hält normale Beiträge bei `0px` (`signals_only` Standard) und hebt `🚀 Rising Hit`, `💎 High-Save` und `🎯 High views · Low replies` hervor — inklusive Klick-Diagnose, Affiliate-`?ref=`-Aufdeckung, Standort-/Umbenennungsprüfung und lokalem 48h-Tresor. Blockiert zudem `< 5s` Sniper-Bots, Thread-übergreifenden Spam, entfernt `"Discover more"` / `"Wem folgen?"` / Premium-Banner und arbeitet konfliktfrei mit **uBlock Origin Lite**.
- **Local-First, `< 1ms` Engine & Parse-Gesundheitscheck**: Wertet bereits empfangene X-GraphQL-Antworten ohne neue Berechtigungen (`storage` + `alarms`), ohne Login und mit lokalem GraphQL-Selbstcheck (redigierte Diagnose-Zusammenfassung, automatische Erholung, null Telemetrie) aus.
- **X-Ray-HUD, Globaler Nachahmer-Radar & Präzision (`v0.5.0`)**: Bietet **HoverCard-X-Ray-HUD** ohne Zusatzanfragen, lokale `@Handle`-Umbenennungsverfolgung, **szenenübergreifenden Imitatorenschutz** (Homoglyphen + 64-Bit-Avatar-`dHash` + Schutz deklarierter Parodien) und **privates 2-Sekunden-Konto-Notizbuch**, kombiniert mit Schutz vor **persönlichen Blue-Reichweitenfarmern**, **Antwort-Duplikaten**, **Thread- & Unterantwortenschutz**, **Snowflake-Echtzeitfenster**, **`@grok`- & Institutions-Schutz**, **kommentierten Zitaten (`QT`)**, **manipulationssicherem `crowdBlock`**, **X-Card-Prüfung**, **10-Sprachen-Paketen (45 Regeln)**, **Inline-`+ Ausnahmewort`** und **Zeit-Stummschaltung (`24h` / `7d` / `30d`)**.
- **7 Szenenmodi (`Für dich`, `Folge ich`, `Listen`, `Communities`, `Entdecken`, `Antworten`, `Suche`) + Lesezeichen- & Mitteilungen-Schutz**: Eigene Szenenmodi, `/quotes`-Korrektur, geschützte Lesezeichen & Mitteilungen (entfernt nur Werbung) und Direktaktionen in der Klappleiste.
- **Lokale Regel-Sandbox, 3-Wege-X-Sync, Statistiken & Optionale Synchronisierung**: **`< 1ms` lokale Regel-Sandbox**, **Fehlalarm-Verdachtsfilter**, **3-Wege-X-Synchronisierung (`Nur lokal` / `X-Stummschalten` / `X-Blockieren`)**, **lokaler Canvas-2D-PNG-Bericht** (null PII), **4,5 s Rückgängig-Fenster** und **optionale `chrome.storage.sync`-Synchronisierung** (standardmäßig AUS).
- **10 Native Oberflächensprachen & Chrome / Firefox MV3**: Deutsch, Englisch, Chinesisch (Vereinfacht/Traditionell), Japanisch, Koreanisch, Spanisch, Portugiesisch, Französisch und Russisch.

## Installation

### Option 1: Chrome Web Store (Empfohlen)

Mit 1 Klick über den [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) installieren (kompatibel mit Chrome, Edge, Brave, Arc und weiteren Chromium-Desktop-Browsern).

### Option 2: Manuelles Laden (`.zip`)

1. Neueste `keepxcleanextension-*-chrome.zip` von [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) herunterladen und entpacken.
2. `chrome://extensions` öffnen und oben rechts den **Entwicklermodus** aktivieren.
3. Auf **Entpackte Erweiterung laden** klicken und den entpackten Ordner auswählen.

## Datenschutz & Sicherheit

- KeepXClean fordert keine Passwörter oder Direktnachrichten an. X-Cookies werden lokal zur Kontoerkennung und für vom Nutzer ausgelöste X-Aktionen gelesen. Sitzungscookies und Autorisierungswerte werden nur gegenüber X verwendet und nie an KeepXClean-Server gesendet. Optionale Community-Meldungen sind in der Datenschutzerklärung beschrieben.
- **Opt-In-Standards & Geräte-lokale Listen**: Bei Neuinstallationen sind `syncNativeXBlock`, `enableCrowdReport` und optionale Synchronisierung (`chrome.storage.sync`) standardmäßig **AUS**; große lokale Sperrlisten und Protokolle werden nicht synchronisiert, und Parse-Diagnosen senden null Telemetrie oder PII.
- **Null Telemetrie**: Keine Drittanbieter-Analyse-SDKs oder Werbe-Tracker.
- Vollständige [**Datenschutzerklärung**](https://keepxclean.com/privacy/).

## Projektstruktur & Entwicklung

```text
packages/shared/   Deterministische Regel-Engine, X-GraphQL-Parser, 10-Sprachen-Keyword-Pakete (45 Regeln), Offline-Pack-Validator & i18n
apps/extension/    WXT (Manifest V3 — Chrome & Firefox) Erweiterung, Shadow DOM UI, Canvas-2D-Bericht & Hintergrund-Jobs
apps/server/       Cloudflare Workers API, D1-Aggregation, Snapshot-Cache & Maintainer-CLI cloud-rules
apps/web/          Offizielle Webseite & interaktive Browser-Sandbox (keepxclean.com)
tests/e2e/         5-stufige End-to-End- & Adversarial-Testsuite
tests/browser-e2e/ Echte Chromium-MV3-Erweiterungs-E2E-Testsuite
```

Voraussetzungen: **Node.js ≥ 20** und **pnpm**

```bash
pnpm install
pnpm dev:ext      # Erweiterung im Entwicklungsmodus starten
pnpm lint         # ESLint im gesamten Workspace ausführen
pnpm typecheck    # TypeScript-Typprüfung
pnpm test         # Unit- und Integrationstests ausführen
pnpm test:e2e     # 5-stufige E2E-Testsuite ausführen
pnpm build        # Produktions-Build erstellen
pnpm test:browser # Echte Chromium-MV3-E2E-Tests ausführen
```

Release-Hinweise finden Sie in [CHANGELOG.md](../../CHANGELOG.md). Informationen zu Self-Hosting und CI/CD finden Sie unter [docs/DEPLOYMENT.md](../DEPLOYMENT.md).

## Autor & Lizenz

- **Autor**: X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **Lizenz**: Veröffentlicht unter der [MIT-Lizenz](../../LICENSE). Unabhängiges Open-Source-Projekt ohne Verbindung zu X Corp.
