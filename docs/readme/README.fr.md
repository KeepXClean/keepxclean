<div align="center">
  <img src="../../apps/web/public/logo.svg" width="72" height="72" alt="KeepXClean Logo" />
  <h1>KeepXClean</h1>
  <p><strong>Extension local-first à haute valeur pour filtrer le fil et les réponses sur X (Twitter)</strong></p>

  <p>
    <a href="https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd"><img src="https://img.shields.io/badge/Chrome_Web_Store-Ajouter_à_Chrome-13865F?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Web Store" /></a>
    <a href="https://keepxclean.com/?lang=fr"><img src="https://img.shields.io/badge/Website-keepxclean.com-0F1419?style=flat-square" alt="Website" /></a>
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
    <strong>Français</strong> ·
    <a href="./README.de.md">Deutsch</a> ·
    <a href="./README.ru.md">Русский</a>
  </p>
</div>

---

**KeepXClean** analyse localement le flux GraphQL de X (`x.com`) en moins d'**1 ms** — réunissant filtrage anti-spam/bots/usurpateurs, **Post X-Ray avec radar local de signaux 48h**, et **Quick Peek par clic droit + vidéo flottante Split-Theatre 0ms**, le tout avec seulement 2 permissions (`storage` + `alarms`).

<div align="center">

<a href="https://keepxclean.com/?lang=fr#video">
    <img src="../assets/keepxclean-demo.gif" width="840" alt="Démo GIF KeepXClean v0.7 : Quick Peek par clic droit, vidéo flottante 0ms et mode Split-Theatre" />
  </a>
  <p><a href="https://keepxclean.com/?lang=fr#video"><strong>▶ Regarder la vidéo promotionnelle complète de 42 secondes sur keepxclean.com</strong></a></p>

</div>

## Points Forts

- **Quick Peek 2.5 — Cockpit X Complet, Export `.md`, Bouclier AI-Slop & Nettoyage UI (`v0.8.0` – `v0.9.0`)** : Actions X natives (Répondre, Reposter, Aimer, Signet, Citer, Suivre), défilement continu `J`/`K` et lecteur complet d'Articles X, plus **Notes de la communauté** (avec veto automatique du Radar Top Signal), sondages et cartes de liens sans requête supplémentaire. Ajoute la vitesse vidéo `0.75×–2×`, les raccourcis simples (`L/B/T/R/C/S/W/M/F/?`), le téléchargement `.md` avec YAML Frontmatter et synthèse 48h, le filtre local anti-réponses IA génériques (actif par défaut en mode Strict) et le nettoyage optionnel de la barre latérale, de l'onglet Abonnements et des reposts purs.
- **Quick Peek par Clic Droit, Vidéo Flottante `0.0ms` & Split-Theatre (`v0.7.0` – `v0.7.1`)** : Clic droit sur n'importe quel post ou barre repliée (`Maj+clic droit` conserve le menu natif) pour ouvrir le post sur place avec Lightbox 4K d'origine, réponses purifiées et copie du fil en 1 clic sans perdre votre position. En défilant vers les réponses, le même nœud `<video>` flotte à gauche sans coupure (`0.0ms`) avec extension **Split-Theatre** pleine hauteur, plein écran, fermeture directe par clic droit sur média et bouclier anti-clic/son du fil.
- **Post X-Ray au Clic, Radar Local 48h & Nettoyage GraphQL (`v0.6.0` – `v0.7.0`)** : Garde les posts ordinaires à `0px` (`signals_only` par défaut) tout en signalant `🚀 Rising Hit`, `💎 High-Save` et `🎯 High views · Low replies` avec métriques de vélocité/favoris, révélation des liens d'affiliation `?ref=`, vérification pays/renommages et cache local 48h. Bloque aussi les bots `< 5s`, le copié-collé inter-fils, supprime `"Discover more"` / `"Qui suivre"` / promos Premium et cohabite sans conflit avec **uBlock Origin Lite**.
- **Moteur Déterministe Local (`< 1ms`) & Autodiagnostic GraphQL** : Analyse en mémoire les réponses GraphQL déjà transmises par X sans aucune nouvelle permission (`storage` + `alarms`), sans connexion et avec autodiagnostic local de l'analyseur (résumé anonymisé, récupération automatique, zéro télémétrie).
- **HUD Rayons X, Radar Global Anti-Usurpation & Précision (`v0.5.0`)** : Ajoute un **HUD X-Ray dans les cartes de survol** sans requête supplémentaire, l'historique local des changements de `@pseudo`, un **radar anti-imitateurs global** (homoglyphes + empreinte `dHash` d'avatar 64 bits + exemption des parodies déclarées) et un **carnet privé d'étiquettes en 2 s**, tout en bloquant **les fermes Blue personnelles**, **les réponses dupliquées**, **la protection des fils/sous-réponses**, **la fenêtre Snowflake réelle**, **la protection officielle de `@grok` et des institutions**, **les citations commentées (`QT`)**, **`crowdBlock` anti-abus**, **les X Cards**, **les packs en 10 langues (45 règles)**, **`+ mot d'exclusion` en ligne** et **le masquage temporaire (`24h` / `7j` / `30j`)**.
- **7 Modes par Scène (`Pour vous`, `Abonnements`, `Listes`, `Communautés`, `Explorer`, `Réponses`, `Recherche`) + Modes Sûrs Signets & Notifications** : Modes indépendants par scène, correction `/quotes`, Signets et Notifications préservés (publicités retirées uniquement) et actions directes depuis la barre dépliée.
- **Bac à Sable Local, Synchronisation X à 3 Modes, Statistiques & Sync Facultative** : **Simulation locale de règles en `< 1ms`**, filtre des **faux positifs suspectés**, **synchronisation X à 3 modes (`Local uniquement` / `Masquer sur X` / `Bloquer sur X`)**, **rapport PNG local Canvas 2D** (zéro PII), **annulation sous 4,5 s** et **`chrome.storage.sync` facultatif** (désactivé par défaut).
- **10 Langues Natives & Chrome / Firefox MV3** : Français, anglais, chinois (simplifié/traditionnel), japonais, coréen, espagnol, portugais, allemand et russe.

## Installation

### Option 1 : Chrome Web Store (Recommandé)

Installez en 1 clic depuis le [**Chrome Web Store**](https://chromewebstore.google.com/detail/keepxclean/plngcinmibjmkjjpfjemhfabjfjjkhhd) (compatible Chrome, Edge, Brave, Arc et navigateurs Chromium de bureau).

### Option 2 : Chargement Manuel (`.zip`)

1. Téléchargez la dernière archive `keepxcleanextension-*-chrome.zip` depuis [**GitHub Releases**](https://github.com/KeepXClean/keepxclean/releases/latest) et extrayez-la.
2. Ouvrez `chrome://extensions` et activez le **Mode développeur**.
3. Cliquez sur **Charger l'extension non empaquetée** et sélectionnez le dossier extrait.

