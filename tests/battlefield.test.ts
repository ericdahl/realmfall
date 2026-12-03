import * as THREE from 'three';
import { expect, it } from 'vitest';
import { KEEPS, KEEP_HALF, WATER_Y, roadDist } from '../src/game/geo';
import { World } from '../src/game/world';
import { Battlefield, FIELD_BUILD, LADDER, ROOM, fieldParts, planBattlefield, type PieceKind } from '../src/render/battlefield';
import { SIEGE, churned, fromKeep, inKeep } from '../src/render/churn';
import { Grass } from '../src/render/grass';
import { groundY } from '../src/render/terrain';
import { planWayside } from '../src/render/wayside';

const w = new World(7, { headless: true });
const stands = planWayside(w.geo);
const avoid = [...stands, ...w.camps.map((c) => ({ x: c.x, z: c.z, r: 9 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 13 }))];
const plan = planBattlefield(w.geo, avoid);
const count = (kind: PieceKind, keep: number) => plan.filter((p) => p.kind === kind && p.keep === keep).length;
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;

it('a keep frame goes there and back, and the same field comes out every time', () => {
  for (const s of KEEPS) {
    const p = fromKeep(s, 30, -12), q = inKeep(s, p.x, p.z);
    expect(q.u).toBeCloseTo(30, 6);
    expect(q.v).toBeCloseTo(-12, 6);
    // u runs out through the gate
    const gate = fromKeep(s, KEEP_HALF, 0), mine = w.keepToWorld(s, KEEP_HALF, 0);
    expect(Math.hypot(gate.x - mine.x, gate.z - mine.z)).toBeLessThan(1e-9);
  }
  expect(planBattlefield(w.geo, avoid)).toEqual(plan);
});

it('every keep has its siege line, its ram, its ladders, its burnt engine, its standards and its dead', () => {
  KEEPS.forEach((s, k) => {
    expect(count('mantlet', k), s.name).toBeGreaterThanOrEqual(3);
    expect(count('ram', k), s.name).toBe(1);
    expect(count('ladder', k), s.name).toBeGreaterThanOrEqual(1);
    expect(count('trebuchet', k), s.name).toBe(1);
    // six roads meet at Highcrown, and leave less room
    expect(count('grave', k), s.name).toBeGreaterThanOrEqual(s.id === 'keepC' ? 2 : 4);
    // each besieger planted its own: two at a realm's keep, all three at Highcrown
    const standards = plan.filter((p) => p.kind === 'standard' && p.keep === k).map((p) => p.realm).sort();
    expect(standards, s.name).toEqual([0, 1, 2].filter((r) => r !== s.realm));
    expect(count('arrows', k), s.name).toBeGreaterThanOrEqual(7);
    expect(count('shield', k), s.name).toBeGreaterThanOrEqual(4);
    expect(count('fire', k), s.name).toBeGreaterThanOrEqual(2);
  });
});

it('nothing lies inside the walls, on a road, in water, on a stake or a post, or on top of another', () => {
  for (const p of plan) {
    const s = KEEPS[p.keep], where = `${p.kind} at ${s.name}`, room = ROOM[p.kind];
    const q = inKeep(s, p.x, p.z);
    expect(q.u, where).toBeCloseTo(p.u, 6);
    expect(q.v, where).toBeCloseTo(p.v, 6);
    expect(Math.max(Math.abs(p.u), Math.abs(p.v)), where).toBeGreaterThan(KEEP_HALF + 2.4);
    // the trees begin six metres past the flattened ground
    expect(Math.hypot(p.u, p.v) + room, where).toBeLessThanOrEqual(s.flat + 4);
    expect(roadDist(p.x, p.z), where).toBeGreaterThan(3.6);
    expect(w.geo.height(p.x, p.z), where).toBeGreaterThan(WATER_Y + 0.8);
    for (const a of avoid) expect(Math.hypot(a.x - p.x, a.z - p.z), where).toBeGreaterThanOrEqual(room + ((a as { r?: number }).r ?? 2.5));
    for (const o of plan) if (o !== p && o.keep === p.keep) expect(Math.hypot(o.x - p.x, o.z - p.z), `${where} and ${o.kind}`).toBeGreaterThan((room + ROOM[o.kind]) * 0.84);
  }
  // a ladder's foot stands out from the wall it leans on, and looks at it
  for (const p of plan.filter((q) => q.kind === 'ladder')) {
    const out = Math.max(Math.abs(p.u), Math.abs(p.v)) - KEEP_HALF;
    expect(out).toBeCloseTo(LADDER.foot, 6);
    const ahead = { u: p.u + Math.cos(p.face) * 3, v: p.v + Math.sin(p.face) * 3 };
    expect(Math.max(Math.abs(ahead.u), Math.abs(ahead.v)) - KEEP_HALF).toBeCloseTo(LADDER.foot - 3, 6);
  }
});

