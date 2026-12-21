// Boot, wiring and routing (?spot=id deep links, ?debug=1, ?replay=YYYY-MM-DD).
import { TIERS, COPY, COMMUNITY } from './config.js';
import { getStatus, fmtDate, fmtDateLong } from './status.js';
import { assetUrl } from './assets.js';
import { liveWeatherAll, replayWeather, loadWeatherCache, heatWaveWindow, todayISO } from './weather.js';
import { createStore, makeReport, photos } from './reports.js';
import { createReplay, sliderMax, dateToIndex } from './replay.js';
import { initMap, drawSpots, colourSpots, flyToSpot, showYou, renderLegend, invalidateMap, fitAll } from './map.js';
import { initSheet, openSheet, updateSheet, closeSheet, isOpen, renderCard, renderReportForm, renderList } from './panel.js';
import { initEmergency, openEmergency, isEmergencyOpen } from './emergency.js';
import { initSign, openSign, isSignOpen, spotUrl } from './sign.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

const state = {
  spots: [],
  statusData: {},
  statuses: {},        // spotId -> getStatus() result
  weather: {},         // spotId -> { days, simulated, source } | null
  weatherState: {},    // spotId -> 'ok' | 'loading' | 'unavailable'
  view: null,          // { type: 'card'|'report'|'list', spotId?, afterReport? }
  heatSim: false,                       // debug "Simulate heat wave" (live and replay)
  simReplay: params.get('sim') === '1', // ?sim=1: replay uses the synthetic summer; live mode stays real
  userLoc: null,
  debug: params.get('debug') === '1',
};

let storage = null;
try { storage = window.localStorage; } catch { /* blocked */ }
const store = createStore(storage);
const replay = createReplay();

const asOf = () => (replay.state().on ? replay.state().date : todayISO());
const spotById = (id) => state.spots.find((s) => s.id === id);

async function loadJSON(url, fallback) {
  try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return await r.json(); }
  catch { return fallback; }
}

// ---------- toast ----------
let toastTimer = null;
function toast(msg, ms = 4500) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- weather + status ----------
let weatherToken = 0;
async function refreshWeather() {
  const token = ++weatherToken;
  const date = asOf();
  const live = !replay.state().on;
  const liveSpots = [];
  state.spots.forEach((spot, i) => {
    if ((state.heatSim || state.simReplay) && !live) {
      // replay: the deterministic synthetic summer (hot, dry spell 14-28 Jul), labelled "Simulated weather"
      state.weather[spot.id] = replayWeather(spot.id, i, date, { forceSynthetic: true });
      state.weatherState[spot.id] = 'ok';
    } else if (state.heatSim) {
      // live: 7 hot, dry synthetic days ending today
      state.weather[spot.id] = { days: heatWaveWindow(date, i), simulated: true, source: 'Simulated heat wave' };
      state.weatherState[spot.id] = 'ok';
    } else if (!live) {
      state.weather[spot.id] = replayWeather(spot.id, i, date);
      state.weatherState[spot.id] = 'ok';
    } else {
      state.weather[spot.id] = null;
      state.weatherState[spot.id] = 'loading';
      liveSpots.push(spot);
    }
  });
  recompute();
  if (!liveSpots.length) return;
  const all = await liveWeatherAll(liveSpots);   // one request for every spot
  if (token !== weatherToken) return;
  for (const spot of liveSpots) {
    state.weather[spot.id] = all[spot.id];
    state.weatherState[spot.id] = all[spot.id] ? 'ok' : 'unavailable';
  }
  recompute();
}

function recompute() {
  const date = asOf();
  const reports = store.all();
  for (const spot of state.spots) {
    const wx = state.weather[spot.id];
    state.statuses[spot.id] = getStatus({
      spotId: spot.id,
      asOf: date,
      advisories: state.statusData[spot.id]?.advisories || [],
      communityReports: reports,
      weatherDays: wx ? wx.days : null,
      waterType: spot.waterType,
    });
  }
  colourSpots(state.statuses);
  rerenderView();
  renderDebug();
}

// ---------- views in the bottom sheet ----------
function cardHtml(spotId, afterReport = false) {
  const spot = spotById(spotId);
  const sd = state.statusData[spotId] || {};
  return renderCard(spot, state.statuses[spotId], state.weather[spotId], {
    history: sd.history, historySource: sd.historySource, asOf: asOf(), advisories: sd.advisories || [],
    weatherState: state.weatherState[spotId], afterReport,
  });
}

function announce(spotId) {
  const st = state.statuses[spotId];
  $('live').textContent = `${spotById(spotId).name}: ${st.tier}. ${TIERS[st.tier].headline}.`;
}

