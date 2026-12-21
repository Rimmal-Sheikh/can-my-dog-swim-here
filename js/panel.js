// Bottom sheet: status card, report form and list view.
import { TIERS, TIER_ORDER, COPY, COMMUNITY, WEATHER } from './config.js';
import { fmtDate, currentAdvisories } from './status.js';
import { icon } from './icons.js';
import { buildOutlook } from './outlook.js';
import { createSpring, project, rubberband, nearest, velocityFrom } from './spring.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- sheet controller ----------
// A physical sheet (Apple "Designing Fluid Interfaces"): it tracks the finger 1:1, rubber-bands past
// the top, projects a flick's momentum to pick a resting point, hands the release velocity to a
// spring, and can be grabbed again mid-flight. Phones: slides on Y. Desktop: slides in from the right
// and leaves the same way. Reduced motion: a short cross-fade instead.
const SHEET_SPRING = { damping: 1, response: 0.35 };     // calm default: no overshoot
const FLICK_SPRING = { damping: 0.85, response: 0.32 };  // a little life only after a real flick
let returnFocus = null;
let onCloseCb = () => {};
let spring = null;
let closing = false;
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const desktop = () => matchMedia('(min-width: 768px)').matches;

/** Off-screen distance for the current layout (sheet height on phones, width + margin on desktop). */
function offscreen() {
  const sheet = $('sheet');
  return desktop() ? sheet.offsetWidth + 24 : sheet.offsetHeight + 12;
}

function paint(v) {
  const sheet = $('sheet');
  if (reduce()) { sheet.style.transform = ''; return; }
  sheet.style.transform = desktop() ? `translate3d(${v}px,0,0)` : `translate3d(0,${v}px,0)`;
  // Material dims a little as it leaves, so the map underneath comes forward.
  sheet.style.opacity = desktop() ? String(1 - Math.min(1, Math.max(0, v / offscreen())) * 0.6) : '';
}

function settle(v) {
  if (closing && v >= offscreen() - 1) finishClose();
}

export function initSheet({ onClose }) {
  onCloseCb = onClose || (() => {});
  spring = createSpring({ value: 0, onUpdate: paint, onRest: settle });
  $('sheet-close').addEventListener('click', closeSheet);

  const sheet = $('sheet');
  const grip = $('sheet-grip');
  const body = $('sheet-body');
  let drag = null; // { startY, startV, samples, active }

  const begin = (y) => {
    drag = { startY: y, startV: spring.value, samples: [{ t: performance.now(), y }], active: false };
  };
  const move = (y, force) => {
    if (!drag) return false;
    const dy = y - drag.startY;
    if (!drag.active) {
      // hysteresis: commit to a drag only after ~8px, and (from the body) only downward at scroll top
      if (Math.abs(dy) < 8 && !force) return false;
      if (!force && (dy < 0 || body.scrollTop > 0)) { drag = null; return false; }
      drag.active = true; drag.startY = y; spring.stop(); sheet.classList.add('dragging');
      if (closing) { closing = false; sheet.inert = false; }  // grabbed mid-close: it follows the finger
      return true;
    }
    drag.samples.push({ t: performance.now(), y });
    if (drag.samples.length > 8) drag.samples.shift();
    const raw = drag.startV + (y - drag.startY);
    spring.set(raw < 0 ? -rubberband(-raw, sheet.offsetHeight) : raw); // soft limit past fully open
    return true;
  };
  const end = () => {
    if (!drag) return;
    const wasActive = drag.active; const v = velocityFrom(drag.samples);
    drag = null; sheet.classList.remove('dragging');
    if (!wasActive) return;
    const off = offscreen();
    const landing = spring.value + project(v);                    // where the flick is going
    const target = nearest([0, off], landing);
    const params = Math.abs(v) > 300 ? FLICK_SPRING : SHEET_SPRING;
    if (target === off) closeSheet({ velocity: v, params });
    else spring.to(0, params, v);                                 // velocity handoff: no seam
  };

  // Grip: pointer events, 1:1 from the first pixel.
  grip.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || desktop() || reduce()) return;
    grip.setPointerCapture(e.pointerId); begin(e.clientY); move(e.clientY, true);
  });
  grip.addEventListener('pointermove', (e) => { if (drag) move(e.clientY, true); });
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);

  // Body: a downward pull at scroll top drags the sheet; anything else scrolls.
  body.addEventListener('touchstart', (e) => {
    if (desktop() || reduce() || e.touches.length > 1) return;
    begin(e.touches[0].clientY);
  }, { passive: true });
  body.addEventListener('touchmove', (e) => {
    if (drag && move(e.touches[0].clientY, false)) e.preventDefault();
  }, { passive: false });
  body.addEventListener('touchend', end);
  body.addEventListener('touchcancel', end);

  addEventListener('resize', () => { if (!sheet.hidden && !closing) spring.set(0); });
}

