import * as THREE from 'three';
import { hash2 } from '../game/rng';
import { FIRE, REALM_LIGHT, flame, glowing, type Lit } from './nightLights';
import { wind } from './props';
import { box, lathe, pitched, rough, sweep, taper } from './shapes';
import { tint } from './surfaces';

/**
 * What stands in a town besides its houses: the heart of each square (a fountain in Caer Lumen, moot
 * stones in Tir Aenwy, a long fire in Skelvik), a well, the wares on the stalls, and the barrels,
 * woodpiles and racks people leave against their walls. Every piece is built about its own foot as a
 * `Kit`, then set down in the world, where its parts join the town's shared meshes.
 */

/** The town's surfaces a piece can be made of. Those in `TINTED` take each piece's own colour. */
export type Bin = 'masonry' | 'stone' | 'darkStone' | 'wood' | 'darkWood' | 'plank' | 'awning' | 'iron' | 'thatch' | 'roofsRed' | 'shingle';
const TINTED: ReadonlySet<Bin> = new Set(['plank', 'awning', 'roofsRed', 'shingle']);

/** Where set-down pieces go: the town's lists of shapes by surface, its lights, and its standing water. */
export interface Yard {
  bins: Record<Bin, THREE.BufferGeometry[]>;
  lit: Lit;
  water: THREE.BufferGeometry[];
}

type Spot<P> = P & { x: number; y: number; z: number };

export class Kit {
  solids: { bin: Bin; g: THREE.BufferGeometry }[] = [];
  glows: { g: THREE.BufferGeometry; lit: string; dim: string; bright: number }[] = [];
  waters: THREE.BufferGeometry[] = [];
  fires: { x: number; y: number; z: number; height: number; color: string }[] = [];
  halos: Lit['halos'] = [];
  pools: Lit['pools'] = [];
  sources: Lit['sources'] = [];

  /** A part, in one of the town's surfaces; `colour` is for the surfaces that take one. */
  add(bin: Bin, g: THREE.BufferGeometry, colour?: THREE.ColorRepresentation) {
    if (TINTED.has(bin)) tint(g, colour ?? '#ffffff');
    else if (colour !== undefined) throw new Error(`${bin} takes no colour of its own`);
    this.solids.push({ bin, g });
    return this;
  }

  /** A part that glows after dark in `lit`, and is `dim` by day. */
  glow(g: THREE.BufferGeometry, lit: string, dim: string, bright = 2.2) {
    this.glows.push({ g, lit, dim, bright });
    return this;
  }

  water(g: THREE.BufferGeometry) {
    this.waters.push(g);
    return this;
  }

  /** Set another kit down inside this one, turned about its foot. */
  put(k: Kit, x = 0, y = 0, z = 0, turn = 0) {
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const move = (g: THREE.BufferGeometry) => g.rotateY(turn).translate(x, y, z);
    const spot = <P>(p: Spot<P>): Spot<P> => ({ ...p, x: x + p.x * cs + p.z * sn, y: y + p.y, z: z - p.x * sn + p.z * cs });
    for (const s of k.solids) this.solids.push({ bin: s.bin, g: move(s.g) });
    for (const s of k.glows) this.glows.push({ ...s, g: move(s.g) });
    for (const g of k.waters) this.waters.push(move(g));
    this.fires.push(...k.fires.map(spot));
    this.halos.push(...k.halos.map(spot));
    this.pools.push(...k.pools.map(spot));
    this.sources.push(...k.sources.map(spot));
    return this;
  }

  /** Stand the kit in the world: `turn` is the bearing its own +x takes, as a house's `rot` is. */
  setDown(yard: Yard, x: number, y: number, z: number, turn = 0) {
    const placed = new Kit().put(this, x, y, z, -turn);
    for (const s of placed.solids) yard.bins[s.bin].push(s.g);
    for (const s of placed.glows) yard.lit.glow.push(glowing(s.g, s.lit, s.dim, s.bright));
    for (const f of placed.fires) yard.lit.glow.push(...flame(f.x, f.y, f.z, f.height, f.color));
    yard.lit.halos.push(...placed.halos);
    yard.lit.pools.push(...placed.pools);
    yard.lit.sources.push(...placed.sources);
    for (const g of placed.waters) yard.water.push(pooled(g));
  }

  get triangles() {
    const count = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
    return [...this.solids.map((s) => s.g), ...this.glows.map((s) => s.g), ...this.waters].reduce((n, g) => n + count(g), 0);
  }
}

/** Water in its place: every corner is told where the middle of its pool is, for the rings to spread from. */
function pooled(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute('uv');
  n.computeBoundingBox();
  const c = n.boundingBox!.getCenter(new THREE.Vector3());
  const centre = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < centre.length; i += 3) c.toArray(centre, i);
  n.setAttribute('centre', new THREE.BufferAttribute(centre, 3));
  return n;
}

/**
 * Water in a basin and falling from a spout. Lying flat it carries rings spreading from the middle
 * and a little chop; falling, it is white and streaked, and slides.
 */
