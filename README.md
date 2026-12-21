# Can My Dog Swim Here?

A mobile-first web app that tells dog owners in California's East Bay (Alameda and Contra Costa counties) whether a lake, pond or lagoon has a toxic blue-green algae (cyanobacteria) risk, and what to do about it. Toxic algae can kill a dog within 15 to 20 minutes, there is no antidote, and you can't tell a toxic bloom by looking. Official data exists but is spread across agency sites built for water managers. This app combines **official advisories + weather-driven bloom risk + neighbour reports** into one dog-specific status per water body, with a one-tap emergency screen and a printable QR warning sign for any pond.

**The app never says "safe".** The lowest status is "No reports", always paired with "That doesn't mean safe. Look before your dog goes in."

**All advisories are real.** They come from the California State Water Board's bloom reports (exported 18 Dec 2026) and from the East Bay Regional Park District's posted advisories (checked 21 Dec 2026, Pacific time). The app covers 24 East Bay water bodies. Each card lists the official records behind its status, with record numbers and links.

---

## Run locally

Static site: no build step, no backend, no API keys.

```bash
python3 -m http.server 8000
# or
npx serve .
```

Open http://localhost:8000. (Opening `index.html` straight from disk won't work: ES modules need a server.)

Tests (Node 18+):

```bash
node --test
```

### Useful URL parameters

| Parameter | What it does |
|---|---|
| `?spot=lake-chabot` | Opens that spot's card (this is what the QR codes use) |
| `?spot=lake-chabot&sign=1` | Opens the printable sign for that spot |
| `?replay=2026-07-25` | Starts in "Replay summer 2026" mode on that date |
| `?sim=1` | Replay mode uses **simulated** weather (the synthetic summer with a 14–28 Jul heat wave), labelled "Simulated weather". Live mode stays real. |
| `?debug=1` | Shows the presenter's debug panel: asOf date, live/replay mode, "Simulate heat wave", "Clear my reports", and the computed status object for the open spot |

## Scripts

All four are Node 18+ with no dependencies.

```bash
node scripts/csv-to-status.mjs bloom-report.csv --write   # state bloom records → data/status.json
node scripts/fetch-weather.mjs       # Open-Meteo archive, 24 Jun–31 Aug 2026 → data/weather-cache.json
node scripts/fetch-waterbodies.mjs   # OpenStreetMap outlines via Overpass → data/waterbodies.geojson
node scripts/stamp.mjs               # REQUIRED before every deploy: fingerprints js/, css/, data/ into index.html
```

**Offline:** `sw.js` (a service worker) saves the page, every fingerprinted file, the map and QR libraries, and up to 400 viewed map tiles. After one visit, the map, advisories and emergency steps work with no signal. The page itself is fetched fresh whenever there's a connection, so updates still arrive. Live weather is never served from the cache: offline, it shows "Weather unavailable" rather than old days as if current. `stamp.mjs` writes the precache list into `sw.js`.

**Weather:** all spots are fetched in one Open-Meteo request (comma-separated coordinates: 30 past days, today and 7 forecast days), cached for an hour per browser session.

**Why `stamp.mjs`:** GitHub Pages lets browsers cache files for 10 minutes. Without fingerprints, a visitor right after a deploy could get new code with old modules or data, and the app can break. `stamp.mjs` puts a content hash on every URL (an import map for modules, `window.ASSET_V` for data, plus `modulepreload` so modules download in parallel). `node --test` fails if you forget to run it.

- `fetch-weather.mjs` must be re-run whenever a spot's coordinates change. The browser never calls the archive API.
- `fetch-waterbodies.mjs` retries with backoff when Overpass is busy (HTTP 429/502/504 are common). **Manual fallback:** open https://overpass-turbo.eu, paste the query from the script (`QUERY`), Export → GeoJSON, save as `data/waterbodies.geojson`, then run `node scripts/fetch-waterbodies.mjs --from-file data/waterbodies.geojson` to tag features with `spotId` and drop the rest.
- Both files are optional: with no `weather-cache.json` the replay uses a deterministic synthetic series (labelled "Simulated weather"); with no `waterbodies.geojson` every spot is a circle marker.

### Current outline coverage