export function isOpen() { return !$('sheet').hidden && !closing; }

export function openSheet(html, { label, focus = true } = {}) {
  const sheet = $('sheet');
  const body = $('sheet-body');
  const wasHidden = sheet.hidden;
  if (wasHidden || closing) returnFocus = returnFocus || document.activeElement;
  body.innerHTML = html;
  body.scrollTop = 0;
  sheet.setAttribute('aria-label', label || 'Details');
  sheet.removeAttribute('aria-labelledby');
  closing = false;
  sheet.inert = false;
  sheet.hidden = false;
  if (reduce()) {
    sheet.classList.remove('fade-out'); spring.set(0);
  } else if (wasHidden) {
    spring.set(offscreen());          // start just off-screen, along the path it will leave by
    spring.to(0, SHEET_SPRING);
  } else {
    spring.to(0, SHEET_SPRING);       // reopened mid-close: reverses from where it is
  }
  if (focus) body.focus({ preventScroll: true });
}

/** Re-render content in place without moving focus or scroll (used when statuses recompute). */
export function updateSheet(html) {
  const body = $('sheet-body');
  const top = body.scrollTop;
  body.innerHTML = html;
  body.scrollTop = top;
}

export function closeSheet({ velocity, params } = {}) {
  const sheet = $('sheet');
  if (sheet.hidden || closing) return;
  closing = true;
  sheet.inert = true;               // logically closed at once: no focus or clicks inside
  onCloseCb();
  if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
  if (reduce()) {
    sheet.classList.add('fade-out');
    setTimeout(() => { if (closing) finishClose(); }, 180);
    return;
  }
  spring.to(offscreen(), params || SHEET_SPRING, velocity);
}

function finishClose() {
  const sheet = $('sheet');
  closing = false;
  sheet.hidden = true;
  sheet.inert = false;
  sheet.classList.remove('fade-out');
  sheet.style.opacity = '';
  $('sheet-body').innerHTML = '';
}

// ---------- status card ----------
/**
 * spot, status (from getStatus), wx: { days, simulated, source } | null,
 * opts: { history, historySource, asOf, weatherState: 'ok'|'loading'|'unavailable', afterReport }
 */
export function renderCard(spot, status, wx, opts) {
  const t = TIERS[status.tier];
  const reasonText = esc(status.reason);
  const reason = status.sourceUrl && status.kind === 'official'
    ? `<a href="${esc(status.sourceUrl)}" target="_blank" rel="noopener">${reasonText}</a>`
    : reasonText;
  const demo = status.isDemo ? `<span class="tag tag-demo">${COPY.demoData}</span>` : '';

  return `
  <h2 class="card-title" id="card-title">${esc(spot.name)}</h2>
  <p class="card-meta">${esc(spot.city)} · ${cap(esc(spot.waterType))}</p>

  <div class="status-block" style="background-color:${t.color};color:${t.text}">
    <p class="status-word"><span class="status-icon" aria-hidden="true">${t.icon}</span>${esc(status.tier)}</p>
    <p class="status-headline">${esc(t.headline)}</p>
    <p class="status-body">${esc(t.body)}</p>
  </div>
  ${status.kind === 'weather' ? '' : `<p class="reason">${reason}${demo}</p>`}

  ${opts.afterReport ? afterReportBox() : ''}

  <div class="section">
    <h3>Bloom conditions this week</h3>
    ${weatherSection(status, wx, opts)}
  </div>

  ${opts.weatherState === 'ok' ? outlookSection(wx, spot.waterType) : ''}

  ${recordsSection(opts.advisories || [], opts.asOf)}

  ${opts.history ? `<div class="section"><h3>History</h3><p style="margin:0">${esc(opts.history)}
    ${opts.historySource ? ` <a href="${esc(opts.historySource)}" target="_blank" rel="noopener">Source</a>` : ''}</p></div>` : ''}

  <div class="section">
    <h3>Dog tips</h3>
    <ol class="tips">${COPY.tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ol>
  </div>

  <div class="card-actions">
    <button class="btn" type="button" data-action="report">${icon('search')} I see scum here</button>
    <button class="btn" type="button" data-action="sign">${icon('sign')} Print a warning sign</button>
    <button class="btn" type="button" data-action="share">${icon('share')} Share</button>
  </div>
  <p class="card-foot">${COPY.footer}</p>`;
}

