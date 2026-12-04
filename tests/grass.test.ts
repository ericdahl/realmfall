import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, roadDist, sectorOf } from '../src/game/geo';
import { World } from '../src/game/world';
import { Grass, fernBed } from '../src/render/grass';
import * as plants from '../src/render/plants';
import { groundColor, groundY, moorAt } from '../src/render/terrain';
import { woodAt } from '../src/render/woods';

const NEAR = ['sward', 'stalk', 'leafy', 'fern', 'heath', 'reed', 'daisy', 'bell', 'poppy'];

/** Where the plants of one kind stand ('clump' and 'dot' are the far meadow's). */
function placed(g: Grass, name: string) {
  const mesh = g.group.getObjectByName(name) as THREE.InstancedMesh;
  const m = new THREE.Matrix4(), out: THREE.Vector3[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    out.push(new THREE.Vector3().setFromMatrixPosition(m));
  }
  return out;
}
const key = (ps: THREE.Vector3[]) => ps.map(p => `${p.x.toFixed(3)},${p.z.toFixed(3)}`).sort();
const meadowBy = () => {
  const town = SITES.find(s => s.id === 'town0')!;
  return { town, x: town.x + Math.cos(town.facing) * 60 + 30, z: town.z + Math.sin(town.facing) * 60 };
};

it('grass grows on the ground near the player, never on roads or plazas, and stays put as you walk', () => {
  const w = new World(7, { headless: true, populate: false });
  const { town, x, z } = meadowBy();
  const g = new Grass(w.geo);
  g.update(x, z);
  const first = placed(g, 'sward');
  expect(first.length).toBeGreaterThan(500);
  for (const name of NEAR) {
    for (const p of placed(g, name)) {
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThanOrEqual(30.01);
      expect(roadDist(p.x, p.z)).toBeGreaterThanOrEqual(3.2);
      expect(Math.hypot(p.x - town.x, p.z - town.z)).toBeGreaterThanOrEqual(26);
      expect(p.y).toBeCloseTo(groundY(w.geo, p.x, p.z) - 0.03, 3);
    }
  }
  // walk 6 m and back: the same plants are there, each the kind it was
  const before = NEAR.map(name => key(placed(g, name)));
  g.update(x + 6, z);
  g.update(x, z);
  expect(NEAR.map(name => key(placed(g, name)))).toEqual(before);
  // and a second look at the same world plants the same meadow
  const again = new Grass(new World(7, { headless: true, populate: false }).geo);
  again.update(x, z);
  expect(NEAR.map(name => key(placed(again, name)))).toEqual(before);
});

it('keeps a stable layer of meadow clumps beyond the foreground and hides it underground', () => {
  const w = new World(7, { headless: true, populate: false });
  const { x, z } = meadowBy();
  const g = new Grass(w.geo);
  g.update(x, z);
  const meadow = placed(g, 'clump');
  expect(meadow.some(p => Math.hypot(p.x - x, p.z - z) > 75)).toBe(true);
  for (const p of meadow) {
    expect(Math.hypot(p.x - x, p.z - z)).toBeLessThanOrEqual(90.01);
    expect(roadDist(p.x, p.z)).toBeGreaterThanOrEqual(3.2);
    expect(p.y).toBeCloseTo(groundY(w.geo, p.x, p.z) - 0.03, 3);
  }
  g.update(5000, 0);
  expect(g.group.visible).toBe(false);
  g.update(x, z);
  expect(g.group.visible).toBe(true);
  expect(placed(g, 'clump')).toEqual(meadow);
});

