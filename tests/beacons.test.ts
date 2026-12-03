import * as THREE from 'three';
import { expect, it } from 'vitest';
import { alongGateRoad, watchpost } from '../src/game/beacon';
import { REALM_DEFS, type RealmId } from '../src/game/geo';
import { World } from '../src/game/world';
import { BEACON, SMOKE_RISE, buildBeacons } from '../src/render/beacons';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true, populate: false });
const time = { value: 0 };
const built = buildBeacons(w.geo, time);
built.group.updateMatrixWorld(true);
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** Every corner of a mesh, where it stands in the world. */
function corners(mesh: THREE.Mesh) {
  const p = mesh.geometry.attributes.position, out: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
  return out;
}

it('each realm has a watchpost at its place on the gate road, cheap to draw', () => {
  expect(built.group.children).toHaveLength(REALM_DEFS.length);
  expect(built.fires).toHaveLength(REALM_DEFS.length);
  for (const realm of REALM_DEFS) {
    const post = built.group.children.find((c) => c.userData.realm === realm.id)!;
    const at = watchpost(realm.id as RealmId), road = alongGateRoad(realm.id as RealmId, 95);
    expect(Math.hypot(post.position.x - at.x, post.position.z - at.z)).toBeLessThan(1e-6);
    const meshes = post.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh);
    expect(meshes.map((m) => m.name).sort()).toEqual(['beacon soft', 'beacon stone']);
    let cost = 0;
    post.traverse((c) => { if ((c as THREE.Mesh).isMesh) cost += triangles((c as THREE.Mesh).geometry); });
    expect(cost, realm.name).toBeGreaterThan(600);
    expect(cost, realm.name).toBeLessThan(3500);
    // the stone: a tower as wide as it says, its platform where it says, its foot in the ground
    const y0 = groundY(w.geo, at.x, at.z);
    const stone = corners(meshes.find((m) => m.name === 'beacon stone')!);
    const high = Math.max(...stone.map((p) => p.y - y0)), low = Math.min(...stone.map((p) => p.y - y0));
    expect(high).toBeGreaterThan(BEACON.top - 0.1);
    expect(high).toBeLessThan(BEACON.top + 0.15);
    expect(low).toBeLessThan(-0.3);
    // nothing of it, the ladder or the woodpile reaches the wheel ruts: the road's middle is 4.2 m off
    for (const m of meshes) for (const p of corners(m)) {
      const dx = p.x - road.x, dz = p.z - road.z;
      const across = Math.abs(dx * road.dz - dz * road.dx);
      expect(across, `${realm.name} ${m.name}`).toBeGreaterThan(1.9);
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(4.5);
    }
    // the pennant is the realm's colour
    const soft = meshes.find((m) => m.name === 'beacon soft')!.geometry.attributes.color;
    const want = new THREE.Color(realm.color);
    let flown = 0;
    for (let i = 0; i < soft.count; i++) if (Math.abs(soft.getX(i) - want.r) < 1e-4 && Math.abs(soft.getY(i) - want.g) < 1e-4 && Math.abs(soft.getZ(i) - want.b) < 1e-4) flown++;
    expect(flown, realm.name).toBeGreaterThanOrEqual(9);
  }
});

it('the fire is out until the beacon is lit, and stands over the basket when it is', () => {
  for (const realm of REALM_DEFS) {
    const fire = built.fires[realm.id];
    expect(fire.visible).toBe(false);
    expect(fire.userData.realm).toBe(realm.id);
    expect(fire.children.map((c) => c.name).sort()).toEqual(['beacon embers', 'beacon flames', 'beacon halo', 'beacon smoke', 'beacon sparks']);
    const at = watchpost(realm.id as RealmId), y0 = groundY(w.geo, at.x, at.z);
    const flames = corners(fire.children.find((c) => c.name === 'beacon flames') as THREE.Mesh);
    for (const p of flames) {
      expect(p.y - y0).toBeGreaterThan(BEACON.top);
      expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThan(1.5);
    }
    // taller than the hero, so it shows over the tower from the road
    expect(Math.max(...flames.map((p) => p.y - y0))).toBeGreaterThan(BEACON.top + 2.4);
    // the smoke starts above the flames and is never culled while the fire is in view
    const smoke = fire.children.find((c) => c.name === 'beacon smoke') as THREE.Mesh;
    expect(smoke.position.y).toBeGreaterThan(BEACON.top + 1.5);
    expect(smoke.geometry.boundingSphere!.radius).toBeGreaterThanOrEqual(SMOKE_RISE);
    // sixteen lumps, each leaving at its own time: together they are always a column
    const puff = smoke.geometry.attributes.puff, starts = new Set<number>();
    for (let i = 0; i < puff.count; i++) starts.add(puff.getX(i));
    expect(starts.size).toBe(16);
    const sorted = [...starts].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeLessThan(0.12);
    expect(triangles(smoke.geometry)).toBeLessThan(1500);
  }
});
