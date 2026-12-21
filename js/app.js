// Boot, wiring, routing.
import { initMap, drawSpots, renderLegend } from './map.js';

async function loadJSON(url, fallback) {
  try { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return await r.json(); }
  catch { return fallback; }
}

async function boot() {
  const spots = await loadJSON('data/spots.json', []);
  initMap(document.getElementById('map'));
  drawSpots(spots, null, (id) => console.log('select', id));
  renderLegend(document.getElementById('legend-body'), document.getElementById('legend-toggle'));
  window.__spots = spots;
}
window.addEventListener('load', boot);
