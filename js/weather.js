// Weather: live Open-Meteo (cached 1 h), replay from data/weather-cache.json,
// and a deterministic synthetic fallback so the demo never breaks.
import { assetUrl } from './assets.js';
import { WEATHER, DATES } from './config.js';
import { addDays, daysBetween } from './status.js';

// ---------- pure helpers (unit tested) ----------

/**
 * Deterministic synthetic daily series for the replay period (no Math.random).
 * Mild with regular light rain, except a hot, dry spell (88-96 °F, no rain)
 * from DATES.heatWaveStart to DATES.heatWaveEnd.
 */
export function syntheticSeries(spotIndex, { allHot = false } = {}) {
  const out = [];
  const n = daysBetween(DATES.weatherCacheStart, DATES.replayEnd);
  for (let i = 0; i <= n; i++) {
    const date = addDays(DATES.weatherCacheStart, i);
    const hot = allHot || (date >= DATES.heatWaveStart && date <= DATES.heatWaveEnd);
    let tmaxF, rainIn;
    if (hot) {
      tmaxF = 88 + ((i * 7 + spotIndex * 5) % 9);            // 88..96
      rainIn = 0;
    } else {
      tmaxF = 74 + 5 * Math.sin((2 * Math.PI * (i + 3 * spotIndex)) / 11) + (spotIndex % 3); // ~69..81
      rainIn = (i + spotIndex) % 5 === 0 ? 0.12 + ((i + spotIndex) % 3) * 0.04 : 0; // a wet day every 5 days
    }
    out.push({ date, tmaxF: Math.round(tmaxF * 10) / 10, rainIn: Math.round(rainIn * 100) / 100 });
  }
  return out;
}

/** Debug "Simulate heat wave": 7 hot, dry synthetic days ending on any date (works in live mode too). */
export function heatWaveWindow(asOf, spotIndex, windowDays = WEATHER.windowDays) {
  return Array.from({ length: windowDays }, (_, k) => {
    const i = k - (windowDays - 1);
    return { date: addDays(asOf, i), tmaxF: 88 + (((i + 50) * 7 + spotIndex * 5) % 9), rainIn: 0 };
  });
}

/** The `windowDays` days ending on asOf (inclusive), or null if the series doesn't cover them. */
export function windowEnding(series, asOf, windowDays = WEATHER.windowDays) {
  if (!Array.isArray(series)) return null;
  const start = addDays(asOf, -(windowDays - 1));
  const w = series.filter((d) => d.date >= start && d.date <= asOf);
  return w.length === windowDays ? w : null;
}

/** Today's date in the app's time zone, as YYYY-MM-DD. */
export function todayISO() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: DATES.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

// ---------- replay ----------
let replayCache = null;

export async function loadWeatherCache() {
  if (replayCache) return replayCache;
  try {
    const r = await fetch(assetUrl('data/weather-cache.json'));
    if (!r.ok) throw new Error(String(r.status));
    replayCache = await r.json();
  } catch {
    replayCache = {};
  }
  return replayCache;
}

/** Replay weather for one spot: cached archive data, else labelled synthetic data. */
export function replayWeather(spotId, spotIndex, asOf, { forceSynthetic = false } = {}) {
  if (!forceSynthetic) {
    const days = windowEnding(replayCache && replayCache[spotId], asOf);
    if (days) return { days, simulated: false, source: 'Open-Meteo archive' };
  }
  const days = windowEnding(syntheticSeries(spotIndex, { allHot: false }), asOf);
  return { days, simulated: true, source: 'Simulated weather' };
}

// ---------- live: one request for every spot ----------
const BATCH_KEY = 'cmdsh.wx.batch.v2';   // v2: adds history + forecast
let memBatch = null;

/** One Open-Meteo URL for all spots (comma-separated coordinates). */
export function batchWeatherUrl(spots) {
  const lats = spots.map((s) => s.lat).join(',');
  const lngs = spots.map((s) => s.lng).join(',');
  return WEATHER.liveUrl(lats, lngs);
}

/** Split an Open-Meteo reply (array for many locations, object for one) into { [spotId]: value|null }. */
export function splitBatchWeather(json, spots, today) {
  const list = Array.isArray(json) ? json : [json];
  const out = {};
  spots.forEach((spot, i) => {
    out[spot.id] = list.length === spots.length ? toValue(list[i], today) : null;
  });
  return out;
}

function toValue(j, today) {
  try {
    const mean = j.daily.temperature_2m_mean || [];
    const all = j.daily.time.map((date, i) => ({
      date, tmaxF: j.daily.temperature_2m_max[i], rainIn: j.daily.precipitation_sum[i] ?? 0,
      ...(Number.isFinite(mean[i]) ? { tmeanF: mean[i] } : {}),
    })).filter((d) => Number.isFinite(d.tmaxF));
    const history = all.filter((d) => d.date < today);
    const days = history.slice(-WEATHER.windowDays);
    if (days.length < WEATHER.windowDays) return null;
    const forecast = all.filter((d) => d.date >= today).slice(0, 7);   // today + 6: the outlook
    return { days, history, forecast, simulated: false, source: 'Open-Meteo' };
  } catch {
    return null;
  }
}

/** Live 7 past days for every spot in ONE request. Returns { [spotId]: value|null } (null = unavailable). */
export async function liveWeatherAll(spots) {
  const ids = spots.map((s) => s.id).join(',');
  const now = Date.now();
  const hit = memBatch || readSession(BATCH_KEY);
  if (hit && hit.ids === ids && now - hit.t < WEATHER.liveCacheMs) { memBatch = hit; return hit.value; }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    const r = await fetch(batchWeatherUrl(spots), { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) throw new Error(String(r.status));
    const value = splitBatchWeather(await r.json(), spots, todayISO());
    if (Object.values(value).some(Boolean)) {
      memBatch = { t: now, ids, value };
      try { sessionStorage.setItem(BATCH_KEY, JSON.stringify(memBatch)); } catch { /* private mode */ }
    }
    return value;
  } catch {
    return Object.fromEntries(spots.map((s) => [s.id, null])); // caller shows "Weather unavailable right now"
  }
}

function readSession(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}
