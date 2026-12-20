import * as THREE from 'three';
import { expect, it } from 'vitest';
import { METEOR, buildSky, meteorAt, meteorPath } from '../src/render/sky';

it('shooting stars are rare, brief, and cross a short way down the upper sky', () => {
  // an hour of night, a twentieth of a second at a time
  let meteors = 0, was = -1, longest = 0, run = 0;
  for (let t = 0; t < 3600; t += 0.05) {
    const k = meteorAt(t);
    if (k >= 0) {
      expect(k).toBeLessThanOrEqual(1);
      // it only ever moves forward along its path
      if (was >= 0) expect(k).toBeGreaterThan(was);
      else meteors++;
      run += 0.05;
    } else { longest = Math.max(longest, run); run = 0; }
    was = k;
  }
  // one every half minute or so, each gone in under a second
  expect(meteors).toBeGreaterThan(80);
  expect(meteors).toBeLessThan(160);
  expect(longest).toBeLessThan(METEOR.life + 0.11);
  expect(longest).toBeGreaterThan(METEOR.life - 0.11);

  const from = new THREE.Vector3(), to = new THREE.Vector3(), seen = new Set<string>();
  for (let slot = 0; slot < 400; slot++) {
    const t = slot * METEOR.slot + 0.2;
    if (meteorAt(t) < 0) continue;
    meteorPath(t, from, to);
    expect(from.length()).toBeCloseTo(1, 6);
    expect(to.length()).toBeCloseTo(1, 6);
    // it starts well up the sky, falls, and is gone before the horizon
    expect(from.y).toBeGreaterThan(Math.sin(THREE.MathUtils.degToRad(24)));
    expect(to.y).toBeLessThan(from.y);
    expect(to.y).toBeGreaterThan(0.08);
    const arc = THREE.MathUtils.radToDeg(from.angleTo(to));
    expect(arc).toBeGreaterThan(9.9);
    expect(arc).toBeLessThan(18.1);
    // the same path all the while it is crossing
    const again = new THREE.Vector3(), end = new THREE.Vector3();
    meteorPath(t + 0.4, again, end);
    expect(again.distanceTo(from)).toBe(0);
    seen.add(`${Math.round(Math.atan2(from.z, from.x) * 2)}`);
  }
  // all round the compass, not always in the same corner of the sky
  expect(seen.size).toBeGreaterThan(8);
});

it('the sky shows a shooting star only at night', () => {
  const sky = buildSky(), u = (sky.mesh.material as THREE.ShaderMaterial).uniforms;
  // find a moment with one
  let t = 0;
  while (meteorAt(t) < 0) t += 0.1;
  const state = { time: t, sun: new THREE.Vector3(0, 1, 0), moon: new THREE.Vector3(0, -1, 0), day: 1, dusk: 0, stars: 0, top: new THREE.Color(), horizon: new THREE.Color(), aurora: 0 };
  sky.update(state);
  expect(u.meteor.value).toBe(-1);
  sky.update({ ...state, day: 0, stars: 1 });
  expect(u.meteor.value).toBeCloseTo(meteorAt(t), 6);
  expect(u.meteorFrom.value.y).toBeGreaterThan(0.3);
  expect(u.meteorTo.value.distanceTo(u.meteorFrom.value)).toBeGreaterThan(0.1);
  // and none in a slot that holds none
  let quiet = 0;
  while (meteorAt(quiet) >= 0) quiet += 1;
  sky.update({ ...state, time: quiet, day: 0, stars: 1 });
  expect(u.meteor.value).toBe(-1);
});

it('keeps the events on one dome and clears all uniforms on exit', () => {
  const sky = buildSky(), u = (sky.mesh.material as THREE.ShaderMaterial).uniforms;
  const state = { time: 10.8, sun: new THREE.Vector3(0, 1, 0), moon: new THREE.Vector3(0, -1, 0),
    day: 0, dusk: 0, stars: 1, top: new THREE.Color(), horizon: new THREE.Color(), aurora: 0 };
  const moment = { kind: 'meteors' as const, strength: 0.8, phase: 0 };
  sky.update({ ...state, moment, lowDetail: true });
  expect(u.shower.value).toBe(0.8);
  expect(u.lowDetail.value).toBe(true);
  sky.update({ ...state, moment, reducedMotion: true });
  expect(u.shower.value).toBe(0);
  expect(u.meteor.value).toBe(-1);
  sky.update({ ...state, moment: { ...moment, kind: 'aurora' } });
  expect(u.curtain.value).toBe(0.8);
  sky.update({ ...state, day: 1, stars: 0, moment: { ...moment, kind: 'eclipse', phase: -0.4 } });
  expect(u.curtain.value).toBe(0);
  expect(u.crossing.value).toBe(-0.4);
  expect(u.eclipse.value).toBe(0.8);
  sky.update(state);
  expect([u.curtain.value, u.eclipse.value, u.crossing.value, u.shower.value]).toEqual([0, 0, 0, 0]);
  expect(sky.mesh.children).toHaveLength(0);
});
