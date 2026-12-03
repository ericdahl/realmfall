import * as THREE from 'three';
import { expect, it } from 'vitest';
import { REALM_DEFS, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { ARCH, GATE_STYLE, RING, WARD, archHeight, archOutline, buildGates } from '../src/render/gates';
import { newLit } from '../src/render/nightLights';
import { groundY } from '../src/render/terrain';

const w = new World(7, { headless: true });
const lit = newLit();
const built = buildGates(w.geo, lit);
const meshes = built.group.children as THREE.Mesh[];
const triangles = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** Where a point lies by a gate: `u` toward the frontier, `v` across. */
const frame = (realm: number, x: number, z: number) => {
  const s = siteById(`gate${realm}`), dx = x - s.x, dz = z - s.z;
  return { u: dx * Math.cos(s.facing) + dz * Math.sin(s.facing), v: -dx * Math.sin(s.facing) + dz * Math.cos(s.facing) };
};

it('every realm has a gate of its own make, and none costs much to draw', () => {
  expect(new Set(GATE_STYLE.map((s) => s.arch)).size).toBe(REALM_DEFS.length);
  for (const realm of REALM_DEFS) {
    const mine = meshes.filter((m) => m.userData.realm === realm.id);
    const names = mine.map((m) => m.name);
    for (const name of ['gate stone', 'gate glow', 'gate veil']) expect(names.filter((n) => n === name), `${realm.name} ${name}`).toHaveLength(1);
    const cost = mine.reduce((n, m) => n + triangles(m.geometry), 0);
    expect(cost, realm.name).toBeGreaterThan(1200);
    expect(cost, realm.name).toBeLessThan(7000);
    for (const m of mine) {
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 7) expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i))).toBe(true);
    }
    // the marks and the veil are the realm's own colour, not a shared one
    const glow = mine.find((m) => m.name === 'gate glow')!.geometry.attributes.color;
    const want = new THREE.Color(realm.color), strongest = ['r', 'g', 'b'].sort((a, b) => want[b as 'r'] - want[a as 'r'])[0];
    const got = [glow.getX(0), glow.getY(0), glow.getZ(0)];
    expect(got.indexOf(Math.max(...got)), realm.name).toBe(['r', 'g', 'b'].indexOf(strongest));
    expect(((mine.find((m) => m.name === 'gate veil')!.material as THREE.MeshBasicMaterial).color).getHexString()).toBe(want.getHexString());
  }
  // two glows in the air at each, either side of the veil
  expect(lit.halos).toHaveLength(REALM_DEFS.length * 2);
  expect(lit.sources).toHaveLength(REALM_DEFS.length);
});

it('the veil fills the arch it hangs in and no more', () => {
  for (const realm of REALM_DEFS) {
    const style = GATE_STYLE[realm.id], s = siteById(`gate${realm.id}`);
    const top = archHeight(style.arch, ARCH.half, style.rise);
    const outline = archOutline(style.arch, ARCH.half, style.rise);
    // the outline goes up one side, over and down the other, and never leaves the opening
    for (const [z, y] of outline) {
      expect(Math.abs(z)).toBeLessThanOrEqual(ARCH.half + 1e-6);
      expect(y).toBeGreaterThanOrEqual(-1e-6);
      expect(y).toBeLessThanOrEqual(top + 1e-6);
    }
    expect(Math.max(...outline.map((p) => p[1]))).toBeCloseTo(top, 1);
    const veil = meshes.find((m) => m.userData.realm === realm.id && m.name === 'gate veil')!;
    const p = veil.geometry.attributes.position, at = veil.geometry.attributes.veil;
    const y0 = groundY(w.geo, s.x, s.z);
    let high = -Infinity;
    for (let i = 0; i < p.count; i++) {
      const { u, v } = frame(realm.id, p.getX(i), p.getZ(i));
      // flat in the arch, behind the middle of the ring
      expect(u).toBeCloseTo(-ARCH.back, 3);
      expect(Math.abs(v)).toBeLessThan(ARCH.half + 0.15);
      expect(p.getY(i) - y0).toBeGreaterThan(0);
      high = Math.max(high, p.getY(i) - y0);
      // each corner is the middle of the fan or on its rim
      expect([0, 1]).toContain(at.getZ(i));
    }
    expect(high).toBeGreaterThan(top);
    expect(high).toBeLessThan(top + 0.4);
  }
  // a round arch, a pointed one taller than it is wide, and a flat lintel: three different ways through
  expect(archHeight('round', 2, 3)).toBe(5);
  expect(archHeight('pointed', 2, 3)).toBeGreaterThan(5.4);
  expect(archHeight('lintel', 2, 3)).toBe(3);
});

it('the stones leave the road, the keeper and the wardens room', () => {
  for (const realm of REALM_DEFS) {
    const s = siteById(`gate${realm.id}`);
    const stone = meshes.find((m) => m.userData.realm === realm.id && m.name === 'gate stone')!;
    const p = stone.geometry.attributes.position;
    const people = [...w.entities.values()].filter((e) => e.realm === realm.id && Math.hypot(e.x - s.x, e.z - s.z) < 30);
    // the gatekeeper and four wardens
    expect(people.length, realm.name).toBeGreaterThanOrEqual(5);
    let far = 0, tall = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), up = p.getY(i) - groundY(w.geo, x, z);
      const { u, v } = frame(realm.id, x, z);
      far = Math.max(far, Math.hypot(u, v));
      tall = Math.max(tall, up);
      // the road runs straight through the ring, before the arch and behind it
      if (Math.abs(v) < 4 && Math.abs(u + ARCH.back) > 2) expect(up, `${realm.name} road at ${u.toFixed(1)}, ${v.toFixed(1)}`).toBeLessThan(0.3);
      // the middle of the ring, where travellers arrive
      if (Math.hypot(u, v) < 3) expect(up).toBeLessThan(0.3);
      if (up > 0.3) for (const e of people) expect(Math.hypot(e.x - x, e.z - z), `${realm.name} ${e.name}`).toBeGreaterThan(0.9);
    }
    // nothing strays beyond the ring, and the tallest stone is a landmark, not a tower
    expect(far).toBeLessThan(RING.radius + 2.5);
    expect(far).toBeGreaterThan(RING.radius);
    expect(tall).toBeGreaterThan(6.5);
    expect(tall).toBeLessThan(10.5);
    // the ward ring lies on the paving inside the stones
    const glow = meshes.find((m) => m.userData.realm === realm.id && m.name === 'gate glow')!.geometry.attributes.position;
    let onGround = 0;
    for (let i = 0; i < glow.count; i++) {
      const x = glow.getX(i), z = glow.getZ(i), up = glow.getY(i) - groundY(w.geo, x, z);
      if (up < 0.1) {
        onGround++;
        expect(up).toBeGreaterThan(0);
        expect(Math.abs(Math.hypot(x - s.x, z - s.z) - WARD)).toBeLessThan(1.2);
      }
    }
    expect(onGround).toBeGreaterThan(200);
  }
});
