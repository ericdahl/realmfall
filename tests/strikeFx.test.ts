import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ABILITIES } from '../src/game/data';
import type { Entity } from '../src/game/types';
import { BOLT, DRAIN, LIGHTNING, STRIKES, drainFx, drainPoint, lanceFx, lightningFx, lightningPath, maxStray, missPoint } from '../src/render/strikeFx';
import { landsAfter } from '../src/ui/sounds';

const a = new THREE.Vector3(0, 1.3, 0), b = new THREE.Vector3(18, 1.1, 7);

/** Distance from p to the segment a–b. */
function offLine(p: THREE.Vector3, s: THREE.Vector3, e: THREE.Vector3) {
  return new THREE.Line3(s, e).closestPointToPoint(p, true, new THREE.Vector3()).distanceTo(p);
}

describe('spells that strike at once', () => {
  it('runs a lightning path from the hand to the target, never far from the straight line', () => {
    for (const seed of [0, 7.5, 42]) {
      const path = lightningPath(a, b, seed);
      expect(path.length).toBe(BOLT.segs + 1);
      expect(path[0].distanceTo(a)).toBe(0);
      expect(path[path.length - 1].distanceTo(b)).toBe(0);
      const most = maxStray(a.distanceTo(b));
      for (const p of path) expect(offLine(p, a, b)).toBeLessThanOrEqual(most + 1e-9);
      // jagged, not straight
      expect(Math.max(...path.map((p) => offLine(p, a, b)))).toBeGreaterThan(most * 0.2);
    }
  });

  it('draws the same shape for the same seed, and a new one for the next', () => {
    const one = lightningPath(a, b, 3).map((p) => p.toArray());
    expect(lightningPath(a, b, 3).map((p) => p.toArray())).toEqual(one);
    expect(lightningPath(a, b, 20).map((p) => p.toArray())).not.toEqual(one);
  });

  it('grounds a miss beside the target, not on it', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const m = missPoint(b, seed, () => 0);
      expect(Math.hypot(m.x - b.x, m.z - b.z)).toBeGreaterThanOrEqual(BOLT.miss);
      expect(m.y).toBe(0);
    }
  });

  it('strikes from 30 m straight above the target for Thunderstrike, and the bolt reaches it at once', () => {
    const fx = lightningFx(() => a, () => b, { hit: true, sky: true, cheap: false, seed: 1 });
    fx.update(0);
    const g = (fx.obj.children[0] as THREE.Mesh).geometry, pos = g.attributes.position;
    // the first point of the strip is high above the target, the last on it
    expect(pos.getY(0)).toBeCloseTo(b.y + BOLT.sky);
    expect(pos.getX(0)).toBeCloseTo(b.x);
    const last = BOLT.segs * 2;
    expect(new THREE.Vector3(pos.getX(last), pos.getY(last), pos.getZ(last)).distanceTo(b)).toBeLessThan(1e-6);
    for (let k = 0; k <= 1; k += 0.1) fx.update(k);
    fx.dispose();
  });

  it('draws a far bolt once, with no branches or sparks', () => {
    const near = lightningFx(() => a, () => b, { hit: true, sky: false, cheap: false, seed: 1 });
    const far = lightningFx(() => a, () => b, { hit: true, sky: false, cheap: true, seed: 1 });
    near.update(0.1); far.update(0.1);
    const tris = (fx: typeof near) => (fx.obj.children[0] as THREE.Mesh).geometry.drawRange.count;
    expect(tris(far)).toBe(BOLT.segs * 6);
    expect(tris(near)).toBeGreaterThan(tris(far));
    near.dispose(); far.dispose();
  });

  it('carries a drain’s motes from the target back to the caster', () => {
    for (let i = 0; i < 6; i++) {
      expect(drainPoint(0, b, a, i, 4, new THREE.Vector3()).distanceTo(b)).toBeLessThan(1e-9);
      expect(drainPoint(1, b, a, i, 4, new THREE.Vector3()).distanceTo(a)).toBeLessThan(1e-9);
    }
    // nothing flows while the bolt is still in the air
    const fx = drainFx(() => b, () => a, 0.5, '#9a5cff', 2);
    fx.update(0.2 / fx.dur);
    const g = (fx.obj as THREE.Points).geometry, size = g.attributes.sg, tint = g.attributes.tint;
    let shown = 0;
    for (let i = 0; i < size.count; i++) if (size.getX(i) > 0 && tint.getW(i) > 0) shown++;
    expect(shown).toBe(0);
    expect(fx.dur).toBeCloseTo(0.5 + DRAIN.flow + DRAIN.glow);
    fx.dispose();
  });

  it('holds Radiant Lance as a beam, then cuts it away from the caster', () => {
    const fx = lanceFx(() => a, () => b, true, 1);
    const cut = () => ((fx.obj.children[0] as THREE.Mesh).material as THREE.ShaderMaterial).uniforms.cut.value;
    fx.update(0.1);
    expect(cut()).toBeLessThan(0);
    fx.update(1);
    expect(cut()).toBeGreaterThan(1);
    fx.dispose();
  });

  it('knows which spells arrive at once, and which drain', () => {
    expect([...LIGHTNING].every((id) => ABILITIES[id])).toBe(true);
    expect(STRIKES.has('radiant_lance')).toBe(true);
    expect(Object.values(ABILITIES).filter((x) => x.drain).map((x) => x.id).sort()).toEqual(['drain_life', 'soul_siphon', 'unmaking']);
  });

  it('plays the crack of lightning at once, and a bolt’s impact after its flight', () => {
    const e = (x: number) => ({ x, z: 0 }) as Entity;
    expect(landsAfter(ABILITIES.lightning, false, true, e(0), e(30))).toBe(0);
    expect(landsAfter(ABILITIES.thunderstrike, false, true, e(0), e(30))).toBe(0);
    expect(landsAfter(ABILITIES.radiant_lance, false, true, e(0), e(30))).toBe(0);
    expect(landsAfter(ABILITIES.drain_life, false, true, e(0), e(30))).toBeCloseTo(30 / 38);
    expect(landsAfter(undefined, true, false, e(0), e(30))).toBeCloseTo(0.5);
  });
});
