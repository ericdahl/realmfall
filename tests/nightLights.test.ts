import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MOTHS, NightLights, POOL_CELLS, flame, glowing, mothHomes, newLit, FIRE } from '../src/render/nightLights';
import { siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { groundY } from '../src/render/terrain';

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

  it('lays a pool of light down a hillside, and leaves one on a deck at its height', () => {
    const geo = new World(7, { headless: true }).geo, ground = (x: number, z: number) => groundY(geo, x, z);
    // a slope: somewhere the ground rises a few metres across a pool's width
    let sx = 0, sz = 0;
    find: for (let x = -700; x < 700; x += 20) for (let z = -700; z < 700; z += 20) {
      const rise = Math.abs(ground(x + 8, z) - ground(x - 8, z));
      if (ground(x, z) > 2 && rise > 3 && rise < 8) { sx = x; sz = z; break find; }
    }
    expect(sx || sz).not.toBe(0);
    const poolsOf = (n: NightLights) => (n.group.getObjectByName('pools') as THREE.Mesh).geometry.attributes.position;
    const pool = () => { const lit = newLit(); lit.pools.push({ x: sx, y: ground(sx, sz) + 0.08, z: sz, color: '#ffc46a', radius: 8 }); return lit; };
    const draped = poolsOf(new NightLights(pool(), ground));
    expect(draped.count).toBe(POOL_CELLS * POOL_CELLS * 6);
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < draped.count; i++) {
      const over = draped.getY(i) - ground(draped.getX(i), draped.getZ(i));
      expect(over).toBeGreaterThan(0.1);
      expect(over).toBeLessThan(0.2);
      low = Math.min(low, draped.getY(i)); high = Math.max(high, draped.getY(i));
    }
    expect(high - low).toBeGreaterThan(2);
    // without the ground it is the level square it always was
    const level = poolsOf(new NightLights(pool()));
    expect(level.count).toBe(6);
    for (let i = 0; i < level.count; i++) expect(level.getY(i)).toBeCloseTo(ground(sx, sz) + 0.16, 5);
    // one held above the ground (a jetty, a wall walk) keeps its height over it
    const lit = newLit();
    lit.pools.push({ x: sx, y: ground(sx, sz) + 5, z: sz, color: '#ffc46a', radius: 8 });
    const raised = poolsOf(new NightLights(lit, ground));
    for (let i = 0; i < raised.count; i++) expect(raised.getY(i) - ground(raised.getX(i), raised.getZ(i))).toBeCloseTo(5.08, 4);
  });
  it('moths circle the lanterns: a few to each, none in the cold, never more than the world can afford', () => {
    const row = lampRow(12, 9);
    const homes = mothHomes(row.halos);
    expect(homes).toHaveLength(12);
    for (const h of homes) { expect(h.count).toBeGreaterThanOrEqual(3); expect(h.count).toBeLessThanOrEqual(6); }
    // not every lantern has the same number, and the same lanterns always have the same moths
    expect(new Set(homes.map((h) => h.count)).size).toBeGreaterThan(1);
    expect(mothHomes(row.halos)).toEqual(homes);
    // one mesh for all of them, a point to a moth, each at its own lantern
    const lights = new NightLights(row);
    const moths = lights.group.children.filter((c) => c.name === 'moths');
    expect(moths).toHaveLength(1);
    expect(moths[0]).toBeInstanceOf(THREE.Points);
    const at = (moths[0] as THREE.Points).geometry.attributes.position;
    expect(at.count).toBe(homes.reduce((n, h) => n + h.count, 0));
    for (let i = 0; i < at.count; i++) expect(at.getX(i) % 9).toBe(0);
    // a faint glow draws none; nor does any light in Hroth's cold, though one on its side of the frontier does
    const dim = newLit();
    dim.halos.push({ x: 0, y: 1, z: 0, color: '#ffc46a', size: MOTHS.glow - 0.5 });
    expect(mothHomes(dim.halos)).toHaveLength(0);
    expect(new NightLights(dim).group.children.some((c) => c.name === 'moths')).toBe(false);
    const north = siteById('town2'), cold = newLit();
    cold.halos.push({ x: north.x, y: 3, z: north.z, color: '#ff8a38', size: 3 }, { x: north.x * 0.2, y: 3, z: north.z * 0.2, color: '#ff8a38', size: 3 });
    expect(mothHomes(cold.halos).map((h) => h.x)).toEqual([north.x * 0.2]);
    // a whole kingdom of lanterns: some go without, and the count holds
    const many = lampRow(400, 1);
    const kept = mothHomes(many.halos), all = kept.reduce((n, h) => n + h.count, 0);
    expect(kept.length).toBeLessThan(400);
    expect(kept.length).toBeGreaterThan(60);
    expect(all).toBeLessThanOrEqual(MOTHS.most);
    expect(all).toBeGreaterThan(MOTHS.most * 0.6);
    // and they are spread along the row, not the first hundred lanterns
    expect(Math.max(...kept.map((h) => h.x))).toBeGreaterThan(300);
  });
});
