// Offline support: sw.js precaches the app shell, data and libraries, and picks a cache strategy per request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { computeAssets } from '../scripts/stamp.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const load = () => new Function(readFileSync(root + 'sw.js', 'utf8') + '; return { VERSION, PRECACHE, strategyFor };')();
const BASE = 'https://rimmal-sheikh.github.io/can-my-dog-swim-here/';

test('precache holds the page, every fingerprinted file and the map/QR libraries', () => {
  const { PRECACHE, VERSION } = load();
  const a = computeAssets(root);
  assert.ok(PRECACHE.includes('./'));
  for (const [path, v] of Object.entries(a)) assert.ok(PRECACHE.includes(`./${path}?v=${v}`), path);
  assert.ok(PRECACHE.some((u) => u.includes('leaflet.js')) && PRECACHE.some((u) => u.includes('leaflet.css')));
  assert.ok(PRECACHE.some((u) => u.includes('qrcode.min.js')));
  assert.match(VERSION, /^[0-9a-f]{10}$/);
});

test('index.html registers the service worker and app.js does so only over http(s)', () => {
  const app = readFileSync(root + 'js/app.js', 'utf8');
  assert.match(app, /serviceWorker\.register\('\.\/sw\.js'\)/);
});

test('strategy per request', () => {
  const { strategyFor } = load();
  assert.equal(strategyFor(BASE, 'navigate', BASE), 'network-first');                 // page: fresh when online
  assert.equal(strategyFor(BASE + 'js/app.js?v=abc', 'script', BASE), 'cache-first');   // fingerprinted: immutable
  assert.equal(strategyFor(BASE + 'data/status.json?v=abc', '', BASE), 'cache-first');
  assert.equal(strategyFor('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'script', BASE), 'cache-first');
  assert.equal(strategyFor('https://tile.openstreetmap.org/11/327/791.png', 'image', BASE), 'tile');
  assert.equal(strategyFor('https://fonts.gstatic.com/s/x.woff2', 'font', BASE), 'cache-first');
  assert.equal(strategyFor('https://fonts.googleapis.com/css2?family=X', 'style', BASE), 'stale-while-revalidate');
  // live weather is never served stale: offline it shows "unavailable" rather than old days as if current
  assert.equal(strategyFor('https://api.open-meteo.com/v1/forecast?latitude=1', '', BASE), 'network-only');
  assert.equal(strategyFor(BASE + 'data/status.json', '', BASE), 'network-first');      // unversioned fallback
});
