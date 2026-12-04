import * as THREE from 'three';
import { Geo, SITES, WORLD_R, FRONTIER_R, sectorOf, roadDist } from '../game/geo';
import { smoothstep, vnoise } from '../game/noise';
import { hash2 } from '../game/rng';
import { groundColor, groundY, moorAt } from './terrain';
import { woodAt } from './woods';
import { SPRINGS } from '../game/springs';
import { doorPaved, type Door } from './doorways';
import { LAIR_BARE, type Clearings } from './lairs';
import { fieldAt } from './fields';
import { churned } from './churn';
import { TREADERS, meadowMaterial } from './props';
import {
  swardGeometry, stalkGeometry, leafyGeometry, fernGeometry, heathGeometry, reedGeometry,
  daisyGeometry, bellGeometry, poppyGeometry, clumpGeometry, dotGeometry,
} from './plants';

const NEAR_RADIUS = 30;
const MEADOW_RADIUS = 90;
const MOVE = 4;        // re-plant once the player has moved this far

/** What can grow at a spot. The first six are green things, the last three flowers. */
export type Plant = 'sward' | 'stalk' | 'leafy' | 'fern' | 'heath' | 'reed' | 'daisy' | 'bell' | 'poppy';
const FLOWER: Record<Plant, boolean> = { sward: false, stalk: false, leafy: false, fern: false, heath: false, reed: false, daisy: true, bell: true, poppy: true };

/** Up close every plant has its own shape, and room for this many of it (a wheat field is all stalks, a flax field a sixth bells). */
const NEAR: [Plant, () => THREE.BufferGeometry, number][] = [
  ['sward', swardGeometry, 7500], ['stalk', stalkGeometry, 3400], ['leafy', leafyGeometry, 1400],
  ['fern', fernGeometry, 1300], ['heath', heathGeometry, 2800], ['reed', reedGeometry, 1500],
  ['daisy', daisyGeometry, 500], ['bell', bellGeometry, 1000], ['poppy', poppyGeometry, 400],
];

const PETALS: Record<'daisy' | 'bell' | 'poppy', string[]> = {
  daisy: ['#ffffff', '#fff1b0', '#f6cfe4', '#f4d94a'],
  bell: ['#6f7fe8', '#9a79d6', '#c9b8f4'],
  poppy: ['#e8452c', '#f08a3c', '#f2c23a'],
};
const STRAW = new THREE.Color('#b9a660');
/** Crops: ripe wheat, hay, flax in flower and its leaves, and what is left when a field is cut. Rows stand `ROW` apart. */
const WHEAT = new THREE.Color('#d8bb5c'), HAY = new THREE.Color('#b4b068'), FLAX = new THREE.Color('#7a93e6'), FLAX_LEAF = new THREE.Color('#5e9a4c'), STUBBLE = new THREE.Color('#c2ab6c');
const ROW = 1.1;
const REED = new THREE.Color('#8ea34e');
const HEATHER = new THREE.Color('#8f6a8c');
const HEATH = new THREE.Color('#56603c');
/** Hoar frost on a tuft that the sun has not reached. */
const FROST = new THREE.Color('#d3ddd8');
/** How thick the plants stand in the middle of a heather moor, and how much of them is heather. */
const MOOR = { lush: 0.42, heather: 0.88, spread: 1.4 };

/**
 * Grass, flowers and reeds around the player. Each spot on the ground decides for itself (from a
 * hash of where it is) whether anything grows there and what, so the same plants are there
 * whenever you come back, and only the ring at the edge changes as you walk. Near the camera each
 * plant is its own shape; out to meadow distance a coarser grid of clumps stands in for them.
 *
 * What grows where: sward nearly everywhere there is soil, with seeding stalks and broad-leaved
 * rosettes through it; ferns under the trees, thickest in Eldwyn; on Hroth's tundra heather moors
 * in swathes with tussocks of dry sedge between them, some white with frost; flowers in drifts of a kind and colour; reeds in beds along the water's edge.
 */
