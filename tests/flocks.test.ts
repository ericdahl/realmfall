import * as THREE from 'three';
import { expect, it } from 'vitest';
import { REALM_DEFS, WATER_Y, roadDist } from '../src/game/geo';
import { World } from '../src/game/world';
import { FARM, planFarms } from '../src/render/farms';
import { fieldAt } from '../src/render/fields';
import { FLOCK, FLOCK_AWAKE, Flocks, NECK, SIZE, WAYS, henBody, henHead, passable, planFlocks, pose, rouse, sheepBody, sheepHead, stepBeast, type Live } from '../src/render/flocks';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true });
const farms = planFarms(w.geo, [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 10 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 16 })), ...w.geo.jetties.map((j) => ({ x: j.x, z: j.z, r: 16 }))]);
const avoid = [...w.camps.map((c) => ({ x: c.x, z: c.z, r: 9 })), ...w.entrances.map((d) => ({ x: d.x, z: d.z, r: 12 }))];
const plan = planFlocks(w.geo, farms, avoid);
const triangles = (g: THREE.BufferGeometry) => g.attributes.position.count / 3;
/** Dice that come up the same every run. */
const dice = (seed: number) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

it('every farm keeps a flock with a ram and lambs, and hens, the same ones every time', () => {
  expect(planFlocks(w.geo, farms, avoid)).toEqual(plan);
  farms.forEach((f, fi) => {
    const name = REALM_DEFS[f.realm].name, mine = plan.filter((b) => b.farm === fi);
    const count = (kind: string) => mine.filter((b) => b.kind === kind).length;
    expect(count('ram'), name).toBe(1);
    expect(count('ewe'), name).toBe(FLOCK.sheep - FLOCK.lambs - 1);
    expect(count('lamb'), name).toBe(FLOCK.lambs);
    expect(count('hen'), name).toBe(FLOCK.hens);
    expect(mine.every((b) => b.realm === f.realm)).toBe(true);
    // some of the ewes are lying up, not all
    const lying = mine.filter((b) => b.lying).length;
    expect(lying, name).toBeGreaterThanOrEqual(1);
    expect(lying, name).toBeLessThan(6);
  });
});

it('sheep graze dry meadow round the farm, off the crops, the road and the yard; hens keep to the yard', () => {
  for (const b of plan) {
    const f = farms[b.farm], where = `${b.kind} in ${REALM_DEFS[f.realm].name}`, from = Math.hypot(b.x - f.x, b.z - f.z);
    expect(passable(w.geo, f, b.x, b.z), where).toBe(true);
    expect(fieldAt(w.geo, b.x, b.z), where).toBeNull();
    if (b.kind === 'hen') { expect(from, where).toBeLessThan(FARM.yard); continue; }
    expect(from, where).toBeGreaterThan(FARM.yard + 2);
    expect(from, where).toBeLessThan(FLOCK.far + FLOCK.spread);
    expect(w.geo.height(b.x, b.z), where).toBeGreaterThan(WATER_Y + 1.2);
    expect(roadDist(b.x, b.z), where).toBeGreaterThan(5);
    for (const a of avoid) expect(Math.hypot(a.x - b.x, a.z - b.z), where).toBeGreaterThan(a.r + 3);
    for (const o of plan) if (o !== b && o.farm === b.farm && o.kind !== 'hen') expect(Math.hypot(o.x - b.x, o.z - b.z), where).toBeGreaterThan(2.4);
  }
});

