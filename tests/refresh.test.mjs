// Weekly refresh: find the current "FHAB Bloom Reports" CSV in the data.ca.gov (CKAN) package listing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickBloomCsv } from '../scripts/download-bloom-csv.mjs';

const res = (name, format, url) => ({ name, format, url });
const pkg = { success: true, result: { resources: [
  res('FHAB Data Dictionary', 'PDF', 'https://x/dict.pdf'),
  res('FHAB Bloom Reports', 'CSV', 'https://x/bloom-2026-12-19.csv'),
  res('FHAB Cases', 'CSV', 'https://x/cases.csv'),
] } };

test('picks the Bloom Reports CSV by name, not the other CSVs', () => {
  assert.equal(pickBloomCsv(pkg), 'https://x/bloom-2026-12-19.csv');
});

test('accepts the older resource name "FHAB Bloom Reports CSV"', () => {
  const old = { success: true, result: { resources: [res('FHAB Bloom Reports CSV', 'csv', 'https://x/old.csv')] } };
  assert.equal(pickBloomCsv(old), 'https://x/old.csv');
});

test('fails loudly when the listing changes, so the workflow stops instead of wiping records', () => {
  assert.throws(() => pickBloomCsv({ success: true, result: { resources: [res('FHAB Cases', 'CSV', 'u')] } }), /Bloom Reports/);
  assert.throws(() => pickBloomCsv({ success: false }), /Bloom Reports/);
});

test('a truncated or unrelated CSV is refused', async () => {
  const { checkCsv } = await import('../scripts/download-bloom-csv.mjs');
  const header = '\uFEFFBloom_Report_ID,Case_ID,Water_Body_Name,County,Observation_Date\n';
  assert.throws(() => checkCsv(header + 'x'), /only/);
  assert.throws(() => checkCsv('a,b,c\n' + 'x'.repeat(600000)), /missing columns/);
  assert.doesNotThrow(() => checkCsv(header + 'x'.repeat(600000)));
});
