import * as THREE from 'three';
import { expect, it } from 'vitest';
import { MOBS } from '../src/game/data';
import { REALM_DEFS } from '../src/game/geo';
import { World } from '../src/game/world';
import { Grass } from '../src/render/grass';
import { Clearings, LAIR_BARE, LAIR_BUILD, LAIR_CLEAR, LAIR_REACH, LAIR_SEEN, Lairs, MIRE_RINGS, lairKind, lairParts, mire, type LairKind } from '../src/render/lairs';
import { plantProps } from '../src/render/props';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true });
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('the world says where every camp is and what lives there, and every kind of monster has a lair', () => {
  for (const realm of REALM_DEFS) {
    const mine = w.camps.filter((c) => c.realm === realm.id && !c.frontier);
    expect(mine.length, realm.name).toBeGreaterThan(50);
    expect(mine.length, realm.name).toBeLessThanOrEqual(78);
  }
  // and the mistborn's eighteen between the keeps
  expect(w.camps.filter((c) => c.frontier).length).toBe(18);
  // each camp has its monsters standing at it
  const mobs = [...w.entities.values()].filter((e) => e.kind === 'mob');
  let kept = 0;
  for (const c of w.camps) if (mobs.some((e) => e.mob?.id === c.mob && Math.hypot(e.spawn.x - c.x, e.spawn.z - c.z) < 9)) kept++;
  expect(kept).toBe(w.camps.length);
  // every monster of the wilds makes something of its place, and all eight kinds of place are in the world
  const wild = MOBS.filter((m) => !m.dungeon);
  const kinds = new Set<LairKind>(w.camps.map((c) => lairKind(c.mob)));
  expect(kinds).toEqual(new Set<LairKind>(['camp', 'den', 'wallow', 'grave', 'web', 'fae', 'eyrie', 'ice']));
  for (const c of w.camps) expect(wild.some((m) => m.id === c.mob), c.mob).toBe(true);
});

it('every lair is built on its camp, on the ground, at a bounded cost', () => {
  const lairs = new Lairs(w.geo, w.camps);
  const cost: Partial<Record<LairKind, number[]>> = {};
  let total = 0;
  for (let n = 0; n < w.camps.length; n++) {
    const camp = w.camps[n], lair = lairs.build(n), kind = lairKind(camp.mob);
    expect(lair.name).toBe(`lair ${kind}`);
    let tris = 0;
    for (const child of lair.children) {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) continue;
      tris += triangles(mesh.geometry);
      // firelight reaches further than the things round the fire: it is checked below
      if (mesh.name === 'lair pool') continue;
      const p = mesh.geometry.attributes.position;
      for (let i = n % 7; i < p.count; i += 7) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        expect(Number.isFinite(x + y + z)).toBe(true);
        expect(Math.hypot(x - camp.x, z - camp.z), `${kind} ${mesh.name}`).toBeLessThan(LAIR_REACH);
        const up = y - groundY(w.geo, x, z);
        expect(up, `${kind} ${mesh.name}`).toBeGreaterThan(-1.3);
        expect(up, `${kind} ${mesh.name}`).toBeLessThan(7.5);
      }
    }
    expect(tris, kind).toBeGreaterThan(150);
    expect(tris, kind).toBeLessThan(3200);
    (cost[kind] ??= []).push(tris);
    total += tris;
    // a camp has a fire; a web has webs
    const names = lair.children.map((c) => c.name);
    if (kind === 'camp') {
      expect(names).toContain('lair fire');
      // and its light lies on the ground after dark: a sheet that follows the ground, within a hand of it
      const pool = lair.children.find((c) => c.name === 'lair pool') as THREE.Mesh, p = pool.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) expect(p.getY(i) - groundY(w.geo, p.getX(i), p.getZ(i))).toBeCloseTo(0.1, 5);
      expect(names).toContain('lair halo');
    }
    if (kind === 'web') expect(names).toContain('lair web');
    if (kind === 'ice') expect(names).toContain('lair glow');
  }
  expect(lairs.built).toBe(w.camps.length);
  expect(total / w.camps.length).toBeLessThan(1500);
  // building one twice gives the same lair
  expect(lairs.build(0)).toBe(lairs.build(0));
  // and the cached ground under a lair is the drawn ground
  for (const [kind, list] of Object.entries(cost)) expect(list!.length, kind).toBeGreaterThan(0);
  expect(lairs.built).toBe(w.camps.length);
}, 60_000);

it('lairs are built one a frame as the camera nears, and hidden when it leaves', () => {
  const lairs = new Lairs(w.geo, w.camps);
  const c = w.camps[0];
  const near = w.camps.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < LAIR_BUILD).length;
  expect(near).toBeGreaterThan(1);
  lairs.update(c.x, c.z, 0);
  // the nearest first
  expect(lairs.built).toBe(1);
  expect(lairs.group.children[0].userData.camp).toBe(0);
  for (let i = 0; i < near + 5; i++) lairs.update(c.x, c.z, i);
  expect(lairs.built).toBe(near);
  expect(lairs.time.value).toBe(near + 4);
  // the night it is told of is the night its fires light the ground by
  lairs.update(c.x, c.z, near + 4, 0.7);
  expect(lairs.night.value).toBe(0.7);
  // far off, nothing more is built and nothing is drawn
  lairs.update(c.x + 5000, c.z, 0);
  expect(lairs.built).toBe(near);
  expect(lairs.group.children.every((l) => !l.visible)).toBe(true);
  lairs.update(c.x, c.z, 0);
  const seen = w.camps.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < LAIR_SEEN).length;
  expect(lairs.group.children.filter((l) => l.visible)).toHaveLength(seen);
});