it('each breed stands on the ground, looks along +x and costs little', () => {
  for (let realm = 0; realm < 3; realm++) {
    const body = sheepBody(realm), head = sheepHead(realm, false), ram = sheepHead(realm, true);
    for (const g of [body, head, ram]) { g.computeBoundingBox(); expect(g.attributes.color.itemSize).toBe(3); }
    // hooves on the turf, a back at about a man's hip, longer than it is wide
    expect(body.boundingBox!.min.y).toBeCloseTo(0, 5);
    expect(body.boundingBox!.max.y).toBeGreaterThan(0.75);
    expect(body.boundingBox!.max.y).toBeLessThan(1.1);
    expect(body.boundingBox!.max.x - body.boundingBox!.min.x).toBeGreaterThan((body.boundingBox!.max.z - body.boundingBox!.min.z) * 1.5);
    // the head reaches forward of the neck, and a ram's horns make his the bigger
    expect(head.boundingBox!.max.x).toBeGreaterThan(0.45);
    expect(head.boundingBox!.min.x).toBeGreaterThan(-0.2);
    expect(triangles(ram)).toBeGreaterThan(triangles(head) - 1);
    expect(triangles(body) + triangles(ram)).toBeLessThan(520);
    // the neck leaves the body inside the fleece
    expect(body.boundingBox!.containsPoint(NECK.sheep)).toBe(true);
  }
  const hen = henBody(), top = henHead();
  hen.computeBoundingBox(); top.computeBoundingBox();
  expect(hen.boundingBox!.min.y).toBeCloseTo(0, 5);
  expect(hen.boundingBox!.max.y).toBeLessThan(0.45);
  expect(triangles(hen) + triangles(top)).toBeLessThan(160);
});

it('a beast run at bolts away from the hero and gets clear; one walked up to lifts its head', () => {
  const rand = dice(5);
  for (const b of plan) {
    const f = farms[b.farm], ways = b.kind === 'hen' ? WAYS.hen : WAYS.sheep, where = `${b.kind} in ${REALM_DEFS[f.realm].name}`;
    // walked up to: inside its wariness, outside its fright
    // (one lying down lets the hero come nearer before it gets up)
    const shy = rouse(w.geo, b), by = { x: b.x + (b.lying ? ways.wary * 0.5 : (ways.scare + ways.wary) / 2), z: b.z };
    for (let i = 0; i < 40; i++) stepBeast(shy, 0.05, i * 0.05, by, w.geo, f, rand);
    expect(shy.mood === 'look' || shy.mood === 'walk', where).toBe(true);
    if (b.kind !== 'hen') expect(shy.sunk, where).toBeLessThan(0.75);
    // run at: the hero arrives a stride away and stands there
    const l = rouse(w.geo, b), hero = { x: b.x + 1.2, z: b.z + 0.4 };
    stepBeast(l, 0.05, 0, hero, w.geo, f, rand);
    expect(l.mood, where).toBe('run');
    let far = 0;
    for (let i = 1; i < 120; i++) {
      stepBeast(l, 0.05, i * 0.05, hero, w.geo, f, rand);
      far = Math.max(far, Math.hypot(l.x - hero.x, l.z - hero.z));
      // wherever it runs it stays out of the water, the crops, the mill and the barn
      expect(passable(w.geo, f, l.x, l.z), where).toBe(true);
      expect(l.y, where).toBeCloseTo(groundY(w.geo, l.x, l.z), 6);
    }
    // a hen cornered in the yard only has to get out from underfoot
    expect(far, where).toBeGreaterThan(b.kind === 'hen' ? ways.scare * 0.9 : ways.scare * 1.5);
    expect(l.pitch, where).toBeGreaterThan(-0.8);
  }
});

it('left alone a flock grazes, wanders and lies up, and never strays far from home', () => {
  const rand = dice(11);
  const moods = new Set<string>();
  let grazing = 0, steps = 0;
  for (const b of plan) {
    const f = farms[b.farm], ways = b.kind === 'hen' ? WAYS.hen : WAYS.sheep, l = rouse(w.geo, b);
    for (let i = 0; i < 3600; i++) {
      stepBeast(l, 0.05, i * 0.05, null, w.geo, f, rand);
      moods.add(l.mood);
      expect(l.mood).not.toBe('run');
      if (b.kind !== 'hen') { steps++; if (l.mood === 'graze' || l.mood === 'lie') grazing++; }
      if (i % 40 === 0) {
        expect(Math.hypot(l.x - b.x, l.z - b.z), `${b.kind} at ${i}`).toBeLessThan(ways.tether + 6);
        expect(passable(w.geo, f, l.x, l.z)).toBe(true);
      }
    }
    // a head goes down to graze and comes up to look
    expect(l.pitch).toBeGreaterThan(-1.6);
    expect(l.pitch).toBeLessThan(0.6);
  }
  expect([...moods].sort()).toEqual(['graze', 'lie', 'look', 'walk']);
  // most of a sheep's day is spent with its head down or lying
  expect(grazing / steps).toBeGreaterThan(0.5);
});