/**
 * Who the grass parts round: the hero first, then whoever is nearest them, each with the width
 * of the ring they press flat. Only those close enough to stand in grass that is drawn.
 */
export function walkers(list: Iterable<{ id: number; x: number; z: number; radius: number; dead: boolean; kind: string }>, hero: { x: number; z: number } | undefined, max = TREADERS) {
  if (!hero) return [];
  const near: { id: number; x: number; z: number; r: number; d: number }[] = [];
  for (const e of list) {
    if (e.dead || e.kind === 'door') continue;
    const d = Math.hypot(e.x - hero.x, e.z - hero.z);
    if (d < NEAR_RADIUS + 4) near.push({ id: e.id, x: e.x, z: e.z, r: e.radius + 0.75, d });
  }
  return near.sort((a, b) => a.d - b.d).slice(0, max);
}

export class Grass {
  readonly group = new THREE.Group();
  private bands: GrassBand[];
  private cx = Infinity;
  private cz = Infinity;

  constructor(private geo: Geo, private doors: Door[] = [], private camps?: Clearings) {
    const material = meadowMaterial(0.22);
    const mesh = (name: string, g: THREE.BufferGeometry, max: number) => {
      const m = new THREE.InstancedMesh(g, material, max);
      m.name = name;
      m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
      return m;
    };
    const near = new Map<Plant, THREE.InstancedMesh>();
    for (const [kind, build, max] of NEAR) near.set(kind, mesh(kind, build(), max));
    const clump = mesh('clump', clumpGeometry(), 4600), dot = mesh('dot', dotGeometry(), 500);
    this.bands = [
      { cell: 0.62, radius: NEAR_RADIUS, cells: new Map(), meshes: [...near.values()], pick: s => near.get(s.kind)! },
      { cell: 2.5, radius: MEADOW_RADIUS, cells: new Map(), meshes: [clump, dot], pick: s => (FLOWER[s.kind] ? dot : clump) },
    ];
    this.group.name = 'grass';
  }

  /** True on the ground kept clear round towns, gates and keeps. */
  private built(x: number, z: number) {
    for (const s of SITES) {
      const pr = s.kind === 'town' ? 26 : s.kind === 'gate' ? 20 : s.kind === 'keep' ? 24 : 0;
      if (pr && Math.hypot(x - s.x, z - s.z) < pr) return true;
    }
    // nor on a dungeon's mound or its passage floor, a farm's yard, or a town's paths and beds
    if (this.camps?.within(x, z, LAIR_BARE) || this.camps?.yard(x, z, -2) || this.camps?.trodden(x, z)) return true;
    return this.doors.some((d) => doorPaved(d, x, z));
  }

  /** How lush the grass is here, 0 to 1: none on water, sand, roads, plazas, rock and snow. */
  private lushness(x: number, z: number, h: number) {
    if (h < 1.3 || Math.hypot(x, z) > WORLD_R - 30) return 0;
    const slope = Math.hypot(this.geo.height(x + 1, z) - h, this.geo.height(x, z + 1) - h);
    if (slope > 0.55 || h > 30) return 0;
    if (roadDist(x, z) < 3.2 || this.built(x, z)) return 0;
    const sector = sectorOf(x, z);
    const home = smoothstep(FRONTIER_R - 40, FRONTIER_R + 60, Math.hypot(x, z));
    // Hroth's tundra is thin but for its moors; the frontier is trampled
    let base = sector === 2 ? 0.45 - home * 0.15 : 0.75 + home * 0.2;
    if (sector === 2) base += (MOOR.lush - base) * moorAt(this.geo, x, z);
    // and where armies have stood there is none
    const turf = 1 - smoothstep(0.12, 0.5, churned(this.geo, x, z));
    // nothing grows in a hot spring or on its crust, and round it, on the ground it keeps warm, the grass is thick
    for (const sp of this.geo.springs) {
      const d = Math.hypot(x - sp.x, z - sp.z) - sp.r;
      if (d > SPRINGS.melt) continue;
      if (d < sp.r * 0.25) return 0;
      base = Math.max(base, 0.9 * (1 - smoothstep(SPRINGS.melt * 0.6, SPRINGS.melt, d)));
    }
    return turf * base * (1 - smoothstep(0.3, 0.55, slope)) * (1 - smoothstep(18, 30, h)) * smoothstep(1.3, 2.2, h);
  }

