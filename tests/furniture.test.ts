import * as THREE from 'three';
import { expect, it } from 'vitest';
import { REALM_DEFS, TOWN_HEART_R, TOWN_WELL_R, siteById, townWell } from '../src/game/geo';
import { World } from '../src/game/world';
import { Kit, barrel, basket, bench, centrepiece, crate, dryingRack, handcart, haycock, houseYard, sack, stall, stores, wares, well, woodpile, type Bin, type Yard } from '../src/render/furniture';
import { newLit } from '../src/render/nightLights';

const BINS: Bin[] = ['masonry', 'stone', 'darkStone', 'wood', 'darkWood', 'plank', 'awning', 'iron', 'thatch', 'roofsRed', 'shingle'];
const TINTED = new Set<Bin>(['plank', 'awning', 'roofsRed', 'shingle']);
const newYard = (): Yard => ({ bins: Object.fromEntries(BINS.map((b) => [b, []])) as unknown as Yard['bins'], lit: newLit(), water: [] });

/** How far from its own upright axis a kit reaches, and that every corner of it is a real number. */
function reach(k: Kit, below = Infinity) {
  let far = 0;
  for (const g of [...k.solids.map((s) => s.g), ...k.glows.map((s) => s.g), ...k.waters]) {
    const p = g.attributes.position;
    expect(g.attributes.normal, 'every part has normals').toBeDefined();
    for (let i = 0; i < p.count; i++) {
      expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
      if (p.getY(i) < below) far = Math.max(far, Math.hypot(p.getX(i), p.getZ(i)));
    }
  }
  return far;
}

it('every piece of town furniture builds, and none is extravagant', () => {
  const pieces: [string, Kit, number][] = [
    ['barrel', barrel(1), 200], ['crate', crate(2), 160], ['sack', sack(3), 340], ['woodpile', woodpile(4), 500], ['bench', bench(), 40],
    ['handcart', handcart(5), 1100], ['haycock', haycock(6), 120], ['fish rack', dryingRack(7, 'fish'), 400], ['herb rack', dryingRack(8, 'herbs'), 400],
    ['basket', basket(9), 220], ['stores', stores(10), 1200],
    ['produce', wares(0, 1), 800], ['cloth', wares(1, 1), 400], ['pots', wares(2, 1), 1700],
    ['stall', stall(0, 0), 3200], ['well 0', well(0), 600], ['well 1', well(1), 600], ['well 2', well(2), 600],
  ];
  for (const [name, kit, budget] of pieces) {
    reach(kit);
    expect(kit.triangles, name).toBeGreaterThan(0);
    expect(kit.triangles, name).toBeLessThanOrEqual(budget);
    for (const s of kit.solids) expect(!!s.g.attributes.color, `${name}: ${s.bin} colour`).toBe(TINTED.has(s.bin));
  }
});

it('each realm has its own heart to its square, and it stays inside the ground it is given', () => {
  const [fountain, moot, fire] = [0, 1, 2].map(centrepiece);
  for (const [name, kit] of [['fountain', fountain], ['moot stones', moot], ['long fire', fire]] as [string, Kit][]) {
    expect(reach(kit), name).toBeLessThanOrEqual(TOWN_HEART_R);
    expect(kit.triangles, name).toBeLessThanOrEqual(6000);
    expect(kit.pools.length, `${name} is lit after dark`).toBeGreaterThan(0);
  }
  // water plays in the fountain and rises at the moot stones; Skelvik burns a fire instead
  expect(fountain.waters.length).toBeGreaterThanOrEqual(6);
  expect(moot.waters.length).toBe(1);
  expect(fire.waters.length).toBe(0);
  expect(fire.fires.length).toBeGreaterThan(0);
  expect(fountain.fires.length + moot.fires.length).toBe(0);
  // a well's cover may overhang; what stands below head height may not
  for (const realm of [0, 1, 2]) expect(reach(well(realm), 2.2), `well ${realm}`).toBeLessThanOrEqual(TOWN_WELL_R);
});

