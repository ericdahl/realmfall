/**
 * The world's geography: three home realms around a shared frontier.
 * Pure functions of (x, z), no DOM. x runs east, z runs south (three.js convention).
 */
import { fbm, smoothstep, lerp, clamp } from './noise';
import { DUNGEON_X, DUNGEON_FLOOR, dungeonAt, floorAt } from './dungeon';
import { inIsles, isleHeight, isleArea, ISLES_LEVEL } from './isles';

export type RealmId = 0 | 1 | 2;
export const REALMS: RealmId[] = [0, 1, 2];

export interface RealmDef {
  id: RealmId;
  name: string;
  adjective: string;
  angle: number; // radians, direction of the home realm from the centre
  color: string;
  dark: string;
  town: string;
  gate: string;
  zones: [string, string, string];
  /** the wild country on the far flanks of the homeland, beyond `REACHES_FROM` of its town */
  reaches: string;
  blurb: string;
}

const deg = (d: number) => (d * Math.PI) / 180;

export const REALM_DEFS: RealmDef[] = [
  {
    id: 0, name: 'Valmora', adjective: 'Valmoran', angle: deg(150), color: '#d9443a', dark: '#6e1a14',
    town: 'Caer Lumen', gate: 'Lumen Gate', zones: ['Lumen Fields', 'Greywater Downs', 'Barrow Moor'], reaches: 'the Oathless Marches',
    blurb: 'Knights and chapter-houses of the old river kingdom. Rolling meadows, stone towers and a stubborn sense of honour.',
  },
  {
    id: 1, name: 'Eldwyn', adjective: 'Eldwynn', angle: deg(30), color: '#46b558', dark: '#1c5a26',
    town: 'Tir Aenwy', gate: 'Aenwy Gate', zones: ['Aenwy Glade', 'Mosswood', 'Thornwild'], reaches: 'the Deepwild',
    blurb: 'Clans of the deep green wood, half in this world and half in the mists. Old trees, older bargains.',
  },
  {
    id: 2, name: 'Hroth', adjective: 'Hrothi', angle: deg(270), color: '#4a7fe0', dark: '#1d3a78',
    town: 'Skelvik', gate: 'Skelvik Gate', zones: ['Skelvik Shore', 'Rimeholt', 'Jotun Wastes'], reaches: 'Utgard',
    blurb: 'Fjord-holds of the frozen north, where the sagas are sung loud and the winters bite back.',
  },
];

export const WORLD_R = 1200;
export const FRONTIER_R = 500;
export const TOWN_R = 930;
export const GATE_R = 575;
export const WATER_Y = 0;

export interface Site {
  id: string;
  name: string;
  x: number;
  z: number;
  kind: 'town' | 'gate' | 'keep';
  realm: RealmId | -1; // starting owner
  facing: number; // radians: direction the front (gate) faces
  flat: number; // flattened radius
}

function polar(angle: number, r: number) {
  return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}

const KEEP_NAMES: [string, string][] = [
  ['Dun Harrow', 'Brightwatch'],
  ['Caer Moss', 'Thornhold'],
  ['Jarnfell', 'Wolfmark'],
];

export const KEEP_HALF = 22; // keeps are 44 m squares
/**
 * A keep's boiling-oil winch, in keep coordinates (siege.ts): just inside the gate, beside the way in, clear
 * of the passage and of the path up the yard to the donjon.
 */
export const KEEP_WINCH = { u: KEEP_HALF - 7.5, v: 10.5 };

export const SITES: Site[] = (() => {
  const out: Site[] = [];
  for (const r of REALM_DEFS) {
    const t = polar(r.angle, TOWN_R);
    out.push({ id: `town${r.id}`, name: r.town, ...t, kind: 'town', realm: r.id, facing: r.angle + Math.PI, flat: 70 });
    const g = polar(r.angle, GATE_R);
    out.push({ id: `gate${r.id}`, name: r.gate, ...g, kind: 'gate', realm: r.id, facing: r.angle + Math.PI, flat: 34 });
    KEEP_NAMES[r.id].forEach((name, i) => {
      const a = r.angle + deg(i === 0 ? -27 : 27);
      const p = polar(a, 330);
      out.push({ id: `keep${r.id}${i}`, name, ...p, kind: 'keep', realm: r.id, facing: Math.atan2(-p.z, -p.x), flat: 48 });
    });
  }
  out.push({ id: 'keepC', name: 'Highcrown', x: 0, z: 0, kind: 'keep', realm: -1, facing: deg(90), flat: 50 });
  return out;
})();

