// Emergency screen ("My dog went in"). Markup is static in index.html so it
// works offline; this module only opens/closes it, traps focus and fills in the spot.
import { COPY } from './config.js';

const $ = (id) => document.getElementById(id);
let lastFocus = null;
let getContext = () => ({});

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function vetSentence({ spotName, dateLabel } = {}) {
  const where = spotName ? ` at ${spotName}${dateLabel ? `, ${dateLabel}` : ''}` : (dateLabel ? ` on ${dateLabel}` : '');
  return `Possible blue-green algae (cyanobacteria) exposure${where}.`;
}

export function initEmergency(contextFn) {
  getContext = contextFn || getContext;
  $('sos-btn').addEventListener('click', openEmergency);
  $('em-close').addEventListener('click', closeEmergency);
  $('em-copy').addEventListener('click', async () => {
    const text = vetSentence(getContext());
    const btn = $('em-copy');
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied ✓'; }
    catch {
      // fallback: select the sentence so the user can copy it
      const r = document.createRange(); r.selectNodeContents($('em-vet-text'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      btn.textContent = 'Selected: copy it now';
    }
    setTimeout(() => { btn.textContent = 'Copy this for the vet'; }, 2500);
  });
  const overlay = $('emergency');
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEmergency(); return; }
    if (e.key !== 'Tab') return;
    const f = [...overlay.querySelectorAll(FOCUSABLE)];
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === $('em-title'))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}

export function openEmergency() {
  const ctx = getContext();
  $('em-vet-text').textContent = `"${vetSentence(ctx)}"`;
  $('em-vet').href = ctx.userLoc
    ? `https://www.google.com/maps/search/emergency+vet/@${ctx.userLoc.lat.toFixed(4)},${ctx.userLoc.lng.toFixed(4)},13z`
    : COPY.vetSearchUrl;
  lastFocus = document.activeElement;
  const overlay = $('emergency');
  anchorToSos(overlay);
  // Grows out of the button that opened it (and goes back into it on close).
  overlay.classList.remove('em-leave', 'em-animate');
  overlay.classList.add('em-enter');
  overlay.hidden = false;
  void overlay.offsetWidth;                       // commit the start frame
  overlay.classList.add('em-animate');
  overlay.classList.remove('em-enter');
  $('app').setAttribute('aria-hidden', 'true');
  $('app').inert = true;
  overlay.scrollTop = 0;
  $('em-title').focus();
}

export function closeEmergency() {
  const overlay = $('emergency');
  if (overlay.hidden || overlay.classList.contains('em-leave')) return;
  anchorToSos(overlay);
  overlay.classList.add('em-animate', 'em-leave');
  let done = false;
  const finish = () => {
    if (done || !overlay.classList.contains('em-leave')) return;
    done = true;
    overlay.hidden = true;
    overlay.classList.remove('em-leave', 'em-animate');
  };
  const onEnd = (e) => { if (e.target === overlay) { overlay.removeEventListener('transitionend', onEnd); finish(); } };
  overlay.addEventListener('transitionend', onEnd);
  setTimeout(finish, 450);                        // fallback if no transition runs
  $('app').removeAttribute('aria-hidden');
  $('app').inert = false;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}

export const isEmergencyOpen = () => !$('emergency').hidden && !$('emergency').classList.contains('em-leave');

function anchorToSos(overlay) {
  const r = $('sos-btn').getBoundingClientRect();
  overlay.style.setProperty('--sos-x', `${r.left + r.width / 2}px`);
  overlay.style.setProperty('--sos-y', `${r.top + r.height / 2}px`);
}
