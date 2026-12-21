// ALL thresholds, colours, copy strings and dates live here.
// Product rule: there is no "safe" tier. The lowest tier is "No reports".

import { icon } from './icons.js';

export const APP_NAME = 'Can My Dog Swim Here?';

// Set this to the deployed URL (e.g. "https://yourname.github.io/can-my-dog-swim-here/")
// so printed QR codes point at the live site even when printed from localhost.
// Empty = use the address the page is currently served from.
export const PUBLIC_URL = 'https://rimmal-sheikh.github.io/can-my-dog-swim-here/';

export const MAP = {
  center: [37.72, -122.05],
  zoom: 10,
  spotZoom: 14,
  tiles: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  polygonFillOpacity: 0.55,
  polygonHoverOpacity: 0.8,
  markerRadius: 13,
};

// Tier order: highest precedence first.
export const TIER_ORDER = ['Danger', 'Warning', 'Caution', 'Bloom conditions', 'No reports'];

// text colours chosen for WCAG AA (>= 4.5:1) against each fill; checked by tests.
export const TIERS = {
  'Danger': {
    color: '#7f1d1d', stroke: '#450a0a', text: '#ffffff', icon: icon('stop'),
    headline: 'Stay out',
    body: 'Keep your dog away from the water and the shore.',
  },
  'Warning': {
    color: '#dc2626', stroke: '#7f1d1d', text: '#ffffff', icon: icon('warn'),
    headline: 'Keep your dog out',
    body: 'Keep your dog out of the water and away from scum.',
  },
  'Caution': {
    // white on #ea580c is only 3.6:1, so near-black is used (5.0:1).
    color: '#ea580c', stroke: '#9a3412', text: '#111827', icon: icon('flag'),
    headline: 'Bloom reported here',
    body: 'Keep your dog out until it clears.',
  },
  'Bloom conditions': {
    color: '#d97706', stroke: '#92400e', text: '#111827', icon: icon('sun'),
    headline: 'Conditions favour blooms this week',
    body: "Don't let your dog drink the water or eat anything on the shore.",
  },
  'No reports': {
    color: '#6b7280', stroke: '#374151', text: '#ffffff', icon: icon('eye'),
    headline: 'No reports here',
    body: "That doesn't mean safe. Look before your dog goes in.",
  },
};

export const WEATHER = {
  hotF: 80,            // avg daily high >= this: +1
  veryHotF: 90,        // avg daily high >= this: +1 more
  dryIn: 0.1,          // total 7-day rain < this: +1
  bloomScore: 3,       // score >= this -> Bloom conditions
  maxScore: 4,
  windowDays: 7,
  rainyDayIn: 0.01,    // a day with at least this much rain gets a drop icon
  stillWaterTypes: ['pond', 'lake', 'reservoir', 'lagoon', 'canal'],
  liveCacheMs: 60 * 60 * 1000,
  liveUrl: (lat, lng) =>
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    '&daily=temperature_2m_max,precipitation_sum&past_days=7&forecast_days=1' +
    '&temperature_unit=fahrenheit&precipitation_unit=inch&timezone=America%2FLos_Angeles',
};

// Official records with no end date stop counting after this many days with nothing newer.
// (State cases are often left "Open" for years; a park-district posting is re-checked by hand.)
export const ADVISORY = {
  maxAgeDays: 365,
};

export const COMMUNITY = {
  windowDays: 7,       // a report raises a spot to Caution for this many days (inclusive)
  storageKey: 'cmdsh.reports.v1',
  noteMax: 200,
  signs: [
    'Green or blue-green water',
    'Paint-like streaks',
    'Floating mats or scum',
    'Foam',
    'Dead fish',
    'A dog got sick here',
  ],
  sickSign: 'A dog got sick here',
};

export const DATES = {
  timeZone: 'America/Los_Angeles',
  replayStart: '2026-07-01',
  replayEnd: '2026-08-31',
  weatherCacheStart: '2026-06-24',   // 7 days before replayStart
  heatWaveStart: '2026-07-14',       // synthetic hot, dry spell
  heatWaveEnd: '2026-07-28',
};

export const COPY = {
  tips: [
    'Most serious dog poisonings come from eating algae or scum along the shoreline, not just from swimming.',
    "Don't let your dog drink the water or lick its fur after a swim. Rinse with fresh water.",
    'Bright green, blue-green or reddish water, paint-like streaks, mats or foam: keep away.',
  ],
  meterCaption: 'Not an official test.',
  weatherUnavailable: 'Weather unavailable right now',
  simulatedWeather: 'Simulated weather',
  demoData: 'Demo data',
  footer: 'Official advisories override this app. Not veterinary advice.',
  reportThanks: 'Thanks. This spot now shows Caution for 7 days so the next owner is warned.',
  noReportsReason: 'No official advisory or neighbour reports',
  locationFailed: "Couldn't get your location",
  linkCopied: 'Link copied',
  stateReportUrl: 'https://mywaterquality.ca.gov/habs/bloom-report/',
  habsHotline: '1-844-729-6466',
  habsHotlineTel: 'tel:+18447296466',
  vetSearchUrl: 'https://www.google.com/maps/search/emergency+vet+near+me',
};