  /** How thick the reeds stand here, 0 to 1: in beds along the shallows and the wet strand, not everywhere. */
  private reeds(x: number, z: number, h: number) {
    if (h < -0.5 || h > 0.75 || Math.hypot(x, z) > WORLD_R - 30) return 0;
    if (roadDist(x, z) < 7 || this.built(x, z)) return 0;
    // nor through a wreck's timbers or a ruin's floor
    if (this.camps?.glade(x, z, -1.5)) return 0;
    const bed = smoothstep(0.5, 0.64, vnoise(x / 13, z / 13, this.geo.seed + 40));
    return bed * smoothstep(-0.5, -0.25, h) * (1 - smoothstep(0.45, 0.75, h)) * 0.8;
  }

  /** Both bands use the same ground and biome rules, sampled on different grids. */
  private spot(i: number, j: number, cell: number): Spot | null {
    const seed = this.geo.seed;
    const px = (i + hash2(i, j, seed + 1)) * cell, pz = (j + hash2(i, j, seed + 2)) * cell;
    const h = this.geo.height(px, pz);
    const roll = hash2(i, j, seed + 3), vary = hash2(i, j, seed + 8);
    const colour = new THREE.Color();
    let kind: Plant;
    let size = 0.75 + hash2(i, j, seed + 4) * 0.6, tall = 0.8 + hash2(i, j, seed + 7) * 0.6;
    if (h < 1.3) {
      if (roll > this.reeds(px, pz, h)) return null;
      kind = 'reed';
      colour.copy(REED).multiplyScalar(0.82 + vary * 0.36);
    } else {
      const farm = fieldAt(this.geo, px, pz);
      if (farm && farm.edge > 0.6) {
        // a crop is sown in rows a pace apart, and grows taller and closer than any meadow
        const f = farm.field;
        size = 1.15 + hash2(i, j, seed + 4) * 0.35; tall = 1.3 + hash2(i, j, seed + 7) * 0.35;
        if (f.cut) {
          if (roll > 0.3) return null;
          kind = 'sward';
          colour.copy(STUBBLE).multiplyScalar(0.85 + vary * 0.3);
          size = 0.55; tall = 0.4;
        } else {
          const row = farm.v / ROW - Math.floor(farm.v / ROW);
          if (Math.abs(row - 0.5) > 0.4) return null;
          if (f.crop === 'flax') {
            kind = roll < 0.16 ? 'bell' : 'sward';
            colour.copy(kind === 'bell' ? FLAX : FLAX_LEAF).multiplyScalar(0.88 + vary * 0.24);
            tall = 1.05 + vary * 0.25;
            if (kind === 'bell') size *= 1.25;
          } else {
            // three cells in four, or the largest field would want more stalks than there is room for
            if (roll > 0.75) return null;
            kind = 'stalk';
            colour.copy(f.crop === 'wheat' ? WHEAT : HAY).multiplyScalar(0.86 + vary * 0.28);
          }
        }
        return { x: px, y: groundY(this.geo, px, pz) - 0.03, z: pz, kind, colour, angle: hash2(i, j, seed + 5) * Math.PI * 2, size, tall };
      }
      const lush = this.lushness(px, pz, h);
      if (roll > lush) return null;
      const sector = sectorOf(px, pz);
      // flowers come in drifts: thick in one patch of meadow, absent from the next
      const drift = vnoise(px / 9, pz / 9, seed + 41);
      // deep in a wood the floor is half bare, flowers are few and ferns take over
      const wooded = woodAt(this.geo, px, pz);
      if (roll < lush * 0.12 * drift * drift * 1.9 * (1 - 0.75 * wooded) && sector !== 2) {
        const pick = (vnoise(px / 23, pz / 23, seed + 42) + hash2(i, j, seed + 6) * 0.5) / 1.5;
        kind = sector === 1 ? (pick < 0.55 ? 'bell' : pick < 0.85 ? 'daisy' : 'poppy') : (pick < 0.5 ? 'daisy' : pick < 0.85 ? 'poppy' : 'bell');
        const hues = PETALS[kind as 'daisy' | 'bell' | 'poppy'];
        // one colour to a drift, with the odd stranger in it
        const hue = hash2(i, j, seed + 9) < 0.2 ? hash2(i, j, seed + 10) : vnoise(px / 7, pz / 7, seed + 43);
        colour.set(hues[Math.min(hues.length - 1, Math.floor(hue * hues.length))]);
      } else {
        // the ground's own colour, a little brighter and greener; nothing grows on snow
        groundColor(this.geo, px, pz, h, 0.2, colour);
        if (colour.r + colour.g + colour.b > 1.6) return null;
        colour.multiplyScalar(1.12);
        colour.g *= 1.06;
        const k = hash2(i, j, seed + 11);
        const moor = sector === 2 ? moorAt(this.geo, px, pz, wooded) : 0;
        if (sector === 2) { const heather = 0.3 + (MOOR.heather - 0.3) * moor; kind = k < heather ? 'heath' : k < heather + 0.06 ? 'stalk' : 'sward'; }
        else {
          // ferns keep to the shade and grow in beds: thick over one patch of a wood's floor, none on the next,
          // and between the beds the floor is left to the grass (broad leaves want the light)
          const ferny = wooded * fernBed(seed, px, pz), shade = (sector === 1 ? 0.2 : 0.12) * wooded;
          if (k < (sector === 1 ? 0.36 : 0.2) * ferny) kind = 'fern';
          else if (k < shade) kind = 'sward';
          else if (sector === 1) kind = k < 0.22 ? 'leafy' : k < 0.27 ? 'stalk' : 'sward';
          else kind = k < 0.13 ? 'leafy' : k < 0.23 ? 'stalk' : 'sward';
        }
        if (kind === 'sward' && hash2(i, j, seed + 12) < wooded * 0.45) return null;
        if (kind === 'leafy') colour.multiply(LEAFY);
        else if (kind === 'fern') colour.multiply(FERN);
        // heather is its own dark green whatever it grows on, and spreads wide where it has the ground to itself
        else if (kind === 'heath') { colour.copy(HEATH).multiplyScalar(0.8 + vary * 0.4); size *= 1 + (MOOR.spread - 1) * moor; }
        else if (sector === 2) {
          // the cold has dried Hroth's grass tawny and drawn it up into tussocks; one in five is white with frost
          colour.lerp(STRAW, 0.3 + vary * 0.45);
          const home = smoothstep(FRONTIER_R - 40, FRONTIER_R + 60, Math.hypot(px, pz));
          if (hash2(i, j, seed + 13) < 0.22 * home) colour.lerp(FROST, 0.4 + vary * 0.35);
          size *= 1 + 0.3 * home; tall *= 1 + 0.35 * home;
        }
        // here and there a tuft has dried to straw
        else if (vary < 0.1) colour.lerp(STRAW, 0.2 + vary * 2.5);
        else colour.multiplyScalar(0.92 + vary * 0.18);
      }
    }
    return { x: px, y: groundY(this.geo, px, pz) - 0.03, z: pz, kind, colour, angle: hash2(i, j, seed + 5) * Math.PI * 2, size, tall };
  }

