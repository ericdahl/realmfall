import * as THREE from 'three';
import { expect, it } from 'vitest';
import { KEEP_HALF } from '../src/game/geo';
import { World } from '../src/game/world';
import { DONJON, DONJON_H, DONJON_RIDGE, GATE_HALF, KEEP_CORNERS, TOWER_H, TOWER_R, WALL_H, hipped, keepRoofs, keepStonework, prismX } from '../src/render/keeps';
import { ashlarMaterial, lay, layRound } from '../src/render/masonry';
import { slates } from '../src/render/surfaceTex';

const H = KEEP_HALF;
const V = new THREE.Vector3();
function each(g: THREE.BufferGeometry, see: (p: THREE.Vector3, i: number) => void) {
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) see(V.fromBufferAttribute(pos, i), i);
}

it('a keep is built of laid masonry and dressed stone, within a budget', () => {
  const k = keepStonework(3), bare = keepStonework(3, false);
  expect(k.triangles).toBeLessThan(20000);
  expect(bare.triangles).toBeLessThan(k.triangles);
  const masonry = k.solids.filter((s) => s.bin === 'masonry');
  expect(masonry.length).toBeGreaterThan(150);
  for (const { g } of masonry) {
    // every piece knows where its courses run, how far it is off the ground and how far below its head
    const a = g.attributes.lay;
    expect(a?.itemSize).toBe(4);
    expect(g.attributes.uv).toBeUndefined();
    expect(g.index).toBeNull();
    for (let i = 0; i < a.count; i++) {
      expect(Number.isFinite(a.getX(i) + a.getY(i) + a.getZ(i) + a.getW(i))).toBe(true);
      expect(a.getZ(i)).toBeGreaterThanOrEqual(-0.01);
      // a head may be given a little below the top, so rain stains start under the corbels
      expect(a.getW(i)).toBeGreaterThanOrEqual(-1);
    }
  }
  for (const s of k.solids) {
    expect(s.g.attributes.normal, s.bin).toBeDefined();
    each(s.g, (p) => expect(Number.isFinite(p.x + p.y + p.z)).toBe(true));
  }
  // two keeps don't start their blocks at the same joint
  const first = (i: number) => keepStonework(i, false).solids.find((s) => s.bin === 'masonry')!.g.attributes.lay.getX(0);
  expect(first(1)).not.toBeCloseTo(first(2), 3);
});

it('stands on the lines the sim fights over, and leaves the gate passage open', () => {
  const k = keepStonework(0);
  let reach = 0, top = 0;
  for (const s of k.solids) each(s.g, (p) => {
    reach = Math.max(reach, Math.abs(p.x), Math.abs(p.z));
    top = Math.max(top, p.y);
    // nothing in the passage below the chamber over the gate
    if (Math.abs(p.z) < 3.05 && p.x > H - 4 && p.y < 8.4) throw new Error(`stone in the gateway at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`);
  });
  // the towers' splayed feet are the widest thing, a little outside the wall line
  expect(reach).toBeGreaterThan(H + TOWER_R.foot);
  expect(reach).toBeLessThan(H + 5);
  expect(top).toBeGreaterThan(DONJON_H + 2);
  expect(GATE_HALF).toBe(3.6);
  // the sim's own idea of a keep: a circle at each corner, and the donjon's box
  const w = new World(7, { headless: true, populate: false });
  const s = w.keeps[0].site;
  for (const [u, v] of KEEP_CORNERS) {
    const c = w.keepToWorld(s, u, v);
    const circle = w.circles.find((q) => Math.hypot(q.x - c.x, q.z - c.z) < 0.01)!;
    expect(Math.abs(circle.r - TOWER_R.foot)).toBeLessThan(0.3);
  }
  const corner = w.keepToWorld(s, DONJON.x + DONJON.w / 2, DONJON.d / 2);
  expect(w.segments.some((g) => Math.hypot(g.ax - corner.x, g.az - corner.z) < 0.01 || Math.hypot(g.bx - corner.x, g.bz - corner.z) < 0.01)).toBe(true);
  expect(TOWER_H).toBeGreaterThan(WALL_H);
});

it('what the garrison keeps in the yard stays against the walls, clear of where anyone stands or fights', () => {
  const stone = new Set(['masonry', 'stone', 'iron', 'darkWood']);
  const things = keepStonework(0).solids.filter((s) => !stone.has(s.bin));
  expect(things.length).toBeGreaterThan(60);
  // the garrison's posts and the lord's, in the keep's own frame
  const posts = [[H - 6, -6], [H - 6, 6], [H - 12, -10], [H - 12, 10], [-4, 12], [-8, 0]];
  for (const { g, bin } of things) each(g, (p) => {
    // nothing goes deeper than the foot of the walls; the turf is at YARD_Y
    expect(p.y, bin).toBeGreaterThanOrEqual(0);
    expect(Math.abs(p.x), bin).toBeLessThan(H - 1);
    expect(Math.abs(p.z), bin).toBeLessThan(H - 1);
    // the way from the gate to the donjon door is open
    if (Math.abs(p.z) < 6 && p.x > DONJON.x + DONJON.w / 2 + 0.5) throw new Error(`${bin} in the way through the yard`);
    for (const [u, v] of posts) expect(Math.hypot(p.x - u, p.z - v), bin).toBeGreaterThan(2.5);
  });
});

