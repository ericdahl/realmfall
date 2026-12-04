import * as THREE from 'three';
import { expect, it } from 'vitest';
import { SITES, WATER_Y, roadDist, sectorOf } from '../src/game/geo';
import { World } from '../src/game/world';
import { FARM, planFarms } from '../src/render/farms';
import { fieldAt } from '../src/render/fields';
import { ANTLERS, DEER, WILD, WILD_AWAKE, WILD_WAYS, Wildlife, deerBody, deerHead, hareBody, planWildlife, poseDeer, roams, rouseHerd, stepHerd, stick } from '../src/render/wildlife';
import { woodAt } from '../src/render/woods';

const w = new World(7, { headless: true });
const farms = planFarms(w.geo, [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 10 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 16 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 16 }))]);
const avoid = [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 30 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 30 })), ...farms.map((f) => ({ x: f.x, z: f.z, r: FARM.yard + 70 }))];
const plan = planWildlife(w.geo, avoid);
const triangles = (g: THREE.BufferGeometry) => g.attributes.position.count / 3;
/** Dice that come up the same every run. */
const dice = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
const herdOf = (hi: number) => rouseHerd(w.geo, plan.herds[hi], plan.beasts.filter((b) => b.herd === hi));

it('every realm has its deer and its hares, the frontier a couple of herds, the same every time', () => {
  expect(planWildlife(w.geo, avoid)).toEqual(plan);
  for (const realm of [0, 1, 2]) {
    expect(plan.herds.filter((h) => h.deer && h.land === realm).length, `deer in realm ${realm}`).toBe(WILD.herds[realm]);
    expect(plan.herds.filter((h) => !h.deer && h.land === realm).length, `hares in realm ${realm}`).toBe(WILD.hares[realm]);
  }
  expect(plan.herds.filter((h) => h.deer && h.land === -1).length).toBe(WILD.frontierHerds);
  plan.herds.forEach((h, hi) => {
    const mine = plan.beasts.filter((b) => b.herd === hi);
    if (!h.deer) { expect(mine.length).toBeGreaterThanOrEqual(1); expect(mine.length).toBeLessThanOrEqual(2); expect(mine.every((b) => b.kind === 'hare')).toBe(true); return; }
    expect(mine.length).toBeGreaterThanOrEqual(3);
    expect(mine.length).toBeLessThanOrEqual(5);
    expect(mine.filter((b) => b.kind === 'stag').length).toBe(1);
    expect(mine.filter((b) => b.kind === 'fawn').length).toBeLessThanOrEqual(2);
  });
  // the north's are the pale ones, and the frontier's herds keep to the green
  for (const h of plan.herds) expect(h.snow).toBe(sectorOf(h.x, h.z) === 2);
  expect(plan.herds.filter((h) => h.land === -1).every((h) => !h.snow)).toBe(true);
});

it('they live on dry open ground, off the roads and the crops, away from towns and keeps, deer by the woods', () => {
  for (const h of plan.herds) {
    expect(roadDist(h.x, h.z)).toBeGreaterThanOrEqual(h.deer ? WILD.road : WILD.hareRoad);
    for (const s of SITES) expect(Math.hypot(h.x - s.x, h.z - s.z)).toBeGreaterThanOrEqual(s.flat + (h.deer ? WILD.site : WILD.hareSite));
    for (const a of avoid) expect(Math.hypot(h.x - a.x, h.z - a.z)).toBeGreaterThanOrEqual(a.r);
    expect(woodAt(w.geo, h.x, h.z)).toBeLessThanOrEqual(0.12);
    if (!h.deer) continue;
    let wood = 0;
    for (let k = 0; k < 12; k++) wood = Math.max(wood, woodAt(w.geo, h.x + Math.cos(k * Math.PI / 6) * WILD.wood, h.z + Math.sin(k * Math.PI / 6) * WILD.wood));
    expect(wood).toBeGreaterThan(0.45);
  }
  for (const b of plan.beasts) {
    expect(w.geo.height(b.x, b.z)).toBeGreaterThan(WATER_Y + 0.6);
    expect(roams(w.geo, b.x, b.z)).toBe(true);
    expect(fieldAt(w.geo, b.x, b.z)).toBeNull();
    expect(woodAt(w.geo, b.x, b.z)).toBeLessThanOrEqual(0.3);
  }
});

it('a herd bolts together from a hero who comes close, well away from him, and never onto ground it may not tread', () => {
  plan.herds.forEach((herd, hi) => {
    if (!herd.deer) return;
    const h = herdOf(hi), rand = dice(hi + 1);
    const hero = { x: herd.x + 20, z: herd.z };
    const before = h.live.map((l) => Math.hypot(l.x - hero.x, l.z - hero.z));
    for (let f = 0; f < 5 * 60; f++) {
      stepHerd(h, 1 / 60, f / 60, hero, w.geo, rand);
      for (const l of h.live) expect(roams(w.geo, l.x, l.z)).toBe(true);
    }
    h.live.forEach((l, i) => expect(Math.hypot(l.x - hero.x, l.z - hero.z) - before[i], `herd ${hi}`).toBeGreaterThan(30));
  });
});