## Confidentialité & Sécurité

- KeepXClean ne demande ni mots de passe ni messages privés. Il lit localement les cookies de X pour identifier le compte et effectuer les opérations demandées par l’utilisateur. Les cookies de session et valeurs d’autorisation servent uniquement aux échanges avec X, jamais avec les serveurs KeepXClean. Consultez la politique de confidentialité pour les signalements communautaires facultatifs.
- **Options Opt-In & Listes Locales** : Lors d'une nouvelle installation, `syncNativeXBlock`, `enableCrowdReport` et la synchronisation facultative (`chrome.storage.sync`) sont tous **désactivés** ; la synchronisation exclut les listes locales de blocage et journaux, et l'autodiagnostic ne transmet aucune télémétrie ni PII.
- **Zéro Télémétrie** : Aucun SDK d'analyse tiers ni traceur publicitaire.
- Consultez la [**Politique de Confidentialité**](https://keepxclean.com/privacy/) complète.

## Structure du Dépôt & Développement

```text
packages/shared/   Moteur déterministe, parseur GraphQL X, packs publics en 10 langues (45 règles), validateur hors ligne & i18n
apps/extension/    Extension WXT (Manifest V3 — Chrome & Firefox), interface Shadow DOM, rapport Canvas 2D & tâches de fond
apps/server/       API Cloudflare Workers, agrégation D1, cache de snapshot & CLI cloud-rules
apps/web/          Site officiel & bac à sable navigateur interactif (keepxclean.com)
tests/e2e/         Suite de tests E2E et adversariaux à 5 niveaux
tests/browser-e2e/ Suite E2E réelle d'extension MV3 dans Chromium
```

Prérequis : **Node.js ≥ 20** et **pnpm**

```bash
pnpm install
pnpm dev:ext      # Lancer l'extension en mode développement
pnpm lint         # Exécuter ESLint sur tout le workspace
pnpm typecheck    # Vérification des types TypeScript
pnpm test         # Tests unitaires et d'intégration
pnpm test:e2e     # Suite E2E à 5 niveaux
pnpm build        # Build de production
pnpm test:browser # Exécuter la suite E2E réelle Chromium MV3
```

Consultez l'historique des versions dans [CHANGELOG.md](../../CHANGELOG.md). Pour l'auto-hébergement et le déploiement CI/CD, voir [docs/DEPLOYMENT.md](../DEPLOYMENT.md).

## Auteur & Licence

- **Auteur** : X [@linheitu](https://x.com/linheitu) · [30s.to/@linmo](https://30s.to/@linmo)
- **Licence** : Distribué sous [Licence MIT](../../LICENSE). Projet open source indépendant, non affilié à X Corp.
