// Deploy safety: every asset URL carries a content hash, so a deploy can never mix old and new files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { computeAssets, renderBlock, render } from '../scripts/stamp.mjs';
import { assetUrl } from '../js/assets.js';

import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));

test('index.html asset fingerprints are current (run: node scripts/stamp.mjs)', () => {
  const html = readFileSync(root + 'index.html', 'utf8');
  assert.ok(html.includes(renderBlock(computeAssets(root))), 'index.html is stale: run node scripts/stamp.mjs');
  const { index, sw } = render(root);
  assert.equal(index, html, 'index.html is stale: run node scripts/stamp.mjs');
  assert.equal(sw, readFileSync(root + 'sw.js', 'utf8'), 'sw.js precache list is stale: run node scripts/stamp.mjs');
});

test('the import map covers every module, the stylesheet and every data file', () => {
  const a = computeAssets(root);
  for (const f of readdirSync(root + 'js').filter((f) => f.endsWith('.js'))) assert.match(a[`js/${f}`], /^[0-9a-f]{10}$/, f);
  assert.ok(a['css/style.css'] && a['data/status.json'] && a['data/spots.json'] && a['data/weather-cache.json'] && a['data/waterbodies.geojson']);
  const block = renderBlock(a);
  assert.match(block, /<script type="importmap">/);
  assert.ok(block.indexOf('importmap') < block.indexOf('type="module"'), 'import map must come before the entry module');
});

test('assetUrl adds the version when known and leaves the path alone otherwise', () => {
  globalThis.ASSET_V = { 'data/status.json': 'abc1234567' };
  assert.equal(assetUrl('data/status.json'), 'data/status.json?v=abc1234567');
  assert.equal(assetUrl('data/other.json'), 'data/other.json');
  delete globalThis.ASSET_V;
  assert.equal(assetUrl('data/status.json'), 'data/status.json');
});
