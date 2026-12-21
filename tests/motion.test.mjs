// Spring + gesture physics (Apple "Designing Fluid Interfaces" model), run with: node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { springStep, project, rubberband, nearest, createSpring, velocityFrom } from '../js/spring.js';

const run = (x, v, target, params, ms = 3000) => {
  let s = { x, v }; let peak = x; const dt = 1 / 120;
  for (let t = 0; t < ms / 1000; t += dt) { s = springStep(s, target, params, dt); peak = Math.max(peak, s.x); }
  return { ...s, peak };
};

test('critically damped spring (damping 1) settles on target without overshoot', () => {
  const r = run(0, 0, 100, { damping: 1, response: 0.4 });
  assert.ok(Math.abs(r.x - 100) < 0.01, `x=${r.x}`);
  assert.ok(r.peak <= 100.0001, `peak=${r.peak}`);
});

test('under-damped spring (damping 0.8) overshoots, then settles', () => {
  const r = run(0, 0, 100, { damping: 0.8, response: 0.3 });
  assert.ok(r.peak > 100.5, `peak=${r.peak}`);
  assert.ok(Math.abs(r.x - 100) < 0.01);
});

test('response sets speed: smaller response reaches 90% sooner', () => {
  const t90 = (response) => { let s = { x: 0, v: 0 }, t = 0; while (s.x < 90) { s = springStep(s, 100, { damping: 1, response }, 1 / 240); t += 1 / 240; } return t; };
  assert.ok(t90(0.2) < t90(0.4));
});

test('initial velocity is honoured (velocity handoff)', () => {
  const s = springStep({ x: 0, v: 2000 }, 0, { damping: 1, response: 0.4 }, 1 / 120);
  assert.ok(s.x > 10, `x=${s.x}`); // keeps moving the way the finger was going
});

test('project() matches Apple’s deceleration formula', () => {
  assert.ok(Math.abs(project(1000) - 499) < 0.001); // (1000/1000)*0.998/(0.002)
  assert.equal(project(0), 0);
  assert.ok(project(-1000) < 0);
});

test('rubberband resists progressively and never exceeds the overshoot', () => {
  const a = rubberband(50, 800), b = rubberband(200, 800);
  assert.ok(a > 0 && a < 50);
  assert.ok(b > a && b < 200);
  assert.ok(b / 200 < a / 50); // the further you pull, the less it follows
  assert.equal(rubberband(0, 800), 0);
});

test('nearest picks the closest snap point', () => {
  assert.equal(nearest([0, 300, 700], 420), 300);
  assert.equal(nearest([0, 300, 700], 9999), 700);
});

test('velocityFrom uses only the last ~100 ms of samples (px/s)', () => {
  const samples = [{ t: 0, y: 0 }, { t: 500, y: 500 }, { t: 550, y: 520 }, { t: 600, y: 540 }];
  assert.ok(Math.abs(velocityFrom(samples) - 400) < 1e-9);
  assert.equal(velocityFrom([{ t: 0, y: 0 }]), 0);
});

test('createSpring animates from the current value and retargets without losing velocity', () => {
  const frames = []; let now = 0;
  const raf = (cb) => { frames.push(cb); return frames.length; };
  const tick = (n) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const cb = frames.shift(); if (cb) cb(now); } };
  const seen = [];
  const sp = createSpring({ value: 0, onUpdate: (x) => seen.push(x), raf, caf: () => {}, now: () => now });
  sp.to(100, { damping: 1, response: 0.4 });
  tick(6);
  const mid = sp.value, vMid = sp.velocity;
  assert.ok(mid > 0 && mid < 100 && vMid > 0);
  sp.to(-100, { damping: 1, response: 0.4 }); // interrupt + reverse
  tick(1);
  assert.ok(sp.value > mid - 5, 'no jump: continues from the live value'); // still carrying forward momentum for a frame
  tick(400);
  assert.ok(Math.abs(sp.value + 100) < 0.5);
  sp.set(42);
  assert.equal(sp.value, 42);
  assert.equal(sp.velocity, 0);
});
