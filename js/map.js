// Leaflet map, water body layers (polygons or circle markers), colours, legend.
import { MAP, TIERS, TIER_ORDER } from './config.js';

let map = null;
let youMarker = null;
const layersBySpot = new Map(); // spotId -> array of Leaflet layers
const namesBySpot = new Map();
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initMap(el) {
  if (!window.L) {
    el.innerHTML = '<p class="map-fallback">The map could not load (no connection?). Use the List button to see every spot.</p>';
    return null;
  }
  map = L.map(el, { zoomControl: true, attributionControl: true }).setView(MAP.center, MAP.zoom);
  L.tileLayer(MAP.tiles, { maxZoom: 19, attribution: MAP.attribution }).addTo(map);
  map.zoomControl.setPosition('topright');
  return map;
}

function styleFor(tier) {
  const t = TIERS[tier] || TIERS['No reports'];
  return { color: t.stroke, weight: 2, fillColor: t.color, fillOpacity: MAP.polygonFillOpacity };
}

/**
 * Draws every spot. Spots with polygons in the GeoJSON get polygons;
 * the rest get a circle marker at their lat/lng. Works with zero polygons.
 */
export function drawSpots(spots, geojson, onSelect) {
  if (!map) return;
  const features = (geojson && Array.isArray(geojson.features)) ? geojson.features : [];
  for (const spot of spots) {
    const mine = features.filter((f) => f.properties && f.properties.spotId === spot.id);
    const layers = [];
    if (mine.length) {
      for (const f of mine) {
        const layer = L.geoJSON(f, { style: () => styleFor('No reports') });
        layer.on('click', () => onSelect(spot.id));
        layer.on('mouseover', () => layer.setStyle({ fillOpacity: MAP.polygonHoverOpacity }));
        layer.on('mouseout', () => layer.setStyle({ fillOpacity: MAP.polygonFillOpacity }));
        layer.bindTooltip(spot.name, { sticky: true });
        layer.addTo(map);
        layers.push(layer);
      }
    }
    // A marker is always drawn when there's no polygon. With polygons, a small marker
    // still helps at low zoom where a small pond is only a pixel or two.
    const marker = L.circleMarker([spot.lat, spot.lng], {
      radius: mine.length ? 7 : MAP.markerRadius,
      ...styleFor('No reports'),
      fillOpacity: 0.9,
    });
    marker.on('click', () => onSelect(spot.id));
    marker.bindTooltip(spot.name);
    marker.addTo(map);
    layers.push(marker);
    layersBySpot.set(spot.id, layers);
    namesBySpot.set(spot.id, spot.name);
  }

}

export function colourSpots(statusById) {
  for (const [spotId, layers] of layersBySpot) {
    const st = statusById[spotId];
    const tier = st ? st.tier : 'No reports';
    for (const layer of layers) {
      const s = styleFor(tier);
      if (layer instanceof L.CircleMarker) s.fillOpacity = 0.9;
      layer.setStyle(s);
      layer.setTooltipContent(`${namesBySpot.get(spotId)} — ${tier}`);
    }
  }
}

/** Fit every spot in view (call after layout has settled). */
export function fitAll(spots) {
  if (!map || spots.length < 2) return;
  map.invalidateSize();
  // The top bar floats over the map, so keep spots clear of it.
  map.fitBounds(L.latLngBounds(spots.map((s) => [s.lat, s.lng])), {
    paddingTopLeft: [28, chromeTop() + 28], paddingBottomRight: [28, 28], animate: false,
  });
}

export function invalidateMap() { if (map) map.invalidateSize(); }

export function flyToSpot(spot) {
  if (!map) return;
  const layers = layersBySpot.get(spot.id) || [];
  const polys = layers.filter((l) => !(l instanceof L.CircleMarker));
  let target = { center: [spot.lat, spot.lng], zoom: MAP.spotZoom };
  if (polys.length) {
    const b = L.featureGroup(polys).getBounds();
    target = { center: b.getCenter(), zoom: Math.min(map.getBoundsZoom(b, false, [40, 40]), 16) };
  }
  // Offset so the spot is not hidden under the bottom sheet on phones.
  const center = offsetForSheet(target.center, target.zoom);
  if (reduceMotion()) map.setView(center, target.zoom, { animate: false });
  else map.flyTo(center, target.zoom, { duration: 0.8 });
}

const chromeTop = () => document.querySelector('.topbar')?.offsetHeight || 0;

function offsetForSheet(latlng, zoom) {
  const p = map.project(latlng, zoom);
  if (window.innerWidth >= 768) { p.x += 230; p.y -= chromeTop() / 2; } // card on the right; bar on top
  else p.y += window.innerHeight * 0.32 - chromeTop() / 2;                 // card at the bottom
  return map.unproject(p, zoom);
}

export function showYou(lat, lng) {
  if (!map) return;
  if (youMarker) youMarker.remove();
  youMarker = L.marker([lat, lng], {
    icon: L.divIcon({ className: 'you-dot', iconSize: [18, 18] }),
    keyboard: false, title: 'You are here',
  }).addTo(map);
  if (reduceMotion()) map.setView([lat, lng], 12, { animate: false });
  else map.flyTo([lat, lng], 12, { duration: 0.8 });
}

export function renderLegend(listEl, toggleBtn) {
  listEl.innerHTML = TIER_ORDER.map((tier) => {
    const t = TIERS[tier];
    return `<li><span class="swatch" style="background:${t.color};border-color:${t.stroke}" aria-hidden="true"></span>
      <span aria-hidden="true">${t.icon}</span> ${tier}</li>`;
  }).join('') + '<li><span class="legend-note">No reports ≠ safe. Always look first.</span></li>';
  const collapse = (collapsed) => {
    listEl.hidden = collapsed;
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  };
  if (window.innerWidth < 768) collapse(true);
  toggleBtn.addEventListener('click', () => collapse(!listEl.hidden));
}
