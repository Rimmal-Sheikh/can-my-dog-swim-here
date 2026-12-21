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

// --- real-data advisory semantics (state records have no end dates) ---
const REC = (tier, start, location, extra = {}) =>
  ({ tier, start, end: null, location, source: 'State Water Board record', url: 'https://example.org/r', ...extra });

test('open-ended advisory (end: null) stays active after its start', () => {
  assert.equal(getStatus({ ...base, asOf: '2026-12-01', advisories: [REC('Danger', '2026-04-09', 'case-1708')] }).tier, 'Danger');
  assert.equal(getStatus({ ...base, asOf: '2026-04-08', advisories: [REC('Danger', '2026-04-09', 'case-1708')] }).tier, 'No reports');
});

test('a newer record in the same location replaces the older one (even if less severe)', () => {
  const adv = [REC('Danger', '2023-01-01', 'case-1218'), REC('Caution', '2023-02-13', 'case-1218')];
  assert.equal(getStatus({ ...base, asOf: '2023-06-01', advisories: adv }).tier, 'Caution');
  // but before the newer record, the older one applies
  assert.equal(getStatus({ ...base, asOf: '2023-02-01', advisories: adv }).tier, 'Danger');
});

test('a None record clears its location; other locations still count', () => {
  const adv = [REC('Danger', '2024-07-07', 'case-1215'), REC('None', '2025-01-01', 'case-1215'), REC('Caution', '2024-02-09', 'case-1214')];
  assert.equal(getStatus({ ...base, asOf: '2025-01-15', advisories: adv }).tier, 'Caution');
  assert.equal(getStatus({ ...base, asOf: '2025-01-15', advisories: adv.slice(0, 2) }).tier, 'No reports');
});

test('across locations the most severe current record wins', () => {
  const adv = [REC('Caution', '2024-02-13', 'case-1218'), REC('Danger', '2024-04-29', 'case-1460')];
  const st = getStatus({ ...base, asOf: '2024-06-01', advisories: adv });
  assert.equal(st.tier, 'Danger');
  assert.match(st.reason, /^Danger advisory · State Water Board record · since 29 Apr 2024$/);
  assert.equal(st.isDemo, false);
});

test('a park-district snapshot (scope "all") replaces every older record for the spot', () => {
  const adv = [
    REC('Danger', '2026-04-09', 'case-1708'),
    REC('Caution', '2026-12-21', 'Horseshoe Lake', { scope: 'all', checked: '2026-12-21', source: 'East Bay Regional Park District' }),
    REC('Caution', '2026-12-21', 'Rainbow Lake', { scope: 'all', checked: '2026-12-21', source: 'East Bay Regional Park District' }),
  ];
  assert.equal(getStatus({ ...base, asOf: '2026-07-25', advisories: adv }).tier, 'Danger');
  const now = getStatus({ ...base, asOf: '2026-12-21', advisories: adv });
  assert.equal(now.tier, 'Caution');
  assert.equal(now.reason, 'Caution advisory · East Bay Regional Park District · posted as of 21 Dec 2026');
});

test('snapshot of "no advisory" gives No reports with the official source, still never "safe"', () => {
  const adv = [REC('Caution', '2023-01-01', 'case-1216'),
    REC('None', '2026-12-21', 'Lake Anza', { scope: 'all', checked: '2026-12-21', source: 'East Bay Regional Park District', url: 'https://ebparks.org/x' })];
  const st = getStatus({ ...base, asOf: '2026-12-21', advisories: adv });
  assert.equal(st.tier, 'No reports');
  assert.equal(st.reason, 'No advisory posted · East Bay Regional Park District · as of 21 Dec 2026');
  assert.equal(st.sourceUrl, 'https://ebparks.org/x');
  // a neighbour report or bloom weather can still raise it
  assert.equal(getStatus({ ...base, asOf: '2026-12-21', advisories: adv, communityReports: [{ spotId: 'shinn-pond', date: '2026-12-20' }] }).tier, 'Caution');
});

test('an explicit end date still ends an advisory', () => {
  assert.equal(getStatus({ ...base, advisories: [REC('Warning', '2026-07-01', 'x', { end: '2026-07-20' })] }).tier, 'No reports');
});

// --- scripts/csv-to-status.mjs ---
test('parseCSV handles quotes, commas and newlines inside fields, and a BOM', async () => {
  const { parseCSV } = await import('../scripts/csv-to-status.mjs');
  const rows = parseCSV('\uFEFFa,b,c\n1,"x, y","line1\nline2"\n2,"say ""hi""",\n');
  assert.deepEqual(rows, [{ a: '1', b: 'x, y', c: 'line1\nline2' }, { a: '2', b: 'say "hi"', c: '' }]);
});

