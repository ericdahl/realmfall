import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { NightLights, flame, glowing, newLit, FIRE } from '../src/render/nightLights';

const lampRow = (n: number, gap: number) => {
  const lit = newLit();
  for (let i = 0; i < n; i++) {
    lit.glow.push(glowing(new THREE.BoxGeometry(0.3, 0.5, 0.3).translate(i * gap, 3, 0), '#ffc46a', '#b9b29a'));
    lit.halos.push({ x: i * gap, y: 3, z: 0, color: '#ffc46a', size: 3 });
    lit.pools.push({ x: i * gap, y: 0, z: 0, color: '#ffc46a', radius: 8 });
    lit.sources.push({ x: i * gap, y: 3, z: 0, color: '#ffc46a', power: 20 });
  }
  return lit;
};
const lightsOf = (n: NightLights) => n.group.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight);

describe('lights after dark', () => {
  it('paints a shape with what it shows by night and by day', () => {
    const g = glowing(new THREE.BoxGeometry(1, 2, 0.1).translate(5, 1, -3), '#ffffff', '#202020', 2, 0.5);
    const color = g.attributes.color, dim = g.attributes.dim, pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // brighter at the foot than at the top, and the same dark colour everywhere by day
      expect(color.getX(i)).toBeCloseTo(pos.getY(i) < 1 ? 2 : 1, 5);
      expect(dim.getX(i)).toBeCloseTo(new THREE.Color('#202020').r, 5);
      expect(g.attributes.flame.getW(i)).toBe(0);
    }
  });

  it('stands a flame on its foot', () => {
    for (const g of flame(10, 2, -4, 1.2, FIRE)) {
      g.computeBoundingBox();
      const box = g.boundingBox!;
      expect(box.min.y).toBeCloseTo(2, 5);
      expect(box.max.y).toBeLessThanOrEqual(2 + 1.2 + 1e-6);
      expect((box.min.x + box.max.x) / 2).toBeCloseTo(10, 1);
      const f = g.attributes.flame;
      for (let i = 0; i < f.count; i++) {
        expect([f.getX(i), f.getY(i), f.getZ(i)]).toEqual([10, 2, -4]);
        // 1 at the foot to 2 at the tip marks it as a flame and says how far it sways
        expect(f.getW(i)).toBeGreaterThanOrEqual(1);
        expect(f.getW(i)).toBeLessThanOrEqual(2 + 1e-6);
      }
    }
  });

  it('lights nothing by day or underground, and the nearest lamps by night', () => {
    const night = new NightLights(lampRow(12, 10));
    const lights = lightsOf(night);
    const focus = new THREE.Vector3(55, 0, 0);
    night.update(focus, 0, 0, 800, false);
    // out of the scene altogether, so daylight shaders are not compiled for them
    expect(lights.every((l) => !l.visible && l.intensity === 0)).toBe(true);
    night.update(focus, 1, 0, 800, true);
    expect(night.group.visible).toBe(false);
    expect(lights.every((l) => !l.visible && l.intensity === 0)).toBe(true);
    night.update(focus, 1, 0, 800, false);
    expect(night.group.visible).toBe(true);
    const on = lights.filter((l) => l.intensity > 0);
    expect(on.length).toBeGreaterThanOrEqual(4);
    for (const l of on) expect(Math.abs(l.position.x - focus.x)).toBeLessThanOrEqual(35);
    // half lit at dusk
    const full = on.reduce((s, l) => s + l.intensity, 0);
    night.update(focus, 0.5, 0, 800, false);
    expect(lights.reduce((s, l) => s + l.intensity, 0)).toBeCloseTo(full / 2, 5);
  });

  it('hands lights from lamp to lamp without a jump', () => {
    const night = new NightLights(lampRow(12, 10));
    const lights = lightsOf(night);
    // how brightly each lamp is lit, walking the length of the row
    const lit = (x: number) => {
      night.update(new THREE.Vector3(x, 0, 0), 1, 0, 800, false);
      const by = new Map<number, number>();
      for (const l of lights) by.set(l.position.x, (by.get(l.position.x) ?? 0) + l.intensity);
      return by;
    };
    let last = lit(0), brightest = 0;
    for (let x = 0.1; x <= 110; x += 0.1) {
      const now = lit(x);
      for (const at of new Set([...now.keys(), ...last.keys()])) {
        // a lamp gaining or losing its light does so a little at a time
        expect(Math.abs((now.get(at) ?? 0) - (last.get(at) ?? 0))).toBeLessThan(1);
        brightest = Math.max(brightest, now.get(at) ?? 0);
      }
      last = now;
    }
    expect(brightest).toBeGreaterThan(15);
  });
});