11 outlines for 10 spots (Lakeshore Park added). The other 14 spots are circle markers: Quarry Lakes, the shoreline and bay spots, the creeks, and ponds that are unnamed in OSM. The Quarry Lakes ponds are named "Horseshoe Lake", "Willow Slough" and so on in OSM, so the name query can't match them. The shoreline spots aren't single named water bodies. Lake Temescal also matches its "Sediment Detention Pond", and both get the same status. Lake Merritt uses `"osmExclude": "channel"` so the estuary channel isn't drawn as part of the lake. The query was widened beyond the original spec to cover the six spots added later.

### Spots added in December 2026

Ten public, dog-frequented places that have their own State Water Board records (matchers in `scripts/csv-to-status.mjs`, tested):
Shadow Cliffs Dog Area (Arroyo), Delta Coves, Franks Tract, Pittsburg Marina & Riverview Park, Wildcat Creek (Tilden), San Ramon Creek (Alamo), Briones Regional Park ponds, Sunol Wilderness ponds, Lakeshore Park (Newark) and Keller Beach (Miller/Knox).
Shadow Cliffs Arroyo and Keller Beach also carry the park district's 20 Dec 2026 "No advisory posted". Pins were checked against OSM and the report coordinates.
Left out on purpose: private ponds (HOA, golf courses, a livestock tank), water-project intakes (Clifton Court, West Canal), Los Vaqueros (no body contact allowed), and reports with no advisory or sign recorded (e.g. Las Trampas Creek, Aug 2026).

### Pin placement (checked 21 Dec 2026)

Every pin was checked against OpenStreetMap and against the coordinates in the State Water Board reports.
- Spots with an outline: the pin is inside the water (Lake Anza and Contra Loma were moved off the shore to a point well inside).
- Quarry Lakes: inside Horseshoe Lake. Berkeley Aquatic Park: inside North Lagoon. Discovery Bay: in a canal.
- Alameda: the state record is for the bay at **Alameda South Shore Beach** (Crown Beach), not a lagoon, so the spot was renamed, re-pinned to the reported location and typed `beach` (open water, so no "still water" point). Its id stays `alameda-lagoon` so printed QR codes keep working.
- Martinez Regional Shoreline is pinned on the shoreline park where it was reported; its matcher no longer picks up Hidden Valley Lake or Alhambra Creek.

## Official advisories (`data/status.json`)

Each spot has `history`, `historySource` and `advisories`. Each advisory record looks like this:

```json
{ "tier": "Danger|Warning|Caution|None", "label": "General awareness", "start": "2026-04-09", "end": null,
  "location": "case-1708", "detail": "Lago Los Osos…", "record": "Bloom report 5055",
  "source": "State Water Board record", "url": "https://data.ca.gov/dataset/…" }
```

`label` is optional, and park district snapshot records also carry `scope` and `checked`.

**Where the records come from**

1. **State Water Board bloom reports.** `scripts/csv-to-status.mjs` reads the CSV, keeps Alameda and Contra Costa rows, and matches them to spots with the `MATCHERS` table in the script. The tier is the recommended advisory. If none was recommended, it's the advisory sign the reporter saw posted. Labels like "General awareness" become non-tier records.
2. **East Bay Regional Park District postings.** These were copied by hand from https://ebparks.org/natural-resources/water-quality/blue-green-algae as a snapshot (`"scope": "all"`, `"checked": "2026-12-21"`). A snapshot replaces every older record for that spot.

**How records combine** (in `currentAdvisories()` in `js/status.js`). State records rarely have end dates, so the app follows the state map's logic:
- Within one case (`location`), the newest record replaces older ones. A "None" record clears the case.
- A closed case ends on its case end date, or on its last record if it has none.
- **A record with no end date stops counting one year after it starts** (`ADVISORY.maxAgeDays` in `js/config.js`), unless something newer replaces it first. State cases are often left "Open" for years, so an old Caution or Danger shouldn't stay up forever. Park district postings are a recent, hand-checked snapshot, so they normally fall well inside the year.
- Side effect for the summer 2026 replay: spots whose latest state record is from 2022–2024 (Lake Chabot, Lake Del Valle, Shinn Pond, Shadow Cliffs, Lake Temescal, Big Break, Berkeley Aquatic Park) show "No reports" during the replay, since the park district snapshot is only from 20 Dec 2026.
- Across cases, the most severe current record wins.

The card's **Official records** section lists every record up to the shown date and marks the ones "In force".