it('a head turns about the neck, a runner bounds, and one lying down has sunk to its belly', () => {
  const b = plan.find((x) => x.kind === 'ewe' && !x.lying)!, l: Live = rouse(w.geo, b);
  const body = new THREE.Matrix4(), head = new THREE.Matrix4(), at = new THREE.Vector3(), nose = new THREE.Vector3();
  l.mood = 'graze'; l.pitch = -1.05; l.sunk = 0;
  pose(l, body, head);
  at.setFromMatrixPosition(body);
  expect(at.x).toBeCloseTo(l.x, 6);
  expect(at.y).toBeCloseTo(l.y, 6);
  // grazing, the muzzle is down at the turf in front of its feet
  nose.set(0.5, 0, 0).applyMatrix4(head);
  expect(nose.y - l.y).toBeLessThan(0.3);
  expect(Math.hypot(nose.x - l.x, nose.z - l.z)).toBeGreaterThan(0.4);
  // looking up, it is above its back
  l.pitch = 0.5;
  pose(l, body, head);
  nose.set(0.5, 0, 0).applyMatrix4(head);
  expect(nose.y - l.y).toBeGreaterThan(0.8);
  // its body looks the way it is heading
  const ahead = new THREE.Vector3(1, 0, 0).transformDirection(body);
  expect(ahead.x).toBeCloseTo(Math.cos(l.heading), 5);
  expect(ahead.z).toBeCloseTo(Math.sin(l.heading), 5);
  l.sunk = 1;
  pose(l, body, head);
  expect(l.y - at.setFromMatrixPosition(body).y).toBeGreaterThan(0.25);
  // a lamb is drawn about half the size of a ewe
  expect(SIZE.lamb).toBeLessThan(0.65);
});

it('a flock is a handful of instanced meshes, moved only while the camera is near', () => {
  const all = new Flocks(w.geo, farms, plan);
  // bodies and heads for the flock, the ram and the hens of each farm
  expect(all.group.children).toHaveLength(farms.length * 6);
  expect(all.herds.reduce((n, h) => n + h.live.length, 0)).toBe(plan.length);
  let tris = 0;
  for (const h of all.herds) {
    expect(h.body.count).toBe(h.live.length);
    expect(h.head.count).toBe(h.live.length);
    expect(h.body.instanceColor).toBeTruthy();
    tris += (triangles(h.body.geometry) + triangles(h.head.geometry)) * h.live.length;
    // nothing is culled while its farm is in view
    expect(h.body.boundingSphere!.center.distanceTo(new THREE.Vector3(h.farm.x, h.body.boundingSphere!.center.y, h.farm.z))).toBeLessThan(1e-6);
    expect(h.body.boundingSphere!.radius).toBeGreaterThan(FLOCK.far + WAYS.sheep.tether * 2);
  }
  expect(tris).toBeLessThan(22000);
  const herd = all.herds[0], f = herd.farm, first = new THREE.Matrix4(), then = new THREE.Matrix4();
  const hero = { x: herd.live[0].x + 1, z: herd.live[0].z };
  herd.body.getMatrixAt(0, first);
  // far away: nobody stirs, even with the hero among them
  all.update(0.05, 1, hero, f.x + FLOCK_AWAKE + 80, f.z, dice(3));
  herd.body.getMatrixAt(0, then);
  expect(then.equals(first)).toBe(true);
  expect(herd.body.visible).toBe(true);
  for (let i = 0; i < 20; i++) all.update(0.05, 1 + i * 0.05, hero, f.x, f.z, dice(3 + i));
  herd.body.getMatrixAt(0, then);
  expect(then.equals(first)).toBe(false);
  expect(herd.live[0].mood).toBe('run');
  all.update(0.05, 3, null, f.x + 900, f.z, dice(9));
  expect(herd.body.visible).toBe(false);
});
