import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Geo, SITES, WORLD_R, FRONTIER_R, sectorOf, roadDist } from '../game/geo';
import { fbm, vnoise } from '../game/noise';
import { Rng, hash2 } from '../game/rng';

/** Seconds of wind, advanced by the renderer each frame; every swaying material reads it. */
export const wind = { value: 0 };

/**
 * A flat-shaded, vertex-coloured material whose vertices above `from` metres sway in the wind,
 * each instance on its own phase. `amount` is metres of sway per metre of height.
 */
export function swayMaterial(from: number, amount: number, extra: THREE.MeshLambertMaterialParameters = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...extra });
  if (amount <= 0) return m;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
        #else
          vec2 ip = vec2(0.0);
        #endif
        float bend = max(0.0, transformed.y - ${from.toFixed(2)}) * ${amount.toFixed(4)};
        transformed.x += (sin(uWind * 1.3 + ip.x * 0.07 + ip.y * 0.05) + 0.4 * sin(uWind * 3.1 + ip.y * 0.3)) * bend;
        transformed.z += cos(uWind * 1.1 + ip.x * 0.05 - ip.y * 0.07) * bend * 0.7;`);
  };
  return m;
}

/** Non-indexed copy with a colour attribute from `paint(position, normal)`, per vertex or (`flat`) per face. */
function painted(g: THREE.BufferGeometry, paint: (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => THREE.Color, flat = false) {
  const ng = g.index ? g.toNonIndexed() : g;
  ng.deleteAttribute('uv');
  ng.computeVertexNormals();
  const pos = ng.attributes.position, nor = ng.attributes.normal;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (flat) {
      // one colour for the whole face, taken at its centre: crisp edges between colours
      const f = i - (i % 3);
      p.fromBufferAttribute(pos, f).add(a.fromBufferAttribute(pos, f + 1)).add(b.fromBufferAttribute(pos, f + 2)).divideScalar(3);
      n.fromBufferAttribute(nor, f).add(a.fromBufferAttribute(nor, f + 1)).add(b.fromBufferAttribute(nor, f + 2)).normalize();
    } else {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
    }
    paint(p, n, c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return ng;
}

/** Pushes vertices in and out with noise so spheres and cones stop looking machined. Shared corners move together. */
function lumpy(g: THREE.BufferGeometry, amount: number, seed: number, centre = new THREE.Vector3()) {
  const pos = g.attributes.position;
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const k = vnoise(p.x * 1.7 + p.y * .9, p.z * 1.7 - p.y * .6, seed) - 0.5;
    d.copy(p).sub(centre);
    if (d.lengthSq() > 1e-6) d.normalize();
    p.addScaledVector(d, k * amount * 2);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  return g;
}

function build(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts, false)!;
  g.computeBoundingSphere();
  return g;
}

/** Light from above and outside: darker low down and toward a canopy's heart, a touch of sun on top. */
function shadeFoliage(base: string, top: string, centre: THREE.Vector3, radius: number, jitter: number, rng: Rng) {
  const lo = new THREE.Color(base), hi = new THREE.Color(top);
  return (p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => {
    const up = THREE.MathUtils.clamp((p.y - centre.y) / radius * 0.5 + 0.5, 0, 1);
    const outward = THREE.MathUtils.clamp(p.distanceTo(centre) / radius, 0, 1.2);
    out.copy(lo).lerp(hi, up * 0.8 + Math.max(0, n.y) * 0.2);
    return out.multiplyScalar((0.72 + 0.32 * outward) * (1 + rng.range(-jitter, jitter)));
  };
}

function trunk(h: number, rad: number, col: string, rng: Rng, segs = 1) {
  const base = new THREE.Color(col);
  // open-ended: the foot is underground and the top is inside the crown
  return painted(new THREE.CylinderGeometry(rad * 0.65, rad, h, 6, segs, true).translate(0, h / 2, 0),
    (p, _n, out) => out.copy(base).multiplyScalar((0.75 + 0.35 * Math.min(1, p.y / h)) * (1 + rng.range(-0.06, 0.06))));
}

function branch(from: THREE.Vector3, to: THREE.Vector3, rad: number, col: string) {
  const len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(rad * 0.55, rad, len, 5, 1, true).translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  g.translate(from.x, from.y, from.z);
  const c = new THREE.Color(col);
  return painted(g, (_p, _n, out) => out.copy(c).multiplyScalar(0.85));
}

/** One whorl of swept boughs. Recessed corners leave sky between the hanging tips. */
function pineWhorl(radius: number, height: number, y: number, turn: number, rng: Rng) {
  const edge: THREE.Vector3[] = [], shoulder: THREE.Vector3[] = [];
  const boughs = 6;
  for (let i = 0; i < boughs * 2; i++) {
    const tip = i % 2 === 0;
    const angle = turn + (i + rng.range(-0.15, 0.15)) * Math.PI / boughs;
    const reach = radius * (tip ? rng.range(0.92, 1.09) : rng.range(0.46, 0.64));
    const dx = Math.cos(angle), dz = Math.sin(angle);
    edge.push(new THREE.Vector3(dx * reach, y + height * (tip ? -0.12 : 0.12), dz * reach));
    shoulder.push(new THREE.Vector3(dx * reach * 0.69, y + height * (tip ? 0.19 : 0.31), dz * reach * 0.69));
  }
  const top = new THREE.Vector3(radius * 0.08 * Math.cos(turn), y + height, radius * 0.08 * Math.sin(turn));
  const underside = new THREE.Vector3(0, y + height * 0.15, 0);
  const vertices: number[] = [];
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    vertices.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  for (let i = 0; i < edge.length; i++) {
    const j = (i + 1) % edge.length;
    face(underside, edge[i], edge[j]);
    face(edge[i], shoulder[i], edge[j]);
    face(edge[j], shoulder[i], shoulder[j]);
    face(shoulder[i], top, shoulder[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return g;
}

function pine(rng: Rng, snow: boolean) {
  const parts = [trunk(2.7, 0.3, '#5b3d26', rng)];
  const tiers = rng.int(4, 5);
  let y = 2, radius = 2.7, turn = rng.range(0, Math.PI * 2);
  const needles = snow ? '#23483e' : '#204b36', tips = snow ? '#50715c' : '#629054';
  const powder = new THREE.Color('#e7f0f2');
  for (let t = 0; t < tiers; t++) {
    const height = radius * 1.35;
    const whorl = pineWhorl(radius, height, y, turn, rng);
    const centre = new THREE.Vector3(0, y + height * 0.35, 0);
    const foliage = shadeFoliage(needles, tips, centre, radius, 0.045, rng);
    parts.push(painted(whorl, (p, n, out) => {
      foliage(p, n, out);
      if (snow && n.y > 0.22 && p.y > y + height * 0.14) {
        out.lerp(powder, 0.82 + 0.15 * n.y);
      }
      return out;
    }, true));
    y += height * 0.49;
    radius *= 0.74;
    turn += 2.4;
  }
  return build(parts);
}

function broadleaf(rng: Rng, size: number, clusters: number, leaf: [string, string], bark: string) {
  const h = 3.2 * size;
  const parts = [trunk(h, 0.42 * size, bark, rng)];
  const crown = new THREE.Vector3(0, h + 1.4 * size, 0);
  for (let b = 0; b < 2; b++) {
    const a = rng.range(0, Math.PI * 2);
    parts.push(branch(new THREE.Vector3(0, h * 0.7, 0),
      new THREE.Vector3(Math.cos(a) * 1.5 * size, h + 0.6 * size, Math.sin(a) * 1.5 * size), 0.2 * size, bark));
  }
  for (let c = 0; c < clusters; c++) {
    const a = (c / clusters) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const top = c === 0;
    const rr = (top ? 2.4 : rng.range(1.5, 2.0)) * size;
    const centre = top ? crown.clone().add(new THREE.Vector3(0, 0.9 * size, 0))
      : crown.clone().add(new THREE.Vector3(Math.cos(a) * 1.7 * size, rng.range(-0.6, 0.4) * size, Math.sin(a) * 1.7 * size));
    const g = new THREE.IcosahedronGeometry(rr, 0).scale(1, 0.82, 1).translate(centre.x, centre.y, centre.z);
    lumpy(g, rr * 0.22, c * 31 + 7, centre);
    parts.push(painted(g, shadeFoliage(leaf[0], leaf[1], crown, 3.6 * size, 0.07, rng)));
  }
  return build(parts);
}

function birch(rng: Rng) {
  const h = 4.8;
  const bark = new THREE.Color('#e8e4da'), mark = new THREE.Color('#3a3530');
  const stem = painted(new THREE.CylinderGeometry(0.15, 0.22, h, 6, 4, true).translate(0, h / 2, 0), (p, _n, out) => {
    const band = vnoise(p.y * 3.1, Math.atan2(p.z, p.x) * 1.5, 77);
    return out.copy(band > 0.68 ? mark : bark).multiplyScalar(0.8 + 0.25 * Math.min(1, p.y / h));
  });
  const parts = [stem];
  const crown = new THREE.Vector3(0, h - 0.4, 0);
  for (let c = 0; c < 5; c++) {
    const a = c * 1.9 + rng.range(-0.3, 0.3);
    const top = c === 0;
    const centre = crown.clone().add(top ? new THREE.Vector3(0, 1.3, 0)
      : new THREE.Vector3(Math.cos(a) * 0.75, rng.range(-1.4, 0.5), Math.sin(a) * 0.75));
    const g = new THREE.IcosahedronGeometry(top ? 1.2 : 0.95, 0).scale(1, 1.45, 1).translate(centre.x, centre.y, centre.z);
    lumpy(g, 0.2, c * 17 + 3, centre);
    parts.push(painted(g, shadeFoliage('#6f9a3a', '#b7d066', crown, 2.4, 0.07, rng)));
  }
  return build(parts);
}

function rock(rng: Rng) {
  const g = new THREE.IcosahedronGeometry(1.2, 1).scale(1.35, 0.72, 1.05);
  lumpy(g, 0.28, rng.int(1, 999));
  const stone = new THREE.Color('#86827b'), dark = new THREE.Color('#5f5b55'), moss = new THREE.Color('#5f7d3a');
  return build([painted(g, (p, n, out) => {
    out.copy(dark).lerp(stone, THREE.MathUtils.clamp(p.y / 0.9 + 0.5, 0, 1));
    if (n.y > 0.55) out.lerp(moss, THREE.MathUtils.smoothstep(n.y, 0.55, 0.9) * 0.7 * vnoise(p.x * 2, p.z * 2, 9));
    return out.multiplyScalar(1 + rng.range(-0.05, 0.05));
  })]);
}

function bush(rng: Rng) {
  const parts: THREE.BufferGeometry[] = [];
  const mid = new THREE.Vector3(0, 0.5, 0);
  for (let c = 0; c < 3; c++) {
    const a = c * 2.2;
    const centre = new THREE.Vector3(Math.cos(a) * 0.45, 0.45 + (c === 0 ? 0.25 : 0), Math.sin(a) * 0.45);
    const g = new THREE.IcosahedronGeometry(c === 0 ? 0.8 : 0.65, 0).scale(1.15, 0.85, 1.15).translate(centre.x, centre.y, centre.z);
    lumpy(g, 0.14, c * 11 + 2, centre);
    parts.push(painted(g, shadeFoliage('#335d2a', '#6c9a45', mid, 1.0, 0.08, rng)));
  }
  return build(parts);
}

export function treeGeometries() {
  const r = new Rng(7);
  return {
    pine: pine(r, false), pine2: pine(r, false),
    snowPine: pine(r, true), snowPine2: pine(r, true),
    oak: broadleaf(r, 1, 5, ['#2f6a2a', '#6aa043'], '#4f3522'), oak2: broadleaf(r, 0.95, 4, ['#356f2c', '#78aa4a'], '#4f3522'),
    bigOak: broadleaf(r, 1.45, 7, ['#285e27', '#5c9640'], '#45301f'),
    birch: birch(r),
    rock: rock(r), rock2: rock(r),
    bush: bush(r),
  };
}

type Kind = keyof ReturnType<typeof treeGeometries>;
type Base = 'pine' | 'snowPine' | 'oak' | 'bigOak' | 'birch' | 'rock' | 'bush';
const VARIANTS: Record<Base, Kind[]> = {
  pine: ['pine', 'pine2'], snowPine: ['snowPine', 'snowPine2'], oak: ['oak', 'oak2'], bigOak: ['bigOak'],
  birch: ['birch'], rock: ['rock', 'rock2'], bush: ['bush'],
};

// Larger chunks than the map's grid keep draw calls down now that some kinds come in two shapes.
const CHUNKS = 6;
const CHUNK = (WORLD_R * 2) / CHUNKS;

/** Scatters trees, rocks and bushes over the world, as instanced meshes in chunks so the camera can cull them. */
export function buildProps(geo: Geo): THREE.Group {
  const geoms = treeGeometries();
  const rng = new Rng(geo.seed * 17 + 3);
  const buckets = new Map<string, THREE.Matrix4[]>();
  const colors = new Map<string, THREE.Color[]>();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const put = (base: Base, x: number, z: number, scale: number, sink = 0.2) => {
    const options = VARIANTS[base];
    // Shape and tint come from the spot, not the placement sequence, so the forest stays where it was.
    const spot = hash2(Math.round(x * 8), Math.round(z * 8), 4242);
    const kind = options[Math.floor(spot * options.length)];
    const ci = Math.min(CHUNKS - 1, Math.max(0, Math.floor((x + WORLD_R) / CHUNK)));
    const cj = Math.min(CHUNKS - 1, Math.max(0, Math.floor((z + WORLD_R) / CHUNK)));
    const key = `${kind}:${ci}:${cj}`;
    let b = buckets.get(key);
    if (!b) { buckets.set(key, (b = [])); colors.set(key, []); }
    q.setFromAxisAngle(up, rng.range(0, Math.PI * 2));
    s.set(scale * rng.range(0.9, 1.1), scale * rng.range(0.85, 1.2), scale * rng.range(0.9, 1.1));
    p.set(x, geo.height(x, z) - sink, z);
    b.push(m.compose(p, q, s).clone());
    // a little hue and lightness drift per tree, so a forest isn't one colour
    const l = rng.range(0.86, 1.1), warm = (hash2(Math.round(x * 8), Math.round(z * 8), 4243) - 0.5) * 0.1;
    colors.get(key)!.push(new THREE.Color(l * (1 + warm), l, l * (1 - warm * 1.5)));
  };
  const clear = (x: number, z: number) => {
    for (const st of SITES) {
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < st.flat + (st.kind === 'town' ? 10 : 6)) return false;
    }
    return roadDist(x, z) > 7;
  };
  const step = 7.5;
  for (let x = -WORLD_R; x < WORLD_R; x += step) {
    for (let z = -WORLD_R; z < WORLD_R; z += step) {
      const px = x + rng.range(0, step), pz = z + rng.range(0, step);
      const r = Math.hypot(px, pz);
      if (r > WORLD_R + 20) continue;
      const h = geo.height(px, pz);
      if (h < 0.9) continue;
      const sector = sectorOf(px, pz);
      const home = r > FRONTIER_R + 20;
      const dens = fbm(px / 160, pz / 160, geo.seed + 300);
      const ridge = geo.ridge(px, pz);
      let p0 = 0;
      let kind: Base = 'oak';
      if (ridge > 0.3) {
        if (h > 85) continue;
        p0 = 0.18;
        kind = sector === 2 || h > 50 ? 'snowPine' : 'pine';
      } else if (!home) {
        p0 = dens > 0.58 ? 0.35 : 0.04;
        kind = rng.chance(0.5) ? 'oak' : rng.chance(0.5) ? 'pine' : 'birch';
      } else if (sector === 0) {
        p0 = dens > 0.6 ? 0.42 : dens > 0.5 ? 0.08 : 0.02;
        kind = rng.chance(0.55) ? 'oak' : 'birch';
      } else if (sector === 1) {
        p0 = dens > 0.45 ? 0.5 : 0.12;
        kind = rng.chance(0.18) ? 'bigOak' : rng.chance(0.7) ? 'oak' : 'pine';
      } else {
        p0 = dens > 0.5 ? 0.42 : 0.07;
        kind = h > 20 || rng.chance(0.5) ? 'snowPine' : 'pine';
      }
      if (rng.chance(p0) && clear(px, pz)) {
        put(kind, px, pz, rng.range(0.85, 1.35));
      } else if (rng.chance(home ? 0.05 : 0.04) && clear(px, pz)) {
        put(rng.chance(0.55) ? 'rock' : 'bush', px, pz, rng.range(0.6, 1.6), 0.3);
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'props';
  const trees = swayMaterial(2.5, 0.012), shrubs = swayMaterial(0.3, 0.05), stone = swayMaterial(0, 0);
  for (const [key, mats] of buckets) {
    const kind = key.split(':')[0] as Kind;
    const material = kind.startsWith('rock') ? stone : kind === 'bush' ? shrubs : trees;
    const mesh = new THREE.InstancedMesh(geoms[kind], material, mats.length);
    mesh.userData.kind = kind;
    const cols = colors.get(key)!;
    mats.forEach((mm, i) => {
      mesh.setMatrixAt(i, mm);
      mesh.setColorAt(i, cols[i]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = kind !== 'bush';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
