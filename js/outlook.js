// 7-day bloom-conditions outlook. Pure maths, no DOM, no network. Numbers live in config.js (OUTLOOK).
//
// 1. Water temperature: surface water follows the daily mean air temperature with a lag
//    (first-order relaxation, Tw[d] = Tw[d-1] + k (Tair[d] - Tw[d-1])). A rough estimate: no lake
//    temperatures are published for these spots.
// 2. Growth potential: the Cardinal Temperature Model with Inflection (Rosso et al. 1993) gives how
//    fast cyanobacteria can grow at that water temperature, from 0 (none) to 1 (their best).
//    It says nothing about how much algae is in the water.
// 3. Conditions score: the app's existing 0-4 score (weatherScore) on the 7 days ending each
//    forecast day, so the outlook and "Bloom conditions this week" always use the same rules.
import { OUTLOOK, WEATHER } from './config.js';
import { weatherScore } from './status.js';

const fToC = (f) => (f - 32) * 5 / 9;
const meanAir = (d) => (Number.isFinite(d.tmeanF) ? d.tmeanF : d.tmaxF - 12);

/** [{date, waterF}] for each day, warmed up from the mean of the first week. */
export function estimateWaterTemps(days, k = OUTLOOK.waterK) {
  if (!days.length) return [];
  const first = days.slice(0, 7);
  let tw = first.reduce((s, d) => s + meanAir(d), 0) / first.length;
  return days.map((d, i) => {
    if (i > 0) tw += k * (meanAir(d) - tw);   // day 0 is the warm-up value itself
    return { date: d.date, waterF: tw };
  });
}

/** CTMI growth rate relative to the optimum, 0..1, for a water temperature in °C. */
export function growthPotential(tC, { tMinC, tOptC, tMaxC } = OUTLOOK) {
  if (!(tC > tMinC && tC < tMaxC)) return 0;
  const num = (tC - tMaxC) * (tC - tMinC) ** 2;
  const den = (tOptC - tMinC) * ((tOptC - tMinC) * (tC - tOptC) - (tOptC - tMaxC) * (tOptC + tMinC - 2 * tC));
  return Math.max(0, Math.min(1, num / den));
}

/** The existing conditions score on the 7 days ending each forecast day. */
export function projectScores(past, forecast, waterType) {
  const all = [...past, ...forecast];
  return forecast.map((d, i) => {
    const end = past.length + i + 1;
    return { date: d.date, score: weatherScore(all.slice(Math.max(0, end - WEATHER.windowDays), end), waterType).score };
  });
}

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (iso) => WD[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/**
 * history: past days (oldest first, at least 7), forecast: today onward.
 * Returns null when there isn't enough data. Never lowers or replaces an official status.
 */
export function buildOutlook({ history, forecast, waterType }) {
  if (!history || history.length < WEATHER.windowDays || !forecast || forecast.length < OUTLOOK.days) return null;
  const fc = forecast.slice(0, OUTLOOK.days);
  const past = history.slice(-WEATHER.windowDays);
  const now = weatherScore(past, waterType).score;
  const proj = projectScores(past, fc, waterType);
  const water = estimateWaterTemps([...history, ...fc]).slice(-fc.length);
  const peak = Math.max(...proj.map((p) => p.score));
  const trend = peak > now ? 'more' : peak < now ? 'less' : 'same';
  const firstBloom = proj.find((p) => p.score >= WEATHER.bloomScore);
  const firstBloomDay = firstBloom && now < WEATHER.bloomScore ? firstBloom.date : null;

  const headline = {
    more: 'Conditions for blooms are forecast to build this week.',
    same: 'Conditions for blooms look about the same as this week.',
    less: 'Conditions for blooms ease a little, but blooms can still linger for weeks.',
  }[trend] + (firstBloomDay ? ` Bloom conditions likely from ${weekday(firstBloomDay)}.` : '');

  const days = fc.map((d, i) => ({
    date: d.date, weekday: weekday(d.date), tmaxF: d.tmaxF, rainIn: d.rainIn,
    score: proj[i].score, waterF: water[i].waterF, growth: growthPotential(fToC(water[i].waterF)),
  }));
  return { trend, headline, now, peak, firstBloomDay, days };
}