export function basinWaterMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: '#4f8f9c', transparent: true, opacity: 0.88 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = wind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 centre; varying vec3 vAt; varying vec3 vCentre; varying float vFlat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt = (modelMatrix * vec4(transformed, 1.0)).xyz; vCentre = centre; vFlat = step(0.9, normal.y);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; varying vec3 vAt; varying vec3 vCentre; varying float vFlat;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vFlat > 0.5) {
          float d = length(vAt.xz - vCentre.xz);
          float rings = 0.5 + 0.5 * sin(d * 10.0 - uTime * 3.0);
          float chop = sin(vAt.x * 7.0 + uTime * 1.7) * sin(vAt.z * 6.3 - uTime * 1.3);
          diffuseColor.rgb *= 0.82 + 0.3 * rings * rings * exp(-d * 0.45) + 0.1 * chop;
          diffuseColor.rgb += vec3(0.55, 0.7, 0.75) * pow(rings, 8.0) * 0.3 * exp(-d * 0.5);
        } else {
          float streak = 0.5 + 0.5 * sin(vAt.y * 13.0 + uTime * 9.0 + vAt.x * 5.0 + vAt.z * 3.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.94, 1.0), 0.5 + 0.4 * streak);
          diffuseColor.a = 0.5 + 0.35 * streak;
        }`);
  };
  m.customProgramCacheKey = () => 'basin-water';
  return m;
}

const pick = <V>(list: readonly V[], seed: number, salt: number) => list[Math.floor(hash2(seed, salt, 911) * list.length) % list.length];
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b);

/** Shades a plank surface is multiplied by: barrel staves, and pale sawn deal for crates and carts. */
const STAVES = [rgb(1, 1, 1), rgb(0.9, 0.86, 0.8), rgb(1.12, 1.04, 0.92), rgb(0.8, 0.76, 0.72)];
const DEAL = [rgb(1.45, 1.38, 1.22), rgb(1.3, 1.22, 1.05), rgb(1.55, 1.5, 1.36)];
const SACKING = ['#b08d55', '#a07f4a', '#c09a60'];
const DYES = ['#7a2e2e', '#2f4f7a', '#c9a544', '#3f6b4a', '#e4dccb', '#5a3d6b', '#b5633a'];
const GLAZES = ['#a5613a', '#8a4f30', '#6f7f86', '#c9b28a', '#7d6a4a'];
const ROPE = '#b08d55';

/** A barrel standing on its end. */
export function barrel(seed: number): Kit {
  const k = new Kit(), s = 0.9 + 0.25 * hash2(seed, 1, 912);
  k.add('plank', lathe([[0.27, 0], [0.34, 0.22], [0.36, 0.48], [0.34, 0.74], [0.27, 0.96], [0.235, 0.96], [0.235, 0.9], [0, 0.9]], 10).scale(s, s, s), pick(STAVES, seed, 2));
  for (const y of [0.2, 0.76]) k.add('iron', new THREE.CylinderGeometry(0.348, 0.348, 0.05, 10, 1, true).translate(0, y, 0).scale(s, s, s));
  return k;
}

/** A nailed crate; `size` is its width. Returns how high it stands, for stacking. */
export function crate(seed: number, size = 0.7 + 0.25 * hash2(seed, 1, 913)): Kit & { top: number } {
  const k = new Kit() as Kit & { top: number }, w = size, h = size * (0.7 + 0.25 * hash2(seed, 2, 913));
  k.add('plank', box(w, h, w, 0, h / 2, 0), pick(DEAL, seed, 3));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) k.add('wood', box(0.07, h + 0.02, 0.07, sx * w / 2, h / 2, sz * w / 2));
    k.add('wood', box(w + 0.04, 0.07, 0.05, 0, h - 0.035, sx * w / 2));
    k.add('wood', box(0.05, 0.07, w + 0.04, sx * w / 2, h - 0.035, 0));
  }
  k.top = h;
  return k;
}

/** A full sack, tied at the neck. */
export function sack(seed: number): Kit {
  const k = new Kit(), colour = pick(SACKING, seed, 1);
  k.add('awning', new THREE.IcosahedronGeometry(0.34, 2).scale(1, 0.74, 0.8).translate(0, 0.24, 0), colour);
  k.add('awning', new THREE.ConeGeometry(0.1, 0.16, 5).rotateZ(-0.5).translate(0.1, 0.52, 0), colour);
  return k;
}

/** Split logs stacked between two stakes, their pale ends outward. Its back is at z = 0. */
export function woodpile(seed: number): Kit {
  const k = new Kit(), bark = new THREE.Color('#5d4630'), heart = new THREE.Color('#c9a878');
  const rows = 3 + Math.floor(hash2(seed, 1, 914) * 2);
  for (let r = 0; r < rows; r++) for (let i = 0; i < rows + 2 - r; i++) {
    const rad = 0.115 + 0.035 * hash2(seed * 31 + r, i, 915);
    const g = new THREE.CylinderGeometry(rad, rad, 0.8 + 0.1 * hash2(seed * 31 + r, i, 916), 6).rotateX(Math.PI / 2).toNonIndexed();
    tint(g, bark);
    // the sawn ends show the heartwood
    const n = g.attributes.normal, c = g.attributes.color;
    for (let v = 0; v < n.count; v++) if (Math.abs(n.getZ(v)) > 0.9) c.setXYZ(v, heart.r, heart.g, heart.b);
    g.translate((i - (rows + 1 - r) / 2) * 0.27, 0.13 + r * 0.235, 0.45);
    k.solids.push({ bin: 'awning', g });
  }
  const half = (rows + 2) * 0.135 + 0.06;
  for (const s of [-1, 1]) k.add('wood', box(0.07, rows * 0.25 + 0.25, 0.07, s * half, (rows * 0.25 + 0.25) / 2, 0.45));
  return k;
}

/** A plank bench. Its back is at z = 0. */
export function bench(): Kit {
  const k = new Kit();
  k.add('wood', box(1.5, 0.07, 0.36, 0, 0.46, 0.24));
  for (const s of [-1, 1]) k.add('wood', box(0.08, 0.43, 0.32, s * 0.6, 0.215, 0.24));
  return k;
}

/** A two-wheeled handcart at rest on its prop, loaded with sacks. Its shafts point along +x. */
export function handcart(seed: number): Kit {
  const k = new Kit(), deal = pick(DEAL, seed, 1);
  k.add('plank', box(1.7, 0.08, 0.95, 0, 0.62, 0), deal);
  for (const s of [-1, 1]) k.add('plank', box(1.7, 0.3, 0.05, 0, 0.8, s * 0.475), deal);
  k.add('plank', box(0.05, 0.3, 0.95, -0.85, 0.8, 0), deal);
  for (const s of [-1, 1]) {
    k.add('darkWood', new THREE.CylinderGeometry(0.45, 0.45, 0.07, 12).rotateX(Math.PI / 2).translate(-0.1, 0.45, s * 0.57));
    k.add('iron', new THREE.CylinderGeometry(0.465, 0.465, 0.085, 12, 1, true).rotateX(Math.PI / 2).translate(-0.1, 0.45, s * 0.57));
    k.add('wood', new THREE.CylinderGeometry(0.09, 0.09, 0.16, 6).rotateX(Math.PI / 2).translate(-0.1, 0.45, s * 0.6));
    k.add('wood', box(1.2, 0.06, 0.06, 1.4, 0.6, s * 0.4));
    k.add('wood', box(0.06, 0.6, 0.06, 0.8, 0.3, s * 0.4));
  }
  k.add('darkWood', new THREE.CylinderGeometry(0.05, 0.05, 1.2, 5).rotateX(Math.PI / 2).translate(-0.1, 0.45, 0));
  k.put(sack(seed + 1), -0.4, 0.66, 0.1, 0.4).put(sack(seed + 2), 0.3, 0.66, -0.1, 2.1);
  return k;
}

/** A haycock: the summer's hay heaped round a pole. */
export function haycock(seed: number): Kit {
  const k = new Kit(), s = 0.85 + 0.3 * hash2(seed, 1, 917);
  k.add('thatch', rough(lathe([[1.05, 0], [1.12, 0.35], [0.97, 0.85], [0.62, 1.3], [0.22, 1.56], [0, 1.62]], 9), 0.05, seed).scale(s, s, s));
  k.add('wood', new THREE.CylinderGeometry(0.035, 0.045, 0.6, 4).translate(0, 1.75 * s, 0));
  return k;
}

/**
 * A drying rack: two trestles and three rails, hung with split fish in Skelvik and bundles of herbs
 * in Tir Aenwy. It runs along x.
 */
export function dryingRack(seed: number, hung: 'fish' | 'herbs'): Kit {
  const k = new Kit(), v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const x of [-1.2, 1.2]) for (const s of [-1, 1]) k.add('darkWood', sweep([v(x, 0, s * 0.45), v(x, 1.95, -s * 0.03)], 0.045, 5));
  const rails: [number, number, number][] = [[1.86, 0, 2.7], [1.25, 0.16, 2.5], [1.25, -0.16, 2.5]];
  const colours = hung === 'fish' ? ['#b7b2a6', '#c9987e', '#9a968c', '#c4a48c'] : ['#6f8a48', '#8a8f52', '#7a6a8a', '#9aa35e'];
  rails.forEach(([y, z, len], r) => {
    k.add('wood', new THREE.CylinderGeometry(0.035, 0.035, len, 5).rotateZ(Math.PI / 2).translate(0, y, z));
    const n = r === 0 ? 8 : 6;
    for (let i = 0; i < n; i++) {
      if (hash2(seed * 7 + r, i, 918) < 0.18) continue;
      const x = (i - (n - 1) / 2) * (2.1 / n) + (hash2(seed * 7 + r, i, 919) - 0.5) * 0.08;
      const drop = hung === 'fish' ? 0.24 : 0.2;
      const g = hung === 'fish'
        ? new THREE.OctahedronGeometry(1).scale(0.035, 0.2 + 0.05 * hash2(seed + r, i, 920), 0.085)
        : new THREE.ConeGeometry(0.08, 0.34, 5).rotateX(Math.PI);
      k.add('awning', g.translate(x, y - drop, z), pick(colours, seed * 13 + r, i));
    }
  });
  return k;
}

/** A woven basket, heaped with whatever `colours` it holds. */
export function basket(seed: number, colours: readonly string[] = ['#a83a32', '#8a9a3a', '#b5633a']): Kit {
  const k = new Kit(), s = 0.85 + 0.35 * hash2(seed, 1, 921);
  k.add('thatch', lathe([[0.2, 0], [0.33, 0.28], [0.31, 0.4], [0.26, 0.4], [0.26, 0.33], [0, 0.33]], 8).scale(s, s, s));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + seed, r = i < 5 ? 0.14 : 0;
    k.add('awning', new THREE.IcosahedronGeometry(0.075, 0).translate(Math.cos(a) * r * s, (0.37 + (i < 5 ? 0 : 0.07)) * s, Math.sin(a) * r * s), pick(colours, seed, i));
  }
  return k;
}

/** What gathers at the end of a stall or by a door: one of a few heaps of barrels, crates and sacks. */
export function stores(seed: number): Kit {
  const k = new Kit(), kind = Math.floor(hash2(seed, 1, 922) * 4);
  if (kind === 0) {
    k.put(barrel(seed), -0.42, 0, 0.1).put(barrel(seed + 1), 0.4, 0, 0).put(sack(seed + 2), 0, 0, 0.62, 0.7);
  } else if (kind === 1) {
    const under = crate(seed, 0.9);
    k.put(under, 0, 0, 0, 0.15).put(crate(seed + 1, 0.55), 0.05, under.top, 0, 0.6).put(sack(seed + 2), 0.75, 0, 0.2, 1.2).put(sack(seed + 3), 0.6, 0, -0.4, 2.6);
  } else if (kind === 2) {
    k.put(sack(seed), -0.35, 0, 0).put(sack(seed + 1), 0.35, 0, 0.1, 1.9).put(sack(seed + 2), 0, 0.36, 0.05, 0.9).put(barrel(seed + 3), 0.95, 0, -0.1);
  } else {
    k.put(crate(seed, 0.75), -0.45, 0, 0, -0.1).put(barrel(seed + 1), 0.45, 0, 0.05).put(basket(seed + 2), 0.1, 0, 0.75);
  }
  return k;
}

/**
 * What a stall sells, laid out on its table (3 m along x, 1.2 m deep, its top 1 m up): bread and
 * garden stuff, bolts of dyed cloth, or the potter's jugs and bowls.
 */
export function wares(kind: number, seed: number): Kit {
  const k = new Kit(), top = 1.0;
  if (kind % 3 === 0) {
    const heaps: [number, number, readonly string[], number, number][] = [
      [-0.95, 0.11, ['#c08f52', '#b07c40', '#cda066'], 1.5, 0.7],
      [0, 0.07, ['#a83a32', '#b84a36', '#8a9a3a'], 1, 1],
      [0.95, 0.1, ['#7c9a4a', '#93a85a', '#6a8a42'], 1, 0.85],
    ];
    heaps.forEach(([x, r, colours, long, flat], t) => {
      k.add('thatch', lathe([[0.36, 0], [0.43, 0.09], [0.39, 0.09], [0.34, 0.035], [0, 0.035]], 8).translate(x, top, 0));
      const n = r < 0.09 ? 9 : 6;
      for (let i = 0; i < n; i++) {
        const ring = i < n - 2, a = i * (Math.PI * 2 / (n - 2)) + t + seed, d = ring ? 0.21 : 0.07 * (i === n - 1 ? 1 : -1);
        const g = new THREE.IcosahedronGeometry(r, 0).scale(long, flat, 1).rotateY(a);
        k.add('awning', g.translate(x + (ring ? Math.cos(a) * d : d), top + 0.04 + r * flat + (ring ? 0 : r * flat * 1.2), ring ? Math.sin(a) * d : 0), pick(colours, seed + t, i));
      }
    });
  } else if (kind % 3 === 1) {
    // bolts in a heap, a pile of folded lengths, and one length shaken out over the front
    const bolt = (x: number, y: number, i: number) => k.add('awning',
      new THREE.CylinderGeometry(0.1, 0.1, 1.0 - 0.1 * hash2(seed, i, 923), 8).rotateX(Math.PI / 2).translate(x, top + y, (hash2(seed, i, 924) - 0.5) * 0.12), pick(DYES, seed, i));
    for (let i = 0; i < 3; i++) bolt(-1.15 + i * 0.22, 0.1, i);
    for (let i = 0; i < 2; i++) bolt(-1.04 + i * 0.22, 0.28, 3 + i);
    for (let i = 0; i < 5; i++) k.add('awning', box(0.55, 0.055, 0.42, 0.1, top + 0.03 + i * 0.055, 0.1).rotateY((hash2(seed, i, 925) - 0.5) * 0.2), pick(DYES, seed + 5, i));
    k.add('awning', box(0.62, 0.02, 0.72, 1.0, top + 0.012, 0.27), pick(DYES, seed, 9));
    k.add('awning', box(0.62, 0.5, 0.02, 1.0, top - 0.235, 0.635), pick(DYES, seed, 9));
  } else {
    const jug = [[0.1, 0], [0.17, 0.12], [0.18, 0.26], [0.1, 0.38], [0.085, 0.46], [0.11, 0.5], [0.085, 0.5], [0.07, 0.44], [0, 0.44]];
    const bowl = [[0.08, 0], [0.2, 0.1], [0.18, 0.1], [0.07, 0.035], [0, 0.035]];
    const spots: [number, number, boolean, number][] = [
      [-1.15, -0.25, true, 1.1], [-0.75, 0.2, true, 0.8], [-0.35, -0.3, true, 1.25], [0.05, 0.25, false, 1], [0.35, -0.2, false, 1.3],
      [0.72, 0.28, true, 0.9], [1.1, -0.18, true, 1.05], [-1.1, 0.3, false, 0.9], [0.9, -0.38, false, 0.8], [-0.2, 0.4, false, 0.75],
    ];
    spots.forEach(([x, z, tall, s], i) => k.add('awning', lathe(tall ? jug : bowl, 8).scale(s, s, s).translate(x, top, z), pick(GLAZES, seed, i)));
  }
  return k;
}

/** Canopy cloth by realm: the dyed stripe and the plain one. */
const STRIPES = [['#a8463a', '#ecd9a8'], ['#4f7a4a', '#ecdcae'], ['#5f7388', '#e0d2b0']];

/**
 * A market stall: a trestle table skirted with cloth, under a striped canopy that slopes back from
 * a valance at the front, a lantern hung at one corner, and its wares laid out. Its front is +z.
 */
export function stall(realm: number, i: number): Kit {
  const k = new Kit(), seed = realm * 3 + i, light = REALM_LIGHT[realm];
  const stripes = i % 2 ? STRIPES[realm] : [STRIPES[realm][1], STRIPES[realm][0]];
  k.add('plank', box(3.0, 0.08, 1.2, 0, 0.955, 0), pick(DEAL, seed, 1));
  for (const sx of [-1.3, 1.3]) for (const sz of [-0.5, 0.5]) k.add('wood', box(0.1, 0.92, 0.1, sx, 0.46, sz));
  k.add('wood', box(2.7, 0.08, 0.06, 0, 0.35, -0.5));
  k.add('awning', box(3.0, 0.6, 0.025, 0, 0.62, 0.61), stripes[1]);
  for (const sx of [-1.6, 1.6]) {
    k.add('wood', box(0.1, 2.75, 0.1, sx, 1.375, 0.85)).add('wood', box(0.1, 2.25, 0.1, sx, 1.125, -0.85));
    k.add('wood', new THREE.BoxGeometry(0.07, 0.07, 1.78).rotateX(-Math.atan2(0.5, 1.7)).translate(sx, 2.46, 0));
  }
  k.add('wood', box(3.3, 0.07, 0.07, 0, 2.71, 0.85)).add('wood', box(3.3, 0.07, 0.07, 0, 2.21, -0.85));
  // the canopy, in seven widths of cloth, high at the front
  const slope = Math.atan2(0.5, 1.7);
  for (let c = 0; c < 7; c++) {
    const x = (c - 3) * 0.5, colour = stripes[c % 2];
    k.add('awning', new THREE.BoxGeometry(0.5, 0.04, 2.3).rotateX(-slope).translate(x, 2.52, 0), colour);
    k.add('awning', box(0.5, 0.24, 0.03, x, 2.72, 1.11), colour);
  }
  k.add('iron', box(0.03, 0.2, 0.03, 1.3, 2.58, 0.98));
  k.add('iron', new THREE.ConeGeometry(0.17, 0.12, 4).rotateY(Math.PI / 4).translate(1.3, 2.46, 0.98));
  k.glow(box(0.2, 0.26, 0.2, 1.3, 2.27, 0.98), light, '#b9b29a');
  k.halos.push({ x: 1.3, y: 2.27, z: 0.98, color: light, size: 2.2 });
  k.pools.push({ x: 1.3, y: 0, z: 0.98, color: light, radius: 5.5 });
  k.sources.push({ x: 1.3, y: 2.25, z: 0.98, color: light, power: 9 });
  k.put(wares(i + realm, seed));
  // its stores, heaped at one end
  k.put(stores(seed), (i % 2 ? -1 : 1) * 2.45, 0, -0.2, hash2(seed, 1, 931) - 0.5);
  return k;
}

/** A town well in the fashion of its realm: a stone ring, a windlass between two posts, and a cover over it. */
export function well(realm: number): Kit {
  const k = new Kit();
  k.add(realm === 2 ? 'darkStone' : 'stone', rough(lathe([[1.02, 0], [1.02, 0.7], [1.08, 0.75], [1.08, 0.88], [0.72, 0.88], [0.72, 0.3], [0, 0.3]], 10), 0.025, 40 + realm));
  k.water(lathe([[0.72, 0.42], [0, 0.42]], 10));
  for (const s of [-1, 1]) k.add('darkWood', box(0.15, 2.45, 0.15, s * 1.17, 1.225, 0));
  k.add('wood', new THREE.CylinderGeometry(0.08, 0.08, 2.34, 6).rotateZ(Math.PI / 2).translate(0, 1.7, 0));
  k.add('awning', new THREE.CylinderGeometry(0.105, 0.105, 0.34, 6).rotateZ(Math.PI / 2).translate(0.1, 1.7, 0), ROPE);
  k.add('iron', box(0.04, 0.32, 0.04, 1.3, 1.56, 0)).add('iron', box(0.16, 0.04, 0.04, 1.36, 1.42, 0));
  // the rope down to a bucket stood on the rim
  k.add('awning', sweep([new THREE.Vector3(0.1, 1.62, 0.06), new THREE.Vector3(0.14, 1.3, 0.5), new THREE.Vector3(0.2, 1.18, 0.86)], 0.018, 4), ROPE);
  k.add('plank', lathe([[0.13, 0], [0.17, 0.28], [0.15, 0.28], [0.12, 0.04], [0, 0.04]], 8).translate(0.2, 0.88, 0.9), STAVES[1]);
  k.add('iron', new THREE.CylinderGeometry(0.172, 0.162, 0.035, 8, 1, true).translate(0.2, 1.08, 0.9));
  // the cover: ridge from post to post
  k.add('wood', box(2.5, 0.12, 0.12, 0, 2.42, 0));
  if (realm === 1) {
    k.add('thatch', rough(new THREE.ConeGeometry(1.6, 1.15, 9), 0.04, 44).translate(0, 3.0, 0));
    k.add('wood', new THREE.CylinderGeometry(0.05, 0.05, 0.3, 4).translate(0, 3.65, 0));
  } else {
    const roof = pitched(realm === 0 ? 2.0 : 1.9, 2.9, realm === 0 ? 0.75 : 1.05, 0.12).rotateY(Math.PI / 2);
    k.add(realm === 0 ? 'roofsRed' : 'shingle', roof.translate(0, 2.42, 0));
    for (const s of [-1, 1]) k.add('wood', box(0.1, 0.1, realm === 0 ? 1.9 : 1.8, s * 1.17, 2.44, 0));
  }
  return k;
}

/**
 * Caer Lumen's fountain: an eight-sided basin on a kerb, a column carrying an upper bowl that spills
 * into it from four lips, and over all a gilded lamp, the light the town is named for.
 */
export function fountain(): Kit {
  const k = new Kit(), light = REALM_LIGHT[0];
  k.add('darkStone', lathe([[3.45, 0], [3.45, 0.14], [2.8, 0.14]], 8));
  k.add('stone', lathe([[2.82, 0.14], [2.86, 0.24], [2.7, 0.3], [2.7, 0.72], [2.86, 0.8], [2.86, 0.92], [2.5, 0.92], [2.46, 0.4], [0, 0.4]], 8));
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    k.add('darkStone', box(0.34, 0.86, 0.34).rotateY(a).translate(Math.sin(a) * 2.78, 0.57, Math.cos(a) * 2.78));
    k.add('stone', box(0.42, 0.08, 0.42).rotateY(a).translate(Math.sin(a) * 2.78, 1.04, Math.cos(a) * 2.78));
  }
  k.water(lathe([[2.5, 0.8], [0, 0.8]], 8));
  k.add('stone', lathe([[0.85, 0.4], [0.85, 0.98], [0.68, 1.06], [0.44, 1.16], [0.36, 2.0], [0.52, 2.1], [0.6, 2.2], [1.28, 2.52], [1.34, 2.66], [1.22, 2.66], [1.12, 2.46], [0.4, 2.36],
    [0.3, 2.4], [0.24, 3.05], [0.38, 3.14], [0.38, 3.22], [0.14, 3.3], [0, 3.3]], 8));
  k.water(lathe([[1.19, 2.6], [0.2, 2.6]], 8));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a);
    k.add('stone', box(0.22, 0.08, 0.3).rotateY(a).translate(sn * 1.4, 2.6, cs * 1.4));
    // the fall: out over the lip and down in an arc
    const path: THREE.Vector3[] = [], radii: number[] = [];
    for (let s = 0; s <= 6; s++) {
      const t = s / 6, r = 1.38 + 0.6 * t;
      path.push(new THREE.Vector3(sn * r, 2.66 - 1.86 * t * t, cs * r));
      radii.push(0.035 + 0.03 * t);
    }
    k.water(sweep(path, radii, 5));
  }
  k.glow(new THREE.OctahedronGeometry(0.2).scale(1, 1.7, 1).translate(0, 3.64, 0), light, '#d2a63c', 1.7);
  k.halos.push({ x: 0, y: 3.64, z: 0, color: light, size: 3.2 });
  k.pools.push({ x: 0, y: 0, z: 0, color: light, radius: 8 });
  k.sources.push({ x: 0, y: 4.0, z: 0, color: light, power: 16 });
  return k;
}

/** One arm of a carved spiral, wound out from `(cx, cy)` on the plane z = `z`. */
function spiral(cx: number, cy: number, z: number, start: number, turns: number, grow: number, thick: number) {
  const path: THREE.Vector3[] = [], steps = Math.ceil(turns * 12);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * turns * Math.PI * 2, r = 0.015 + grow * a;
    path.push(new THREE.Vector3(cx + Math.cos(start + a) * r, cy + Math.sin(start + a) * r, z));
  }
  return sweep(path, thick, 4);
}

/** A standing stone `h` high: a slab drawn in toward its top and knocked about. */
function standingStone(w: number, h: number, d: number, seed: number, knock = Math.min(0.08, w * 0.07)) {
  const g = new THREE.BoxGeometry(w, h, d, 2, Math.max(3, Math.round(h * 1.4)), 2).translate(0, h / 2, 0);
  return rough(taper(g, h, 0.4, 1.6), knock, seed);
}

/** Lay carving, drawn on the plane z = 0, onto the +z face of a standing stone `h` high and `d` thick. */
function carved<G extends THREE.BufferGeometry>(g: G, h: number, d: number): G {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + (d / 2) * (1 - 0.4 * Math.pow(Math.max(0, Math.min(1, p.getY(i) / h)), 1.6)) + 0.012);
  return g;
}

/**
 * Tir Aenwy's moot stones: a tall stone carved with a triple spiral that glows faintly after dark,
 * a ring of lesser stones round it capped with moss, and a spring rising at its foot. Faces +x.
 */
export function mootStones(): Kit {
  const k = new Kit(), on = new Kit(), light = REALM_LIGHT[1];
  // the stones stand on a round of turf, kept green in the middle of the paving
  k.add('awning', lathe([[3.7, 0], [3.55, 0.14], [2.4, 0.26], [0, 0.3]], 16), '#587a3c');
  on.add('stone', standingStone(1.3, 4.7, 0.78, 51, 0.03).rotateY(Math.PI / 2));
  // the carving, on both broad faces: three spirals wound from one middle, and a ring below
  for (const side of [-1, 1]) {
    const carve = new Kit();
    for (let i = 0; i < 3; i++) {
      const a = Math.PI / 2 + i * Math.PI * 2 / 3;
      carve.glow(carved(spiral(Math.cos(a) * 0.2, 2.95 + Math.sin(a) * 0.2, 0, a + Math.PI, 1.6, 0.0165, 0.026), 4.7, 0.78), light, '#a9b394', 1.5);
    }
    carve.glow(carved(new THREE.TorusGeometry(0.2, 0.024, 4, 14).translate(0, 1.85, 0), 4.7, 0.78), light, '#a9b394', 1.5);
    carve.glow(carved(new THREE.TorusGeometry(0.09, 0.022, 4, 10).translate(0, 1.85, 0), 4.7, 0.78), light, '#a9b394', 1.5);
    on.put(carve, 0, 0, 0, side * Math.PI / 2);
    on.halos.push({ x: side * 0.6, y: 2.9, z: 0, color: light, size: 2.6 });
  }
  on.pools.push({ x: 0, y: 0, z: 0, color: light, radius: 7 });
  on.sources.push({ x: 1.2, y: 2.6, z: 0, color: light, power: 11 });
  for (let i = 0; i < 7; i++) {
    const a = (i + 0.5) * Math.PI * 2 / 7, h = 1.4 + 1.1 * hash2(i, 1, 926), w = 0.75 + 0.35 * hash2(i, 2, 926);
    const ring = new Kit().add(i % 2 ? 'darkStone' : 'stone', standingStone(w, h, 0.5 + 0.2 * hash2(i, 3, 926), 60 + i).rotateZ((hash2(i, 4, 926) - 0.5) * 0.18));
    if (hash2(i, 5, 926) < 0.6) ring.add('awning', rough(new THREE.IcosahedronGeometry(0.3, 1).scale(w * 0.9, 0.3, 0.7), 0.03, 70 + i).translate(0, h - 0.04, 0), '#5c7838');
    on.put(ring, Math.cos(a) * 3.0, -0.08, Math.sin(a) * 3.0, -a + Math.PI / 2 + (hash2(i, 6, 926) - 0.5) * 0.5);
  }
  // the spring: a lip of rough stones round still water
  on.add('darkStone', rough(lathe([[0.98, 0], [0.92, 0.2], [0.7, 0.2], [0.66, 0.06], [0, 0.06]], 9), 0.05, 81).translate(1.6, -0.04, 0));
  on.water(lathe([[0.7, 0.11], [0, 0.11]], 9).translate(1.6, 0, 0));
  return k.put(on, 0, 0.24, 0);
}

/**
 * Skelvik's long fire: a hearth ringed with stones where a fire burns after dark, a rune stone
 * painted red behind it, a carved prow post on either hand, and split logs to sit on. Faces +x.
 */
export function fireRing(): Kit {
  const k = new Kit(), v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (let i = 0; i < 11; i++) {
    const a = i * Math.PI * 2 / 11;
    k.add('darkStone', rough(box(0.66, 0.44, 0.5, 0, 0.2, 0), 0.08, 90 + i).rotateY(-a + Math.PI / 2 + (hash2(i, 1, 927) - 0.5) * 0.4).translate(Math.cos(a) * 1.72, 0, Math.sin(a) * 1.72));
  }
  k.add('iron', new THREE.CylinderGeometry(1.52, 1.52, 0.08, 11).translate(0, 0.04, 0));
  k.glow(new THREE.CylinderGeometry(1.1, 1.1, 0.06, 9).translate(0, 0.11, 0), '#ff5a1c', '#2b2623', 1.6);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + 0.3;
    k.add('darkWood', sweep([v(Math.cos(a) * 1.15, 0.1, Math.sin(a) * 1.15), v(Math.cos(a) * 0.1, 1.5, Math.sin(a) * 0.1)], [0.115, 0.085], 6));
  }
  k.fires.push({ x: 0, y: 0.2, z: 0, height: 2.7, color: FIRE });
  for (let i = 0; i < 3; i++) k.fires.push({ x: Math.cos(i * 2.1 + 0.5) * 0.55, y: 0.15, z: Math.sin(i * 2.1 + 0.5) * 0.55, height: 1.45, color: FIRE });
  k.halos.push({ x: 0, y: 1.6, z: 0, color: FIRE, size: 8.5 });
  k.pools.push({ x: 0, y: 0, z: 0, color: FIRE, radius: 14 });
  k.sources.push({ x: 0, y: 2.1, z: 0, color: FIRE, power: 42 });

  // the rune stone, its broad face to the fire
  const stone = new Kit().add('stone', standingStone(1.35, 3.8, 0.5, 97, 0.03));
  const red = '#8e2c22';
  const border: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28, a = t * Math.PI * 2;
    // a rounded frame that narrows as the stone does
    const squared = (c: number) => Math.sign(c) * Math.pow(Math.abs(c), 0.65);
    const y = 1.85 + squared(Math.sin(a)) * 1.45, width = 0.675 * (1 - 0.4 * Math.pow(y / 3.8, 1.6)) - 0.1;
    border.push(v(squared(Math.cos(a)) * width, y, 0));
  }
  stone.add('awning', carved(sweep(border, 0.028, 4), 3.8, 0.5), red);
  for (let r = 0; r < 6; r++) {
    const y = 2.95 - r * 0.42;
    stone.add('awning', carved(box(0.035, 0.3, 0.04, 0, y, 0), 3.8, 0.5), red);
    const twigs = 1 + Math.floor(hash2(r, 1, 928) * 2);
    for (let t = 0; t < twigs; t++) {
      const side = hash2(r, 2 + t, 928) < 0.5 ? -1 : 1, up = hash2(r, 5 + t, 928) < 0.5 ? -1 : 1;
      stone.add('awning', carved(box(0.035, 0.17, 0.04).rotateZ(side * up * 0.8).translate(side * 0.06, y + (t ? -0.07 : 0.07) * up, 0), 3.8, 0.5), red);
    }
  }
  k.put(stone, -2.8, 0, 0, Math.PI / 2);

  // prow posts: a neck rising and curling over toward the fire, a long head, an ear
  for (const s of [-1, 1]) {
    const post = new Kit();
    post.add('darkWood', sweep([v(0, 0, 0), v(0, 1.2, 0), v(0.04, 2.2, 0), v(0.28, 2.9, 0), v(0.66, 3.22, 0), v(0.98, 3.14, 0)], [0.2, 0.18, 0.16, 0.14, 0.12, 0.11], 6));
    post.add('darkWood', new THREE.OctahedronGeometry(1).scale(0.34, 0.13, 0.12).rotateZ(-0.25).translate(1.22, 3.06, 0));
    post.add('darkWood', new THREE.ConeGeometry(0.045, 0.3, 4).rotateZ(0.9).translate(0.86, 3.36, 0));
    for (const y of [0.45, 0.6, 1.5]) post.add('iron', new THREE.CylinderGeometry(0.205, 0.205, 0.05, 6, 1, true).translate(0, y, 0));
    k.put(post, -2.2, 0, s * 2.6, s * 0.75);
  }
  // seats: logs split along their length, on stub feet
  for (const a of [0, 1.2, -1.2]) {
    const seat = new Kit();
    seat.add('wood', new THREE.CylinderGeometry(0.27, 0.27, 2.0, 7).rotateX(Math.PI / 2).scale(1, 0.72, 1).translate(0, 0.3, 0));
    for (const z of [-0.65, 0.65]) seat.add('darkWood', box(0.36, 0.2, 0.2, 0, 0.1, z));
    k.put(seat, Math.cos(a) * 2.95, 0, Math.sin(a) * 2.95, -a);
  }
  return k;
}

/** The heart of a realm's town square. Everything stands within `TOWN_HEART_R` of the middle. */
export const centrepiece = (realm: number) => (realm === 0 ? fountain() : realm === 1 ? mootStones() : fireRing());

interface House { x: number; z: number; w: number; d: number; rot: number; realm: number }

/**
 * What a household leaves outside: Valmorans a woodpile, barrels or a bench against the wall and a
 * haycock or handcart beside the house; the Eldwyn baskets and herbs drying; the Hroth their catch
 * on a rack and their stores by the porch. Seeded per house.
 */
export function houseYard(h: House, i: number, height: (x: number, z: number) => number, yard: Yard) {
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  // house-local: x along the front, z out toward the square; `turn` swings the piece's +z to face out
  const set = (k: Kit, lx: number, lz: number, turn = 0) => {
    const x = h.x + lx * cs - lz * sn, z = h.z + lx * sn + lz * cs;
    k.setDown(yard, x, height(x, z), z, h.rot - turn);
  };
  const side = hash2(i, 1, 930) < 0.5 ? -1 : 1, kind = Math.floor(hash2(i, 2, 930) * 4), along = (hash2(i, 3, 930) - 0.5);
  if (h.realm === 0) {
    const wall = side * (h.w / 2 + 0.06), lz = along * (h.d - 3.2);
    if (kind === 0) set(woodpile(i), wall, lz, side * Math.PI / 2);
    else if (kind === 1) set(new Kit().put(barrel(i), -0.4, 0, 0.42).put(barrel(i + 50), 0.42, 0, 0.4), wall, lz, side * Math.PI / 2);
    else if (kind === 2) set(new Kit().put(bench()).put(barrel(i), 1.25, 0, 0.4), wall, lz, side * Math.PI / 2);
    else set(new Kit().put(stores(i), 0, 0, 0.55), wall, lz, side * Math.PI / 2);
    const other = hash2(i, 4, 930);
    if (other < 0.4) set(haycock(i), -side * (h.w / 2 + 2.3), along * 2, 0);
    else if (other < 0.62) set(handcart(i), -side * (h.w / 2 + 1.5), 1 + along * 2, Math.PI / 2 + along);
    else if (other < 0.85) set(woodpile(i + 9), -wall, -lz * 0.6, -side * Math.PI / 2);
  } else if (h.realm === 1) {
    const rad = Math.min(h.w, h.d) * 0.55 + 0.5;
    const round = (k: Kit, a: number, out = 0) => set(k, Math.sin(a) * (rad + out), Math.cos(a) * (rad + out), a);
    const a = side * (1.5 + 0.7 * hash2(i, 5, 930));
    if (kind === 0) round(woodpile(i), a);
    else if (kind === 1) round(new Kit().put(basket(i), -0.5, 0, 0.4).put(basket(i + 1, ['#6a4a7a', '#7a5a8a', '#3f3a5a']), 0.3, 0, 0.45).put(basket(i + 2, ['#9a6a3a', '#7a5230']), -0.05, 0, 1.05), a);
    else if (kind === 2) round(dryingRack(i, 'herbs'), a, 1.6);
    else round(new Kit().put(barrel(i), -0.4, 0, 0.42).put(basket(i), 0.45, 0, 0.45), a);
    if (hash2(i, 6, 930) < 0.5) round(new Kit().put(bench()), -side * (1.1 + 0.3 * hash2(i, 7, 930)));
  } else {
    const hw = h.w / 2, hl = (h.d + 3) / 2;
    // the long wall the hall hasn't already hung with shields or stacked with wood
    const free = i % 2 === 0 ? -1 : 1;
    if (kind !== 3) set(dryingRack(i, 'fish'), free * (hw + 2.9), along * (hl - 1.5), Math.PI / 2);
    if (kind !== 0) set(new Kit().put(stores(i), 0, 0, 0.6), free * (hw + 0.3), (along > 0 ? -1 : 1) * (hl - 2.2), free * Math.PI / 2);
    if (hash2(i, 8, 930) < 0.6) set(new Kit().put(barrel(i + 3), 0, 0, 0.45), side * (hw - 0.9), hl + 0.3);
  }
}