export const KEEPS = SITES.filter((s) => s.kind === 'keep');
export const siteById = (id: string) => SITES.find((s) => s.id === id)!;

/** How far the heart of a town square reaches from its middle, and a well from its own: nobody walks through either. */
export const TOWN_HEART_R = 3.8, TOWN_WELL_R = 1.5;
/**
 * How far out from the middle of its square a hero arrives in a town, facing away from it: far
 * enough that the camera behind them stands in front of the square's heart and not inside it, and
 * short of the townsfolk, who stand 14 m out.
 */
export const TOWN_ARRIVE = 10.5;
/** Where a town's well stands: to one side of the square, clear of the stalls and the townsfolk. `turn` is its bearing from the middle. */
export function townWell(town: Site) {
  const turn = town.facing + 1.75;
  return { x: town.x + Math.cos(turn) * 12.5, z: town.z + Math.sin(turn) * 12.5, turn };
}

/** Roads, as polylines, for drawing and for a little flattening. */
export const ROADS: { x: number; z: number }[][] = (() => {
  const roads: { x: number; z: number }[][] = [];
  for (const r of REALM_DEFS) {
    const t = siteById(`town${r.id}`), g = siteById(`gate${r.id}`);
    const mid = polar(r.angle + 0.06, (TOWN_R + GATE_R) / 2);
    roads.push([t, mid, g]);
    for (const i of [0, 1]) {
      const k = siteById(`keep${r.id}${i}`);
      roads.push([g, k]);
      roads.push([k, { x: 0, z: 0 }]);
    }
  }
  return roads;
})();

function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Which home sector an angle falls in. */
export function sectorOf(x: number, z: number): RealmId {
  const a = Math.atan2(z, x);
  let best: RealmId = 0, bd = 99;
  for (const r of REALM_DEFS) {
    const d = Math.abs(angDiff(a, r.angle));
    if (d < bd) { bd = d; best = r.id; }
  }
  return best;
}

const BOUNDARIES = [deg(90), deg(210), deg(330)];