it('a hare sits tight until the hero is nearly on it, then dashes off and stops', () => {
  const hi = plan.herds.findIndex((h) => !h.deer), herd = plan.herds[hi], h = herdOf(hi), rand = dice(3);
  const far = { x: herd.x + WILD_WAYS.hare.scare + 4, z: herd.z }, near = { x: herd.x + 5, z: herd.z };
  for (let f = 0; f < 120; f++) stepHerd(h, 1 / 60, f / 60, far, w.geo, rand);
  for (const l of h.live) { expect(Math.hypot(l.x - l.b.x, l.z - l.b.z)).toBeLessThan(1); expect(l.mood).toBe('look'); }
  for (let f = 0; f < 6 * 60; f++) stepHerd(h, 1 / 60, 2 + f / 60, near, w.geo, rand);
  for (const l of h.live) { expect(Math.hypot(l.x - near.x, l.z - near.z)).toBeGreaterThan(15); expect(l.mood).not.toBe('run'); }
});

it('left alone a herd keeps to its place, and comes home once the hero has gone', () => {
  const hi = plan.herds.findIndex((h) => h.deer), herd = plan.herds[hi], h = herdOf(hi), rand = dice(9);
  for (let f = 0; f < 60 * 30; f++) stepHerd(h, 1 / 30, f / 30, null, w.geo, rand);
  for (const l of h.live) expect(Math.hypot(l.x - herd.x, l.z - herd.z)).toBeLessThan(30);
  // startled, then left in peace
  for (let f = 0; f < 6 * 30; f++) stepHerd(h, 1 / 30, f / 30, { x: herd.x + 15, z: herd.z }, w.geo, rand);
  expect(Math.hypot(h.hx - herd.x, h.hz - herd.z)).toBeGreaterThan(15);
  for (let f = 0; f < 150 * 30; f++) stepHerd(h, 1 / 30, f / 30, null, w.geo, rand);
  for (const l of h.live) expect(Math.hypot(l.x - herd.x, l.z - herd.z)).toBeLessThan(30);
});

it('the shapes are light, and a running deer swings its legs', () => {
  const body = deerBody(), head = deerHead(), leg = stick(), hare = hareBody();
  expect(triangles(body) + triangles(head) + triangles(leg) * 4).toBeLessThan(420);
  expect(triangles(hare)).toBeLessThan(110);
  for (const g of [body, head, leg, hare]) expect(g.attributes.color).toBeDefined();
  expect(ANTLERS).toHaveLength(8);
  const h = herdOf(plan.herds.findIndex((x) => x.deer)), l = h.live[0];
  const B = new THREE.Matrix4(), H = new THREE.Matrix4(), L = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  const feet = () => { poseDeer(l, B, H, L); return L.map((m) => new THREE.Vector3(0, -1, 0).applyMatrix4(m)); };
  const standing = feet();
  // standing, every foot is on the ground under its hip
  for (const f of standing) expect(Math.abs(f.y - l.y)).toBeLessThan(0.06);
  l.mood = 'run'; l.moved = true; l.stride = 0.9;
  const running = feet();
  expect(Math.max(...running.map((f, i) => f.distanceTo(standing[i])))).toBeGreaterThan(0.2);
  expect(DEER.hips).toHaveLength(4);
});

it('costs four draws, and only the herds near the camera are moved', () => {
  const wild = new Wildlife(w.geo, plan);
  expect(wild.group.children).toHaveLength(4);
  const deer = plan.beasts.filter((b) => b.kind !== 'hare').length, stags = plan.beasts.filter((b) => b.kind === 'stag').length;
  const [bodies, heads, sticks, hares] = wild.group.children as THREE.InstancedMesh[];
  expect(bodies.count).toBe(deer);
  expect(heads.count).toBe(deer);
  expect(sticks.count).toBe(deer * 4 + stags * 8);
  expect(hares.count).toBe(plan.beasts.length - deer);
  const hi = plan.herds.findIndex((h) => h.deer), herd = plan.herds[hi];
  const other = wild.herds.find((h) => h.herd.deer && Math.hypot(h.herd.x - herd.x, h.herd.z - herd.z) > WILD_AWAKE.deer + 120)!;
  const was = other.live.map((l) => [l.x, l.z, l.timer]);
  const hero = { x: herd.x + 18, z: herd.z };
  for (let f = 0; f < 120; f++) wild.update(1 / 60, f / 60, hero, hero.x, hero.z, dice(5));
  expect(wild.herds[hi].live.every((l) => Math.hypot(l.x - l.b.x, l.z - l.b.z) > 5)).toBe(true);
  expect(other.live.map((l) => [l.x, l.z, l.timer])).toEqual(was);
});
