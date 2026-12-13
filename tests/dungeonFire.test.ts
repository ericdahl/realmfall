import * as THREE from 'three';
import { expect, it } from 'vitest';
import { DUNGEONS } from '../src/game/dungeon';
import { Rng } from '../src/game/rng';
import { buildOne, burning, flameClock, sparkPoints, type Spark } from '../src/render/dungeons';

it('sparks leave their fires: so many each, the same every time', () => {
  const fires: Spark[] = [
    { x: 1, y: 3, z: 2, color: '#ffc46a', many: 5, rise: 0.8 },
    { x: 9, y: 1.5, z: -4, color: '#a8e4ff', many: 12, rise: 1.3 },
  ];
  const a = sparkPoints(fires, new Rng(5)), b = sparkPoints(fires, new Rng(5));
  const pos = a.geometry.attributes.position, seed = a.geometry.attributes.seed;
  expect(pos.count).toBe(17);
  for (let i = 0; i < 17; i++) {
    const f = fires[i < 5 ? 0 : 1];
    expect([pos.getX(i), pos.getY(i), pos.getZ(i)]).toEqual([f.x, f.y, f.z]);
    expect(seed.getW(i)).toBeCloseTo(f.rise, 5);
  }
  expect(Array.from(seed.array)).toEqual(Array.from(b.geometry.attributes.seed.array));
  const m = a.material as THREE.ShaderMaterial;
  expect(m.blending).toBe(THREE.AdditiveBlending);
  expect(m.depthWrite).toBe(false);
  // no fires, no sparks, and nothing breaks
  expect(sparkPoints([], new Rng(1)).geometry.attributes.position.count).toBe(0);
});

it('the dungeons lit by fire burn with flames that move, and throw sparks', () => {
  // (the grove is lit by its mushrooms and the ice caves by their crystals: no fire in either)
  const lit = DUNGEONS.filter((d) => d.theme === 'crypt' || d.theme === 'cinder');
  expect(lit.length).toBeGreaterThanOrEqual(2);
  for (const d of DUNGEONS.filter((x) => !lit.includes(x))) {
    const built = buildOne(d);
    expect(built.group.getObjectByName('flames')).toBeUndefined();
    expect(built.sparks.geometry.attributes.position.count).toBe(0);
  }
  for (const d of lit) {
    const built = buildOne(d);
    const fire = built.group.getObjectByName('flames') as THREE.Mesh;
    expect(fire, d.id).toBeTruthy();
    // a flame carries where it stands and how far up it each corner is, for the shader to sway it by
    const flame = fire.geometry.attributes.flame;
    expect(flame.itemSize).toBe(4);
    expect(flame.count).toBe(fire.geometry.attributes.position.count);
    expect(flame.count).toBeGreaterThan(1000);
    // (a budget: Barrowdeep has some two hundred torches and as many candles)
    expect(flame.count / 3).toBeLessThan(26000);
    const sparks = built.group.getObjectByName('sparks') as THREE.Points;
    expect(sparks.geometry.attributes.position.count, d.id).toBeGreaterThan(20);
    expect(built.sparks).toBe(sparks);
    // every spark starts at the foot of some flame's fire: within its cup or bowl
    const feet = new Set<string>();
    for (let i = 0; i < flame.count; i++) feet.add(`${Math.round(flame.getX(i))},${Math.round(flame.getZ(i))}`);
    const sp = sparks.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      let near = false;
      for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) if (feet.has(`${Math.round(sp.getX(i)) + dx},${Math.round(sp.getZ(i)) + dz}`)) near = true;
      expect(near).toBe(true);
    }
    // the same every time it is built
    const again = buildOne(d).sparks.geometry.attributes.seed;
    expect(Array.from(again.array.slice(0, 40))).toEqual(Array.from(sparks.geometry.attributes.seed.array.slice(0, 40)));
  }
  // one material moves them all, by one clock
  const mats = new Set(lit.map((d) => (buildOne(d).group.getObjectByName('flames') as THREE.Mesh).material));
  expect(mats.size).toBe(1);
  expect(flameClock.value).toBe(0);
}, 60000);

it('a flame burns in the full strength of its glow, never so pale that it burns out to white', () => {
  for (const glow of ['#ffc46a', '#ff9a3a', '#a8e4ff', '#8affd8']) {
    const was = new THREE.Color(glow).getHSL({ h: 0, s: 0, l: 0 }), now = new THREE.Color(burning(glow)).getHSL({ h: 0, s: 0, l: 0 });
    expect(Math.abs(now.h - was.h)).toBeLessThan(0.02);
    expect(now.s).toBeGreaterThan(0.98);
    expect(now.l).toBeLessThanOrEqual(0.51);
  }
  // a colour already deep is left as deep as it was
  expect(new THREE.Color(burning('#802000')).getHSL({ h: 0, s: 0, l: 0 }).l).toBeCloseTo(new THREE.Color('#802000').getHSL({ h: 0, s: 0, l: 0 }).l, 2);
});
