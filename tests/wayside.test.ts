import * as THREE from 'three';
import { expect, it } from 'vitest';
import { watchpost } from '../src/game/beacon';
import { REALM_DEFS, ROADS, SITES, WATER_Y, roadDist } from '../src/game/geo';
import { World } from '../src/game/world';
import { groundY } from '../src/render/terrain';
import { RAIL_STEP, SHOULDER, alongWay, buildWayside, clearOf, planWayside, ways, type StandKind } from '../src/render/wayside';

const w = new World(7, { headless: true, populate: false });
const plan = planWayside(w.geo);
const count = (kind: StandKind, realm?: number) => plan.filter((s) => s.kind === kind && (realm === undefined || s.realm === realm)).length;
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('the roads are named end to end, and the same plan comes out every time', () => {
  const all = ways();
  expect(all).toHaveLength(ROADS.length);
  expect(all.filter((r) => r.home).map((r) => `${r.from.name} to ${r.to.name}`)).toEqual(REALM_DEFS.map((r) => `${r.town} to ${r.gate}`));
  expect(all.filter((r) => r.to.id === 'keepC')).toHaveLength(6);
  for (const r of all) {
    const a = alongWay(r, 0), b = alongWay(r, r.length);
    expect(Math.hypot(a.x - r.from.x, a.z - r.from.z)).toBeLessThan(1e-6);
    expect(Math.hypot(b.x - r.to.x, b.z - r.to.z)).toBeLessThan(1e-6);
    expect(Math.hypot(a.dx, a.dz)).toBeCloseTo(1, 6);
  }
  expect(planWayside(w.geo)).toEqual(plan);
});

it('every realm has its milestones, fingerposts and lanterns, and the war roads their carts and stakes', () => {
  for (const realm of REALM_DEFS) {
    expect(count('milestone', realm.id), realm.name).toBeGreaterThanOrEqual(12);
    // out of the town, out of the gate twice, out of each keep and in to Highcrown twice
    expect(count('fingerpost', realm.id), realm.name).toBe(7);
    expect(count('lantern', realm.id), realm.name).toBeGreaterThanOrEqual(6);
    expect(count('cart', realm.id), realm.name).toBeGreaterThanOrEqual(3);
    expect(count('stakes', realm.id), realm.name).toBeGreaterThanOrEqual(16);
  }
  // a fingerpost names the place each arm points at
  for (const s of plan.filter((p) => p.kind === 'fingerpost')) {
    expect(s.arms).toHaveLength(2);
    for (const arm of s.arms!) {
      const site = SITES.find((o) => o.name === arm.name)!;
      const toward = (site.x - s.x) * arm.dx + (site.z - s.z) * arm.dz;
      expect(toward, `${arm.name} from road ${s.road}`).toBeGreaterThan(20);
    }
  }
  // lanterns light only the roads home
  for (const s of plan.filter((p) => p.kind === 'lantern')) expect(ways()[s.road].home).toBe(true);
});

it('nothing stands in the roadway, in the water, in a town, gate or keep, or on top of a watchpost', () => {
  const posts = REALM_DEFS.map((r) => watchpost(r.id));
  for (const s of plan) {
    const tag = `${s.kind} on road ${s.road} at ${s.along.toFixed(0)}`;
    expect(roadDist(s.x, s.z), tag).toBeGreaterThan(SHOULDER);
    expect(roadDist(s.x, s.z), tag).toBeLessThan(11);
    expect(w.geo.height(s.x, s.z), tag).toBeGreaterThan(WATER_Y + 0.3);
    for (const site of SITES) expect(Math.hypot(site.x - s.x, site.z - s.z), `${tag} by ${site.name}`).toBeGreaterThan(clearOf(site) - 1);
    for (const p of posts) expect(Math.hypot(p.x - s.x, p.z - s.z), tag).toBeGreaterThan(6);
  }
  // nothing but a rail's own posts stands within a stride of anything else
  const solid = plan.filter((s) => s.kind !== 'rail' && s.kind !== 'stakes');
  for (const a of solid) for (const b of solid) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2.9);
});

it('rails run only beside water, post to post, and never alone', () => {
  const rails = plan.filter((s) => s.kind === 'rail');
  expect(rails.length).toBeGreaterThan(40);
  expect(rails.length).toBeLessThan(900);
  let joined = 0;
  for (const s of rails) {
    // water within a few strides on its own side
    const wet = [7, 10].some((d) => w.geo.height(s.x - s.dz * s.side * (d - 4.1), s.z + s.dx * s.side * (d - 4.1)) < WATER_Y);
    expect(wet, `rail on road ${s.road} at ${s.along.toFixed(0)}`).toBe(true);
    if (s.next) {
      joined++;
      expect(Math.hypot(s.next.x - s.x, s.next.z - s.z)).toBeLessThan(RAIL_STEP * 1.2);
      expect(rails.some((o) => o.x === s.next!.x && o.z === s.next!.z)).toBe(true);
    } else expect(rails.some((o) => o.next && o.next.x === s.x && o.next.z === s.z)).toBe(true);
  }
  expect(joined).toBeGreaterThan(rails.length * 0.7);
});

it('it is built on the ground, three meshes a realm, at a bounded cost', () => {
  const group = buildWayside(w.geo, plan);
  expect(group.children.map((c) => c.name).sort()).toEqual([...REALM_DEFS.flatMap(() => ['wayside boards', 'wayside stone', 'wayside wood'])].sort());
  let total = 0;
  for (const child of group.children as THREE.Mesh[]) {
    total += triangles(child.geometry);
    const p = child.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 5) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      expect(Number.isFinite(x + y + z)).toBe(true);
      const up = y - groundY(w.geo, x, z);
      expect(up, child.name).toBeGreaterThan(-1.2);
      expect(up, child.name).toBeLessThan(4.1);
      // an arm or a cart shaft may reach in over the shoulder, never over the ruts
      expect(roadDist(x, z), child.name).toBeGreaterThan(child.name === 'wayside boards' ? 2.2 : 3.2);
    }
  }
  expect(total).toBeGreaterThan(8000);
  expect(total).toBeLessThan(60000);
  // each name on a board has its own row of the sheet
  const boards = group.children.find((c) => c.name === 'wayside boards') as THREE.Mesh, uv = boards.geometry.attributes.uv;
  const rows = new Set<number>();
  for (let i = 0; i < uv.count; i++) rows.add(Math.floor(uv.getY(i) * SITES.length - 1e-6));
  expect(rows.size).toBeGreaterThanOrEqual(5);
});
