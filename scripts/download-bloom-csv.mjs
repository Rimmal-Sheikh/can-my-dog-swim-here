#!/usr/bin/env node
// Downloads the current State Water Board "FHAB Bloom Reports" CSV. Its file name changes with
// every export, so we look it up in the data.ca.gov (CKAN) package listing.
//   node scripts/download-bloom-csv.mjs bloom-report.csv
// Used by .github/workflows/refresh-data.yml; then csv-to-status.mjs --write rebuilds data/status.json.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PACKAGE_API = 'https://data.ca.gov/api/3/action/package_show?id=ab672540-aecd-42f1-9b05-9aad326f97ec';
const MUST_HAVE = ['Bloom_Report_ID', 'Case_ID', 'Water_Body_Name', 'County', 'Observation_Date'];

/** The Bloom Reports CSV URL from a CKAN package_show reply. Throws if it can't be found. */
export function pickBloomCsv(pkg) {
  const r = (pkg?.success && pkg.result?.resources || [])
    .find((x) => /^FHAB Bloom Reports( CSV)?$/i.test(String(x.name).trim()) && /csv/i.test(x.format));
  if (!r?.url) throw new Error('No "FHAB Bloom Reports" CSV in the data.ca.gov listing; the dataset layout changed');
  return r.url;
}

/** Refuse a truncated or different file, so a bad download can never wipe the records. */
export function checkCsv(text) {
  const header = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
  const missing = MUST_HAVE.filter((c) => !header.split(',').includes(c));
  if (missing.length) throw new Error(`CSV is missing columns: ${missing.join(', ')}`);
  if (text.length < 500_000) throw new Error(`CSV is only ${text.length} bytes; expected the full statewide export`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = process.argv[2] || 'bloom-report.csv';
  const pkg = await (await fetch(PACKAGE_API)).json();
  const url = pickBloomCsv(pkg);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.status} ${url}`);
  const text = await res.text();
  checkCsv(text);
  writeFileSync(out, text);
  console.log(`Saved ${(text.length / 1e6).toFixed(1)} MB from ${url} to ${out}`);
}