function segDist(px: number, pz: number, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = clamp(((px - a.x) * dx + (pz - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

export function roadDist(x: number, z: number): number {
  let d = 1e9;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i], b = road[i + 1];
      // quick reject
      if (x < Math.min(a.x, b.x) - 30 || x > Math.max(a.x, b.x) + 30 || z < Math.min(a.z, b.z) - 30 || z > Math.max(a.z, b.z) + 30) continue;
      d = Math.min(d, segDist(x, z, a, b));
    }
  }
  return d;
}

/** The nearest point on any road to (x, z), within `within` metres, with its distance; null if none is so near. */
export function roadPoint(x: number, z: number, within = 60): { x: number; z: number; d: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  for (const road of ROADS) {
    for (let i = 0; i < road.length - 1; i++) {
      const a = road[i], b = road[i + 1];
      if (x < Math.min(a.x, b.x) - within || x > Math.max(a.x, b.x) + within || z < Math.min(a.z, b.z) - within || z > Math.max(a.z, b.z) + within) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
      if (d <= within && (!best || d < best.d)) best = { x: px, z: pz, d };
    }
  }
  return best;
}

/** A fishing jetty: from (x, z) on the bank, `length` metres straight out along (dx, dz) over the water. */
export interface Jetty { x: number; z: number; dx: number; dz: number; length: number; realm: RealmId }
/** Half the width of a jetty's deck, how high it stands over the water, and how far it runs back onto the bank. */
export const JETTY = { half: 1.05, deck: 0.5, ashore: 0.6 };

/** A hot spring: a pool `r` metres to the foot of its lip. */
export interface Spring { x: number; z: number; r: number; seed: number }

export class Geo {
  readonly seed: number;
  /** Jetties people can walk out on. The world plans them once everything else has its place (`game/jetties.ts`). */
  jetties: Jetty[] = [];
  /** Hroth's hot springs. The world plans them with the jetties (`game/springs.ts`); the ground is painted round them. */
  springs: Spring[] = [];
  private siteH = new Map<string, number>();
  constructor(seed: number) {
    this.seed = seed;
    for (const s of SITES) this.siteH.set(s.id, Math.max(3.5, this.raw(s.x, s.z)));
  }

  /** Mountain ridge strength between home realms and at the world edge, 0..1. */
  ridge(x: number, z: number): number {
    const r = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    let d = 1e9;
    for (const b of BOUNDARIES) d = Math.min(d, Math.abs(angDiff(a, b)) * r);
    const wob = (fbm(x / 90, z / 90, this.seed + 55) - 0.5) * 50;
    const between = smoothstep(80, 18, d + wob) * smoothstep(FRONTIER_R - 40, FRONTIER_R + 60, r);
    const edge = smoothstep(WORLD_R - 120, WORLD_R - 10, r + wob * 0.6);
    return Math.max(between, edge);
  }

  raw(x: number, z: number): number {
    const s = this.seed;
    const r = Math.hypot(x, z);
    const n = fbm(x / 320 + 13.1, z / 320 - 7.7, s);
    const detail = fbm(x / 55, z / 55, s + 7) - 0.5;
    const sector = sectorOf(x, z);
    const home = smoothstep(FRONTIER_R - 30, FRONTIER_R + 50, r);
    let hillAmp = 38;
    if (sector === 2) hillAmp = lerp(38, 54, home);
    if (sector === 1) hillAmp = lerp(38, 30, home);
    let h = 5 + (n - 0.47) * hillAmp + detail * 6;
    const rg = this.ridge(x, z);
    const peaks = fbm(x / 40, z / 40, s + 33);
    h = lerp(h, 70 + peaks * 70, rg);
    return h + this.summit(x, z, rg);
  }

  /**
   * What summits add to a range: only where the ridge is nearly full, so the slopes heroes run on
   * stay put. Broad noise picks which stretches of a range stand high (the massifs); between them
   * the crest stays as low as before, a saddle. Folded noise sharpens each massif into arêtes and
   * peaks. `raw` minus this is the ground as it was before summits, which things scattered with
   * dice use to decide, so that every throw falls where it always did.
   */
  summit(x: number, z: number, rg = this.ridge(x, z)): number {
    const rise = smoothstep(0.7, 1, rg);
    if (rise <= 0) return 0;
    const s = this.seed;
    const massif = smoothstep(0.35, 0.7, fbm(x / 260 + 4.2, z / 260 - 9.1, s + 71, 3));
    const arete = 1 - Math.abs(2 * fbm(x / 110, z / 110, s + 87, 3) - 1);
    return rise * massif * (40 + 45 * arete * arete);
  }

  height(x: number, z: number): number {
    // the Shattered Isles, far west of the rim: their own ground and sea bed (isles.ts)
    if (inIsles(x, z)) return isleHeight(x, z, this.seed);
    if (x > DUNGEON_X - 300) {
      // dungeons, far past the world's edge: a stone floor, level unless its plan raises, sinks or slopes it
      const d = dungeonAt(x, z);
      return d?.floors ? DUNGEON_FLOOR + floorAt(d, x, z) : DUNGEON_FLOOR;
    }
    let h = this.raw(x, z);
    for (const s of SITES) {
      const dx = x - s.x, dz = z - s.z;
      if (Math.abs(dx) > s.flat + 40 || Math.abs(dz) > s.flat + 40) continue;
      const d = Math.hypot(dx, dz);
      const t = 1 - smoothstep(s.flat * 0.75, s.flat + 30, d);
      if (t > 0) h = lerp(h, this.siteH.get(s.id)!, t);
    }
    // Roads sit a little above water and smooth the ground they cross.
    const rd = roadDist(x, z);
    if (rd < 14) {
      const t = 1 - smoothstep(3, 14, rd);
      h = lerp(h, Math.max(h, 1.2), t);
    }
    return h;
  }

  /** Height you stand at: the ground, the deck of a jetty, or the water's surface when wading. */
  standY(x: number, z: number): number {
    if (x > DUNGEON_X - 300) return this.height(x, z); // no water underground, however deep a crypt is sunk
    const y = Math.max(this.height(x, z), WATER_Y - 0.9);
    return this.onDeck(x, z) ? Math.max(y, WATER_Y + JETTY.deck) : y;
  }

  /** Whether this point is on the deck of a jetty. */
  onDeck(x: number, z: number): boolean {
    for (const j of this.jetties) {
      const rx = x - j.x, rz = z - j.z;
      if (Math.abs(rx) > 16 || Math.abs(rz) > 16) continue;
      const along = rx * j.dx + rz * j.dz, across = rz * j.dx - rx * j.dz;
      if (along >= -JETTY.ashore && along <= j.length && Math.abs(across) <= JETTY.half) return true;
    }
    return false;
  }

  zoneAt(x: number, z: number): Zone {
    if (inIsles(x, z)) return { kind: 'isles', realm: -1, name: isleArea(x, z), level: ISLES_LEVEL };
    const dg = dungeonAt(x, z);
    if (dg) return { kind: 'dungeon', realm: dg.realm, name: dg.name, level: dg.levels[1] };
    const r = Math.hypot(x, z);
    if (r < FRONTIER_R) return { kind: 'frontier', realm: -1, name: 'The Frontier', level: 18 };
    const realm = sectorOf(x, z);
    const def = REALM_DEFS[realm];
    const t = siteById(`town${realm}`);
    const d = Math.hypot(x - t.x, z - t.z);
    if (r < GATE_R + 40 && Math.abs(r - GATE_R) < 60 && d > 300) {
      return { kind: 'home', realm, name: `${def.gate} Approach`, level: 18 };
    }
    if (reachesAt(x, z) !== null) return { kind: 'home', realm, name: cap(def.reaches), level: REACHES_LEVELS[1] - 1, reaches: true };
    const level = homeLevel(d);
    const name = level <= 6 ? def.zones[0] : level <= 13 ? def.zones[1] : def.zones[2];
    return { kind: 'home', realm, name: d < 70 ? def.town : name, level };
  }
}

export interface Zone {
  kind: 'frontier' | 'home' | 'dungeon' | 'isles';
  realm: RealmId | -1;
  name: string;
  level: number;
  /** in a homeland's outer reaches */
  reaches?: boolean;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** How far from its town a homeland's outer reaches begin. */
export const REACHES_FROM = 650;
/** The levels of what lives in the reaches: elites a notch above a hero at the cap. */
export const REACHES_LEVELS: [number, number] = [19, 21];
/** The reaches keep this far from roads, from the realm gate, from the frontier's ring and from the world's rim. */
const REACHES_ROAD = 35, REACHES_GATE = 160, REACHES_INNER = GATE_R + 60, REACHES_OUTER = WORLD_R - 70;

/**
 * The homeland whose outer reaches (x, z) is in, or null: the wild flanks of each homeland, beyond
 * `REACHES_FROM` of its town, off the roads and clear of the gate, the war's ring and the world's edge.
 */
export function reachesAt(x: number, z: number): RealmId | null {
  const r = Math.hypot(x, z);
  if (r < REACHES_INNER || r > REACHES_OUTER) return null;
  const realm = sectorOf(x, z);
  const town = siteById(`town${realm}`), gate = siteById(`gate${realm}`);
  if (Math.hypot(x - town.x, z - town.z) < REACHES_FROM) return null;
  if (Math.hypot(x - gate.x, z - gate.z) < REACHES_GATE) return null;
  if (roadDist(x, z) < REACHES_ROAD) return null;
  return realm;
}

/** Monster level by distance from a realm's town. */
export function homeLevel(distFromTown: number): number {
  return clamp(Math.round(1 + (distFromTown - 60) / 27), 1, 19);
}