/** Official records (state bloom reports, park-district postings) up to asOf, newest first. */
function recordsSection(advisories, asOf) {
  const past = advisories.filter((a) => a.start && a.start <= asOf).sort((a, b) => (a.start < b.start ? 1 : -1));
  if (!past.length) return '';
  const current = new Set(currentAdvisories(advisories, asOf));
  const line = (a) => {
    const what = a.label || (a.tier === 'None' ? 'No advisory' : `${a.tier} advisory`);
    const when = a.checked ? `posted as of ${fmtDate(a.checked)}` : fmtDate(a.start) + (a.end ? ` – ${fmtDate(a.end)}` : '');
    const src = a.record ? `${a.source}, ${a.record}` : a.source;
    return `<li${current.has(a) ? ' class="rec-current"' : ''}><strong>${esc(what)}</strong> · ${esc(when)}${a.detail ? ` · ${esc(a.detail)}` : ''}
      <br><a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(src)}</a>${current.has(a) ? ' <span class="tag tag-current">In force</span>' : ''}${a.demo ? ` <span class="tag tag-demo">${COPY.demoData}</span>` : ''}</li>`;
  };
  const first = past.slice(0, 4).map(line).join('');
  const rest = past.slice(4);
  return `<div class="section"><h3>Official records</h3>
    <ul class="records">${first}</ul>
    ${rest.length ? `<details class="records-more"><summary>Show ${rest.length} older record${rest.length > 1 ? 's' : ''}</summary><ul class="records">${rest.map(line).join('')}</ul></details>` : ''}
  </div>`;
}

function afterReportBox() {
  return `<div class="after-report" role="note">
    <strong>Thanks for warning other owners.</strong>
    <a href="${COPY.stateReportUrl}" target="_blank" rel="noopener">Also report it to the State Water Board</a>
    · or call the California HABs hotline <a href="${COPY.habsHotlineTel}">${COPY.habsHotline}</a>.
  </div>`;
}

function weatherSection(status, wx, opts) {
  if (opts.weatherState === 'loading') return `<p class="weather-na">Loading this week's weather…</p>`;
  if (!wx || !status.weather) return `<p class="weather-na">${COPY.weatherUnavailable}</p><p class="caption">${COPY.meterCaption}</p>`;
  const w = status.weather;
  const segs = Array.from({ length: WEATHER.maxScore }, (_, i) => `<span class="${i < w.score ? 'on' : ''}"></span>`).join('');
  const sim = wx.simulated ? `<span class="tag tag-sim">${COPY.simulatedWeather}</span>` : '';
  const reasons = w.reasons.length ? w.reasons : ['No bloom-favouring conditions this week'];
  return `
    <p style="margin:0"><span class="meter-score">${w.score} of ${WEATHER.maxScore}</span> ${sim}</p>
    <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${WEATHER.maxScore}" aria-valuenow="${w.score}" aria-label="Bloom conditions score">${segs}</div>
    <ul class="meter-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${miniChart(wx.days)}
    <p class="caption">Daily highs (${esc(wx.source)}). ${COPY.meterCaption}</p>`;
}

/** Next 7 days: the conditions score run forward on the forecast (js/outlook.js). Live weather only. */
export function outlookSection(wx, waterType) {
  if (!wx || wx.simulated || !wx.forecast) return '';
  const o = buildOutlook({ history: wx.history, forecast: wx.forecast, waterType });
  if (!o) return '';
  const dayCells = o.days.map((d) => {
    const segs = Array.from({ length: WEATHER.maxScore }, (_, i) =>
      `<span class="${i < d.score ? 'on' : ''}"></span>`).reverse().join('');
    return `<li class="od-day" aria-label="${esc(d.weekday)}: ${d.score} of ${WEATHER.maxScore}, high ${Math.round(d.tmaxF)}°F">
      <span class="od-stack" aria-hidden="true">${segs}</span>
      <span class="od-wd" aria-hidden="true">${esc(d.weekday.slice(0, 2))}</span>
      <span class="od-hi" aria-hidden="true">${Math.round(d.tmaxF)}°</span></li>`;
  }).join('');
  const w0 = Math.round(o.days[0].waterF), w1 = Math.round(o.days.at(-1).waterF);
  const g = Math.round(Math.max(...o.days.map((d) => d.growth)) * 100);
  const water = w0 === w1 ? `about ${w0}°F` : `about ${w0}°F, ${w1 > w0 ? 'rising' : 'falling'} to ${w1}°F`;
  return `
  <div class="section outlook">
    <h3>Next 7 days</h3>
    <p class="outlook-headline outlook-${o.trend}">${esc(o.headline)}</p>
    <ol class="od-days">${dayCells}</ol>
    <p class="outlook-water">Estimated water: ${water}. ${g < 10
      ? 'That is cold for toxic algae, so they grow slowly, but existing blooms and their toxins can last for weeks.'
      : `At that temperature, toxic algae grow at about ${g}% of their top speed.`}</p>
    <p class="caption">Conditions score on the forecast (${esc(wx.source)}). Not a bloom forecast: blooms can form or linger in any weather. Water temperature is a rough estimate from air temperature.</p>
  </div>`;
}