test('usDate parses M/D/YYYY with optional time; junk -> null', async () => {
  const { usDate } = await import('../scripts/csv-to-status.mjs');
  assert.equal(usDate('4/9/2026 12:00:00 AM'), '2026-04-09');
  assert.equal(usDate('12/30/2022'), '2022-12-30');
  assert.equal(usDate(''), null);
  assert.equal(usDate('7/9/2555 1:00'), null); // obvious typo in the source data
});

test('tierOf: recommended advisory first, then the reported posted sign, else a raw label', async () => {
  const { tierOf } = await import('../scripts/csv-to-status.mjs');
  assert.deepEqual(tierOf({ Advisory_Recommended: 'Danger', Reported_Advisory_Types: '' }), { tier: 'Danger' });
  assert.deepEqual(tierOf({ Advisory_Recommended: '', Reported_Advisory_Types: 'Caution' }), { tier: 'Caution' });
  assert.deepEqual(tierOf({ Advisory_Recommended: 'NA - refer to Report Details', Reported_Advisory_Types: 'Danger' }), { tier: 'Danger' });
  assert.deepEqual(tierOf({ Advisory_Recommended: 'None', Reported_Advisory_Types: 'Danger' }), { tier: 'None' });
  assert.deepEqual(tierOf({ Advisory_Recommended: 'General awareness', Reported_Advisory_Types: '' }), { tier: 'None', label: 'General awareness' });
  assert.deepEqual(tierOf({ Advisory_Recommended: '', Reported_Advisory_Types: 'General awareness' }), { tier: 'None', label: 'General awareness' });
});

test('toRecords: closed cases end at their case end date (or their last record); open cases stay open-ended', async () => {
  const { toRecords } = await import('../scripts/csv-to-status.mjs');
  const row = (o) => ({ County: 'Alameda', Water_Body_Name: 'Lake Anza', Landmark: '', Reported_Advisory_Types: '', AdvisoryEndDate: '', Case_End_Date: '', Case_Status: 'Open', Observation_Date: '', ...o });
  const r = toRecords([
    row({ Bloom_Report_ID: '1955', Case_ID: '266', Advisory_Recommended: 'Danger', AdvisoryStartDate: '5/24/2019', Case_Status: 'Closed', Case_End_Date: '12/31/2019 12:00:00 AM' }),
    row({ Bloom_Report_ID: '10', Case_ID: '9', Advisory_Recommended: 'Caution', AdvisoryStartDate: '1/2/2020', Case_Status: 'Closed' }),
    row({ Bloom_Report_ID: '11', Case_ID: '9', Advisory_Recommended: 'Caution', AdvisoryStartDate: '3/4/2020', Case_Status: 'Closed' }),
    row({ Bloom_Report_ID: '3968', Case_ID: '1216', Advisory_Recommended: 'None', AdvisoryStartDate: '1/1/2023', Case_Status: 'Ongoing' }),
    row({ County: 'Marin', Bloom_Report_ID: '99', Case_ID: '5', Advisory_Recommended: 'Danger', AdvisoryStartDate: '1/1/2026' }),
  ])['lake-anza'];
  assert.equal(r.length, 4);
  assert.deepEqual(r.map((a) => [a.record, a.end]), [
    ['Bloom report 1955', '2019-12-31'], ['Bloom report 10', '2020-03-04'], ['Bloom report 11', '2020-03-04'], ['Bloom report 3968', null]]);
  assert.equal(getStatus({ ...base, asOf: '2026-07-25', advisories: r }).tier, 'No reports');
  assert.equal(getStatus({ ...base, asOf: '2019-07-01', advisories: r }).tier, 'Danger');
});

test('a labelled non-tier record (e.g. "General awareness") is named in the No reports reason', () => {
  const st = getStatus({ ...base, asOf: '2026-07-01', advisories: [REC('None', '2026-06-28', 'case-1301', { label: 'General awareness' })] });
  assert.equal(st.tier, 'No reports');
  assert.equal(st.reason, 'General awareness · State Water Board record · since 28 Jun 2026');
});

test('matchSpot honours an optional osmExclude pattern', async () => {
  const { matchSpot } = await import('../scripts/fetch-waterbodies.mjs');
  const spots = [{ id: 'lake-merritt', osmName: 'Lake Merritt', osmExclude: 'channel' }];
  assert.equal(matchSpot('Lake Merritt', spots), 'lake-merritt');
  assert.equal(matchSpot('Lake Merritt-Oakland Estuary Channel', spots), null);
});

