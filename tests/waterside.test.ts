import * as THREE from 'three';
import { expect, it } from 'vitest';
import { JETTY, REALM_DEFS, SITES, WATER_Y, roadDist, sectorOf } from '../src/game/geo';
import { JETTIES, planJetties } from '../src/game/jetties';
import { World } from '../src/game/world';
import { newLit } from '../src/render/nightLights';
import { BEDS, DEPTH, Waterside, boatGeometry, planShallows } from '../src/render/waterside';

const w = new World(7, { headless: true });
const jetties = w.geo.jetties;
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('every realm has jetties: from a dry bank straight out over deep water, clear of roads, places, camps and doors', () => {
  expect(planJetties(w.geo, [...w.camps, ...w.entrances])).toEqual(jetties);
  for (const realm of REALM_DEFS) {
    const mine = jetties.filter((j) => j.realm === realm.id);
    expect(mine.length, realm.name).toBeGreaterThanOrEqual(2);
    expect(mine.length, realm.name).toBeLessThanOrEqual(JETTIES.each);
    for (const a of mine) for (const b of mine) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(JETTIES.apart);
  }
  for (const j of jetties) {
    const at = (t: number, s = 0) => w.geo.height(j.x + j.dx * t - j.dz * s, j.z + j.dz * t + j.dx * s);
    expect(Math.hypot(j.dx, j.dz)).toBeCloseTo(1, 9);
    expect(sectorOf(j.x, j.z)).toBe(j.realm);
    expect(j.length).toBeGreaterThanOrEqual(8);
    expect(j.length).toBeLessThanOrEqual(14);
    // it leaves the bank at the deck's own height, so there is no step up
    expect(at(0)).toBeCloseTo(WATER_Y + JETTY.deck, 0);
    expect(at(-4)).toBeGreaterThan(WATER_Y + JETTY.deck);
    // nothing but water under it once it is out, and deep at the end, where the boat lies
    for (let t = 4; t <= j.length; t += 1) expect(at(t)).toBeLessThan(WATER_Y);
    expect(at(j.length)).toBeLessThan(WATER_Y - 1);
    for (const s of [3.4, -3.4]) expect(at(j.length - 2.5, s)).toBeLessThan(WATER_Y - 0.6);
    expect(roadDist(j.x, j.z)).toBeGreaterThan(26);
    for (const site of SITES) expect(Math.hypot(site.x - j.x, site.z - j.z)).toBeGreaterThan(site.flat + 14);
    for (const o of [...w.camps, ...w.entrances]) expect(Math.hypot(o.x - j.x, o.z - j.z)).toBeGreaterThanOrEqual(JETTIES.clear);
  }
});

it('anyone on a jetty stands on its deck, and anyone beside it is in the water', () => {
  for (const j of jetties) {
    const P = (t: number, s = 0) => [j.x + j.dx * t - j.dz * s, j.z + j.dz * t + j.dx * s] as const;
    for (const [t, s] of [[1, 0], [j.length / 2, 0.9], [j.length - 0.2, -0.9], [j.length - 0.01, 0]]) {
      expect(w.geo.onDeck(...P(t, s))).toBe(true);
      expect(w.geo.standY(...P(t, s))).toBeGreaterThanOrEqual(WATER_Y + JETTY.deck);
    }
    expect(w.geo.standY(...P(j.length - 0.01, 0))).toBe(WATER_Y + JETTY.deck);
    for (const [t, s] of [[j.length + 0.5, 0], [j.length / 2 + 2, JETTY.half + 0.3], [j.length - 1, -JETTY.half - 0.3]]) {
      expect(w.geo.onDeck(...P(t, s))).toBe(false);
      expect(w.geo.standY(...P(t, s))).toBeLessThan(WATER_Y);
    }
    // stepping on from the bank is no step at all
    expect(Math.abs(w.geo.standY(...P(-JETTY.ashore - 0.3)) - w.geo.standY(...P(0.3)))).toBeLessThan(0.35);
  }
  // a world with no jetties stands as it always did
  const bare = new World(7, { headless: true, populate: false });
  bare.geo.jetties = [];
  const j = jetties[0];
  expect(bare.geo.standY(j.x + j.dx * j.length, j.z + j.dz * j.length)).toBe(WATER_Y - 0.9);
});