it('trees and long grass stand back from a lair, and every other tree stands where it stood', () => {
  const camps = new Clearings(w.camps);
  // the squares answer as a plain search would
  for (let i = 0; i < 400; i++) {
    const c = w.camps[i % w.camps.length], x = c.x + ((i * 37) % 23) - 11, z = c.z + ((i * 53) % 19) - 9;
    for (const r of [LAIR_BARE, LAIR_CLEAR, 12]) expect(camps.within(x, z, r)).toBe(w.camps.some((o) => Math.hypot(o.x - x, o.z - z) < r));
  }
  const wild = plantProps(w.geo, true, w.entrances), kept = plantProps(w.geo, true, w.entrances, camps);
  const key = (t: { kind: string; x: number; z: number }) => `${t.kind}:${t.x.toFixed(2)}:${t.z.toFixed(2)}`;
  const gone = wild.filter((t) => camps.within(t.x, t.z, LAIR_CLEAR));
  expect(kept.map(key)).toEqual(wild.filter((t) => !camps.within(t.x, t.z, LAIR_CLEAR)).map(key));
  // a clearing each, not a felled forest
  expect(gone.length).toBeGreaterThan(20);
  expect(gone.length).toBeLessThan(wild.length * 0.02);
  // grass gathered at a camp: none of it in the trodden middle
  const c = w.camps[3];
  const grass = new Grass(w.geo, w.entrances, camps);
  grass.update(c.x, c.z);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  let seen = 0;
  for (const mesh of grass.group.children as THREE.InstancedMesh[]) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    seen++;
    expect(camps.within(p.x, p.z, LAIR_BARE)).toBe(false);
  }
  expect(seen).toBeGreaterThan(300);
});

it('a wallow is a pool in wet mud inside a lip of earth, with a skirt that runs out at the ground', () => {
  const of = { pool: '#4c5861', mud: '#33281d', lip: '#4d3d2c', earth: '#5a4936', ground: '#77804a' };
  const g = mire(2.4, 1013, of), p = g.attributes.position, c = g.attributes.color, n = g.attributes.normal;
  expect(p.count / 3).toBeLessThan(200);
  expect(c.count).toBe(p.count);
  expect(Array.from(mire(2.4, 1013, of).attributes.position.array)).toEqual(Array.from(p.array));
  expect(Array.from(mire(2.4, 1014, of).attributes.position.array)).not.toEqual(Array.from(p.array));
  const pool = new THREE.Color(of.pool), tone = new THREE.Color();
  let lip = 0, far = 0, wet = 0;
  for (let i = 0; i < p.count; i++) {
    const d = Math.hypot(p.getX(i), p.getZ(i)), y = p.getY(i);
    // nothing under the ground it is laid on, and nothing stands up out of it
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(0.25);
    expect(Number.isFinite(n.getX(i) + n.getY(i) + n.getZ(i))).toBe(true);
    // smooth: every corner leans mostly upward
    expect(n.getY(i)).toBeGreaterThan(0.7);
    far = Math.max(far, d);
    lip = Math.max(lip, y);
    tone.fromBufferAttribute(c as THREE.BufferAttribute, i);
    if (d < 2.4 * 0.25) {
      // the middle is water: level, and the colour asked for
      expect(y).toBeCloseTo(0.05, 5);
      expect(Math.abs(tone.r - pool.r) + Math.abs(tone.g - pool.g) + Math.abs(tone.b - pool.b)).toBeLessThan(1e-4);
      wet++;
    }
    // out past the lip it comes down to the ground
    if (d > 2.4 * 1.2) expect(y).toBeLessThan(0.05);
  }
  expect(wet).toBeGreaterThan(10);
  expect(lip).toBeGreaterThan(0.1);
  // the skirt is ragged: it runs past the lip's foot, further on some spokes than others
  expect(far).toBeGreaterThan(2.4 * 1.3);
  expect(MIRE_RINGS[MIRE_RINGS.length - 1][2]).toBe('ground');
  // and every wallow in the world has one, lying within a hand of the ground under it
  const camps = w.camps.map((camp, i) => ({ camp, i })).filter(({ camp }) => lairKind(camp.mob) === 'wallow');
  expect(camps.length).toBeGreaterThan(3);
  for (const { camp, i } of camps.slice(0, 6)) {
    const soft = lairParts(w.geo, camp, i).soft[0], q = soft.attributes.position;
    expect(q.count).toBe(p.count);
    for (let k = 0; k < q.count; k++) {
      const up = q.getY(k) - groundY(w.geo, q.getX(k), q.getZ(k));
      expect(up).toBeGreaterThan(0);
      expect(up).toBeLessThan(0.25);
      expect(Math.hypot(q.getX(k) - camp.x, q.getZ(k) - camp.z)).toBeLessThan(4.8);
    }
  }
});
