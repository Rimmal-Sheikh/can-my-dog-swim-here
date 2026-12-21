// Bottom sheet: status card, report form and list view.
import { TIERS, TIER_ORDER, COPY, COMMUNITY, WEATHER } from './config.js';
import { fmtDate, currentAdvisories } from './status.js';

const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- sheet controller ----------
let returnFocus = null;
let onCloseCb = () => {};

export function initSheet({ onClose }) {
  onCloseCb = onClose || (() => {});
  $('sheet-close').addEventListener('click', closeSheet);

  // swipe / drag down on the grip to close
  const sheet = $('sheet');
  const grip = $('sheet-grip');
  let startY = null;
  grip.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    startY = e.clientY; sheet.classList.add('dragging'); grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    const dy = Math.max(0, e.clientY - startY);
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const end = (e) => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    startY = null; sheet.classList.remove('dragging'); sheet.style.transform = '';
    if (dy > 80) closeSheet();
  };
  grip.addEventListener('pointerup', end);
  grip.addEventListener('pointercancel', end);
}

export function isOpen() { return !$('sheet').hidden; }

export function openSheet(html, { label, focus = true } = {}) {
  const sheet = $('sheet');
  const body = $('sheet-body');
  if (sheet.hidden) returnFocus = document.activeElement;
  body.innerHTML = html;
  body.scrollTop = 0;
  sheet.setAttribute('aria-label', label || 'Details');
  sheet.removeAttribute('aria-labelledby');
  sheet.hidden = false;
  if (focus) body.focus({ preventScroll: true });
}

/** Re-render content in place without moving focus or scroll (used when statuses recompute). */
export function updateSheet(html) {
  const body = $('sheet-body');
  const top = body.scrollTop;
  body.innerHTML = html;
  body.scrollTop = top;
}

export function closeSheet() {
  const sheet = $('sheet');
  if (sheet.hidden) return;
  sheet.hidden = true;
  $('sheet-body').innerHTML = '';
  onCloseCb();
  if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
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

  <div class="status-block" style="background:${t.color};color:${t.text}">
    <p class="status-word"><span class="status-icon" aria-hidden="true">${t.icon}</span>${esc(status.tier)}</p>
    <p class="status-headline">${esc(t.headline)}</p>
    <p class="status-body">${esc(t.body)}</p>
  </div>
  <p class="reason">${reason}${demo}</p>

  ${opts.afterReport ? afterReportBox() : ''}

  <div class="section">
    <h3>Bloom conditions this week</h3>
    ${weatherSection(status, wx, opts)}
  </div>

  ${recordsSection(opts.advisories || [], opts.asOf)}

  ${opts.history ? `<div class="section"><h3>History</h3><p style="margin:0">${esc(opts.history)}
    ${opts.historySource ? ` <a href="${esc(opts.historySource)}" target="_blank" rel="noopener">Source</a>` : ''}</p></div>` : ''}

  <div class="section">
    <h3>Dog tips</h3>
    <ol class="tips">${COPY.tips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ol>
  </div>

  <div class="card-actions">
    <button class="btn" type="button" data-action="report">🔎 I see scum here</button>
    <button class="btn" type="button" data-action="sign">🖨 Print a warning sign</button>
    <button class="btn" type="button" data-action="share">🔗 Share</button>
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
    <p class="caption">State records rarely have end dates: the newest record in each case stays in force until a newer one replaces it.</p>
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
  const range = `${fmtDate(wx.days[0].date)} – ${fmtDate(wx.days.at(-1).date)}`;
  const reasons = w.reasons.length ? w.reasons : ['No bloom-favouring conditions this week'];
  return `
    <p style="margin:0"><span class="meter-score">${w.score} of ${WEATHER.maxScore}</span> ${sim}</p>
    <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${WEATHER.maxScore}" aria-valuenow="${w.score}" aria-label="Bloom conditions score">${segs}</div>
    <ul class="meter-reasons">${reasons.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
    ${miniChart(wx.days)}
    <p class="caption">Daily highs, ${esc(range)} (${esc(wx.source)}). ${COPY.meterCaption}</p>`;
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
      <rect x="${x}" y="${top}" width="${bw}" height="${H - padB - top}" rx="3" fill="${hot ? '#d97706' : '#9ca3af'}"/>
      <text x="${x + bw / 2}" y="${top - 4}" text-anchor="middle" font-size="11" fill="#111827">${Math.round(d.tmaxF)}°</text>
      ${rainy ? `<text x="${x + bw / 2}" y="${top - 16}" text-anchor="middle" font-size="12">💧</text>` : ''}
      <text x="${x + bw / 2}" y="${H - 5}" text-anchor="middle" font-size="11" fill="#4b5563">${dow}</text>`;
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
      <label class="btn file-label" for="report-photo">📷 Add a photo</label>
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
    <p class="caption">Your report is saved on this device only. It marks this spot Caution for 7 days.</p>
  </form>`;
}

// ---------- list view (accessible alternative to the map) ----------
export function renderList(spots, statuses) {
  const sorted = spots.slice().sort((a, b) =>
    TIER_ORDER.indexOf(statuses[a.id]?.tier) - TIER_ORDER.indexOf(statuses[b.id]?.tier) || a.name.localeCompare(b.name));
  return `
  <h2 class="card-title">All spots</h2>
  <p class="card-meta">Most serious first. Select one for details.</p>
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