**To refresh**
**Automatic (state records):** `.github/workflows/refresh-data.yml` runs every Monday. It finds the current "FHAB Bloom Reports" CSV through the data.ca.gov API (`scripts/download-bloom-csv.mjs`, which refuses a truncated or unfamiliar file), rebuilds `data/status.json`, re-fingerprints, runs every test, and commits only if records changed. A failed test stops the deploy. Run it any time from the repo's Actions tab ("Run workflow").

**By hand (park district postings):** the EBRPD advisory page has no feed, so its snapshot records are still updated by hand. Do it at least monthly in bloom season (June–October): records with no end date stop counting after a year, but a stale "Danger" would show for up to that long.

To run the state refresh locally:

1. `node scripts/download-bloom-csv.mjs bloom-report.csv` (or download "FHAB Bloom Reports" from https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec; the file name changes with each export).
2. Run `node scripts/csv-to-status.mjs path/to/bloom-report.csv --write`. This replaces only the State Water Board records.
3. Check the park district page and update the `"scope": "all"` records and their `checked` date by hand.
4. To add a spot: add it to `data/spots.json` and add a matcher in `MATCHERS`. Then re-run all three scripts.

## Deploy

- **GitHub Pages:** push to `main`, then Settings → Pages → Deploy from branch → `main` / root.
- **Netlify:** drag the folder onto https://app.netlify.com/drop.

Then set `PUBLIC_URL` in `js/config.js` to the deployed address (e.g. `https://yourname.github.io/can-my-dog-swim-here/`). Printed QR codes then point at the live site even if you print from localhost. If you leave it empty, QR codes use whatever address the page is served from.

## Demo script (2 minutes)

**About the data:** advisories are real, and so is `data/weather-cache.json` (the 2026 Open-Meteo archive). Shinn Pond is under a real Caution all year, so the scripted story now uses **Lake Anza**, which has no advisory. Real 2026 weather at Lake Anza never reached a hot week (7-day average highs peaked at 77 °F), so steps 3–4 need **`?sim=1`**. The replay then uses the labelled synthetic summer with a 14–28 Jul heat wave.

Two real-data moments that need no simulation:
- **Contra Loma Reservoir** (Antioch) has no advisory but shows real "Bloom conditions" all summer: 7-day average highs up to 96 °F and no rain.
- **Martinez Regional Shoreline** goes from "No reports" on 1 July to **Danger** on 8 July 2026 (Bloom report 5193).

Rehearsal URL: `http://localhost:8000/?sim=1&debug=1`. Before each run, press "Clear my reports" in the debug panel.

1. Open the app (live mode). Map of the East Bay with coloured spots.
2. Search "Chabot" → Enter. The card shows **Danger**, posted by the park district, plus the official records and the history note about three dogs.
3. Turn on **Replay summer 2026**, set the slider to 1 July, open Lake Anza → "No reports" (the official record says no advisory).
4. Drag to 25 July → Lake Anza turns "Bloom conditions". The meter shows "Avg high 9x°F · No rain in 7 days · Still water" with the "Simulated weather" tag.
5. Tap "I see scum here", tick two signs, submit → Lake Anza turns "Caution" and the toast appears.
6. Tap the red "My dog went in" button → emergency steps with tap-to-call numbers.
7. Open Lake Chabot → "Print a warning sign" → print preview with QR. Hold up a pre-printed copy (print it from `?spot=lake-chabot&sign=1` on the deployed site) and scan it live.

## Brand ("Lakeside")

| Token | Hex | Used for |
|---|---|---|
| Lake ink | `#0B2E3F` | Top bar, text, outlines, the sticker-button "lip" |
| Paper | `#FBF6EA` | Sheets, cards, legend |
| Tennis ball | `#D4EE4A` | Main actions, focus rings, "Replay" when on. **Never a status.** |
| Caramel | `#C8834A` | The dog in the logo, list markers |
| Lake blue | `#2F7FA8` | Water in the logo, rain drops in the chart |

- **Status colours belong to status.** Red, orange, amber and grey only ever mean an advisory tier, and nothing green-ish ever means "safe".
- **Type:** Bricolage Grotesque (Google Fonts) for headings and the wordmark; the system font for body text.
- **Signature motif:** the wave line. It's the top bar's bottom edge, the section dividers, the sheet grip and the line along the bottom of each status block.
- **Logo:** a dog's head just above the water on a tennis-ball badge (`favicon.svg`; inlined in `index.html`).
- **Icons:** one 24 px line set in `js/icons.js`. No emoji; a test checks the card for them.
- **Map:** OpenStreetMap tiles, desaturated and warmed with a CSS filter on the tile layer only, so the status colours carry the map.