it('pads, floes and rocks lie in beds in the shallows, each in water of the right depth', () => {
  const all = planShallows(w.geo);
  expect(planShallows(w.geo)).toEqual(all);
  for (const realm of REALM_DEFS) {
    const mine = all.filter((f) => f.realm === realm.id);
    const kinds = new Set(mine.map((f) => f.kind));
    // lilies south of the mountains, ice north of them
    if (realm.id === 2) expect(kinds).toEqual(new Set(['floe', 'rock']));
    else expect(kinds).toEqual(new Set(['pad', 'flower', 'rock']));
    expect(mine.filter((f) => f.kind === 'rock').length, realm.name).toBeGreaterThan(8);
    expect(mine.filter((f) => f.kind !== 'rock').length, realm.name).toBeGreaterThan(realm.id === 2 ? 40 : 150);
    expect(mine.length, realm.name).toBeLessThan(BEDS.each * 40);
  }
  for (const f of all) {
    const depth = WATER_Y - w.geo.height(f.x, f.z);
    expect(sectorOf(f.x, f.z)).toBe(f.realm);
    expect(w.geo.onDeck(f.x, f.z)).toBe(false);
    if (f.kind === 'rock') {
      expect(depth).toBeGreaterThan(0.1);
      expect(depth).toBeLessThanOrEqual(DEPTH.rock);
      expect(f.y).toBeCloseTo(w.geo.height(f.x, f.z), 9);
    } else if (f.kind === 'floe') expect(depth).toBeGreaterThanOrEqual(DEPTH.floe);
    else {
      expect(depth).toBeGreaterThan(0.09);
      expect(depth).toBeLessThanOrEqual(DEPTH.pad);
    }
  }
  // nothing floats through anything else
  const beds = all.filter((f) => f.kind !== 'rock');
  for (let i = 0; i < beds.length; i += 7) for (const o of beds) if (o !== beds[i]) expect(Math.hypot(o.x - beds[i].x, o.z - beds[i].z)).toBeGreaterThan(Math.min(o.r, beds[i].r) * 0.7);
});

it('it is built at a bounded cost, a boat rides at every jetty, and a lantern burns at the end of each', () => {
  const lit = newLit();
  const side = new Waterside(w.geo, lit);
  expect(side.boats).toHaveLength(jetties.length);
  expect(lit.halos).toHaveLength(jetties.length);
  expect(lit.sources).toHaveLength(jetties.length);
  let total = 0;
  for (const child of side.group.children as THREE.Mesh[]) {
    total += triangles(child.geometry);
    if (child.name === 'boat') continue;
    const p = child.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const y = p.getY(i);
      expect(Number.isFinite(p.getX(i) + y + p.getZ(i))).toBe(true);
      // what floats lies on the water; nothing of a jetty stands higher than its lantern
      if (child.name === 'waterside afloat') { expect(y).toBeGreaterThan(WATER_Y - 0.3); expect(y).toBeLessThan(WATER_Y + 0.4); }
      else expect(y).toBeLessThan(WATER_Y + 6);
    }
  }
  expect(total).toBeGreaterThan(10000);
  expect(total).toBeLessThan(45000);
  // each lantern hangs over the end of its jetty
  jetties.forEach((j, n) => {
    const h = lit.halos[n], t = (h.x - j.x) * j.dx + (h.z - j.z) * j.dz;
    expect(t).toBeGreaterThan(j.length - 1);
    expect(t).toBeLessThan(j.length + 1);
    expect(h.y).toBeGreaterThan(WATER_Y + 2);
  });
  // a boat lies beside its jetty, afloat, pointing the way the jetty runs, and rides the water without sinking or flying
  side.boats.forEach((boat, n) => {
    const j = jetties[n], rx = boat.position.x - j.x, rz = boat.position.z - j.z;
    const along = rx * j.dx + rz * j.dz, across = rz * j.dx - rx * j.dz;
    expect(along).toBeGreaterThan(j.length - 4);
    expect(along).toBeLessThan(j.length - 1.5);
    expect(Math.abs(across)).toBeGreaterThan(JETTY.half + 0.75);
    expect(w.geo.height(boat.position.x, boat.position.z)).toBeLessThan(WATER_Y - 0.6);
    for (const t of [0, 1.3, 2.9, 7.7]) {
      side.update(t);
      expect(Math.abs(boat.position.y - (WATER_Y - 0.17))).toBeLessThanOrEqual(0.03 + 1e-9);
      expect(Math.abs(boat.rotation.x)).toBeLessThan(0.05);
    }
  });
  // a boat is a boat: longer than it is wide, open on top, drawing a hand of water
  const g = boatGeometry(0, 1);
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new THREE.Vector3());
  expect(size.x).toBeGreaterThan(size.z * 2);
  expect(g.boundingBox!.min.y).toBeCloseTo(0, 5);
  expect(triangles(g)).toBeLessThan(260);
});