it('the ground is trodden along the walls, before the gate and on the line, and nowhere else', () => {
  for (const s of KEEPS) {
    const at = (u: number, v: number) => { const p = fromKeep(s, u, v); return churned(w.geo, p.x, p.z); };
    // swept inside, mud at the foot of each wall and before the gate, turf well away
    expect(at(0, 0), s.name).toBe(0);
    expect(at(10, -15), s.name).toBe(0);
    let foot = 0;
    for (const [u, v] of [[KEEP_HALF + 2.5, 12], [0, KEEP_HALF + 2.5], [0, -KEEP_HALF - 2.5], [-KEEP_HALF - 2.5, 5]]) foot += at(u, v) > 0.5 ? 1 : 0;
    expect(foot, s.name).toBeGreaterThanOrEqual(3);
    expect(at(KEEP_HALF + 8, 0), s.name).toBeGreaterThan(0.8);
    expect(at(-KEEP_HALF - 24, 20), s.name).toBe(0);
    expect(at(SIEGE.reach + 1, 0), s.name).toBe(0);
  }
  expect(churned(w.geo, 700, 300)).toBe(0);
});

it('no grass grows in the mud', () => {
  const grass = new Grass(w.geo, w.entrances) as unknown as { lushness(x: number, z: number, h: number): number };
  const s = KEEPS[0];
  let mud = 0, turf = 0;
  for (let u = -50; u <= 50; u += 2.5) for (let v = -50; v <= 50; v += 2.5) {
    const p = fromKeep(s, u, v), c = churned(w.geo, p.x, p.z), lush = grass.lushness(p.x, p.z, w.geo.height(p.x, p.z));
    if (c > 0.5) { mud++; expect(lush, `${u}, ${v}`).toBe(0); }
    else if (c === 0 && lush > 0.3) turf++;
  }
  expect(mud).toBeGreaterThan(150);
  expect(turf).toBeGreaterThan(300);
});

it('every field is built on the ground, round its own keep, at a bounded cost', () => {
  let total = 0;
  KEEPS.forEach((s, k) => {
    const parts = fieldParts(w.geo, plan, k);
    let tris = 0;
    for (const g of [...parts.stone, ...parts.soft]) {
      tris += triangles(g);
      g.computeBoundingBox();
      const b = g.boundingBox!, mid = b.getCenter(new THREE.Vector3());
      expect(Math.hypot(mid.x - s.x, mid.z - s.z), s.name).toBeLessThan(SIEGE.reach + 4);
      // nothing is buried, and nothing hangs higher than the head of a ladder
      const up = b.min.y - groundY(w.geo, mid.x, mid.z);
      expect(up, s.name).toBeLessThan(LADDER.top + 0.5);
      expect(b.max.y - groundY(w.geo, mid.x, mid.z), s.name).toBeGreaterThan(-0.05);
    }
    expect(parts.ground, s.name).toBeTruthy();
    const mud = parts.ground!, p = mud.attributes.position, c = mud.attributes.color;
    expect(c.itemSize).toBe(4);
    tris += triangles(mud);
    // the mud lies a finger above the drawn ground at every corner
    for (let i = 0; i < p.count; i += 7) {
      const up = p.getY(i) - groundY(w.geo, p.getX(i), p.getZ(i));
      expect(up).toBeGreaterThan(0.02);
      expect(up).toBeLessThan(0.08);
      expect(c.getW(i)).toBeLessThanOrEqual(0.83);
    }
    expect(tris, s.name).toBeGreaterThan(4000);
    expect(tris, s.name).toBeLessThan(16000);
    total += tris;
  });
  expect(total).toBeLessThan(100000);
});

it('fields are built one a frame as the camera comes near, and hidden when it leaves', () => {
  const field = new Battlefield(w.geo, plan);
  field.update(900, 900);
  expect(field.built).toBe(0);
  const s = KEEPS[0];
  // out past it, away from the other keeps
  const far = 1 + (FIELD_BUILD - 20) / Math.hypot(s.x, s.z);
  field.update(s.x * far, s.z * far);
  expect(field.built).toBe(1);
  const built = field.group.children[0];
  expect(built.name).toBe(`field ${s.id}`);
  expect(built.children.map((m) => m.name).sort()).toEqual(['field gear', 'field mud', 'field stone']);
  expect(built.visible).toBe(true);
  // Highcrown sees three keeps' worth within range, but builds one a frame
  field.update(0, 0);
  const after = field.built;
  expect(after).toBe(2);
  field.update(0, 0);
  expect(field.built).toBeGreaterThanOrEqual(after);
  field.update(900, 900);
  expect(built.visible).toBe(false);
});
