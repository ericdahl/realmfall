import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { WATER_Y } from '../src/game/geo';
import { FALLS, Waterfalls, fallGlades, fallIce, fallRocks, fallWidth, fallsGeometry, planWaterfalls } from '../src/render/waterfalls';
import { fallsLevel, rainLevel } from '../src/ui/audio';

const w = new World(7, { headless: true });
const t0 = performance.now();
const falls = planWaterfalls(w.geo);
const took = performance.now() - t0;

describe('waterfalls', () => {
  it('finds a handful of cliffs over water, quickly, and the same ones every time', () => {
    expect(falls.length).toBeGreaterThanOrEqual(4);
    expect(falls.length).toBeLessThanOrEqual(FALLS.max);
    expect(took).toBeLessThan(1500);
    expect(planWaterfalls(w.geo)).toEqual(falls);
  });

  it('runs each one downhill from a lip well above the lake into open water', () => {
    for (const f of falls) {
      expect(f.drop).toBeGreaterThanOrEqual(FALLS.drop);
      expect(f.path[0].y - WATER_Y).toBeCloseTo(f.drop, 5);
      expect(f.path[f.path.length - 1].y).toBeLessThan(WATER_Y);
      expect(f.path.length * FALLS.step).toBeLessThanOrEqual(FALLS.run + FALLS.step);
      for (let i = 1; i < f.path.length; i++) expect(f.path[i].y).toBeLessThanOrEqual(f.path[i - 1].y + 0.3);
      // the foot is on the shoreline, with the lake beyond it
      expect(Math.abs(w.geo.height(f.x, f.z))).toBeLessThan(2.5);
      expect(w.geo.height(f.x + Math.cos(f.dir) * 14, f.z + Math.sin(f.dir) * 14)).toBeLessThan(WATER_Y);
    }
  });

  it('keeps them apart, and off whatever it is told to avoid', () => {
    for (const a of falls) for (const b of falls) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(FALLS.apart);
    const first = falls[0];
    const moved = planWaterfalls(w.geo, [{ x: first.x, z: first.z, r: 40 }]);
    for (const f of moved) expect(Math.hypot(f.x - first.x, f.z - first.z)).toBeGreaterThan(40);
  });

  it('finds some on other maps too', () => {
    for (const seed of [1, 42]) expect(planWaterfalls(new World(seed, { headless: true }).geo).length).toBeGreaterThan(0);
  });

  it('draws them all within its budget', () => {
    const water = fallsGeometry(w.geo, falls), rocks = fallRocks(w.geo, falls), ice = fallIce(w.geo, falls);
    const tris = water.index!.count / 3 + rocks.attributes.position.count / 3 + ice.attributes.position.count / 3;
    expect(tris).toBeLessThan(15000);
    // the ribbon never dips under the lake, and its foam lies on it
    const p = water.attributes.position, aux = water.attributes.aux;
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeGreaterThanOrEqual(WATER_Y - 0.01);
      if (aux.getY(i) > 0.5) expect(p.getY(i)).toBeCloseTo(WATER_Y + 0.06, 5);
    }
    console.log(falls.map((f) => `${f.frozen ? 'ice ' : ''}${f.x.toFixed(0)},${f.z.toFixed(0)} drop ${f.drop.toFixed(0)} run ${(f.path.length * FALLS.step).toFixed(0)} w ${f.width.toFixed(1)} lip ${f.path[0].x.toFixed(0)},${f.path[0].z.toFixed(0)}`).join('\n'), '\ntris', tris, 'ms', took.toFixed(0));
  });

  it('starts as a thread and spreads as it comes down', () => {
    for (const f of falls) {
      expect(fallWidth(f, 0)).toBeLessThan(fallWidth(f, 0.5));
      expect(fallWidth(f, 0.5)).toBeLessThan(fallWidth(f, 1));
      // (ice builds out wider than the water that made it)
      expect(fallWidth(f, 1)).toBeLessThan(f.frozen ? 12 : 10);
    }
  });

  it('is four draws, heard from close by and no louder than hard rain', () => {
    const view = new Waterfalls(w.geo, falls);
    let draws = 0;
    view.group.traverse((o) => { if ((o as { geometry?: unknown }).geometry) draws++; });
    expect(draws).toBe(4);
    const f = falls.find((q) => !q.frozen)!;
    expect(view.near(f.x, f.z)).toBe(1);
    expect(view.near(f.x + FALLS.hear / 2, f.z)).toBeGreaterThan(0);
    expect(view.near(f.x + FALLS.hear / 2, f.z)).toBeLessThan(1);
    expect(view.near(0, 0)).toBe(0);
    expect(fallsLevel(0)).toBe(0);
    expect(fallsLevel(1)).toBeGreaterThan(fallsLevel(0.4));
    expect(fallsLevel(1)).toBeLessThanOrEqual(rainLevel(1));
    view.update(1, 800, new THREE.Color(1, 1, 1), true);
    expect(view.group.visible).toBe(false);
    view.dispose();
  });

  it('freezes the ones in Hroth: ice and icicles, with no foam, no mist and no sound', () => {
    const frozen = falls.filter((f) => f.frozen), running = falls.filter((f) => !f.frozen);
    expect(frozen.length).toBeGreaterThan(0);
    expect(running.length).toBeGreaterThan(0);
    for (const f of frozen) expect(Math.hypot(f.x, f.z)).toBeGreaterThan(500);
    // a frozen fall draws its ribbon and nothing on the lake; a running one draws no ice
    const fan = (list: typeof falls) => { const a = fallsGeometry(w.geo, list).attributes.aux; let n = 0; for (let i = 0; i < a.count; i++) if (a.getY(i) > 0.5) n++; return n; };
    expect(fan(frozen)).toBe(0);
    expect(fan(running)).toBeGreaterThan(0);
    expect(fallRocks(w.geo, frozen).attributes.position).toBeUndefined();
    expect(fallIce(w.geo, running).attributes.position).toBeUndefined();
    const ice = fallIce(w.geo, frozen);
    expect(ice.attributes.position.count / 3).toBeGreaterThan(frozen.length * 150);
    ice.computeBoundingBox();
    expect(ice.boundingBox!.min.y).toBeGreaterThan(WATER_Y - 6);
    const view = new Waterfalls(w.geo, falls);
    expect(view.mist.geometry.attributes.position.count).toBe(running.length * FALLS.motes);
    const only = new Waterfalls(w.geo, frozen);
    for (const f of frozen) expect(only.near(f.x, f.z)).toBe(0);
    view.dispose(); only.dispose();
  });

  it('clears the trees from each fall line', () => {
    const glades = fallGlades(falls);
    for (const f of falls) expect(glades.some((g) => Math.hypot(g.x - f.x, g.z - f.z) < g.r)).toBe(true);
  });
});
