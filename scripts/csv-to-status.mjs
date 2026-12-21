#!/usr/bin/env node
// Turn the State Water Board "FHAB Bloom Reports" CSV into advisory records for data/status.json.
//
// 1. Download the CSV (the dataset's file name changes with each export; find the current link at
//    https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec -> "FHAB Bloom Reports CSV").
// 2. node scripts/csv-to-status.mjs path/to/bloom-report.csv           # prints candidates per spot
//    node scripts/csv-to-status.mjs path/to/bloom-report.csv --write   # also updates data/status.json
//
// --write replaces only records whose source is "State Water Board record"; park-district snapshot
// records and history notes are kept. Node 18+, no dependencies.
// Columns used (checked against the 2026-12-18 export): Bloom_Report_ID, Case_ID, County,
// Water_Body_Name, Landmark, Observation_Date, Advisory_Recommended, Reported_Advisory_Types,
// AdvisoryStartDate, AdvisoryEndDate, Case_Status, Case_End_Date.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = 'State Water Board record';
export const DATASET_URL = 'https://data.ca.gov/dataset/ab672540-aecd-42f1-9b05-9aad326f97ec';
const COUNTIES = ['alameda', 'contra costa'];
const TIERS = ['Danger', 'Warning', 'Caution'];

// Which CSV rows belong to which spot. Matched on Water_Body_Name (wb) and Landmark (lm).
export const MATCHERS = {
  'lake-chabot': (wb) => /lake chabot/i.test(wb),
  'shinn-pond': (wb, lm) => /shinn/i.test(lm) || /shinn/i.test(wb),
  'quarry-lakes': (wb, lm) => /quarry lakes|lago los osos/i.test(wb) && !/shinn/i.test(lm),
  'lake-del-valle': (wb) => /del valle/i.test(wb),
  'shadow-cliffs': (wb) => /shadow cliffs lake/i.test(wb),
  'lake-temescal': (wb) => /temescal/i.test(wb),
  'lake-anza': (wb) => /lake anza/i.test(wb),
  'alameda-lagoon': (wb, lm) => /south shore/i.test(lm),
  'big-break': (wb) => /big break/i.test(wb),
  'contra-loma': (wb) => /contra loma/i.test(wb),
  'lake-merritt': (wb) => /lake merritt/i.test(wb),
  'berkeley-aquatic-park': (wb) => /aquatic park/i.test(wb),
  // Shoreline park, marina and the strait off it; not other Martinez water (Hidden Valley Lake, Alhambra Creek).
  'martinez-shoreline': (wb, lm) => /martinez (regional )?shoreline|martinez marina|radke/i.test(`${wb} ${lm}`),
  'discovery-bay': (wb) => /^discovery bay( marina)?$/i.test(wb.trim()),
  // Added Dec 2026: public, dog-frequented places with their own state records.
  'shadow-cliffs-arroyo': (wb, lm) => /shadow cliffs arroyo/i.test(wb) || (/arroyo valle/i.test(wb) && /shadow cliffs/i.test(lm)),
  'delta-coves': (wb) => /delta coves|bethel island/i.test(wb),
  'franks-tract': (wb) => /frank'?s tract/i.test(wb),
  'pittsburg-waterfront': (wb, lm) => /san joaquin/i.test(wb) && /new york point|pittsburg|riverview/i.test(lm),
  'wildcat-creek-tilden': (wb) => /wildcat creek/i.test(wb),
  'san-ramon-creek': (wb) => /san ramon creek/i.test(wb),
  'briones': (wb, lm) => /briones/i.test(wb) || (/bear creek/i.test(wb) && /parking lot|briones/i.test(lm)),
  'sunol': (wb, lm) => /high valley pond/i.test(wb) || /sunol/i.test(lm),
  'lakeshore-park': (wb) => /lakeshore (lake|park)/i.test(wb),
  'miller-knox': (wb, lm) => /san francisco bay/i.test(wb) && /point richmond|keller beach|miller.?knox|ferry point/i.test(lm),
};