/** 7-day mini chart: inline SVG bars for daily highs, a drop on rainy days. */
export function miniChart(days) {
  const W = 320, H = 120, padB = 20, padT = 30, gap = 8, padR = 34;
  const bw = (W - padR - gap * (days.length + 1)) / days.length;
  const lo = 40, hi = 105;
  const y = (f) => H - padB - ((Math.max(lo, Math.min(hi, f)) - lo) / (hi - lo)) * (H - padB - padT);
  const wd = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const bars = days.map((d, i) => {
    const x = gap + i * (bw + gap);
    const top = y(d.tmaxF);
    const hot = d.tmaxF >= WEATHER.hotF;
    const rainy = d.rainIn >= WEATHER.rainyDayIn;
    const dow = wd[new Date(`${d.date}T12:00:00Z`).getUTCDay()];
    return `
      <rect x="${x}" y="${top}" width="${bw}" height="${H - padB - top}" rx="3" fill="${hot ? '#d97706' : '#B9C7CF'}"/>
      <text x="${x + bw / 2}" y="${top - 4}" text-anchor="middle" font-size="11" font-weight="600" fill="#0B2E3F">${Math.round(d.tmaxF)}°</text>
      ${rainy ? `<path transform="translate(${x + bw / 2 - 5} ${top - 27}) scale(.42)" d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11Z" fill="#2F7FA8"/>` : ''}
      <text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle" font-size="11" fill="#4A6372">${dow}</text>`;
  }).join('');
  const label = days.map((d) => `${fmtDate(d.date)}: ${Math.round(d.tmaxF)}°F${d.rainIn >= WEATHER.rainyDayIn ? `, ${d.rainIn} in rain` : ''}`).join('; ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily highs: ${esc(label)}">
    <line x1="0" x2="${W - padR + 2}" y1="${y(WEATHER.hotF)}" y2="${y(WEATHER.hotF)}" stroke="#d97706" stroke-dasharray="4 3" stroke-width="1"/>
    <text x="${W - 2}" y="${y(WEATHER.hotF) + 4}" text-anchor="end" font-size="10" fill="#92400e">80°F</text>
    ${bars}</svg>`;
}

// ---------- report form ----------
export function renderReportForm(spot, asOfLabel) {
  return `
  <h2 class="card-title">I see scum here</h2>
  <p class="card-meta">${esc(spot.name)} · ${esc(asOfLabel)}</p>
  <form class="report-form" id="report-form" novalidate>
    <fieldset>
      <legend>Photo (optional, stays on this device)</legend>
      <label class="btn file-label" for="report-photo">${icon('camera')} Add a photo</label>
      <input id="report-photo" class="visually-hidden" type="file" accept="image/*" capture="environment">
      <img id="report-preview" class="photo-preview" alt="Photo preview" hidden>
    </fieldset>
    <fieldset>
      <legend>What do you see?</legend>
      ${COMMUNITY.signs.map((s, i) => `<label class="check"><input type="checkbox" name="signs" value="${esc(s)}" id="sign-${i}"> ${esc(s)}</label>`).join('')}
    </fieldset>
    <fieldset>
      <label for="report-note" style="font-weight:700">Note (optional)</label>
      <textarea id="report-note" maxlength="${COMMUNITY.noteMax}" placeholder="Where exactly? How much?"></textarea>
      <div class="counter" id="report-count" aria-live="polite">0/${COMMUNITY.noteMax}</div>
    </fieldset>
    <p id="report-error" role="alert" style="color:#b91c1c;margin:0 0 8px"></p>
    <div class="card-actions" style="border-top:0">
      <button class="btn btn-primary" type="submit">Submit report</button>
      <button class="btn" type="button" data-action="cancel-report">Cancel</button>
    </div>
    <p class="caption">Saved on this device only.</p>
  </form>`;
}

// ---------- list view (accessible alternative to the map) ----------
export function renderList(spots, statuses) {
  const sorted = spots.slice().sort((a, b) =>
    TIER_ORDER.indexOf(statuses[a.id]?.tier) - TIER_ORDER.indexOf(statuses[b.id]?.tier) || a.name.localeCompare(b.name));
  return `
  <h2 class="card-title">All spots</h2>
  <ul class="spot-list">
    ${sorted.map((s) => {
      const tier = statuses[s.id]?.tier || 'No reports';
      const t = TIERS[tier];
      return `<li><button type="button" data-action="open-spot" data-spot="${esc(s.id)}">
        <span><span class="sl-name">${esc(s.name)}</span><span class="sl-sub">${esc(s.city)} · ${cap(esc(s.waterType))}</span></span>
        <span class="badge" style="background:${t.color};color:${t.text}"><span aria-hidden="true">${t.icon}</span> ${esc(tier)}</span>
      </button></li>`;
    }).join('')}
  </ul>`;
}
