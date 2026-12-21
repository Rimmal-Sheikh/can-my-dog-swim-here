#!/usr/bin/env node
// Pre-fetch Open-Meteo archive weather for every spot for the summer 2026 replay.
// Usage: node scripts/fetch-weather.mjs   (Node 18+, no dependencies)
// Writes data/weather-cache.json: { "<spotId>": [ { date, tmaxF, rainIn }, ... ], ... }
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const START = '2026-06-24';
const END = '2026-08-31';

const url = (lat, lng) =>
  `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lng}` +
  `&start_date=${START}&end_date=${END}&daily=temperature_2m_max,precipitation_sum` +
  '&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=America%2FLos_Angeles';

const spots = JSON.parse(await readFile(join(root, 'data/spots.json'), 'utf8'));
const out = {};
for (const spot of spots) {
  try {
    const r = await fetch(url(spot.lat, spot.lng), { headers: { 'User-Agent': 'can-my-dog-swim-here-demo' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const series = j.daily.time.map((date, i) => ({
      date,
      tmaxF: j.daily.temperature_2m_max[i],
      rainIn: j.daily.precipitation_sum[i] ?? 0,
    })).filter((d) => Number.isFinite(d.tmaxF));
    out[spot.id] = series;
    const hot = series.filter((d) => d.tmaxF >= 90).length;
    console.log(`${spot.id.padEnd(16)} ${series.length} days, ${hot} days >= 90°F, rain total ${series.reduce((s, d) => s + d.rainIn, 0).toFixed(2)} in`);
  } catch (e) {
    console.warn(`${spot.id}: failed (${e.message}); the app will use simulated weather for it`);
  }
  await new Promise((res) => setTimeout(res, 300)); // be polite to the free API
}
await writeFile(join(root, 'data/weather-cache.json'), JSON.stringify(out, null, 0) + '\n');
console.log(`Wrote data/weather-cache.json with ${Object.keys(out).length}/${spots.length} spots.`);
