/**
 * What people and the seasons have put on the lakes: a fishing jetty where the simulation says
 * one stands (piles, a plank deck, a lantern at the end, a drying rack and an upturned boat on
 * the bank), a rowing boat moored at each that rides the water, lily pads in the shallows of
 * Valmora and Eldwyn, ice floes in Hroth's, and rocks breaking the surface everywhere.
 *
 * `planShallows` chooses the beds of pads, floes and rocks from the lie of the land alone, so
 * they are the same every time. The water is a flat sheet at `WATER_Y` (its swell is painted),
 * so whatever floats lies just above it and never dips under.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { JETTY, REALM_DEFS, WATER_Y, WORLD_R, roadDist, sectorOf, siteById, type Geo, type Jetty, type RealmId } from '../game/geo';
import { hash2 } from '../game/rng';
import { lump, paint } from './doorways';
import { GATE_STYLE } from './gates';
import { REALM_LIGHT, glowing, type Lit } from './nightLights';
import { rough } from './shapes';
import { surfaceMaterial } from './surfaces';
import { groundY } from './terrain';
import { ferryMastGeometry, ferryMastMaterial } from './ferryMark';
import type { Ferry } from '../game/ferry';

/** A lily pad, a floe or a rock, where it lies. `r` is its radius; a rock's `y` is where its foot rests on the bed. */
export interface Floater { kind: 'pad' | 'flower' | 'floe' | 'rock'; x: number; z: number; r: number; turn: number; realm: RealmId; y: number }

/** How many beds a realm has at most, how far apart they keep, and how far one reaches. */
export const BEDS = { each: 16, apart: 55, reach: 6.5 };
/** Pads lie in water this deep at most; floes need this much to float; rocks stand where it is no deeper than this. */
export const DEPTH = { pad: 1.3, floe: 0.25, rock: 0.9 };

/** The beds of pads (or floes) and rocks in every realm's shallows, one beside each jetty first. */
export function planShallows(geo: Geo): Floater[] {
  const out: Floater[] = [];
  for (const realm of REALM_DEFS) {
    const town = siteById(`town${realm.id}`);
    const beds: { x: number; z: number }[] = [];
    const bed = (x: number, z: number) => {
      const d = WATER_Y - geo.height(x, z);
      if (d < 0.2 || d > 0.9 || beds.length >= BEDS.each) return;
      if (Math.hypot(x, z) > WORLD_R - 80 || sectorOf(x, z) !== realm.id || roadDist(x, z) < 9) return;
      if (beds.some((b) => Math.hypot(b.x - x, b.z - z) < BEDS.apart)) return;
      beds.push({ x, z });
    };
    // in the lee of each jetty, then round the town in widening rings
    for (const j of geo.jetties) if (j.realm === realm.id) for (const side of [1, -1]) bed(j.x + j.dx * 4 - j.dz * side * 6.5, j.z + j.dz * 4 + j.dx * side * 6.5);
    for (let r = 80; r <= 640 && beds.length < BEDS.each; r += 12) {
      const n = Math.max(20, Math.round(r / 6));
      for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2 + r * 0.53; bed(town.x + Math.cos(a) * r, town.z + Math.sin(a) * r); }
    }
    beds.forEach((b, n) => {
      const r = (k: number) => hash2(n * 31 + realm.id, k, 7717);
      const mine: Floater[] = [];
      const room = (x: number, z: number, rad: number) => !mine.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + rad) && !geo.onDeck(x, z);
      const at = (k: number, reach: number) => { const a = r(k) * Math.PI * 2, d = Math.sqrt(r(k + 500)) * reach; return { x: b.x + Math.cos(a) * d, z: b.z + Math.sin(a) * d }; };
      // rocks first, where the bed is near enough the surface for one to break it
      for (let k = 0; k < 3; k++) {
        const p = at(900 + k, BEDS.reach), h = geo.height(p.x, p.z), d = WATER_Y - h;
        if (d < 0.15 || d > DEPTH.rock) continue;
        const rad = (d + 0.2 + r(950 + k) * 0.3) / 0.95;
        if (room(p.x, p.z, rad)) mine.push({ kind: 'rock', x: p.x, z: p.z, r: rad, turn: r(970 + k) * 6.283, realm: realm.id, y: h });
      }
      if (realm.id === 2) {
        // Hroth: plates of ice, the big ones first
        for (let k = 0; k < 14; k++) {
          const p = at(k, BEDS.reach), rad = 1.9 - (k / 14) * 1.3;
          if (WATER_Y - geo.height(p.x, p.z) < DEPTH.floe || !room(p.x, p.z, rad * 0.9)) continue;
          mine.push({ kind: 'floe', x: p.x, z: p.z, r: rad, turn: r(100 + k) * 6.283, realm: realm.id, y: WATER_Y });
        }
      } else {
        for (let k = 0; k < 34; k++) {
          const p = at(k, BEDS.reach), d = WATER_Y - geo.height(p.x, p.z), rad = 0.24 + r(200 + k) * 0.3;
          if (d < 0.1 || d > DEPTH.pad || !room(p.x, p.z, rad * 0.8)) continue;
          mine.push({ kind: k % 6 === 0 ? 'flower' : 'pad', x: p.x, z: p.z, r: rad, turn: r(100 + k) * 6.283, realm: realm.id, y: WATER_Y });
        }
      }
      out.push(...mine);
    });
  }
  return out;
}

