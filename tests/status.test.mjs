// Run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherScore, getStatus, addDays, daysBetween } from '../js/status.js';
import { TIERS, TIER_ORDER } from '../js/config.js';
import { syntheticSeries, windowEnding } from '../js/weather.js';

const days = (tmax, rain = 0, end = '2026-07-25') =>
  Array.from({ length: 7 }, (_, i) => ({ date: addDays(end, i - 6), tmaxF: tmax, rainIn: rain }));

const ADV = (tier, start, end, extra = {}) =>
  ({ tier, start, end, source: 'East Bay Regional Park District', url: 'https://ebparks.org/x', demo: true, ...extra });

const base = { spotId: 'shinn-pond', asOf: '2026-07-25', advisories: [], communityReports: [], weatherDays: null, waterType: 'pond' };

// --- helpers ---
test('date helpers handle month boundaries', () => {
  assert.equal(addDays('2026-07-01', -7), '2026-06-24');
  assert.equal(addDays('2026-08-31', 1), '2026-09-01');
  assert.equal(daysBetween('2026-07-22', '2026-07-25'), 3);
});

// --- spec §11 ---
test('1. official Danger wins over community report and score 4', () => {
  const st = getStatus({
    ...base,
    advisories: [ADV('Danger', '2026-07-20', '2026-08-15')],
    communityReports: [{ spotId: 'shinn-pond', date: '2026-07-24' }],
    weatherDays: days(95), waterType: 'pond',
  });
  assert.equal(st.tier, 'Danger');
  assert.equal(st.isDemo, true);
  assert.equal(st.sourceLabel, 'East Bay Regional Park District');
  assert.equal(st.sourceUrl, 'https://ebparks.org/x');
  assert.match(st.reason, /Danger advisory · East Bay Regional Park District · 20 Jul 2026/);
  assert.equal(st.weather.score, 4);
});

test('2. overlapping Caution and Warning -> Warning', () => {
  const st = getStatus({ ...base, advisories: [ADV('Caution', '2026-07-01', '2026-08-31'), ADV('Warning', '2026-07-20', '2026-07-30')] });
  assert.equal(st.tier, 'Warning');
});

test('3. advisory outside its date range is ignored', () => {
  const st = getStatus({ ...base, advisories: [ADV('Danger', '2026-08-01', '2026-08-15'), ADV('Warning', '2026-07-01', '2026-07-24')] });
  assert.equal(st.tier, 'No reports');
});

test('3b. advisory bounds are inclusive', () => {
  assert.equal(getStatus({ ...base, advisories: [ADV('Warning', '2026-07-25', '2026-07-25')] }).tier, 'Warning');
});