it('courses run level along a wall and unbroken round a tower', () => {
  // a wall turned any way is laid along its own face
  const wall = lay(new THREE.BoxGeometry(10, 4, 1).rotateY(0.7).translate(30, 2, -12), 0, 4);
  const a = wall.attributes.lay, n = wall.attributes.normal;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.count; i++) {
    if (n.getX(i) * Math.sin(0.7) + n.getZ(i) * Math.cos(0.7) < 0.9) continue; // one long face only
    lo = Math.min(lo, a.getX(i)); hi = Math.max(hi, a.getX(i));
    expect(a.getY(i)).toBeCloseTo(wall.attributes.position.getY(i), 5);
    expect(a.getZ(i) + a.getW(i)).toBeCloseTo(4, 5);
  }
  expect(hi - lo).toBeCloseTo(10, 4);
  // round a drum no triangle runs its blocks backwards, even across the seam
  const drum = layRound(new THREE.CylinderGeometry(3, 3.5, 6, 16, 1, true).translate(5, 3, 9), 5, 9, 0, 6);
  const d = drum.attributes.lay;
  for (let i = 0; i < d.count; i += 3) {
    const xs = [d.getX(i), d.getX(i + 1), d.getX(i + 2)];
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(2);
  }
  const all = Array.from({ length: d.count }, (_, i) => d.getX(i));
  expect(Math.max(...all) - Math.min(...all)).toBeCloseTo(Math.PI * 2 * 3.5, 1);
});

it('prisms and hipped roofs are closed shapes that face outward', () => {
  for (const g of [prismX([[0, 0], [0.8, 0], [0, 2.4]], 5), hipped(7.5, 13.5, 4.6, 6.6)]) {
    const p = g.attributes.position, n = g.attributes.normal;
    const c = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) c.add(V.fromBufferAttribute(p, i));
    c.divideScalar(p.count);
    for (let i = 0; i < p.count; i += 3) {
      const mid = new THREE.Vector3().fromBufferAttribute(p, i).add(V.fromBufferAttribute(p, i + 1)).add(V.fromBufferAttribute(p, i + 2)).divideScalar(3);
      expect(new THREE.Vector3().fromBufferAttribute(n, i).dot(mid.sub(c))).toBeGreaterThan(0);
    }
  }
  const prism = prismX([[0, 0], [0.8, 0], [0, 2.4]], 5);
  prism.computeBoundingBox();
  expect(prism.boundingBox!.min.x).toBeCloseTo(-2.5, 5);
  expect(prism.boundingBox!.max.z).toBeCloseTo(0.8, 5);
  expect(prism.boundingBox!.max.y).toBeCloseTo(2.4, 5);
});

it('every roof of a keep is one shape, standing inside its parapet, pale enough to take its owner\'s colour', () => {
  const roofs = keepRoofs();
  expect(roofs.attributes.uv).toBeUndefined();
  expect(roofs.attributes.position.count / 3).toBeLessThan(2000);
  roofs.computeBoundingBox();
  // the turrets' caps stand over the donjon's ridge, and that over the towers
  expect(roofs.boundingBox!.max.y).toBeGreaterThan(DONJON_RIDGE);
  expect(DONJON_RIDGE).toBeGreaterThan(TOWER_H + 0.6 + 6.4);
  expect(DONJON_RIDGE).toBeGreaterThan(DONJON_H + 3);
  each(roofs, (p) => {
    const tower = KEEP_CORNERS.some(([cx, cz]) => Math.hypot(p.x - cx, p.z - cz) < TOWER_R.foot);
    const keep = Math.abs(p.x - DONJON.x) < DONJON.w / 2 + 1.7 && Math.abs(p.z) < DONJON.d / 2 + 1.7;
    expect(tower || keep).toBe(true);
  });
  const t = slates();
  let sum = 0;
  for (let i = 0; i < t.size * t.size; i++) sum += t.data[i * 4];
  expect(sum / (t.size * t.size)).toBeGreaterThan(170);
});

it('the ashlar shader lays blocks from the lay of each piece and lights their relief', () => {
  const m = ashlarMaterial();
  const lib = THREE.ShaderLib.lambert;
  const s = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(s as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  expect(s.vertexShader).toContain('attribute vec4 lay');
  expect(s.vertexShader).toContain('vLay = lay');
  expect(s.fragmentShader).toContain('float toJoint');
  const made = s.fragmentShader.indexOf('#include <normal_fragment_maps>');
  expect(s.fragmentShader.indexOf('wallRelief =')).toBeGreaterThan(0);
  expect(s.fragmentShader.indexOf('wallRelief =')).toBeLessThan(made);
  expect(s.fragmentShader.indexOf('dFdx(wallRelief)')).toBeGreaterThan(made);
  // joints thin out with distance instead of shimmering
  expect(s.fragmentShader).toMatch(/fwidth\(vLay\.xy\)/);
});
