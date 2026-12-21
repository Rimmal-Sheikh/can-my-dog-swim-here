// Interruptible springs and gesture physics, after Apple's "Designing Fluid Interfaces" (WWDC 2018).
// Springs are described the designer way: damping ratio (1 = no overshoot) and response (seconds).
// Pure functions + a tiny rAF driver; no dependencies.

/** One integration step of a damped spring (mass 1). Sub-steps keep it stable at any frame rate. */
export function springStep({ x, v }, target, { damping = 1, response = 0.4 } = {}, dt) {
  const k = (2 * Math.PI / response) ** 2;          // stiffness
  const c = (4 * Math.PI * damping) / response;      // damping coefficient
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const a = -k * (x - target) - c * v;
    v += a * h;
    x += v * h;
  }
  return { x, v };
}

/** Distance a flick travels before stopping (Apple's projection; d = 0.998 is normal scroll feel). */
export function project(velocity, decelerationRate = 0.998) {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Progressive resistance past a boundary. */
export function rubberband(overshoot, dimension, constant = 0.55) {
  if (!overshoot) return 0;
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

export function nearest(points, value) {
  return points.reduce((best, p) => (Math.abs(p - value) < Math.abs(best - value) ? p : best), points[0]);
}

/** Velocity (units/s) from {t (ms), y} samples, using only the last ~100 ms. */
export function velocityFrom(samples, windowMs = 100) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= windowMs) || samples[0];
  const dt = (last.t - first.t) / 1000;
  return dt > 0 ? (last.y - first.y) / dt : 0;
}

/**
 * A live spring value. `to()` retargets from the current value and velocity (interruptible,
 * no brick wall on reversal); `set()` jumps (used while a finger is tracking 1:1).
 */
export function createSpring({
  value = 0,
  onUpdate = () => {},
  onRest = () => {},
  raf = (cb) => requestAnimationFrame(cb),
  caf = (id) => cancelAnimationFrame(id),
  now = () => performance.now(),
} = {}) {
  let x = value, v = 0, target = value, params = { damping: 1, response: 0.4 };
  let id = null, last = 0;

  const frame = (t) => {
    const dt = Math.min(Math.max((t - last) / 1000, 0), 1 / 30); // clamp: background tabs, hitches
    last = t;
    ({ x, v } = springStep({ x, v }, target, params, dt));
    if (Math.abs(x - target) < 0.1 && Math.abs(v) < 5) {
      x = target; v = 0; id = null;
      onUpdate(x); onRest(x);
      return;
    }
    onUpdate(x);
    id = raf(frame);
  };

  return {
    get value() { return x; },
    get velocity() { return v; },
    get target() { return target; },
    get moving() { return id !== null; },
    to(next, p = {}, velocity) {
      target = next;
      params = { ...params, ...p };
      if (velocity !== undefined) v = velocity;
      if (id === null) { last = now(); id = raf(frame); }
    },
    set(next) {
      if (id !== null) { caf(id); id = null; }
      x = next; target = next; v = 0;
      onUpdate(x);
    },
    stop() { if (id !== null) { caf(id); id = null; } v = 0; },
  };
}
