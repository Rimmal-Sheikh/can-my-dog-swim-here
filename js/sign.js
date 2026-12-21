// Printable QR warning sign for one spot.
import { PUBLIC_URL } from './config.js';

const $ = (id) => document.getElementById(id);
let lastFocus = null;

/** Absolute URL of the app with ?spot=id (uses PUBLIC_URL when set, for printing from localhost). */
export function spotUrl(spotId, base = PUBLIC_URL || (location.origin + location.pathname)) {
  const u = new URL(base);
  u.search = '';
  u.hash = '';
  u.searchParams.set('spot', spotId);
  return u.toString();
}

export function initSign() {
  $('sign-back').addEventListener('click', closeSign);
  $('sign-print').addEventListener('click', () => window.print());
  $('sign-view').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeSign(); } });
}

export function openSign(spot) {
  const url = spotUrl(spot.id);
  $('sign-spot').textContent = spot.name;
  $('sign-url').textContent = url;
  const qr = $('sign-qr');
  qr.innerHTML = '';
  if (window.QRCode) {
    // eslint-disable-next-line no-new
    new window.QRCode(qr, { text: url, width: 512, height: 512, colorDark: '#000000', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
    qr.setAttribute('aria-label', `QR code linking to ${url}`);
    qr.setAttribute('role', 'img');
  } else {
    qr.innerHTML = '<p>QR code library could not load (offline?). The link is printed below.</p>';
  }
  lastFocus = document.activeElement;
  $('sign-view').hidden = false;
  $('sign-back').focus();
}

export function closeSign() {
  if ($('sign-view').hidden) return;
  $('sign-view').hidden = true;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
}

export const isSignOpen = () => !$('sign-view').hidden;
