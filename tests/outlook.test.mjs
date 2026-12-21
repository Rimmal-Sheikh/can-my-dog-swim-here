// 7-day bloom-conditions outlook: water temperature estimate, temperature growth curve,
// and the existing 0-4 conditions score run forward onto forecast days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OUTLOOK, WEATHER } from '../js/config.js';
import { estimateWaterTemps, growthPotential, projectScores, buildOutlook } from '../js/outlook.js';
import { weatherScore } from '../js/status.js';

const fToC = (f) => (f - 32) * 5 / 9;
const day = (i) => new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10);
const series = (n, tmaxF, rainIn = 0, tmeanF = tmaxF - 12, start = 0) =>
  Array.from({ length: n }, (_, i) => ({ date: day(start + i), tmaxF, rainIn, tmeanF }));

test('water temperature lags air temperature and settles on it', () => {
  const cold = series(10, 60, 0, 50), warm = series(30, 92, 0, 80, 10);
  const tw = estimateWaterTemps([...cold, ...warm]);
  assert.equal(tw.length, 40);
  assert.ok(Math.abs(tw[9].waterF - 50) < 0.5, 'starts at the air mean');
  assert.ok(tw[11].waterF < 60, 'a heat wave does not warm the water at once');
  assert.ok(tw[39].waterF > 79 && tw[39].waterF <= 80, 'after weeks it reaches the air mean');
  for (let i = 1; i < 40; i++) assert.ok(tw[i].waterF >= tw[i - 1].waterF - 1e-9, 'warming only, never overshoots');
});

test('growth potential: 0 outside the cardinal temperatures, 1 at the optimum, rising below it', () => {
  const { tMinC, tOptC, tMaxC } = OUTLOOK;
  assert.equal(growthPotential(tMinC - 1), 0);
  assert.equal(growthPotential(tMaxC + 1), 0);
  assert.ok(Math.abs(growthPotential(tOptC) - 1) < 1e-9);
  let prev = 0;
  for (let t = tMinC + 0.5; t <= tOptC; t += 0.5) { const g = growthPotential(t); assert.ok(g >= prev - 1e-9); prev = g; }
  assert.ok(growthPotential(fToC(55)) < 0.15, 'December water: far from peak');
  assert.ok(growthPotential(fToC(78)) > 0.6, 'warm summer water: close to peak');
});

test('projected score on each forecast day equals the existing meter on the 7 days ending that day', () => {
  const past = series(7, 70, 0.3), forecast = series(7, 95, 0, 83, 7);
  const proj = projectScores(past, forecast, 'lake');
  assert.equal(proj.length, 7);
  forecast.forEach((d, i) => {
    const win = [...past, ...forecast].slice(i + 1, i + 8);
    assert.equal(proj[i].score, weatherScore(win, 'lake').score, d.date);
  });
  assert.equal(proj.at(-1).score, WEATHER.maxScore, 'a dry week of 95°F on a lake is 4 of 4');
});

test('trend words compare the forecast peak with this week, and never say safe or low risk', () => {
  const hist = series(30, 62, 0.2, 52);
  const up = buildOutlook({ history: hist, forecast: series(7, 92, 0, 80, 30), waterType: 'lake' });
  assert.equal(up.trend, 'more');
  const same = buildOutlook({ history: hist, forecast: series(7, 62, 0.2, 52, 30), waterType: 'lake' });
  assert.equal(same.trend, 'same');
  const down = buildOutlook({ history: series(30, 93, 0, 81), forecast: series(7, 60, 0.5, 50, 30), waterType: 'lake' });
  assert.equal(down.trend, 'less');
  for (const o of [up, same, down]) {
    assert.doesNotMatch(o.headline, /\bsafe\b|low risk|no risk/i);
    assert.equal(o.days.length, 7);
    assert.ok(Number.isFinite(o.days[0].waterF) && o.days[0].growth >= 0 && o.days[0].growth <= 1);
  }
  assert.match(down.headline, /can still/i, 'easing conditions still warn');
  assert.ok(up.firstBloomDay, 'names the first day the score reaches Bloom conditions');
});

test('no forecast or too little history gives null, not a guess', () => {
  assert.equal(buildOutlook({ history: series(30, 70), forecast: [], waterType: 'lake' }), null);
  assert.equal(buildOutlook({ history: series(3, 70), forecast: series(7, 70, 0, 58, 3), waterType: 'lake' }), null);
});

test('card section: shown for live forecasts only, plain words, never "safe"', async () => {
  const { outlookSection } = await import('../js/panel.js');
  const hist = series(30, 62, 0.2, 52);
  const wx = { days: hist.slice(-7), history: hist, forecast: series(7, 92, 0, 80, 30), simulated: false, source: 'Open-Meteo' };
  const html = outlookSection(wx, 'lake');
  assert.match(html, /Next 7 days/);
  assert.match(html, /forecast to build/);
  assert.match(html, /not a bloom forecast/i);
  assert.match(html, /grow at about \d+% of their top speed/);
  assert.doesNotMatch(html.replace(/<[^>]+>/g, ' '), /\bsafe\b|low risk/i);
  assert.equal((html.match(/class="od-day"/g) || []).length, 7);
  assert.equal(outlookSection({ ...wx, simulated: true }, 'lake'), '', 'no outlook on simulated replay weather');
  assert.equal(outlookSection({ ...wx, forecast: [] }, 'lake'), '');
  assert.equal(outlookSection(null, 'lake'), '');
});

test('cold water never reads as "0%": it says growth is slow and toxins can last', async () => {
  const { outlookSection } = await import('../js/panel.js');
  const hist = series(30, 56, 0.2, 48);
  const html = outlookSection({ days: hist.slice(-7), history: hist, forecast: series(7, 55, 0.1, 47, 30), simulated: false, source: 'Open-Meteo' }, 'lake');
  assert.doesNotMatch(html, /\b0%/);
  assert.match(html, /grow slowly/);
  assert.match(html, /toxins can last/);
});