## Data sources

- California State Water Board, Surface Water – Freshwater Harmful Algal Blooms, "FHAB Bloom Reports CSV", export of 18 Dec 2026 (data.ca.gov): https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec
- California HABs portal: https://mywaterquality.ca.gov/habs/ (report a bloom: https://mywaterquality.ca.gov/habs/bloom-report/, hotline 1-844-729-6466)
- East Bay Regional Park District, blue-green algae (posted advisories checked 21 Dec 2026): https://ebparks.org/natural-resources/water-quality/blue-green-algae
- Weather: Open-Meteo (https://open-meteo.com/), forecast and historical archive APIs
- Map tiles and water body outlines: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright)
- Emergency guidance: Cornell Riney Canine Health Center, WSU Veterinary Hospital, CDC (harmful algal blooms and pets)
- History notes: news sources for the original 8 spots (ABC7, NBC Bay Area, KOGO). For the 6 added spots, the notes summarise State Water Board records.

## Next 7 days outlook (`js/outlook.js`)

A weather outlook, not a bloom forecast. It never changes a spot's status. Shown on live weather only (not in the replay).

- **Conditions score, forward.** The app's 0–4 "Bloom conditions" score is computed on the 7 days ending each forecast day (past days plus the Open-Meteo forecast), so the outlook and the meter always follow the same rules. The headline compares the week's highest projected score with today's: "build", "about the same", or "ease a little, but blooms can still linger".
- **Estimated water temperature.** No lake temperatures are published for these spots, so the surface water is modelled as following the daily mean air temperature with a lag: `Tw[d] = Tw[d-1] + k·(Tair[d] − Tw[d-1])`, `k = 0.15`/day, warmed up on the past 30 days. It's a rough estimate and says so on the card.
- **Temperature growth potential.** The Cardinal Temperature Model with Inflection (Rosso et al. 1993) turns that water temperature into how fast cyanobacteria can grow, from 0 to 1 of their top speed. Cardinal temperatures are approximate lab values for *Microcystis*: 10 °C (no growth), 29 °C (fastest), 40 °C (no growth). Below 10% the card says growth is slow but existing blooms and toxins can last, never "0%".
- **What it can't do.** Without nutrient levels or measurements of how much algae is in the water, nobody can project how big a bloom will get. The card says this in plain words.

All numbers are in `OUTLOOK` in `js/config.js`; tests are in `tests/outlook.test.mjs`.

## How the status is decided

Every number lives in `js/config.js`. The logic is in `js/status.js` (pure functions, unit-tested).

1. An official advisory in force on the date → its tier (Danger > Warning > Caution). See "How records combine" above.
2. Otherwise, a neighbour report within the last 7 days → **Caution**.
3. Otherwise, a weather score ≥ 3 → **Bloom conditions**. The score has four points: +1 if the 7-day average high is ≥ 80 °F, +1 more if it's ≥ 90 °F, +1 if rain totals < 0.1 in, and +1 for still water.
4. Otherwise → **No reports** (never "safe").

Neighbour reports and weather can raise a status but never lower an official one.

## Choices made (deviations and simplifications)

- **Caution text colour:** Caution uses near-black text on orange, because white on `#ea580c` fails WCAG AA (3.6:1). A unit test checks contrast for every tier.
- **Weather windows:** replay uses the 7 days ending on the slider date. Live mode uses the 7 past days, excluding today.
- **Simulate heat wave:** in replay it swaps in the synthetic summer. In live mode it uses 7 hot, dry days ending today.
- **Seed coordinates:** the seed coordinates were checked against the OSM outlines. Lake Chabot, Shinn Pond, Lake Del Valle and Shadow Cliffs were 0.9–2.5 km off and were moved to a point inside each lake. Quarry Lakes was moved to the park.
- **Reports:** reports live in localStorage on this device only. Photos stay in memory and are never stored.
- **Offline:** the emergency screen is static HTML and needs no network once the page has loaded. There is no service worker, so a first visit with no connection won't load at all.
- **Extra files:** `.claude/launch.json` is a local preview config and is safe to delete.