test('brand: tier icons are the SVG icon set and the card has no emoji', async () => {
  const { renderCard, miniChart } = await import('../js/panel.js');
  for (const t of Object.values(TIERS)) assert.match(t.icon, /^<svg class="ic/);
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]/u;
  const spot = { id: 'x', name: 'Test Pond', city: 'Town', waterType: 'pond' };
  const status = { tier: 'Bloom conditions', reason: 'r', kind: 'weather', weather: { score: 3, reasons: ['Avg high 90°F this week'] } };
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-07-0${i + 1}`, tmaxF: 90, rainIn: i === 2 ? 0.2 : 0 }));
  const html = renderCard(spot, status, { days, simulated: false, source: 'Open-Meteo' }, { asOf: '2026-07-07', weatherState: 'ok', advisories: [] });
  assert.ok(!emoji.test(html), html.match(emoji)?.[0]);
  assert.ok(!emoji.test(miniChart(days)));
});

test('Martinez Shoreline matcher keeps shoreline/marina reports, not other Martinez water', async () => {
  const { MATCHERS } = await import('../scripts/csv-to-status.mjs');
  const m = MATCHERS['martinez-shoreline'];
  assert.ok(m('Carquinez Strait', 'Martinez Marina'));
  assert.ok(m('Martinez Regional Shoreline Park', 'eastern side by parking lot'));
  assert.ok(m('Martinez Shoreline', 'Radke Martinez Regional Shoreline Park'));
  assert.ok(!m('Hidden Valley Lake', 'Martinez, CA'));
  assert.ok(!m('Alhambra Creek', '725 Ward St Martinez, CA 94553'));
});

test('matchers for the ten added East Bay spots pick the right state records', async () => {
  const { MATCHERS } = await import('../scripts/csv-to-status.mjs');
  const which = (wb, lm = '') => Object.keys(MATCHERS).filter((k) => MATCHERS[k](wb, lm));
  assert.deepEqual(which('Shadow Cliffs Arroyo', 'dog access area'), ['shadow-cliffs-arroyo']);
  assert.deepEqual(which('Arroyo Valle', 'Arroyo Valle upstream of Shadow Cliffs Regional Park'), ['shadow-cliffs-arroyo']);
  assert.deepEqual(which('Shadow Cliffs Lake'), ['shadow-cliffs']);
  assert.deepEqual(which('Delta Coves', 'Isle Place'), ['delta-coves']);
  assert.deepEqual(which('Delta coves', 'Entire cove'), ['delta-coves']);
  assert.deepEqual(which('Bethel Island', 'Stone Rd. and Sea Drift Dr.'), ['delta-coves']);
  assert.deepEqual(which("Frank's Tract", 'Mid Tract (FRK)'), ['franks-tract']);
  assert.deepEqual(which('San Joaquin River', 'New York Point'), ['pittsburg-waterfront']);
  assert.deepEqual(which('San Joaquin River', 'Pittsburgh Marina'), ['pittsburg-waterfront']);
  assert.deepEqual(which('San Joaquin River', 'Eddos Boat Ramp'), []);
  assert.deepEqual(which('Wildcat Creek', 'Tilden Regional Park'), ['wildcat-creek-tilden']);
  assert.deepEqual(which('San Ramon Creek', 'Alamo Sq. Bridge'), ['san-ramon-creek']);
  assert.deepEqual(which('Briones Regional Park', 'pond on Pine Tree Trail'), ['briones']);
  assert.deepEqual(which('Bear Creek', 'Bear Creek, 500m US of parking lot'), ['briones']);
  assert.deepEqual(which('High Valley Pond', 'near Indian Joe Creek Sunol Regional Wilderness'), ['sunol']);
  assert.deepEqual(which('Lakeshore Lake', 'at Lake Blvd and Channel Dr'), ['lakeshore-park']);
  assert.deepEqual(which('Lakeshore Park', 'Pond Boat Launch'), ['lakeshore-park']);
  assert.deepEqual(which('San Francisco Bay, Central', 'Point Richmond Pier'), ['miller-knox']);
  assert.deepEqual(which('San Francisco Bay, Central', 'Berkeley Marina'), []);
});

test('official records with no end date expire after a year with nothing newer', async () => {
  const { currentAdvisories, getStatus } = await import('../js/status.js');
  const { ADVISORY } = await import('../js/config.js');
  assert.equal(ADVISORY.maxAgeDays, 365);
  const rec = { tier: 'Caution', start: '2024-10-18', end: null, location: 'case-1', source: 'State Water Board record', url: 'u' };
  assert.equal(currentAdvisories([rec], '2025-10-18').length, 1);   // exactly a year: still counts
  assert.equal(currentAdvisories([rec], '2025-10-19').length, 0);   // a day past a year: expired
  const st = getStatus({ spotId: 'x', asOf: '2026-12-20', advisories: [rec], waterType: 'creek' });
  assert.equal(st.tier, 'No reports');
  // a newer record in another case still counts
  const fresh = { ...rec, start: '2026-07-27', location: 'case-2' };
  assert.equal(getStatus({ spotId: 'x', asOf: '2026-12-20', advisories: [rec, fresh], waterType: 'creek' }).tier, 'Caution');
  // records with an explicit end are bounded by it, not by age
  assert.equal(currentAdvisories([{ ...rec, end: '2026-01-01' }], '2025-12-01').length, 1);
});