function openCard(spotId, { fly = true, afterReport = false } = {}) {
  const spot = spotById(spotId);
  if (!spot) return;
  state.view = { type: 'card', spotId, afterReport };
  openSheet(cardHtml(spotId, afterReport), { label: `${spot.name} status` });
  announce(spotId);
  if (fly) flyToSpot(spot);
  renderDebug();
}

function openList() {
  state.view = { type: 'list' };
  openSheet(renderList(state.spots, state.statuses), { label: 'All spots' });
}

function openReport(spotId) {
  const spot = spotById(spotId);
  state.view = { type: 'report', spotId };
  const label = replay.state().on ? `Report dated ${fmtDateLong(asOf())}` : 'Report dated today';
  openSheet(renderReportForm(spot, label), { label: `Report scum at ${spot.name}` });
  wireReportForm(spot);
}

function rerenderView() {
  if (!state.view || !isOpen()) return;
  if (state.view.type === 'card') updateSheet(cardHtml(state.view.spotId, state.view.afterReport));
  else if (state.view.type === 'list') updateSheet(renderList(state.spots, state.statuses));
  // the report form is left alone so typing isn't lost
}

function wireReportForm(spot) {
  let photoData = null;
  const input = $('report-photo');
  const preview = $('report-preview');
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => { photoData = fr.result; preview.src = photoData; preview.hidden = false; };
    fr.readAsDataURL(file);
  });
  const note = $('report-note');
  note.addEventListener('input', () => { $('report-count').textContent = `${note.value.length}/${COMMUNITY.noteMax}`; });

  $('report-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const signs = [...document.querySelectorAll('#report-form input[name="signs"]:checked')].map((c) => c.value);
    if (!signs.length && !photoData && !note.value.trim()) {
      $('report-error').textContent = 'Tick at least one sign, add a photo or write a note.';
      return;
    }
    const report = makeReport({ spotId: spot.id, asOf: asOf(), signs, note: note.value, photo: photoData });
    store.add(report);
    if (photoData) photos.set(report.id, photoData);
    recompute();
    openCard(spot.id, { fly: false, afterReport: true });
    toast(COPY.reportThanks, 6000);
    if (signs.includes(COMMUNITY.sickSign)) openEmergency();
  });
}

// sheet-level actions (event delegation)
async function onSheetClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const spotId = state.view?.spotId;
  if (action === 'report') openReport(spotId);
  else if (action === 'cancel-report') openCard(spotId, { fly: false });
  else if (action === 'sign') openSign(spotById(spotId));
  else if (action === 'open-spot') openCard(btn.dataset.spot);
  else if (action === 'share') {
    const url = spotUrl(spotId);
    try {
      await navigator.clipboard.writeText(url);
      toast(`${COPY.linkCopied}: ${url}`);
    } catch {
      window.prompt('Copy this link:', url);
    }
  }
}

// ---------- search ----------
function initSearch() {
  const input = $('search-input');
  const list = $('search-results');
  let results = [];
  let active = -1;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); };
  const choose = (spot) => { if (!spot) return; input.value = spot.name; close(); input.blur(); openCard(spot.id); };
  const render = () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { close(); return; }
    results = state.spots.filter((s) => s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q));
    list.innerHTML = results.length
      ? results.map((s, i) => {
        const t = state.statuses[s.id]?.tier || 'No reports';
        return `<li role="option" id="sr-${i}" data-i="${i}" aria-selected="${i === active}">
          <span><strong>${s.name}</strong> <span class="sr-city">${s.city}</span></span>
          <span class="sr-city">${TIERS[t].icon} ${t}</span></li>`;
      }).join('')
      : '<li class="sr-empty" role="option" aria-disabled="true">No matching water in this demo</li>';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (active >= 0) input.setAttribute('aria-activedescendant', `sr-${active}`);
  };
  input.addEventListener('input', () => { active = -1; render(); });
  input.addEventListener('focus', () => { if (input.value.trim()) render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!results.length) return;
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      render();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!input.value.trim()) return;
      choose(results[active >= 0 ? active : 0]);
    } else if (e.key === 'Escape') close();
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-i]');
    if (li) { e.preventDefault(); choose(results[Number(li.dataset.i)]); }
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}