it('each plant grows where it belongs: reeds at the water, heather in Hroth, flowers in the green realms', () => {
  const w = new World(7, { headless: true, populate: false });
  const g = new Grass(w.geo);
  const seen = new Set<string>();
  // a Valmoran meadow, a lake shore by Caer Lumen, an Eldwyn wood, Hroth's tundra
  for (const [x, z] of [[meadowBy().x, meadowBy().z], [-846.5, 381], [664.7, 554.2], [58.7, -841.5]]) {
    g.update(x, z);
    for (const name of NEAR) {
      const ps = placed(g, name);
      if (ps.length) seen.add(name);
      for (const p of ps) {
        const h = w.geo.height(p.x, p.z);
        // only reeds stand on the strand and in the shallows, and they never leave it
        if (name === 'reed') { expect(h).toBeGreaterThanOrEqual(-0.5); expect(h).toBeLessThanOrEqual(0.75); }
        else expect(h).toBeGreaterThanOrEqual(1.3);
        if (name === 'heath') expect(sectorOf(p.x, p.z)).toBe(2);
        if (name === 'daisy' || name === 'bell' || name === 'poppy') expect(sectorOf(p.x, p.z)).not.toBe(2);
      }
    }
  }
  expect([...seen].sort()).toEqual([...NEAR].sort());
});

it("Hroth's moors: heather closes up in swathes of the open home ground, over dark peat, and nowhere else", () => {
  const w = new World(7, { headless: true, populate: false });
  const town = (id: string) => SITES.find(s => s.id === id)!;
  const hroth = town('town2');
  // about a third of the open ground round Hroth's town is moor, and one lies just west of it
  let open = 0, moor = 0;
  for (let x = hroth.x - 300; x <= hroth.x + 300; x += 10)
    for (let z = hroth.z - 300; z <= hroth.z + 300; z += 10) {
      const h = w.geo.height(x, z);
      if (sectorOf(x, z) !== 2 || h < 2 || h > 20) continue;
      open++;
      const m = moorAt(w.geo, x, z);
      if (m > 0.5) moor++;
      // the trees keep it out
      if (woodAt(w.geo, x, z) > 0.6) expect(m).toBe(0);
    }
  expect(moor / open).toBeGreaterThan(0.2);
  expect(moor / open).toBeLessThan(0.45);
  expect(moorAt(w.geo, -50, -935)).toBeGreaterThan(0.9);
  // none in the green realms
  for (const id of ['town0', 'town1'])
    for (let a = -200; a <= 200; a += 20) for (let b = -200; b <= 200; b += 20) expect(moorAt(w.geo, town(id).x + a, town(id).z + b)).toBe(0);

  // standing in one, most of what grows is heather, and there is room for all of it
  const g = new Grass(w.geo);
  g.update(-50, -935);
  const heath = placed(g, 'heath').length, rest = placed(g, 'sward').length + placed(g, 'stalk').length;
  expect(heath).toBeGreaterThan(1500);
  expect(heath).toBeGreaterThan(rest * 2);
  expect(heath).toBeLessThan((g.group.getObjectByName('heath') as THREE.InstancedMesh).instanceMatrix.count);
  // out on the bare tundra it is the other way about, and some of the tussocks are white with frost
  g.update(58.7, -841.5);
  expect(placed(g, 'heath').length).toBeLessThan(placed(g, 'sward').length);
  const sward = g.group.getObjectByName('sward') as THREE.InstancedMesh, c = new THREE.Color();
  let frosted = 0;
  for (let i = 0; i < sward.count; i++) { sward.getColorAt(i, c); if (Math.min(c.r, c.g, c.b) > 0.4) frosted++; }
  expect(frosted / sward.count).toBeGreaterThan(0.1);
  expect(frosted / sward.count).toBeLessThan(0.4);

  // the ground under a moor is darker than the tundra beside it
  const on = new THREE.Color(), off = new THREE.Color();
  groundColor(w.geo, -50, -935, w.geo.height(-50, -935), 0, on);
  let beside: [number, number] | null = null;
  for (let r = 20; r < 200 && !beside; r += 10)
    for (let a = 0; a < 6.28 && !beside; a += 0.4) {
      const x = -50 + Math.cos(a) * r, z = -935 + Math.sin(a) * r, h = w.geo.height(x, z);
      if (moorAt(w.geo, x, z) === 0 && woodAt(w.geo, x, z) === 0 && h > 2 && h < 20 && roadDist(x, z) > 8 && Math.hypot(x - hroth.x, z - hroth.z) > 30) beside = [x, z];
    }
  expect(beside).not.toBeNull();
  groundColor(w.geo, beside![0], beside![1], w.geo.height(beside![0], beside![1]), 0, off);
  expect(on.r + on.g + on.b).toBeLessThan((off.r + off.g + off.b) * 0.85);
});

