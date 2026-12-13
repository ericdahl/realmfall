import * as THREE from 'three';
import { expect, it, vi } from 'vitest';
import { boltImpact } from '../src/render/boltImpact';
import { boltFx, type SpellFx } from '../src/render/spellFx';
import { lightningFx } from '../src/render/strikeFx';

const start = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(1, 0, 0);
const target = new THREE.Vector3(17, 1, 0);
const points = (fx: SpellFx) => (fx.obj.children.find(c => c instanceof THREE.Points) as THREE.Points).geometry;
const visible = (fx: SpellFx) => {
  const { sg, tint, position } = points(fx).attributes;
  const result: THREE.Vector3[] = [];
  for (let i = 0; i < sg.count; i++) {
    if (sg.getX(i) > 0 && tint.getW(i) > 0) result.push(new THREE.Vector3().fromBufferAttribute(position, i));
  }
  return result;
};

it.each(['fire', 'cold'] as const)('%s uses elapsed time, has a brief core, and releases all per-hit buffers', kind => {
  const make = () => boltImpact(kind, target, dir, 7, false);
  const a = make(), b = make();
  const chips = (fx: SpellFx) => fx.obj.children.find(c => c instanceof THREE.InstancedMesh);
  const cleanup = vi.fn();
  points(a).addEventListener('dispose', cleanup);
  const ice = chips(a);
  if (ice) {
    ice.addEventListener('dispose', cleanup);
    ice.geometry.addEventListener('dispose', cleanup);
  }
  expect(points(a).attributes.tint.getW(0)).toBeGreaterThan(0);
  for (let i = 1; i <= 15; i++) a.update(i / 60 / a.dur);
  b.update(0.25 / b.dur);
  expect(visible(a)).toEqual(visible(b));
  expect(visible(a).length).toBeGreaterThan(0);
  expect(ice?.instanceMatrix.array).toEqual(chips(b)?.instanceMatrix.array);
  expect(points(a).attributes.tint.getW(0)).toBe(0);
  expect(a.dur).toBeLessThan(1);
  a.update(1);
  expect(visible(a)).toHaveLength(0);
  a.dispose(); b.dispose();
  expect(cleanup).toHaveBeenCalledTimes(kind === 'cold' ? 3 : 1);
  const far = boltImpact(kind, target, dir, 7, true);
  expect(far.obj.children).toHaveLength(1);
  expect(points(far).attributes.position.count).toBe(2);
  far.dispose();
});

it('contracts void sparks at the original contact without a second outward burst', () => {
  const to = target.clone(), fx = boltFx('void', start, () => to, true, 11);
  const reach = (k: number) => {
    fx.update(k);
    return Math.max(...visible(fx).map(p => p.distanceTo(target)));
  };
  const at = reach(0.5);
  to.x += 8;
  const mid = reach(0.75), end = reach(0.95);
  expect(mid).toBeLessThan(at);
  expect(end).toBeLessThan(mid);
  fx.update(1);
  expect(visible(fx)).toHaveLength(0);
  fx.dispose();
  const miss = boltFx('void', start, () => target, false, 11);
  miss.update(0.75);
  // A resist keeps the small neutral puff, with no violet wisps.
  expect(visible(miss)).toHaveLength(8);
  expect(points(miss).attributes.tint.getW(1)).toBe(0);
  miss.dispose();
});

it('leaves short forks where lightning hit and no successful burst on a miss', () => {
  const to = target.clone();
  for (const hit of [true, false]) {
    const fx = lightningFx(() => start, () => to, { sky: false, cheap: false, hit, seed: 8 });
    fx.update(0);
    const strip = fx.obj.children[0] as THREE.Mesh;
    const pos = strip.geometry.attributes.position;
    if (hit) {
      to.x += 5;
      fx.update(0.125 / fx.dur);
      expect(strip.visible).toBe(true);
      expect(new THREE.Vector3().fromBufferAttribute(pos, 0).distanceTo(target)).toBeLessThan(0.001);
      expect(visible(fx).every(p => p.distanceTo(target) < 2)).toBe(true);
    } else {
      // Only the hand lights up.
      expect(visible(fx)).toEqual([start]);
    }
    fx.update(1);
    expect(strip.visible).toBe(false);
    expect(visible(fx)).toHaveLength(0);
    fx.dispose();
  }
});
