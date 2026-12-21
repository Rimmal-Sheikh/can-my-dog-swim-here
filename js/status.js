// Pure status logic. No DOM, no network. All numbers come from config.js.
import { TIER_ORDER, WEATHER, COMMUNITY, COPY, ADVISORY } from './config.js';

// ---------- dates: 'YYYY-MM-DD' strings, handled in UTC so time zones can't shift them ----------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const toUTC = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const fromUTC = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, n) => fromUTC(toUTC(iso) + n * 86400000);
/** whole days from a to b (b - a) */
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
/** "20 Jul 2026" */
export const fmtDate = (iso) => { const d = new Date(toUTC(iso)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
/** "Tue 14 Jul 2026" */
export const fmtDateLong = (iso) => `${WEEKDAYS[new Date(toUTC(iso)).getUTCDay()]} ${fmtDate(iso)}`;

const rank = (tier) => TIER_ORDER.indexOf(tier); // lower = more severe

// ---------- weather score ----------
/**
 * days: array of { date, tmaxF, rainIn } for the 7 days ending on asOf.
 * Returns { score 0-4, reasons: string[], avgHighF, totalRainIn }.
 */
export function weatherScore(days, waterType) {
  let score = 0;
  const reasons = [];
  const valid = (days || []).filter((d) => Number.isFinite(d.tmaxF));
  const avg = valid.length ? valid.reduce((s, d) => s + d.tmaxF, 0) / valid.length : null;
  const rain = (days || []).reduce((s, d) => s + (Number.isFinite(d.rainIn) ? d.rainIn : 0), 0);

  if (avg !== null && avg >= WEATHER.hotF) {
    score += 1;
    if (avg >= WEATHER.veryHotF) score += 1;
    reasons.push(`Avg high ${Math.round(avg)}°F this week`);
  }
  if (days && days.length && rain < WEATHER.dryIn) {
    score += 1;
    reasons.push(rain === 0 ? `No rain in ${days.length} days` : `Only ${rain.toFixed(2)} in of rain this week`);
  }
  if (WEATHER.stillWaterTypes.includes(waterType)) {
    score += 1;
    reasons.push('Still water');
  }
  return { score, reasons, avgHighF: avg, totalRainIn: rain };
}

// ---------- official records ----------
/**
 * The official records in force on asOf.
 * - A record applies from `start`, until `end` if given (state records usually have none).
 * - Records share a `location` (e.g. a state case id): the newest one there replaces older ones,
 *   even if it is less severe or says "None".
 * - A record with scope "all" (a park-district snapshot of everything posted on a date)
 *   replaces every older record for the spot.
 * Records without a location are independent.
 */
export function currentAdvisories(advisories, asOf) {
  let live = advisories.filter((a) => a.start && a.start <= asOf && (a.end
    ? asOf <= a.end
    : daysBetween(a.start, asOf) <= ADVISORY.maxAgeDays));   // open-ended records expire after a year
  const snap = live.filter((a) => a.scope === 'all').map((a) => a.start).sort().at(-1);
  if (snap) live = live.filter((a) => a.start >= snap);
  const byLoc = new Map();
  live.forEach((a, i) => {
    const key = a.location ? `loc:${a.location}` : `idx:${i}`;
    const prev = byLoc.get(key);
    if (!prev || a.start > prev[0].start) byLoc.set(key, [a]);
    else if (a.start === prev[0].start) prev.push(a);
  });
  return [...byLoc.values()].flat();
}

// ---------- status ----------
/**
 * Precedence: active official advisory > recent community report (Caution) >
 * weather score >= 3 (Bloom conditions) > No reports. Never "safe".
 */
export function getStatus({ spotId, asOf, advisories = [], communityReports = [], weatherDays = null, waterType }) {
  const weather = weatherDays && weatherDays.length ? weatherScore(weatherDays, waterType) : null;

  // 1. official advisories current on asOf
  const current = currentAdvisories(advisories, asOf);
  const active = current
    .filter((a) => rank(a.tier) !== -1 && a.tier !== 'Bloom conditions' && a.tier !== 'No reports')
    .sort((a, b) => rank(a.tier) - rank(b.tier) || (a.start < b.start ? 1 : -1));
  if (active.length) {
    const a = active[0];
    return {
      tier: a.tier,
      reason: `${a.tier} advisory · ${a.source} · ${a.checked ? `posted as of ${fmtDate(a.checked)}` : `${a.end ? '' : 'since '}${fmtDate(a.start)}`}`,
      sourceLabel: a.source,
      sourceUrl: a.url || null,
      isDemo: !!a.demo,
      weather,
      kind: 'official',
    };
  }
  // the latest official word may be "no advisory": keep it for the No reports reason
  const officialNone = current.filter((a) => a.tier === 'None').sort((a, b) => (a.start < b.start ? 1 : -1))[0] || null;

  // 2. community report within the last N days (inclusive), not in the future
  const recent = communityReports
    .filter((r) => r.spotId === spotId)
    .map((r) => ({ ...r, ago: daysBetween(r.date, asOf) }))
    .filter((r) => r.ago >= 0 && r.ago <= COMMUNITY.windowDays)
    .sort((a, b) => a.ago - b.ago);
  if (recent.length) {
    const r = recent[0];
    const when = r.ago === 0 ? 'today' : r.ago === 1 ? '1 day ago' : `${r.ago} days ago`;
    return {
      tier: 'Caution',
      reason: `Reported by a neighbour · ${when}`,
      sourceLabel: 'Neighbour report',
      sourceUrl: null,
      isDemo: false,
      weather,
      kind: 'community',
      report: r,
    };
  }

  // 3. weather-driven bloom risk
  if (weather && weather.score >= WEATHER.bloomScore) {
    return {
      tier: 'Bloom conditions',
      reason: weather.reasons.map((s) => s.replace(' this week', '')).join(' · '),
      sourceLabel: 'Our weather indicator (Open-Meteo data)',
      sourceUrl: 'https://open-meteo.com/',
      isDemo: false,
      weather,
      kind: 'weather',
    };
  }

  // 4. lowest tier: never "safe"
  return {
    tier: 'No reports',
    reason: officialNone
      ? `${officialNone.label || 'No advisory posted'} · ${officialNone.source} · ${officialNone.checked ? `as of ${fmtDate(officialNone.checked)}` : `${officialNone.end ? '' : 'since '}${fmtDate(officialNone.start)}`}`
      : COPY.noReportsReason,
    sourceLabel: officialNone ? officialNone.source : null,
    sourceUrl: officialNone ? officialNone.url || null : null,
    isDemo: false,
    weather,
    kind: 'none',
  };
}