it('plant shapes are small, whole, and say which parts take the ground\'s colour and which lean in the wind', () => {
  const shapes: [string, () => THREE.BufferGeometry, number][] = [
    ['sward', plants.swardGeometry, 48], ['stalk', plants.stalkGeometry, 60], ['leafy', plants.leafyGeometry, 40],
    ['fern', plants.fernGeometry, 64], ['heath', plants.heathGeometry, 76], ['reed', plants.reedGeometry, 100],
    ['daisy', plants.daisyGeometry, 40], ['bell', plants.bellGeometry, 40], ['poppy', plants.poppyGeometry, 40],
    ['clump', plants.clumpGeometry, 9], ['dot', plants.dotGeometry, 9],
  ];
  for (const [name, build, budget] of shapes) {
    const g = build();
    const n = g.attributes.position.count;
    expect(n % 3, name).toBe(0);
    expect(n / 3, name).toBeLessThanOrEqual(budget);
    for (const a of ['normal', 'color', 'tint', 'tip']) expect(g.attributes[a].count, `${name} ${a}`).toBe(n);
    for (const v of g.attributes.position.array) expect(Number.isFinite(v), name).toBe(true);
    for (const a of ['tint', 'tip']) for (const v of g.attributes[a].array) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    // rooted at the ground, with something up in the wind
    g.computeBoundingBox();
    expect(g.boundingBox!.min.y, name).toBeGreaterThanOrEqual(-0.001);
    expect(Math.max(...g.attributes.tip.array), name).toBeGreaterThan(0.5);
    // the same shape every time it is built
    expect(Array.from(build().attributes.position.array), name).toEqual(Array.from(g.attributes.position.array));
  }
});

it('ferns grow in beds on the floor of a wood, and nowhere in the open', () => {
  const w = new World(7, { headless: true, populate: false });
  const g = new Grass(w.geo);
  let ferns = 0, bare = 0;
  // broad-leaved plants and grass, counted in the deep shade and out in the light
  const deep = { leafy: 0, sward: 0 }, open = { leafy: 0, sward: 0 };
  // an Eldwyn wood, and the frontier camp among its trees
  for (const [x, z] of [[664.7, 554.2], [93, 178]]) {
    g.update(x, z);
    const ps = placed(g, 'fern');
    ferns += ps.length;
    for (const p of ps) {
      expect(woodAt(w.geo, p.x, p.z)).toBeGreaterThan(0);
      expect(fernBed(w.geo.seed, p.x, p.z)).toBeGreaterThan(0);
    }
    // between the beds a wood's floor has none: plenty of shaded grass stands where no bed lies
    bare += placed(g, 'sward').filter(p => woodAt(w.geo, p.x, p.z) > 0.5 && fernBed(w.geo.seed, p.x, p.z) === 0).length;
    for (const name of ['leafy', 'sward'] as const)
      for (const p of placed(g, name)) {
        const wood = woodAt(w.geo, p.x, p.z);
        if (wood > 0.9) deep[name]++;
        else if (wood < 0.3) open[name]++;
      }
  }
  // broad leaves keep to the light
  expect(open.leafy).toBeGreaterThan(20);
  expect(deep.sward).toBeGreaterThan(100);
  expect(deep.leafy / deep.sward).toBeLessThan(0.4 * open.leafy / open.sward);
  expect(ferns).toBeGreaterThan(100);
  expect(bare).toBeGreaterThan(100);
});
