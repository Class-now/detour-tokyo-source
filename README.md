# Detour Tokyo

Step-free detours when your Tokyo train stops, explained in 8 languages. An entry for 公共交通オープンデータチャレンジ2026 (ODPT Challenge 2026).

Live: https://detour-tokyo.shotaro-takakura.workers.dev

## What and why

When a Tokyo line is suspended or badly delayed, the people hit hardest are people who cannot use stairs (wheelchair users, parents with strollers, travellers with heavy luggage) and visitors who cannot read Japanese announcements. The obvious detour may include a stairs-only transfer, and no guide says whether the walk to another line, street included, is step-free.

Combining the ほこナビ walking-space network data (MLIT) with live train status finds a step-free street walk for 456 transfers at 22 interchanges (counted per direction). 20 of them, between JR and the Toei Oedo Line at Shinjuku, also have a step-free exit at both stations in each operator's own data (GTFS-Pathway, station networks); these alone are called step-free. 194 have one exit not yet in the data and are marked "walk step-free, exit at X not confirmed". Between JR East lines, JR East's GTFS-Pathway proves 60 in-station transfers step-free at six stations. Changes between lines of one operator never get a street walk.

Detour Tokyo puts the answer on one page:

- **Now**: the status of Tokyo rail lines from ODPT `odpt:TrainInformation` (10 operators), disrupted lines first. Every status can be explained in English, 简体中文, 繁體中文, 한국어, Tiếng Việt, ไทย, Español or やさしい日本語. The operator's original Japanese text is always shown next to it.
- **My trip**: search stations in any language (romaji with or without macrons, kana, kanji, codes like `M18`, and Chinese/Korean names where the operator publishes them). If the usual route crosses a disruption, up to 3 alternatives are shown, with total time, transfers, and a step-free verdict per transfer with its evidence (which elevator, which exit).
- **Accessibility profile**: none / stroller or luggage / wheelchair. Wheelchair holds back routes with stairs-only or unknown transfers unless you ask for all routes.
- **Show to staff**: a bilingual card (your language + Japanese) to show at the ticket gate.
- **Settings**: language, profile, large text. Dark mode follows the system. Keyboard and screen-reader friendly.
- **Data gaps** (About screen, `/api/gaps`): transfers whose step-free verdict is still unknown, ordered by Project LINKS transport density, i.e. where new walking-space data would help the most people. LINKS never changes route ranking.
- **Footer on every screen**: credits, data times, the contact address and the disclaimer, readable without JavaScript.

This is not an official service of the railway operators or of the ODPT Center. Questions about the app go to the author (address in the footer), not to the data providers.

## Data sources and licences

| Data | Used for | Licence |
|---|---|---|
| ODPT `odpt:TrainInformation`, `odpt:Railway`, `odpt:Station`, `odpt:StationTimetable`, `odpt:Operator` (api.odpt.org, api-public.odpt.org, api-challenge.odpt.org) | live status from 10 operators (Toei, Tokyo Metro, TWR, MIR, JR East, Tokyu, Keio, Seibu, Tobu, Keikyu); station search, rail graph and travel minutes for 12 operators (the 10 plus Odakyu and Yurikamome, which publish no status on ODPT) | 公共交通オープンデータ基本ライセンス / Challenge limited licence / CC BY 4.0 (Toei) |
| Toei Train GTFS-Pathway, JR East GTFS-Pathway (challenge) | platforms and entrances: which entrances reach the platforms by elevator (step-free exits) | CC BY 4.0 (Toei) / Challenge limited licence (JR East) |
| Toei Bus GTFS | bus legs between rail stations near a disruption | CC BY 4.0 |
| ほこナビ 歩行空間ネットワークデータ (MLIT) | Street networks around stations: the shortest step-free walk for transfers between stations in different buildings. Toei Oedo station networks (12 stations): wheelchair elevators with floors and hours, and whether the platform is reachable without steps (`route_type`, `lev_diff`, `elevator`, `floor`). `src/hokonavi.ts`, loaded by `scripts/hokonavi-source.mjs`; a local folder via `HOKONAVI_DIR` when the catalogue is unreachable | 公共データ利用規約 (PDL1.0) |
| 歩行空間ネットワークデータ (JR East Shinjuku, Shibuya, Ikebukuro, Tokyo, Shinagawa; prepared by JR East Consultants, on ODPT, `jrc_nwd_<station>_csv.zip`) | which floors each elevator links: 13 elevator links at 5 stations, shown as transfer evidence | Challenge limited licence |
| Project LINKS 鉄道輸送実績・財務関連データ（2025年度） (MLIT, G空間情報センター, `02_tetsudou_unyuseiseki2.csv`) | transport density per line (FY2022) to order the data-gaps table; not used for route ranking. Credited as 「出典：国土交通省 Project LINKS 鉄道輸送実績・財務関連データ（2025年度）を加工して作成」 | 公共データ利用規約 (PDL1.0) |

