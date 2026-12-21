# Can My Dog Swim Here?

A mobile-first web app that tells dog owners in California's East Bay (Alameda and Contra Costa counties) whether a lake, pond or lagoon has a toxic blue-green algae (cyanobacteria) risk, and what to do about it. Toxic algae can kill a dog within 15 to 20 minutes, there is no antidote, and you can't tell a toxic bloom by looking. Official data exists but is spread across agency sites built for water managers. This app combines **official advisories + weather-driven bloom risk + neighbour reports** into one dog-specific status per water body, with a one-tap emergency screen and a printable QR warning sign for any pond.

**The app never says "safe".** The lowest status is "No reports", always paired with "That doesn't mean safe. Look before your dog goes in."

> ⚠️ **Demo data.** Every advisory in `data/status.json` marked `"demo": true` is a **placeholder** for the summer 2026 replay. The UI tags these "Demo data". Replace them with real entries before presenting (see "Updating official advisories"). The `history` notes are real and sourced.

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

Both are Node 18+ with no dependencies.

```bash
node scripts/fetch-weather.mjs       # Open-Meteo archive, 24 Jun–31 Aug 2026 → data/weather-cache.json
node scripts/fetch-waterbodies.mjs   # OpenStreetMap outlines via Overpass → data/waterbodies.geojson
```

- `fetch-weather.mjs` must be re-run whenever a spot's coordinates change. The browser never calls the archive API.
- `fetch-waterbodies.mjs` retries with backoff when Overpass is busy (HTTP 429/502/504 are common). **Manual fallback:** open https://overpass-turbo.eu, paste the query from the script (`QUERY`), Export → GeoJSON, save as `data/waterbodies.geojson`, then run `node scripts/fetch-waterbodies.mjs --from-file data/waterbodies.geojson` to tag features with `spotId` and drop the rest.
- Both files are optional: with no `weather-cache.json` the replay uses a deterministic synthetic series (labelled "Simulated weather"); with no `waterbodies.geojson` every spot is a circle marker.

### Current outline coverage

7 outlines for 6 spots. **Quarry Lakes** and **Alameda South Shore Lagoon** stay as circle markers. The Quarry Lakes ponds are named "Horseshoe Lake", "Willow Slough" and so on in OSM, so the spec's name query can't match them. Lake Temescal also matches its "Sediment Detention Pond"; both get the same status.

## Updating official advisories (`data/status.json`)

Shape: `{ "<spotId>": { "history", "historySource", "advisories": [ { "tier": "Danger|Warning|Caution", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD", "source", "url", "demo" } ] } }`

1. Download the State Water Board bloom reports CSV (do **not** fetch it from the browser):
   https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec/resource/c6a36b91-ad38-4611-8750-87ee99e497dd/download/bloom-report.csv
2. Filter to Alameda and Contra Costa counties, June–September 2026, and match water body names to the spot ids in `data/spots.json`.
3. Cross-check against the East Bay Regional Park District status page: https://ebparks.org/natural-resources/water-quality/blue-green-algae
4. For each real advisory, add an entry with the official tier, dates, source and URL, and **remove `"demo": true`** (or set it to `false`). Delete the placeholder entries.

`scripts/csv-to-status.mjs` (the optional helper in the spec) **was not written**: the CSV was not available locally, and the spec says not to guess its column names. Write it once you have the file and have checked its header.

## Deploy

- **GitHub Pages:** push to `main`, then Settings → Pages → Deploy from branch → `main` / root.
- **Netlify:** drag the folder onto https://app.netlify.com/drop.

Then set `PUBLIC_URL` in `js/config.js` to the deployed address (e.g. `https://yourname.github.io/can-my-dog-swim-here/`). Printed QR codes then point at the live site even if you print from localhost. If you leave it empty, QR codes use whatever address the page is served from.

## Demo script (2 minutes)

**Important about the weather:** `data/weather-cache.json` holds the **real** 2026 Open-Meteo archive. Real summer 2026 doesn't follow the scripted story: no week at Shinn Pond averages 90 °F, and there were light showers. For the scripted story, open the app with **`?sim=1`** (or press "Simulate heat wave" in `?debug=1`). The replay then uses the labelled synthetic summer with a 14–28 Jul heat wave. Without it, the real data still shows "Bloom conditions" at Lake Del Valle and Shadow Cliffs in mid-July.

Rehearsal URL: `http://localhost:8000/?sim=1&debug=1`. Before each run, press "Clear my reports" in the debug panel.

1. Open the app (live mode). Map of the East Bay with coloured spots.
2. Search "Chabot" → Enter. The card shows the status, source and the history note about three dogs.
3. Turn on **Replay summer 2026**, set the slider to 1 July, open Shinn Pond → "No reports".
4. Drag to 25 July → Shinn Pond turns "Bloom conditions". The meter shows "Avg high 9x°F · No rain in 7 days · Still water" with the "Simulated weather" tag.
5. Tap "I see scum here", tick two signs, submit → Shinn Pond turns "Caution" and the toast appears.
6. Tap the red "My dog went in" button → emergency steps with tap-to-call numbers.
7. Open Lake Chabot → "Print a warning sign" → print preview with QR. Hold up a pre-printed copy (print it from `?spot=lake-chabot&sign=1` on the deployed site) and scan it live.

## Data sources

- California State Water Board, Surface Water – Freshwater Harmful Algal Blooms, bloom reports (data.ca.gov): https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec
- California HABs portal: https://mywaterquality.ca.gov/habs/ (report a bloom: https://mywaterquality.ca.gov/habs/bloom-report/, hotline 1-844-729-6466)
- East Bay Regional Park District, blue-green algae: https://ebparks.org/natural-resources/water-quality/blue-green-algae
- Weather: Open-Meteo (https://open-meteo.com/), forecast and historical archive APIs
- Map tiles and water body outlines: © OpenStreetMap contributors (https://www.openstreetmap.org/copyright)
- Emergency guidance: Cornell Riney Canine Health Center, WSU Veterinary Hospital, CDC (harmful algal blooms and pets)
- History notes: sources linked per spot in `data/status.json` (ABC7, NBC Bay Area, KOGO)

## How the status is decided

Every number lives in `js/config.js`. The logic is in `js/status.js` (pure functions, unit-tested).

1. An official advisory active on the date → its tier (Danger > Warning > Caution).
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