const WOOD = '#9a7a52', OLD_WOOD = '#6e5a44', DARK_WOOD = '#4c3a2a', WET_WOOD = '#3a3026';
/** The paint each realm puts on its boats: hull, and the strake under the gunwale. */
const BOAT_PAINT: [string, string][] = [['#5f7f8c', '#b84a3a'], ['#4d6a45', '#d8c890'], ['#3a2f28', '#c9d6e0']];

const plank = (w: number, h: number, d: number, seed: number) => rough(new THREE.BoxGeometry(w, h, d), Math.min(w, h, d) * 0.12, seed);
/** A pole from one point to another. */
function spar(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 5) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), sides, 1).rotateX(Math.PI / 2);
  g.lookAt(b.clone().sub(a));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/**
 * A rowing boat, bow toward +x, its keel at y = 0: a clinker hull drawn in from a transom to a
 * pointed stem, two thwarts, and a pair of oars shipped across them. Seen from inside and out.
 */
export function boatGeometry(realm: number, seed: number): THREE.BufferGeometry {
  const [hull, strake] = BOAT_PAINT[realm];
  const LEN = 3.6, BEAM = 0.72, parts: THREE.BufferGeometry[] = [];
  // stations from stern to stem: how wide, and how high the gunwale rides
  const stations = [-0.5, -0.36, -0.18, 0, 0.18, 0.34, 0.46, 0.5].map((u) => {
    const fore = Math.max(0, u) * 2, aft = Math.max(0, -u) * 2;
    return { x: u * LEN, half: BEAM * (1 - Math.pow(fore, 2.2)) * (1 - 0.22 * aft * aft), top: 0.5 + 0.2 * fore * fore + 0.05 * aft, keel: 0.1 * Math.pow(fore, 3) };
  });
  // across each station: gunwale, strake, bilge, keel and back up
  const ring = (s: typeof stations[number]) => [[1, 1], [0.97, 0.78], [0.72, 0.22], [0, 0], [-0.72, 0.22], [-0.97, 0.78], [-1, 1]].map(([w, h]) => new THREE.Vector3(s.x, s.keel + (s.top - s.keel) * h, s.half * w));
  const pos: number[] = [], col: number[] = [], cHull = new THREE.Color(hull), cStrake = new THREE.Color(strake), cIn = new THREE.Color(WOOD).multiplyScalar(0.8);
  for (let i = 0; i + 1 < stations.length; i++) {
    const a = ring(stations[i]), b = ring(stations[i + 1]);
    for (let j = 0; j + 1 < a.length; j++) {
      const top = j === 0 || j === a.length - 2;
      const shade = 0.82 + 0.18 * hash2(i, j, seed);
      const c = (top ? cStrake : cHull).clone().multiplyScalar(shade);
      // wound so the outside of the hull is its front
      for (const v of [a[j], b[j + 1], b[j], a[j], a[j + 1], b[j + 1]]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
    }
  }
  // the transom closes the stern
  const stern = ring(stations[0]);
  for (let j = 1; j + 1 < stern.length; j++) for (const v of [stern[0], stern[j + 1], stern[j]]) { pos.push(v.x, v.y, v.z); col.push(cHull.r * 0.8, cHull.g * 0.8, cHull.b * 0.8); }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  shell.computeVertexNormals();
  parts.push(shell);
  // bottom boards, thwarts and oars, bare wood
  parts.push(paint(new THREE.BoxGeometry(LEN * 0.7, 0.03, BEAM * 0.9).translate(-0.15, 0.13, 0), cIn));
  [-0.75, 0.45].forEach((x, k) => parts.push(paint(plank(0.26, 0.04, BEAM * 1.9, seed + k).translate(x, 0.4, 0), WOOD, 0.95)));
  for (const side of [-1, 1]) {
    parts.push(paint(spar(new THREE.Vector3(-1.3, 0.44, side * 0.22), new THREE.Vector3(1.0, 0.46, side * 0.3), 0.028, 4), WOOD, 1.05));
    parts.push(paint(new THREE.BoxGeometry(0.5, 0.02, 0.13).translate(1.2, 0.46, side * 0.31), WOOD, 1.1));
  }
  return mergeGeometries(parts, false)!;
}

interface Parts { wood: THREE.BufferGeometry[]; stone: THREE.BufferGeometry[]; afloat: THREE.BufferGeometry[] }

/** Everything on and beside the water, and the boats that ride it. */
export class Waterside {
  readonly group = new THREE.Group();
  readonly boats: THREE.Mesh[] = [];

  /**
   * `ferries` are the realms' departures for the Shattered Isles (game/ferry.ts), passed only once
   * the isles are open: their boats fly the ferry's pennant, and a realm with no jetty gets a post.
   */
  constructor(geo: Geo, lit: Lit, readonly shallows: Floater[] = planShallows(geo), ferries: Ferry[] = []) {
    this.group.name = 'waterside';
    const parts: Parts[] = REALM_DEFS.map(() => ({ wood: [], stone: [], afloat: [] }));
    const boatMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const mast = ferries.length ? ferryMastMaterial() : null;

    geo.jetties.forEach((j, n) => {
      const boat = this.jetty(geo, j, n, parts[j.realm], lit, boatMaterial);
      if (!mast || !ferries.some((f) => f.jetty === j)) return;
      // the ferry: a mast amidships, its pennant streaming aft
      const m = new THREE.Mesh(ferryMastGeometry(j.realm), mast);
      m.name = 'ferry mast';
      m.position.set(0.2, 0.15, 0);
      m.rotation.y = Math.PI;
      m.castShadow = true;
      boat.userData.ferry = true;
      boat.add(m);
    });
    for (const f of ferries) {
      if (f.jetty || !mast) continue;
      // no jetty in this realm: the ferry's post stands at the edge of town
      const post = new THREE.Mesh(ferryMastGeometry(f.realm, 4.2), mast);
      post.name = 'ferry post';
      post.position.set(f.x, groundY(geo, f.x, f.z) - 0.1, f.z);
      post.castShadow = true;
      this.group.add(post);
    }

    this.shallows.forEach((f, n) => {
      const P = parts[f.realm], r = (k: number) => hash2(n, k, 6101);
      // the drawn ground is coarser than the ground people walk on: nothing floats where the drawn bank shows through
      const reach = f.kind === 'floe' ? f.r * 0.8 : f.kind === 'rock' ? 0 : f.r * 0.5;
      const drawn = Math.max(groundY(geo, f.x, f.z), groundY(geo, f.x + reach, f.z), groundY(geo, f.x - reach, f.z), groundY(geo, f.x, f.z + reach), groundY(geo, f.x, f.z - reach));
      if (drawn > WATER_Y - 0.1) return;
      if (f.kind === 'rock') {
        const style = GATE_STYLE[f.realm];
        // dark and wet to just above the waterline, weed or rime at it
        const g = paint(lump(f.r, 4000 + n, 0.62 + r(1) * 0.2), style.stone, 0.62 + r(2) * 0.14, { colour: f.realm === 2 ? '#dfe9f2' : '#4f5a3c', reach: WATER_Y - f.y + 0.35 });
        P.stone.push(g.rotateY(f.turn).translate(f.x, Math.min(f.y, drawn) - 0.12, f.z));
      } else if (f.kind === 'floe') {
        // a plate of ice with broken edges: white on top, blue where it is cut
        const sides = 6 + Math.floor(r(1) * 3), top = 0.1 + r(2) * 0.08;
        const g = rough(new THREE.CylinderGeometry(f.r * 0.94, f.r, top + 0.1, sides, 1).translate(0, top / 2 - 0.05, 0), f.r * 0.12, 5000 + n).scale(1, 1, 0.72 + r(3) * 0.28);
        const painted = paint(g, '#f2f6fa', 0.96 + r(4) * 0.06);
        const p = painted.attributes.position, c = painted.attributes.color, nrm = painted.attributes.normal;
        for (let i = 0; i < p.count; i++) if (nrm.getY(i) < 0.5) c.setXYZ(i, 0.62, 0.8, 0.9);
        P.afloat.push(painted.rotateY(f.turn).translate(f.x, WATER_Y, f.z));
      } else {
        // a pad: a flat leaf with a slit to its middle, some turned up a little at the rim
        const SEG = 9, pos: number[] = [], lift = 0.012 + r(5) * 0.02;
        for (let k = 0; k < SEG - 1; k++) {
          const a0 = (k / SEG) * 6.283, a1 = ((k + 1) / SEG) * 6.283, w0 = 0.9 + 0.1 * hash2(n, k, 77), w1 = 0.9 + 0.1 * hash2(n, k + 1, 77);
          pos.push(0, 0, 0, Math.cos(a1) * f.r * w1, lift, Math.sin(a1) * f.r * w1, Math.cos(a0) * f.r * w0, lift, Math.sin(a0) * f.r * w0);
        }
        const leaf = new THREE.BufferGeometry();
        leaf.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        leaf.computeVertexNormals();
        const green = new THREE.Color(f.realm === 1 ? '#4f8a4a' : '#6a9a48').lerp(new THREE.Color('#8a8a3a'), r(6) * 0.35);
        P.afloat.push(paint(leaf, green, 0.85 + r(7) * 0.25).rotateY(f.turn).translate(f.x, WATER_Y + 0.03, f.z));
        if (f.kind === 'flower') {
          // a cup of petals over a yellow heart, white in Valmora and rose in Eldwyn
          const petal = f.realm === 1 ? '#f0a8c8' : '#fbf6ea';
          for (const [rad, h, turn] of [[0.2, 0.1, 0], [0.13, 0.15, 0.5]]) P.afloat.push(paint(new THREE.ConeGeometry(rad, h, 6, 1, true).rotateX(Math.PI).rotateY(turn).translate(f.x + f.r * 0.3, WATER_Y + 0.05 + h / 2, f.z), petal, 1.05));
          P.afloat.push(paint(new THREE.IcosahedronGeometry(0.045, 0).translate(f.x + f.r * 0.3, WATER_Y + 0.11, f.z), '#f2c230'));
        }
      }
    });

    const wood = new THREE.MeshLambertMaterial({ vertexColors: true });
    const stone = surfaceMaterial('stone', '#ffffff', true);
    // what floats lies a finger above the water: pull it toward the eye so the two never fight
    const afloat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    parts.forEach((P, realm) => {
      const add = (list: THREE.BufferGeometry[], material: THREE.Material, name: string, cast: boolean) => {
        if (!list.length) return;
        const merged = mergeGeometries(list, false)!;
        for (const g of list) g.dispose();
        if (material === stone) merged.computeVertexNormals();
        const mesh = new THREE.Mesh(merged, material);
        mesh.name = name;
        mesh.userData.realm = realm;
        mesh.castShadow = cast;
        mesh.receiveShadow = true;
        this.group.add(mesh);
      };
      add(P.wood, wood, 'waterside wood', true);
      add(P.stone, stone, 'waterside stone', true);
      add(P.afloat, afloat, 'waterside afloat', false);
    });
  }

  /** One jetty: its deck and piles, its lantern, what lies on the bank, and the boat tied up to it. */
  private jetty(geo: Geo, j: Jetty, n: number, P: Parts, lit: Lit, boatMaterial: THREE.Material): THREE.Mesh {
    const r = (k: number) => hash2(n, k, 8087);
    const L = j.length, turn = Math.atan2(-j.dz, j.dx);
    // local x runs out along the jetty, local z to its right hand, y up from the water
    const W = (x: number, z: number) => ({ x: j.x + j.dx * x - j.dz * z, z: j.z + j.dz * x + j.dx * z });
    const set = (g: THREE.BufferGeometry) => g.rotateY(turn).translate(j.x, WATER_Y, j.z);
    const bed = (x: number, z: number) => { const p = W(x, z); return geo.height(p.x, p.z) - WATER_Y; };

    // two stringers and the planks across them, no two quite alike
    for (const z of [-0.72, 0.72]) P.wood.push(set(paint(plank(L + JETTY.ashore, 0.16, 0.14, 10 + n).translate((L - JETTY.ashore) / 2, JETTY.deck - 0.15, z), DARK_WOOD, 0.9)));
    const step = 0.37;
    for (let k = 0, x = -JETTY.ashore + step / 2; x < L - 0.1; x += step, k++) {
      const wide = JETTY.half * 2 + 0.08 + r(k) * 0.18;
      P.wood.push(set(paint(plank(step - 0.045, 0.06, wide, 100 + k).rotateY((r(k + 200) - 0.5) * 0.05).translate(x, JETTY.deck - 0.03, (r(k + 300) - 0.5) * 0.08), r(k + 400) < 0.15 ? OLD_WOOD : WOOD, 0.74 + r(k + 500) * 0.3)));
    }
    // piles in pairs down to the bed, dark where the water has been; the last pair stands tall to tie up to
    const pairs = Math.max(3, Math.round(L / 3.2));
    for (let k = 0; k <= pairs; k++) {
      const x = 0.9 + (k / pairs) * (L - 1.1), last = k === pairs;
      for (const side of [-1, 1]) {
        const z = side * (JETTY.half - 0.02), foot = Math.min(-0.3, bed(x, z) - 0.4), head = JETTY.deck + (last ? 0.75 : 0.18) + r(k * 2 + side + 600) * 0.12;
        const g = new THREE.CylinderGeometry(0.1, 0.13, head - foot, 6, 1).translate(0, (head + foot) / 2, 0).rotateZ((r(k + side + 700) - 0.5) * 0.05).translate(x, 0, z);
        P.wood.push(set(paint(g, OLD_WOOD, 0.85, { colour: WET_WOOD, reach: 0.45 })));
      }
    }
    // on the deck: a coil of rope, a fish box and a bucket
    P.wood.push(set(paint(new THREE.TorusGeometry(0.2, 0.05, 4, 9).rotateX(Math.PI / 2).translate(L - 1.0, JETTY.deck + 0.05, 0.55), '#c8b488')));
    P.wood.push(set(paint(plank(0.6, 0.26, 0.4, 20 + n).translate(L * 0.45, JETTY.deck + 0.13, -0.55), WOOD, 1.05)));
    P.wood.push(set(paint(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 7).translate(L * 0.45 + 0.6, JETTY.deck + 0.13, -0.6), OLD_WOOD)));

    // the lantern at the end: a post, an arm out over the water, and the light hung from it
    const lx = L - 0.25, lz = JETTY.half - 0.04, top = JETTY.deck + 2.3, light = REALM_LIGHT[j.realm];
    P.wood.push(set(paint(plank(0.12, 2.3, 0.12, 30 + n).translate(lx, JETTY.deck + 1.15, lz), DARK_WOOD)));
    P.wood.push(set(paint(spar(new THREE.Vector3(lx, top - 0.1, lz), new THREE.Vector3(lx + 0.55, top + 0.05, lz), 0.035, 4), DARK_WOOD)));
    P.wood.push(set(paint(new THREE.ConeGeometry(0.17, 0.12, 4).rotateY(Math.PI / 4).translate(lx + 0.5, top - 0.1, lz), '#2b2927')));
    const lamp = W(lx + 0.5, lz);
    lit.glow.push(glowing(new THREE.BoxGeometry(0.2, 0.28, 0.2).rotateY(turn).translate(lamp.x, WATER_Y + top - 0.3, lamp.z), light, '#b9b29a'));
    lit.halos.push({ x: lamp.x, y: WATER_Y + top - 0.3, z: lamp.z, color: light, size: 3.4 });
    lit.pools.push({ x: lamp.x, y: WATER_Y - 0.04, z: lamp.z, color: light, radius: 7 });
    lit.sources.push({ x: lamp.x, y: WATER_Y + top - 0.2, z: lamp.z, color: light, power: 18 });

    // on the bank: a rack of fish drying, two baskets, and an old boat turned over on trestles
    const ground = (x: number, z: number) => Math.max(bed(x, z), -0.2);
    const rackX = -3.2, rackZ = 2.6, gy = ground(rackX, rackZ);
    for (const dz of [-1.1, 1.1]) for (const lean of [-1, 1]) P.wood.push(set(paint(spar(new THREE.Vector3(rackX + lean * 0.45, gy - 0.1, rackZ + dz), new THREE.Vector3(rackX - lean * 0.06, gy + 1.75, rackZ + dz), 0.04, 4), OLD_WOOD)));
    P.wood.push(set(paint(spar(new THREE.Vector3(rackX, gy + 1.62, rackZ - 1.3), new THREE.Vector3(rackX, gy + 1.62, rackZ + 1.3), 0.035, 4), WOOD)));
    for (let k = 0; k < 7; k++) {
      const z = rackZ - 0.95 + k * 0.32, long = 0.34 + r(800 + k) * 0.16;
      P.wood.push(set(paint(new THREE.IcosahedronGeometry(0.1, 0).scale(0.45, long / 0.2, 1).translate(rackX, gy + 1.6 - long / 2 - 0.04, z), '#c9d0d2', 0.85 + r(820 + k) * 0.2)));
    }
    for (const [bx, bz, s] of [[-2.2, -2.0, 1], [-2.9, -2.5, 0.8]]) P.wood.push(set(paint(new THREE.CylinderGeometry(0.3 * s, 0.22 * s, 0.42 * s, 8).translate(bx, ground(bx, bz) + 0.2 * s, bz), '#b89a5c', 0.9)));
    const ox = -4.6, oz = -3.4, oy = ground(ox, oz);
    P.wood.push(set(boatGeometry(j.realm, 50 + n).rotateX(Math.PI).rotateY(0.5 + r(840)).translate(ox, oy + 0.95, oz)));
    for (const dx of [-0.9, 0.9]) P.wood.push(set(paint(plank(0.1, 0.34, 1.3, 60 + n).rotateY(0.5 + r(840)).translate(ox + dx * Math.cos(0.5 + r(840)), oy + 0.15, oz - dx * Math.sin(0.5 + r(840))), OLD_WOOD)));

    // the boat lies along the left side near the end, a rope from its stem to the tall pile
    const side = -1, bx = L - 2.9, bz = side * (JETTY.half + 0.95), at = W(bx, bz);
    const boat = new THREE.Mesh(boatGeometry(j.realm, 70 + n), boatMaterial);
    boat.name = 'boat';
    boat.userData = { realm: j.realm, heading: turn, phase: r(850) * 6.283 };
    boat.position.set(at.x, WATER_Y - 0.17, at.z);
    boat.rotation.set(0, turn, 0, 'YXZ');
    boat.castShadow = boat.receiveShadow = true;
    this.boats.push(boat);
    this.group.add(boat);
    P.wood.push(set(paint(spar(new THREE.Vector3(bx + 1.75, 0.5, bz + 0.05), new THREE.Vector3(L - 0.2, JETTY.deck + 0.7, side * (JETTY.half - 0.02)), 0.018, 3), '#c8b488')));
    return boat;
  }

  /** The boats ride the water: each rises, rolls and noses at its own pace. */
  update(t: number) {
    for (const b of this.boats) {
      const ph = b.userData.phase as number;
      b.position.y = WATER_Y - 0.17 + 0.03 * Math.sin(t * 1.1 + ph);
      b.rotation.set(0.035 * Math.sin(t * 0.9 + ph * 2), b.userData.heading as number, 0.02 * Math.sin(t * 0.7 + ph), 'YXZ');
    }
  }
}
