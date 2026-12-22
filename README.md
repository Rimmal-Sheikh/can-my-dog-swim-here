# Can My Dog Swim Here?

A map of toxic algae risk for dogs at 24 lakes, ponds, creeks and beaches in California's East Bay.

**Live:** https://rimmal-sheikh.github.io/can-my-dog-swim-here/

Each spot combines official advisories, recent weather and neighbour reports into one status. There is also an emergency screen, a printable QR warning sign and a 7-day outlook. After the first visit it works offline.

The app never says "safe". The lowest status is "No reports".

## Run

Static site with no build step, backend or API keys.

```bash
python3 -m http.server 8000   # then open http://localhost:8000
node --test                   # Node 20+
```

| URL parameter | Effect |
|---|---|
| `?spot=lake-chabot` | Opens a spot (used by the QR codes) |
| `?spot=lake-chabot&sign=1` | Opens its printable sign |
| `?replay=2026-07-25` | Replays summer 2026 from that date |
| `?sim=1` | Uses simulated weather in the replay |
| `?debug=1` | Shows the debug panel |

## How status is decided

The first match wins:

1. **Danger, Warning or Caution:** an official advisory is in force.
2. **Caution:** a neighbour report in the last 7 days. Reports are stored only on the device that made them.
3. **Bloom conditions:** a weather score of 3 or more out of 4. One point each for a 7-day average high of at least 80 °F, an average of at least 90 °F, under 0.1 in of rain, and still water.
4. **No reports.**

Thresholds are in `js/config.js` and the logic is in `js/status.js`.

## Official advisories

Records are in `data/status.json`.

- The newest record in a state case replaces older ones. Across cases, the most severe wins.
- A park district posting replaces all older records for that spot.
- A record with no end date expires after one year.

**State Water Board:** `.github/workflows/refresh-data.yml` updates these every Monday and commits only if records changed and tests pass.

**East Bay Regional Park District:** there is no feed, so these are copied by hand from the [advisory page](https://ebparks.org/natural-resources/water-quality/blue-green-algae). Last checked 21 Dec 2026. To update, edit the `"scope": "all"` records and their `checked` date.

## 7-day outlook

The outlook runs the weather score on the Open-Meteo forecast. It never changes a spot's status.

- **Water temperature** is estimated from air temperature with a lag: `Tw += 0.15 × (Tair − Tw)` per day. It has not been checked against lake measurements.
- **Growth rate** uses the CTMI curve (Rosso et al. 1993) with approximate values for *Microcystis*: none below 10 °C, fastest at 29 °C, none above 40 °C.

It does not predict bloom size, which would need nutrient and algae measurements.

## Scripts

```bash
node scripts/download-bloom-csv.mjs bloom-report.csv      # latest state CSV
node scripts/csv-to-status.mjs bloom-report.csv --write   # CSV to data/status.json
node scripts/fetch-weather.mjs                            # summer 2026 weather for the replay
node scripts/fetch-waterbodies.mjs                        # OpenStreetMap outlines
node scripts/stamp.mjs                                    # run before every deploy
```

`stamp.mjs` adds content hashes to asset URLs so browsers never mix old and new files. Tests fail if it is out of date.

**To add a spot:** add it to `data/spots.json`, add a matcher to `MATCHERS` in `csv-to-status.mjs`, then run the scripts above in order.

**If Overpass is down:** run the `QUERY` from `fetch-waterbodies.mjs` at https://overpass-turbo.eu, export GeoJSON to `data/waterbodies.geojson`, then run `node scripts/fetch-waterbodies.mjs --from-file data/waterbodies.geojson`.

## Deploy

Push to `main`; GitHub Pages serves the root. For another host, set `PUBLIC_URL` in `js/config.js` so QR codes point to it.

## Sources

- [State Water Board FHAB Bloom Reports](https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec)
- [East Bay Regional Park District](https://ebparks.org/natural-resources/water-quality/blue-green-algae)
- Weather: [Open-Meteo](https://open-meteo.com/)
- Map and outlines: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Emergency guidance: Cornell Riney Canine Health Center, WSU Veterinary Hospital, CDC
- History notes: State Water Board records, ABC7, NBC Bay Area, KOGO
