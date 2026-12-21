#!/usr/bin/env node
// Pull water body outlines from OpenStreetMap (Overpass API) -> data/waterbodies.geojson
// Usage:
//   node scripts/fetch-waterbodies.mjs                 # query Overpass
//   node scripts/fetch-waterbodies.mjs --from-file x   # use an overpass-turbo GeoJSON export instead
// Node 18+, no dependencies. Data © OpenStreetMap contributors (ODbL).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const QUERY = `[out:json][timeout:25];
(
  way["natural"="water"]["name"~"Chabot|Shinn|Quarry|Del Valle|Shadow Cliffs|Temescal|Anza|Big Break|Contra Loma|Merritt|Aquatic Park|Lakeshore Park"](37.45,-122.35,38.05,-121.55);
  relation["natural"="water"]["name"~"Chabot|Shinn|Quarry|Del Valle|Shadow Cliffs|Temescal|Anza|Big Break|Contra Loma|Merritt|Aquatic Park|Lakeshore Park"](37.45,-122.35,38.05,-121.55);
);
out geom;`;

const ring = (geom) => {
  const pts = (geom || []).map((p) => [p.lon, p.lat]);
  if (pts.length < 3) return null;
  const [a, b] = [pts[0], pts.at(-1)];
  if (a[0] !== b[0] || a[1] !== b[1]) pts.push([...a]);
  return pts.length >= 4 ? pts : null;
};

/** Overpass element -> GeoJSON Feature (or null). Inner holes are ignored for the demo. */
export function toFeature(el) {
  let geometry = null;
  if (el.type === 'way') {
    const r = ring(el.geometry);
    if (r) geometry = { type: 'Polygon', coordinates: [r] };
  } else if (el.type === 'relation') {
    const outers = (el.members || []).filter((m) => m.role === 'outer').map((m) => ring(m.geometry)).filter(Boolean);
    if (outers.length) geometry = { type: 'MultiPolygon', coordinates: outers.map((r) => [r]) };
  }
  if (!geometry) return null;
  return { type: 'Feature', properties: { name: el.tags?.name || '', osmId: `${el.type}/${el.id}` }, geometry };
}

/** Case-insensitive "includes" match of an OSM name against spots' osmName. Empty osmName never matches;
 *  names matching a spot's optional osmExclude pattern are skipped. */
export function matchSpot(name, spots) {
  const n = String(name || '').toLowerCase().trim();
  if (!n) return null;
  for (const s of spots) {
    const o = String(s.osmName || '').toLowerCase().trim();
    if (s.osmExclude && new RegExp(s.osmExclude, 'i').test(n)) continue;
    if (o && (n.includes(o) || o.includes(n))) return s.id;
  }
  return null;
}

async function main() {
  const spots = JSON.parse(await readFile(join(root, 'data/spots.json'), 'utf8'));
  const fromIdx = process.argv.indexOf('--from-file');
  let features;
  if (fromIdx !== -1) {
    const file = resolve(process.argv[fromIdx + 1] || join(root, 'data/waterbodies.geojson'));
    const gj = JSON.parse(await readFile(file, 'utf8'));
    features = (gj.features || []).filter((f) => f.geometry && /Polygon/.test(f.geometry.type))
      .map((f) => ({ type: 'Feature', properties: { name: f.properties?.name || '', osmId: f.properties?.['@id'] || f.id || '' }, geometry: f.geometry }));
  } else {
    // Overpass is often busy (HTTP 429/502/504): retry with exponential backoff.
    let r;
    for (let attempt = 0; attempt < 4; attempt++) {
      r = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'can-my-dog-swim-here-demo' },
        body: 'data=' + encodeURIComponent(QUERY),
      });
      if (r.ok || ![429, 502, 503, 504].includes(r.status)) break;
      const wait = 5000 * 2 ** attempt;
      console.log(`Overpass busy (HTTP ${r.status}); retrying in ${wait / 1000}s...`);
      await new Promise((res) => setTimeout(res, wait));
    }
    if (!r.ok) throw new Error(`Overpass HTTP ${r.status}. Try the manual fallback in README.`);
    const j = await r.json();
    features = j.elements.map(toFeature).filter(Boolean);
  }

  const counts = Object.fromEntries(spots.map((s) => [s.id, 0]));
  const kept = [];
  for (const f of features) {
    const spotId = matchSpot(f.properties.name, spots);
    if (!spotId) { console.log(`  dropped: ${f.properties.name} (${f.properties.osmId})`); continue; }
    f.properties.spotId = spotId;
    counts[spotId] += 1;
    kept.push(f);
  }
  await writeFile(join(root, 'data/waterbodies.geojson'), JSON.stringify({ type: 'FeatureCollection', features: kept }) + '\n');
  for (const [id, n] of Object.entries(counts)) console.log(`${id.padEnd(16)} ${n} feature(s)${n ? '' : '  -> circle marker fallback'}`);
  console.log(`Wrote data/waterbodies.geojson (${kept.length} features).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