// ---------- near me ----------
function haversineKm(a, b) {
  const R = 6371, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function nearMe() {
  if (!navigator.geolocation) { toast(COPY.locationFailed); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      state.userLoc = here;
      showYou(here.lat, here.lng);
      const nearest = state.spots.slice().sort((a, b) => haversineKm(here, a) - haversineKm(here, b))[0];
      if (nearest) openCard(nearest.id, { fly: false });
    },
    () => toast(COPY.locationFailed),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
}

// ---------- replay UI ----------
function syncTopbarHeight() {
  document.documentElement.style.setProperty('--topbar-h', `${document.querySelector('.topbar').offsetHeight}px`);
  invalidateMap();
}

function initReplay() {
  const toggle = $('replay-toggle');
  const bar = $('replay-bar');
  const slider = $('replay-slider');
  slider.max = String(sliderMax());
  const label = () => { $('replay-label').textContent = `Showing: ${fmtDateLong(replay.state().date)}`; };
  toggle.addEventListener('click', () => replay.setOn(!replay.state().on));
  // recomputing 8 spots is cheap, so update on every input event (no rAF: it stalls in background tabs)
  slider.addEventListener('input', () => { if (Number(slider.value) !== replay.state().index) replay.setIndex(slider.value); });
  replay.onChange((s) => {
    toggle.setAttribute('aria-pressed', String(s.on));
    bar.hidden = !s.on;
    slider.value = String(s.index);
    slider.setAttribute('aria-valuetext', fmtDateLong(s.date));
    label();
    syncTopbarHeight();
    refreshWeather();
  });
}

// ---------- debug panel (?debug=1) ----------
function renderDebug() {
  if (!state.debug) return;
  const s = replay.state();
  $('debug-info').innerHTML = `asOf: <b>${asOf()}</b><br>mode: <b>${s.on ? 'replay' : 'live'}</b>${state.heatSim ? ' · <b>heat wave simulated</b>' : ''}${state.simReplay ? ' · ?sim=1 (replay uses synthetic summer)' : ''}<br>reports stored: ${store.all().length}`;
  const id = state.view?.spotId;
  $('debug-status').textContent = id ? `${id}\n${JSON.stringify(state.statuses[id], null, 1)}` : '(open a spot to see its status object)';
}

function initDebug() {
  if (!state.debug) return;
  $('debug').hidden = false;
  $('debug-toggle').addEventListener('click', () => {
    const body = $('debug-body');
    body.hidden = !body.hidden;
    $('debug-toggle').setAttribute('aria-expanded', String(!body.hidden));
  });
  if (window.innerWidth < 768) $('debug-toggle').click(); // start collapsed on phones
  $('debug-heat').addEventListener('click', () => {
    state.heatSim = !state.heatSim;
    $('debug-heat').textContent = state.heatSim ? 'Stop heat wave' : 'Simulate heat wave';
    refreshWeather();
  });
  $('debug-clear').addEventListener('click', () => {
    store.clear(); photos.clear();
    toast('Your reports were cleared');
    recompute();
  });
}

// ---------- global keys ----------
function initKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || isEmergencyOpen() || isSignOpen()) return;
    if (isOpen() && !e.target.closest?.('#search-input')) closeSheet();
  });
  window.addEventListener('resize', syncTopbarHeight);
}

// ---------- boot ----------
async function boot() {
  const [spots, statusData, geojson] = await Promise.all([
    loadJSON(assetUrl('data/spots.json'), []),
    loadJSON(assetUrl('data/status.json'), {}),
    loadJSON(assetUrl('data/waterbodies.geojson'), null),
    loadWeatherCache(),
  ]);
  state.spots = spots;
  state.statusData = statusData;

  initMap($('map'));
  drawSpots(spots, geojson, (id) => openCard(id));
  renderLegend($('legend-body'), $('legend-toggle'));
  initSheet({ onClose: () => { state.view = null; renderDebug(); } });
  $('sheet-body').addEventListener('click', onSheetClick);
  initEmergency(() => {
    const spot = state.view?.spotId ? spotById(state.view.spotId) : null;
    return { spotName: spot?.name, dateLabel: fmtDate(asOf()), userLoc: state.userLoc };
  });
  initSign();
  initSearch();
  initReplay();
  initDebug();
  initKeys();
  $('near-me').addEventListener('click', nearMe);
  $('list-toggle').addEventListener('click', () => (isOpen() && state.view?.type === 'list' ? closeSheet() : openList()));
  syncTopbarHeight();
  fitAll(spots);

  // ?replay=2026-07-25 starts in replay mode on that date (handy for rehearsals)
  const rp = params.get('replay');
  if (rp && /^\d{4}-\d{2}-\d{2}$/.test(rp)) { replay.setIndex(dateToIndex(rp)); replay.setOn(true); }
  else refreshWeather();

  const deep = params.get('spot');
  if (deep && spotById(deep)) {
    openCard(deep);
    if (params.get('sign') === '1') openSign(spotById(deep)); // ?spot=id&sign=1 opens the printable sign
  }
}

// ---------- offline ----------
// sw.js keeps the app, data, emergency steps and viewed map tiles available with no signal.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* offline support is a bonus, never a blocker */ });
}
function showConnection() {
  const note = document.getElementById('offline-note');
  if (note) note.hidden = navigator.onLine;
}
window.addEventListener('offline', showConnection);
window.addEventListener('online', () => {
  showConnection();
  if (state.spots.length && Object.values(state.weatherState).includes('unavailable')) refreshWeather();
});
showConnection();

if (document.readyState === 'complete') boot();
else window.addEventListener('load', boot);