test('4. community report 3 days ago -> Caution; 8 days ago -> not', () => {
  const r3 = getStatus({ ...base, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-22' }] });
  assert.equal(r3.tier, 'Caution');
  assert.match(r3.reason, /Reported by a neighbour · 3 days ago/);
  const r8 = getStatus({ ...base, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-17' }] });
  assert.equal(r8.tier, 'No reports');
});

test('4b. community report edge cases: 7 days counts, other spots and future dates do not', () => {
  assert.equal(getStatus({ ...base, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-18' }] }).tier, 'Caution');
  assert.equal(getStatus({ ...base, communityReports: [{ spotId: 'lake-anza', date: '2026-07-25' }] }).tier, 'No reports');
  assert.equal(getStatus({ ...base, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-26' }] }).tier, 'No reports');
  assert.match(getStatus({ ...base, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-25' }] }).reason, /today/);
});

test('4c. community report never lowers an official tier', () => {
  const st = getStatus({ ...base, advisories: [ADV('Warning', '2026-07-01', '2026-08-31')], communityReports: [{ spotId: 'shinn-pond', date: '2026-07-25' }] });
  assert.equal(st.tier, 'Warning');
});

test('5. hot (avg 92F), dry, still water -> score 4 -> Bloom conditions', () => {
  const w = weatherScore(days(92, 0), 'pond');
  assert.equal(w.score, 4);
  assert.deepEqual(w.reasons, ['Avg high 92°F this week', 'No rain in 7 days', 'Still water']);
  const st = getStatus({ ...base, weatherDays: days(92, 0) });
  assert.equal(st.tier, 'Bloom conditions');
  assert.equal(st.reason, 'Avg high 92°F · No rain in 7 days · Still water');
});

test('6. mild (avg 72F), rainy, river -> score 0 -> No reports', () => {
  const w = weatherScore(days(72, 0.3), 'river');
  assert.equal(w.score, 0);
  const st = getStatus({ ...base, waterType: 'river', weatherDays: days(72, 0.3) });
  assert.equal(st.tier, 'No reports');
  assert.equal(st.weather.score, 0);
});

test('7. avg exactly 80F counts for +1; 79.9 does not', () => {
  assert.equal(weatherScore(days(80, 1), 'river').score, 1);
  assert.equal(weatherScore(days(79.9, 1), 'river').score, 0);
  // exactly 90 gets both points
  assert.equal(weatherScore(days(90, 1), 'river').score, 2);
});

test('7b. rain threshold: 0.09 in total is dry, 0.1 is not', () => {
  const d = days(70, 0); d[0].rainIn = 0.09;
  assert.equal(weatherScore(d, 'river').score, 1);
  assert.match(weatherScore(d, 'river').reasons[0], /0\.09 in of rain/);
  d[0].rainIn = 0.1;
  assert.equal(weatherScore(d, 'river').score, 0);
});

test('7c. score 3 is enough for Bloom conditions, 2 is not', () => {
  assert.equal(getStatus({ ...base, weatherDays: days(85, 0) }).tier, 'Bloom conditions');
  assert.equal(getStatus({ ...base, weatherDays: days(85, 0.5) }).tier, 'No reports');
});

test('8. no tier value anywhere equals or contains "safe"', () => {
  for (const tier of [...TIER_ORDER, ...Object.keys(TIERS)]) {
    assert.ok(!/safe/i.test(tier), `tier "${tier}" mentions safe`);
  }
  // every tier getStatus can return is a known tier
  assert.deepEqual(Object.keys(TIERS).sort(), [...TIER_ORDER].sort());
  // the lowest tier's copy explicitly says it does not mean safe
  assert.match(TIERS['No reports'].body, /doesn't mean safe/);
});

test('9. missing weather (null) -> status from advisories/reports, weather is null', () => {
  const a = getStatus({ ...base, weatherDays: null, communityReports: [{ spotId: 'shinn-pond', date: '2026-07-24' }] });
  assert.equal(a.tier, 'Caution');
  assert.equal(a.weather, null);
  const b = getStatus({ ...base, weatherDays: null });
  assert.equal(b.tier, 'No reports');
  assert.equal(b.weather, null);
  const c = getStatus({ ...base, weatherDays: [] });
  assert.equal(c.weather, null);
});

// --- contrast (spec §7.3: text on coloured backgrounds passes WCAG AA) ---
function lum(hex) {
  const c = hex.replace('#', '').match(/../g).map((h) => parseInt(h, 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
test('tier text colours pass WCAG AA (4.5:1) on their fill', () => {
  for (const [tier, t] of Object.entries(TIERS)) {
    const [a, b] = [lum(t.color), lum(t.text)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    assert.ok(ratio >= 4.5, `${tier}: ${ratio.toFixed(2)}`);
  }
});

// --- synthetic weather fallback (spec §6.3) ---
test('synthetic series is deterministic with a hot dry spell 14-28 Jul (88-96F)', () => {
  const a = syntheticSeries(1), b = syntheticSeries(1);
  assert.deepEqual(a, b);
  assert.equal(a[0].date, '2026-06-24');
  assert.equal(a.at(-1).date, '2026-08-31');
  for (const d of a.filter((d) => d.date >= '2026-07-14' && d.date <= '2026-07-28')) {
    assert.ok(d.tmaxF >= 88 && d.tmaxF <= 96, `${d.date} ${d.tmaxF}`);
    assert.equal(d.rainIn, 0);
  }
});

test('demo story: Shinn Pond (pond) is No reports on 1 Jul and Bloom conditions on 25 Jul (synthetic)', () => {
  const series = syntheticSeries(1);
  const jul1 = getStatus({ ...base, asOf: '2026-07-01', weatherDays: windowEnding(series, '2026-07-01') });
  assert.equal(jul1.tier, 'No reports');
  const jul25 = getStatus({ ...base, asOf: '2026-07-25', weatherDays: windowEnding(series, '2026-07-25') });
  assert.equal(jul25.tier, 'Bloom conditions');
  assert.ok(jul25.weather.reasons[0].startsWith('Avg high 9'));
});

test('windowEnding returns the 7 days ending on asOf, or null when incomplete', () => {
  const s = syntheticSeries(0);
  const w = windowEnding(s, '2026-07-10');
  assert.equal(w.length, 7);
  assert.equal(w[0].date, '2026-07-04');
  assert.equal(w[6].date, '2026-07-10');
  assert.equal(windowEnding(s, '2026-06-25'), null);
});

test('heatWaveWindow: 7 hot dry days ending on any date -> Bloom conditions for still water', async () => {
  const { heatWaveWindow } = await import('../js/weather.js');
  const w = heatWaveWindow('2026-12-21', 3);
  assert.equal(w.length, 7);
  assert.equal(w.at(-1).date, '2026-12-21');
  assert.ok(w.every((d) => d.tmaxF >= 88 && d.tmaxF <= 96 && d.rainIn === 0));
  assert.equal(getStatus({ ...base, asOf: '2026-12-21', weatherDays: w }).tier, 'Bloom conditions');
});

test('makeReport: dated asOf, known signs only, note capped at 200, photo stored as a flag', async () => {
  const { makeReport } = await import('../js/reports.js');
  const r = makeReport({ spotId: 'shinn-pond', asOf: '2026-07-25', signs: ['Foam', 'nonsense'], note: 'x'.repeat(250), photo: 'data:image/png;base64,AAAA' });
  assert.equal(r.spotId, 'shinn-pond');
  assert.equal(r.date, '2026-07-25');
  assert.deepEqual(r.signs, ['Foam']);
  assert.equal(r.note.length, 200);
  assert.equal(r.hasPhoto, true);
  assert.ok(!('photo' in r));
  assert.ok(r.id);
  assert.equal(getStatus({ ...base, communityReports: [r] }).tier, 'Caution');
});

test('report store round-trips through a storage object and clears', async () => {
  const { createStore } = await import('../js/reports.js');
  const mem = {}; const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }, removeItem: (k) => { delete mem[k]; } };
  const s1 = createStore(storage);
  s1.add({ id: 'a', spotId: 'lake-anza', date: '2026-07-02', signs: [], note: '', hasPhoto: false });
  assert.equal(createStore(storage).all().length, 1);
  s1.clear();
  assert.equal(createStore(storage).all().length, 0);
  const broken = createStore({ getItem: () => '{not json', setItem() {}, removeItem() {} });
  assert.deepEqual(broken.all(), []);
});

test('replay slider maps 0..61 to 1 Jul..31 Aug and clamps', async () => {
  const { indexToDate, dateToIndex, sliderMax, createReplay } = await import('../js/replay.js');
  assert.equal(sliderMax(), 61);
  assert.equal(indexToDate(0), '2026-07-01');
  assert.equal(indexToDate(61), '2026-08-31');
  assert.equal(indexToDate(99), '2026-08-31');
  assert.equal(dateToIndex('2026-07-25'), 24);
  const r = createReplay();
  let seen = null; r.onChange((s) => { seen = s; });
  r.setOn(true); r.setIndex(24);
  assert.deepEqual(seen, { on: true, date: '2026-07-25', index: 24 });
});

test('vet sentence names the spot and date', async () => {
  const { vetSentence } = await import('../js/emergency.js');
  assert.equal(vetSentence({ spotName: 'Shinn Pond', dateLabel: '25 Jul 2026' }),
    'Possible blue-green algae (cyanobacteria) exposure at Shinn Pond, 25 Jul 2026.');
  assert.equal(vetSentence({}), 'Possible blue-green algae (cyanobacteria) exposure.');
});

test('spotUrl builds an absolute ?spot= URL and drops other params', async () => {
  const { spotUrl } = await import('../js/sign.js');
  assert.equal(spotUrl('lake-chabot', 'https://example.github.io/dogs/index.html?debug=1#x'),
    'https://example.github.io/dogs/index.html?spot=lake-chabot');
  assert.equal(spotUrl('shinn-pond', 'https://example.org/'), 'https://example.org/?spot=shinn-pond');
});

// --- scripts/fetch-waterbodies.mjs conversion (spec §5.1) ---
test('overpass way -> closed Polygon; relation -> MultiPolygon from outer members', async () => {
  const { toFeature } = await import('../scripts/fetch-waterbodies.mjs');
  const way = { type: 'way', id: 1, tags: { name: 'Lake Anza', natural: 'water' },
    geometry: [{ lat: 1, lon: 2 }, { lat: 1, lon: 3 }, { lat: 2, lon: 3 }] };
  const f = toFeature(way);
  assert.equal(f.geometry.type, 'Polygon');
  assert.deepEqual(f.geometry.coordinates[0][0], [2, 1]);
  assert.deepEqual(f.geometry.coordinates[0].at(-1), [2, 1]);
  assert.equal(f.properties.name, 'Lake Anza');
  const rel = { type: 'relation', id: 2, tags: { name: 'Lake Del Valle' }, members: [
    { role: 'outer', geometry: [{ lat: 0, lon: 0 }, { lat: 0, lon: 1 }, { lat: 1, lon: 1 }, { lat: 0, lon: 0 }] },
    { role: 'inner', geometry: [{ lat: 0.2, lon: 0.2 }, { lat: 0.2, lon: 0.3 }, { lat: 0.3, lon: 0.3 }] },
  ] };
  const g = toFeature(rel);
  assert.equal(g.geometry.type, 'MultiPolygon');
  assert.equal(g.geometry.coordinates.length, 1);
  assert.equal(toFeature({ type: 'way', id: 3, tags: {}, geometry: [{ lat: 0, lon: 0 }] }), null);
});

test('matchSpot: case-insensitive includes; empty osmName never matches', async () => {
  const { matchSpot } = await import('../scripts/fetch-waterbodies.mjs');
  const spots = [{ id: 'shadow-cliffs', osmName: 'Shadow Cliffs' }, { id: 'alameda-lagoon', osmName: '' }, { id: 'lake-anza', osmName: 'Lake Anza' }];
  assert.equal(matchSpot('Shadow Cliffs Lake', spots), 'shadow-cliffs');
  assert.equal(matchSpot('lake anza', spots), 'lake-anza');
  assert.equal(matchSpot('Some Other Pond', spots), null);
  assert.equal(matchSpot('', spots), null);
});