  update(x: number, z: number) {
    if (Math.hypot(x - this.cx, z - this.cz) < MOVE) return;
    this.cx = x;
    this.cz = z;
    const outdoors = Math.hypot(x, z) <= WORLD_R + MEADOW_RADIUS;
    this.group.visible = outdoors;
    if (outdoors) for (const band of this.bands) this.plant(band, x, z);
  }

  private plant(band: GrassBand, x: number, z: number) {
    const { cell, radius, cells, meshes } = band;
    const meadow = radius === MEADOW_RADIUS;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), far = new THREE.Color();
    for (const mesh of meshes) mesh.count = 0;
    const i0 = Math.floor((x - radius) / cell), i1 = Math.ceil((x + radius) / cell);
    const j0 = Math.floor((z - radius) / cell), j1 = Math.ceil((z + radius) / cell);
    // forget cells well out of reach
    for (const key of cells.keys()) {
      const i = Math.floor(key / 65536) - 32768, j = (key % 65536) - 32768;
      if (Math.abs(i * cell - x) > radius + 10 || Math.abs(j * cell - z) > radius + 10) cells.delete(key);
    }
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = (i + 32768) * 65536 + (j + 32768);
        let s = cells.get(key);
        if (s === undefined) { s = this.spot(i, j, cell); cells.set(key, s); }
        if (!s) continue;
        const d = Math.hypot(s.x - x, s.z - z);
        if (d > radius) continue;
        // Fade the meadow in as the individual foreground plants fade away.
        const overlap = meadow ? smoothstep(NEAR_RADIUS * 0.65, NEAR_RADIUS, d) : 1;
        const size = s.size * overlap * (1 - smoothstep(radius * 0.75, radius, d));
        if (size < 0.025) continue;
        const mesh = band.pick(s);
        if (mesh.count >= mesh.instanceMatrix.count) continue;
        let colour = s.colour;
        if (FLOWER[s.kind]) sc.setScalar(size * (meadow ? 1.7 : 1.15));
        else if (s.kind === 'heath' && !meadow) sc.setScalar(size * 1.25);
        else if (!meadow) sc.set(size, size * (s.kind === 'sward' || s.kind === 'stalk' || s.kind === 'reed' ? s.tall : 1), size);
        else {
          // from far off a plant is a clump of its colour: reeds stand tall, seed heads pale, heather purple
          const high = s.kind === 'reed' ? 3.3 : s.kind === 'stalk' ? 1.5 : s.kind === 'heath' || s.kind === 'leafy' ? 0.7 : 1;
          const wide = s.kind === 'reed' ? 1.2 : s.kind === 'heath' ? 1.5 : 1;
          sc.set(size * wide, size * s.tall * high, size * wide);
          if (s.kind === 'stalk') colour = far.copy(s.colour).lerp(STRAW, 0.35);
          else if (s.kind === 'heath') colour = far.copy(s.colour).lerp(HEATHER, 0.45);
        }
        q.setFromAxisAngle(up, s.angle);
        p.set(s.x, s.y, s.z);
        mesh.setMatrixAt(mesh.count, m.compose(p, q, sc));
        mesh.setColorAt(mesh.count++, colour);
      }
    }
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}

const LEAFY = new THREE.Color(0.8, 0.98, 0.75);
const FERN = new THREE.Color(0.74, 0.92, 0.62);
/** A bed of ferns begins where the wood's own slow noise passes the first of these, and is at its thickest by the second. */
export const FERN_BED = [0.42, 0.62];
/** How much of a fern bed lies here, 0 to 1 (only a wood's floor grows one). */
export const fernBed = (seed: number, x: number, z: number) => smoothstep(FERN_BED[0], FERN_BED[1], vnoise(x / 7, z / 7, seed + 47));

interface GrassBand {
  cell: number;
  radius: number;
  cells: Map<number, Spot | null>;
  meshes: THREE.InstancedMesh[];
  /** which of the band's meshes draws this plant */
  pick: (s: Spot) => THREE.InstancedMesh;
}

interface Spot { x: number; y: number; z: number; angle: number; size: number; tall: number; kind: Plant; colour: THREE.Color }
