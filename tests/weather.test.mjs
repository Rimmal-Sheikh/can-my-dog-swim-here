import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER } from '../js/config.js';
import { batchWeatherUrl, splitBatchWeather } from '../js/weather.js';

const spots = [{ id: 'a', lat: 37.1, lng: -122.1 }, { id: 'b', lat: 38.2, lng: -121.9 }];
const day = (n) => `2026-12-${String(n).padStart(2, '0')}`;
const series = (tmax) => ({ daily: {
  time: [13, 14, 15, 16, 17, 18, 19, 20, 21].map(day),
  temperature_2m_max: tmax, precipitation_sum: tmax.map(() => 0),
} });

test('one URL carries every spot, in order', () => {
  const url = batchWeatherUrl(spots);
  assert.match(url, /latitude=37\.1,38\.2&longitude=-122\.1,-121\.9&/);
  assert.equal((url.match(/open-meteo/g) || []).length, 1);
  assert.ok(url.includes('past_days=30') && url.includes('forecast_days=8'));
  assert.ok(url.includes('temperature_2m_mean'));
});

test('a batch reply (array) is split per spot; today and bad series are dropped', () => {
  const good = series([50, 51, 52, 53, 54, 55, 56, 57, 58]);
  const holey = series([50, null, null, null, 54, 55, 56, 57, 58]);
  const out = splitBatchWeather([good, holey], spots, '2026-12-21');
  assert.equal(out.a.days.length, WEATHER.windowDays);
  assert.equal(out.a.days.at(-1).date, '2026-12-20');   // today excluded
  assert.equal(out.a.source, 'Open-Meteo');
  assert.equal(out.b, null);                            // too few complete days
});

test('a single-location reply (object, not array) still works', () => {
  const out = splitBatchWeather(series([50, 51, 52, 53, 54, 55, 56, 57, 58]), spots.slice(0, 1), '2026-12-21');
  assert.equal(out.a.days.length, 7);
});

test('a reply of the wrong length gives null for every spot', () => {
  const out = splitBatchWeather([series([1, 2, 3, 4, 5, 6, 7, 8, 9])], spots, '2026-12-21');
  assert.deepEqual(out, { a: null, b: null });
});

test('the reply also carries 30 days of history and the next 7 days for the outlook', () => {
  const dates = Array.from({ length: 38 }, (_, i) => new Date(Date.UTC(2026, 10, 21 + i)).toISOString().slice(0, 10));
  const j = { daily: { time: dates, temperature_2m_max: dates.map(() => 60), temperature_2m_mean: dates.map(() => 50), precipitation_sum: dates.map(() => 0) } };
  const today = dates[30];
  const v = splitBatchWeather(j, spots.slice(0, 1), today).a;
  assert.equal(v.days.length, 7);
  assert.equal(v.history.length, 30);
  assert.equal(v.history.at(-1).date < today, true);
  assert.equal(v.forecast.length, 7);
  assert.equal(v.forecast[0].date, today);
  assert.equal(v.forecast[0].tmeanF, 50);
});
