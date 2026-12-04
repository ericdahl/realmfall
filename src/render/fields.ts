/** Farmland: the fenced fields outside each realm's town, what grows in them and what stands in them. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Geo } from '../game/geo';
import { hash2 } from '../game/rng';
import { fields, fieldPoint, type Crop, type Field } from '../game/farmland';
export { fields, fieldAt, fieldPoint, orchards, type Field, type Crop } from '../game/farmland';

/** Fence posts stand this far apart; a rail runs between each pair but where the gate is. */
const POST = 3.2;

/** The ground of a field: ripe or in flower where the crop stands, pale stubble where it has been cut. */
export const FIELD_GROUND: Record<Crop, [string, string]> = {
  wheat: ['#bfa24e', '#b39c63'],
  flax: ['#5c8750', '#8f8358'],
  hay: ['#a3a468', '#b3a77a'],
};

function box(w: number, h: number, d: number, colour: THREE.Color) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  return paint(g, colour);
}

function paint<G extends THREE.BufferGeometry>(g: G, colour: THREE.Color, shadeTo = 1) {
  const pos = g.attributes.position;
  g.computeBoundingBox();
  const y0 = g.boundingBox!.min.y, span = Math.max(1e-3, g.boundingBox!.max.y - y0);
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    // a little darker toward the foot, where less sky reaches
    const k = shadeTo + (1 - shadeTo) * (pos.getY(i) - y0) / span;
    col.set([colour.r * k, colour.g * k, colour.b * k], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

const WOOD = new THREE.Color('#6f5a41'), STRAW = new THREE.Color('#cdb46a'), SACK = new THREE.Color('#c8b58c');
const COATS = ['#8c2f27', '#2f5d3a', '#3a5f86'].map((c) => new THREE.Color(c));

/** Post-and-rail round a field, following the ground, with a gap for a cart on the side that faces the town. */
function fence(geo: Geo, f: Field, out: THREE.BufferGeometry[]) {
  const corners = [[-f.w, -f.d], [f.w, -f.d], [f.w, f.d], [-f.w, f.d]];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), from = new THREE.Vector3(1, 0, 0), dir = new THREE.Vector3();
  for (let side = 0; side < 4; side++) {
    const [u0, v0] = corners[side], [u1, v1] = corners[(side + 1) % 4];
    const len = Math.hypot(u1 - u0, v1 - v0), n = Math.max(2, Math.round(len / POST));
    // the gate is in the middle of the near side
    const gate = side === 0 ? Math.floor(n / 2) : -1;
    let last: THREE.Vector3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = fieldPoint(f, u0 + (u1 - u0) * t, v0 + (v1 - v0) * t);
      const here = new THREE.Vector3(p.x, geo.height(p.x, p.z), p.z);
      const lean = (hash2(Math.round(p.x * 4), Math.round(p.z * 4), 51) - 0.5) * 0.12;
      if (i < n) out.push(box(0.13, 1.25, 0.13, WOOD).rotateZ(lean).translate(here.x, here.y + 0.5, here.z));
      if (last && i - 1 !== gate) {
        dir.copy(here).sub(last);
        const span = dir.length();
        q.setFromUnitVectors(from, dir.normalize());
        for (const y of [0.45, 0.9]) {
          const rail = box(span + 0.1, 0.09, 0.05, WOOD);
          m.compose(new THREE.Vector3().copy(last).lerp(here, 0.5).add(new THREE.Vector3(0, y, 0)), q, new THREE.Vector3(1, 1, 1));
          out.push(rail.applyMatrix4(m));
        }
      }
      last = here;
    }
  }
}

/** Sheaves stood together to dry: a leaning cone of straw with a tuft where the ears meet. */
function stooks(geo: Geo, f: Field, out: THREE.BufferGeometry[]) {
  for (let u = -f.w + 4; u <= f.w - 4; u += 6.5) for (let v = -f.d + 3.5; v <= f.d - 3.5; v += 6) {
    const k = hash2(Math.round((f.x + u) * 3), Math.round((f.z + v) * 3), 52);
    if (k < 0.12) continue;
    const p = fieldPoint(f, u + (k - 0.5) * 1.6, v + (hash2(Math.round(u * 7), Math.round(v * 7), 53) - 0.5) * 1.6);
    const y = geo.height(p.x, p.z), s = 0.85 + k * 0.35;
    out.push(paint(new THREE.ConeGeometry(0.62 * s, 1.35 * s, 7, 1, true).toNonIndexed(), STRAW, 0.72).translate(p.x, y + 0.62 * s, p.z));
    out.push(paint(new THREE.ConeGeometry(0.3 * s, 0.4 * s, 6, 1, true).toNonIndexed().rotateX(Math.PI), STRAW.clone().multiplyScalar(1.08)).translate(p.x, y + 1.42 * s, p.z));
  }
}

/** One to a standing field, arms out, in the realm's colour, facing the town it guards for. */
function scarecrow(geo: Geo, f: Field, out: THREE.BufferGeometry[]) {
  const p = fieldPoint(f, f.w * 0.25, f.d * 0.1), y = geo.height(p.x, p.z);
  const parts = [
    box(0.1, 2.3, 0.1, WOOD).translate(0, 1.15, 0),
    box(1.7, 0.08, 0.08, WOOD).translate(0, 1.72, 0),
    // a coat that has seen better years, wider at the hem
    paint(new THREE.CylinderGeometry(0.2, 0.36, 0.95, 6, 1, true).toNonIndexed(), COATS[f.realm], 0.75).translate(0, 1.36, 0),
    box(0.62, 0.2, 0.16, COATS[f.realm]).translate(-0.5, 1.7, 0),
    box(0.62, 0.2, 0.16, COATS[f.realm]).translate(0.5, 1.7, 0),
    paint(new THREE.IcosahedronGeometry(0.2, 0), SACK).translate(0, 2.08, 0),
    paint(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 8).toNonIndexed(), STRAW.clone().multiplyScalar(0.8)).translate(0, 2.22, 0),
    paint(new THREE.ConeGeometry(0.19, 0.3, 7).toNonIndexed(), STRAW.clone().multiplyScalar(0.8)).translate(0, 2.38, 0),
    // straw at the cuffs
    paint(new THREE.ConeGeometry(0.1, 0.3, 5, 1, true).toNonIndexed().rotateZ(Math.PI / 2), STRAW).translate(-0.92, 1.7, 0),
    paint(new THREE.ConeGeometry(0.1, 0.3, 5, 1, true).toNonIndexed().rotateZ(-Math.PI / 2), STRAW).translate(0.92, 1.7, 0),
  ];
  // across the rows, leaning a little as the years have left it
  for (const g of parts) out.push(g.rotateZ(0.06).rotateY(-f.turn + Math.PI / 2).translate(p.x, y - 0.15, p.z));
}

/** The fences, stooks and scarecrows of every field, as one mesh. */
export function buildFields(geo: Geo) {
  const parts: THREE.BufferGeometry[] = [];
  for (const f of fields(geo)) {
    fence(geo, f, parts);
    if (f.cut) stooks(geo, f, parts);
    else scarecrow(geo, f, parts);
  }
  for (const g of parts) g.computeVertexNormals();
  const mesh = new THREE.Mesh(parts.length ? mergeGeometries(parts, false)! : new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  for (const g of parts) g.dispose();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = 'fields';
  return mesh;
}
