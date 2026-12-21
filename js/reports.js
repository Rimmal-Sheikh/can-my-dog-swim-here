// Community "I see scum" reports: kept in memory and localStorage.
// Photos stay in memory only (no base64 in localStorage); reports store a hasPhoto flag.
import { COMMUNITY } from './config.js';

export function makeReport({ spotId, asOf, signs = [], note = '', photo = null }) {
  return {
    id: `r-${Date.now().toString(36)}-${Math.floor(performance.now() * 1000).toString(36)}`,
    spotId,
    date: asOf,
    signs: signs.filter((s) => COMMUNITY.signs.includes(s)),
    note: String(note || '').trim().slice(0, COMMUNITY.noteMax),
    hasPhoto: !!photo,
  };
}

export function createStore(storage) {
  const key = COMMUNITY.storageKey;
  let items;
  try {
    const parsed = JSON.parse(storage?.getItem(key) ?? '[]');
    items = Array.isArray(parsed) ? parsed : [];
  } catch {
    items = [];
  }
  const save = () => { try { storage?.setItem(key, JSON.stringify(items)); } catch { /* quota / private mode */ } };
  return {
    all: () => items.slice(),
    add(report) { items.push(report); save(); return report; },
    clear() { items = []; try { storage?.removeItem(key); } catch { /* ignore */ } },
  };
}

/** Photos for this session only: reportId -> data URL. */
export const photos = new Map();