Details, required notices and what may be committed: [`docs/data-licenses.md`](docs/data-licenses.md). API notes: [`docs/odpt-api-notes.md`](docs/odpt-api-notes.md).

Built data (`data/*.json`) is **not committed**: Tokyo Metro and challenge data may not be redistributed, so `scripts/build-data.mjs` builds it at deploy time. `fixtures/odpt/` holds synthetic, hand-written samples in the ODPT schema; the app labels them "sample data".

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>public/app.js] -->|/api/status /api/stations<br/>/api/route /api/explain| W[Cloudflare Worker<br/>src/index.ts]
  W -->|consumer key, 8 s timeout,<br/>retry once| O[(ODPT API<br/>api / api-public / api-challenge)]
  W <-->|status 60 s, static 24 h,<br/>translations| KV[(KV: CACHE)]
  W -->|explain / translate| AI[Workers AI<br/>Llama 3.3 70B]
  S[scripts/build-data.mjs<br/>at deploy time] -->|stations, graph,<br/>facilities, bus| D[(data/*.json<br/>bundled)]
  O --> S
  G[(GTFS-Pathway<br/>Toei Bus GTFS)] --> S
  D --> W
```

- `src/odpt.ts`, `src/odpt-parse.ts`: ODPT client and parsers. The key never leaves the Worker and is never logged.
- `src/network.ts`, `src/gtfs.ts`: rail graph, transfers, step-free analysis of GTFS-Pathways, bus routes.
- `src/search.ts`: normalised multilingual station search.
- `src/gaps.ts`, `src/links.ts`: the data-gaps table and its Project LINKS weights (`/api/gaps`, `/api/gaps?links=off` for the order without LINKS).
- `src/route.ts`: Yen's k-shortest paths (k = 3) with suspended sections removed, delays as penalties and profile-dependent transfer costs.
- `src/explain.ts`: plain-language explanations and translations.
- `src/client/`: the page (vanilla TypeScript bundled by esbuild).

## Run it

Requires Node 22.18+.

Without keys (synthetic sample data, no AI, in-memory cache):

```sh
npm install
npm run dev          # http://localhost:8797
npm test             # vitest
npm run smoke        # Playwright smoke test + screenshots in docs/screenshots/
node scripts/record-demo.mjs [base URL] [out dir]   # 1280x720 walkthrough webm, default docs/demo/
```

With keys (live data):

```sh
cp .dev.vars.example .dev.vars    # fill in ODPT_CONSUMER_KEY (and ODPT_CHALLENGE_KEY)
npm run data                      # reads the keys from the environment or .dev.vars
npx wrangler dev
```

`node scripts/build-data.mjs --live-public` builds from the keyless Toei host only.

Deploy: `wrangler secret put ODPT_CONSUMER_KEY` (and `ODPT_CHALLENGE_KEY`), set the KV namespace id and `CONTACT_EMAIL` in `wrangler.jsonc`, then `npm run deploy`. The deploy builds live data with the keys from the environment or `.dev.vars` and stops if an operator cannot be fetched. Without a key it bundles the sample network, and the app then labels everything as sample data even if the Worker has the secret.

## Responsible AI

- The model (`@cf/meta/llama-3.3-70b-instruct-fp8-fast` on Workers AI) only rewords data. Times, minutes and routes come from ODPT and the app's routing, never from the model.
- Every number in a generated text must appear in the input. If not, the text is regenerated once and then replaced by a fixed template (English and やさしい日本語).
- Operator texts are passed to the model as data (JSON), not as instructions, to resist prompt injection.
- AI-written text is labelled as such, and the original Japanese is always shown.
- No accounts, no trip history stored on the server. Settings stay in the browser's local storage.

## Licence

Code: MIT, © 2026 Shotaro Takakura. Data keeps its own licence (see above).
