// Brand icon set: one hand-drawn 24px line style (2px round strokes) so every icon matches.
// Replaces emoji, which render differently on every phone and read as generic.

const P = {
  stop: '<circle cx="12" cy="12" r="9"/><path d="M7.5 12h9" stroke-width="2.8"/>',
  warn: '<path d="M12 3.5 21.5 20h-19Z"/><path d="M12 10v4.5"/><path d="M12 17.4v.1" stroke-width="2.8"/>',
  flag: '<path d="M5.5 21V3.5"/><path d="M5.5 4h12l-2.5 4 2.5 4h-12"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  sign: '<rect x="3.5" y="3.5" width="17" height="11" rx="2"/><path d="M12 14.5V21M8.5 21h7M12 6.8v3.4M12 12.2v.1"/>',
  share: '<path d="M12 3.5v11M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5v-6.5"/>',
  camera: '<path d="M3.5 8.5A1.5 1.5 0 0 1 5 7h2.5l1.5-2.5h6L16.5 7H19a1.5 1.5 0 0 1 1.5 1.5V18A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18Z"/><circle cx="12" cy="13" r="3.5"/>',
  locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><path d="M4.5 6.5v.1M4.5 12v.1M4.5 17.5v.1" stroke-width="3"/>',
  replay: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.5H8"/><path d="M12 7.5V12l3 2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.5"/><path d="M7 14h10v6.5H7Z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
};

/** Inline SVG icon, decorative (screen readers read the text beside it). */
export function icon(name, size = 20, cls = '') {
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name]}</svg>`;
}

/** Filled paw for the emergency button. */
export const PAW = '<svg class="ic" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><ellipse cx="12" cy="16" rx="5" ry="4.2"/><ellipse cx="5.2" cy="10.6" rx="2" ry="2.6" transform="rotate(-20 5.2 10.6)"/><ellipse cx="9.3" cy="6.6" rx="2.1" ry="2.8" transform="rotate(-8 9.3 6.6)"/><ellipse cx="14.7" cy="6.6" rx="2.1" ry="2.8" transform="rotate(8 14.7 6.6)"/><ellipse cx="18.8" cy="10.6" rx="2" ry="2.6" transform="rotate(20 18.8 10.6)"/></svg>';