it('setting a kit down turns it to its bearing and hands its parts to the town', () => {
  const k = new Kit().add('stone', new THREE.BoxGeometry(0.2, 0.2, 0.2).translate(2, 0, 0)).add('awning', new THREE.BoxGeometry(0.2, 0.2, 0.2), '#ff0000');
  k.water(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  k.halos.push({ x: 2, y: 1, z: 0, color: '#ffffff', size: 1 });
  k.fires.push({ x: 0, y: 0, z: 0, height: 1, color: '#ff7c2e' });
  expect(() => new Kit().add('stone', new THREE.BoxGeometry(1, 1, 1), '#ff0000')).toThrow();
  const yard = newYard();
  // a bearing of a quarter turn: +x now points along +z
  k.setDown(yard, 100, 5, 200, Math.PI / 2);
  const stone = yard.bins.stone[0];
  stone.computeBoundingBox();
  const c = stone.boundingBox!.getCenter(new THREE.Vector3());
  expect(c.x).toBeCloseTo(100, 5);
  expect(c.y).toBeCloseTo(5, 5);
  expect(c.z).toBeCloseTo(202, 5);
  expect(yard.lit.halos[0].x).toBeCloseTo(100, 5);
  expect(yard.lit.halos[0].z).toBeCloseTo(202, 5);
  expect(yard.bins.awning[0].attributes.color.getX(0)).toBe(1);
  // the water knows the middle of its pool; the fire became flames that glow
  expect(yard.water[0].attributes.centre.getX(0)).toBeCloseTo(100, 5);
  expect(yard.water[0].attributes.centre.getZ(0)).toBeCloseTo(200, 5);
  expect(yard.lit.glow.length).toBe(2);
});

it('households leave things outside, differently from house to house, and never on the doorstep', () => {
  const w = new World(7, { headless: true, populate: false });
  const counts = new Set<number>();
  for (const realm of [0, 1, 2]) {
    let furnished = 0;
    w.houses.forEach((h, i) => {
      if (h.realm !== realm) return;
      const yard = newYard();
      houseYard(h, i, () => 0, yard);
      const parts = BINS.flatMap((b) => yard.bins[b]);
      if (parts.length) furnished++;
      counts.add(parts.length);
      // the doorway is in the middle of the front, toward the square: nothing within a stride of it
      const door = { x: h.x - Math.sin(h.rot) * ((realm === 2 ? h.d + 3 : h.d) / 2 + 0.6), z: h.z + Math.cos(h.rot) * ((realm === 2 ? h.d + 3 : h.d) / 2 + 0.6) };
      for (const g of parts) {
        g.computeBoundingBox();
        const c = g.boundingBox!.getCenter(new THREE.Vector3());
        expect(Math.hypot(c.x - door.x, c.z - door.z), `realm ${realm} house ${i}`).toBeGreaterThan(1.0);
      }
    });
    expect(furnished, `realm ${realm}`).toBeGreaterThanOrEqual(5);
  }
  expect(counts.size).toBeGreaterThan(4);
});

it('nobody walks through the heart of a square or its well, and nobody arrives inside them', () => {
  const w = new World(7, { headless: true, populate: false });
  for (const def of REALM_DEFS) {
    const town = siteById(`town${def.id}`), wellAt = townWell(town);
    expect(w.circles.some((c) => c.x === town.x && c.z === town.z && c.r === TOWN_HEART_R)).toBe(true);
    expect(w.circles.some((c) => c.x === wellAt.x && c.z === wellAt.z && c.r === TOWN_WELL_R)).toBe(true);
    // the well is on the paving, clear of the middle, the stalls and the people who stand in the square
    const fromHeart = Math.hypot(wellAt.x - town.x, wellAt.z - town.z);
    expect(fromHeart).toBeGreaterThan(TOWN_HEART_R + TOWN_WELL_R + 4);
    expect(fromHeart).toBeLessThan(20);
    for (let i = 0; i < 3; i++) {
      const a = town.facing + Math.PI + (i - 1) * 0.6;
      expect(Math.hypot(wellAt.x - (town.x + Math.cos(a) * 11), wellAt.z - (town.z + Math.sin(a) * 11))).toBeGreaterThan(5);
    }
    for (let i = 0; i < 5; i++) {
      const a = town.facing + (i - 2) * 0.5;
      expect(Math.hypot(wellAt.x - (town.x + Math.cos(a) * 14), wellAt.z - (town.z + Math.sin(a) * 14))).toBeGreaterThan(4);
    }
    // heroes arrive 6 to 8 m out along the road
    for (const d of [6, 8]) {
      const x = town.x + Math.cos(town.facing) * d, z = town.z + Math.sin(town.facing) * d;
      for (const c of w.circles) expect(Math.hypot(x - c.x, z - c.z)).toBeGreaterThan(c.r + 1);
    }
  }
});
