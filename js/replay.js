// "Replay summer 2026" state: on/off and the slider date.
import { DATES } from './config.js';
import { addDays, daysBetween } from './status.js';

export const sliderMax = () => daysBetween(DATES.replayStart, DATES.replayEnd);
export const indexToDate = (i) => addDays(DATES.replayStart, Math.max(0, Math.min(sliderMax(), Math.round(i))));
export const dateToIndex = (iso) => Math.max(0, Math.min(sliderMax(), daysBetween(DATES.replayStart, iso)));

export function createReplay(initial = {}) {
  let on = !!initial.on;
  let index = initial.date ? dateToIndex(initial.date) : 0;
  const listeners = [];
  const state = () => ({ on, date: indexToDate(index), index });
  const emit = () => listeners.forEach((fn) => fn(state()));
  return {
    state,
    onChange(fn) { listeners.push(fn); },
    setOn(v) { on = !!v; emit(); },
    setIndex(i) { index = Math.max(0, Math.min(sliderMax(), Number(i) || 0)); emit(); },
  };
}