/** Minimal RFC 4180 CSV parser: quotes, escaped quotes, commas and newlines in fields, BOM. */
export function parseCSV(text) {
  const src = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

/** "4/9/2026 12:00:00 AM" -> "2026-04-09"; null for blanks and impossible years. */
export function usDate(s) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const [, mo, d, y] = m.map(Number);
  if (y < 2000 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Advisory tier for a row: the recommended advisory, else the sign the reporter saw posted. */
export function tierOf(row) {
  const rec = (row.Advisory_Recommended || '').trim();
  const seen = (row.Reported_Advisory_Types || '').trim();
  if (TIERS.includes(rec)) return { tier: rec };
  if (rec === 'None') return { tier: 'None' };
  if (TIERS.includes(seen)) return { tier: seen };
  const label = [rec, seen].find((v) => v && v !== 'None' && !/^NA\b/.test(v));
  return label ? { tier: 'None', label } : null;
}

export function toRecords(rows) {
  const out = Object.fromEntries(Object.keys(MATCHERS).map((k) => [k, []]));
  for (const r of rows) {
    if (!COUNTIES.includes((r.County || '').toLowerCase())) continue;
    const spotId = Object.keys(MATCHERS).find((k) => MATCHERS[k](r.Water_Body_Name || '', r.Landmark || ''));
    if (!spotId) continue;
    const t = tierOf(r);
    const start = usDate(r.AdvisoryStartDate) || usDate(r.Observation_Date);
    if (!t || !start) continue;
    out[spotId].push({
      tier: t.tier,
      ...(t.label ? { label: t.label } : {}),
      start,
      end: usDate(r.AdvisoryEndDate) || usDate(r.Case_End_Date),
      caseClosed: /closed/i.test(r.Case_Status || ''),
      location: `case-${r.Case_ID || r.Bloom_Report_ID}`,
      detail: r.Landmark || r.Water_Body_Name,
      record: `Bloom report ${r.Bloom_Report_ID}`,
      observed: usDate(r.Observation_Date),
      source: SOURCE,
      url: DATASET_URL,
    });
  }
  for (const list of Object.values(out)) {
    list.sort((a, b) => (a.start < b.start ? -1 : 1));
    // A closed case with no end date ends on its last record; only Open/Ongoing cases run on.
    for (const a of list) {
      if (a.caseClosed && !a.end) a.end = list.filter((b) => b.location === a.location).map((b) => b.start).sort().at(-1);
      delete a.caseClosed;
    }
  }
  return out;
}

async function main() {
  const file = process.argv[2];
  if (!file) { console.error('Usage: node scripts/csv-to-status.mjs <bloom-report.csv> [--write]'); process.exit(1); }
  const rows = parseCSV(await readFile(resolve(file), 'utf8'));
  const header = Object.keys(rows[0] || {});
  for (const col of ['Bloom_Report_ID', 'Case_ID', 'County', 'Water_Body_Name', 'Landmark', 'Advisory_Recommended', 'AdvisoryStartDate']) {
    if (!header.includes(col)) throw new Error(`CSV has no "${col}" column; the export format changed. Header: ${header.join(', ')}`);
  }
  const recs = toRecords(rows);
  for (const [spotId, list] of Object.entries(recs)) {
    console.log(`\n${spotId}: ${list.length} record(s)`);
    for (const a of list) console.log(`  ${a.start} ${(a.label || a.tier).padEnd(18)} ${a.location.padEnd(10)} ${a.record} · ${a.detail}`);
  }
  if (process.argv.includes('--write')) {
    const path = join(root, 'data/status.json');
    const status = JSON.parse(await readFile(path, 'utf8'));
    for (const [spotId, list] of Object.entries(recs)) {
      const entry = status[spotId] || (status[spotId] = { history: '', historySource: '', advisories: [] });
      entry.advisories = [...(entry.advisories || []).filter((a) => a.source !== SOURCE), ...list];
    }
    await writeFile(path, JSON.stringify(status, null, 2) + '\n');
    console.log('\nUpdated data/status.json');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
