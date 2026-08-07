# Semantic Type-Ahead · M365 Teams App (Mock)

Fluent-UI-Tab-Demo für Microsoft Teams (und Browser).  
Zeigt denselben UX-Flow wie die Python/Streamlit-App: **hybride Vorschläge**, **freie Frage hat Vorrang**, Commit an „NL2SQL“.

> **Mock:** Ranking läuft clientseitig (Fuzzy + Token-Overlap), ohne Sentence-Transformers.  
> Für Produktion die Suggest-API gegen eure Python-Engine tauschen.

---

## Struktur

```text
teams/
├── appPackage/           # Teams sideload package
│   ├── manifest.json
│   ├── color.png
│   └── outline.png
├── public/               # privacy/terms + icons
├── scripts/
│   └── package-teams.mjs # ZIP für Sideload
├── src/
│   ├── components/       # Fluent UI UI
│   ├── data/catalog.json # Sample-Fragen (~150)
│   ├── lib/              # Mock-Engine, Teams-Host
│   ├── App.tsx
│   └── main.tsx
├── package.json
├── vite.config.ts
└── README.md
```

---

## Voraussetzungen

- Node.js **18+** (empfohlen 20+)
- npm oder pnpm
- Optional: [Teams Toolkit](https://learn.microsoft.com/microsoftteams/platform/toolkit/teams-toolkit-fundamentals) / Developer Portal zum Sideloaden

---

## Lokal im Browser (ohne Teams)

```bash
cd teams
npm install
npm run dev
```

Öffnen: [http://localhost:53000](http://localhost:53000)

Im Browser erscheint eine **gemockte Teams-Desktop-Umgebung** (Title Bar, Activity Rail, App-Leiste, Tab-Strip, Statusleiste).  
In der **echten Teams-Integration** wird dieser Rahmen automatisch **ausgeblendet** — nur der Tab-Inhalt bleibt.

| URL | Wirkung |
|-----|---------|
| `/` | Chrome-Mock an (Browser-Default) |
| `/?chrome=0` | Nackter Tab (wie in Teams) |
| `/?chrome=1` | Chrome-Mock erzwingen |

- Fluent Themes: `teamsLight` / `teamsDark` / `teamsHighContrast`
- Host-Erkennung: `@microsoft/teams-js` → `host.kind === "teams"`
### Build

```bash
npm run build
npm run preview
```

---

## In Microsoft Teams sideloaden

### 1. HTTPS / Tunnel

Teams-Tabs brauchen eine erreichbare **HTTPS**-`contentUrl`. Lokal z. B.:

```bash
# Terminal 1
npm run dev

# Terminal 2 – Beispiel ngrok / cloudflared
cloudflared tunnel --url http://localhost:53000
```

### 2. Manifest anpassen

In `appPackage/manifest.json`:

- `staticTabs[].contentUrl` / `websiteUrl` → eure Tunnel-URL  
- `staticTabs[].scopes` → unterstützt `personal`, `team`, `groupchat`  
- `validDomains` → Tunnel-Hostname  
- `id` → eigene GUID (einmalig)  
- `developer.*Url` bei Bedarf  

Standardmäßig zeigt das Manifest auf `semantic-typeahead.contoso.com` als Platzhalter für eine gehostete Umgebung.

### 3. App-Paket bauen

```bash
npm run package:teams
```

Erzeugt: `appPackage/SemanticTypeahead.zip`

### 4. Hochladen

1. Teams → **Apps** → **Manage your apps** → **Upload an app**  
2. Zip wählen  
3. Tab **Type-Ahead** in Personal-, Team- oder Gruppenchat-Kontext öffnen  

Im Teams-Host erscheint das Badge **Teams Host**, Theme folgt dem Client (light/dark/contrast).

---

## UX (wie Python-App)

| Aktion | Ergebnis |
|--------|----------|
| Tippen | Debounced Vorschläge |
| **Erste Zeile** | Freie Frage → exakt dein Text an NL2SQL |
| Weitere Zeilen | Katalog-Treffer |
| Enter / Senden | Commit; Anzeige „NL2SQL-Anfrage (final)“ |
| Modus-Dropdown | Balanced vs Semantic First (Mock-Gewichte) |

Ähnliche Katalogzeilen (z. B. „Kuh“) **ersetzen** eine freie Frage („Kamel“) nicht.

---

## Anbindung an die echte Engine

In `src/components/TypeaheadSearch.tsx` die Mock-Calls ersetzen, z. B.:

```ts
// statt buildOptions(engine, q, …)
const res = await fetch(`${API}/suggest?q=${encodeURIComponent(q)}&mode=${mode}`);
const options = await res.json();
```

Backend kann die vorhandene `SemanticTypeahead`-Klasse aus dem Repo-Root exposen (FastAPI/Flask).  
Freie-Frage-First-Logik beibehalten (erste Option = typed query).

---

## Fluent UI

- `@fluentui/react-components` v9  
- Themes: `teamsLightTheme` / `teamsDarkTheme` / `teamsHighContrastTheme`  
- Host-Bridge: `@microsoft/teams-js` (`app.initialize`, Theme-Handler)

---

## Hinweise

- Katalog im Bundle ist ein **Sample** (~150 Zeilen), nicht der volle `it_nl2sql_fragen.json`.  
- `webApplicationInfo.id` im Manifest ist ein Platzhalter — für SSO später durch echte Entra-App-ID ersetzen.  
- Dies ist ein **Demo-Paket**, kein zertifiziertes Store-Submission-Setup.

---

## Scripts

| Befehl | Zweck |
|--------|--------|
| `npm run dev` | Vite Dev-Server :53000 |
| `npm run build` | Production-Build → `dist/` |
| `npm run preview` | Gebauten Stand lokal ansehen |
| `npm run package:teams` | `SemanticTypeahead.zip` für Sideload |
