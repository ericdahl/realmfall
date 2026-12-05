import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, type Geo, type RealmId } from './geo';
import { hash2, Rng } from './rng';
import { BARN, MILL_FOOT, STEAD, fieldAt, orchards, type Farm } from './farmland';

export type RuinKind = 'tower' | 'chapel' | 'aqueduct' | 'colonnade' | 'colossus';
/** A ruin: what it is, whose land it is on (-1 in the frontier), where, and which way it is turned. */
export interface Ruin { kind: RuinKind; realm: RealmId | -1; x: number; z: number; turn: number; seed: number }

/** How far a ruin of each kind reaches from its middle: trees keep off this much ground. */
export const RUIN_REACH: Record<RuinKind, number> = { tower: 8, chapel: 9.5, aqueduct: 13, colonnade: 10, colossus: 12 };
/** How many stand in each homeland and in the frontier, and how far apart at least. */
export const RUINS = { home: 5, frontier: 5, apart: 130, road: 26 };
/** What each land builds its ruins of, in the order a seed deals them out. */
const KINDS: Record<number, RuinKind[]> = {
  [-1]: ['colonnade', 'aqueduct', 'tower', 'colossus', 'chapel'],
  0: ['chapel', 'tower', 'aqueduct', 'colonnade', 'tower'],
  1: ['aqueduct', 'colonnade', 'chapel', 'tower', 'colonnade'],
  2: ['colossus', 'tower', 'colonnade', 'chapel', 'colossus'],
};

/**
 * Where the ruins stand. Each land is tried at a fixed run of seeded spots and keeps the first
 * that fit: dry, level across the ruin's whole reach, below the high crags, and clear of roads,
 * towns, gates, keeps, fields, orchards, each other and whatever `avoid` lists (camps, farms,
 * dungeon doors, jetties).
 */
export function planRuins(geo: Geo, avoid: { x: number; z: number; r?: number }[] = []): Ruin[] {
  const out: Ruin[] = [], groves = orchards();
  const fits = (x: number, z: number, reach: number) => {
    if (roadDist(x, z) < RUINS.road + reach) return false;
    for (const s of SITES) if (Math.hypot(x - s.x, z - s.z) < s.flat + reach + 45) return false;
    for (const g of groves) if (Math.hypot(x - g.x, z - g.z) < reach + 34) return false;
    for (const a of avoid) if (Math.hypot(x - a.x, z - a.z) < reach + (a.r ?? 10)) return false;
    for (const o of out) if (Math.hypot(x - o.x, z - o.z) < RUINS.apart) return false;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 25; k++) {
      // the middle, a ring half way out, and a closer-set ring just past the edge
      const rad = k === 0 ? 0 : k < 9 ? reach * 0.5 : reach + 2, a = (k / (k < 9 ? 8 : 16)) * Math.PI * 2;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad, h = geo.height(px, pz);
      lo = Math.min(lo, h); hi = Math.max(hi, h);
      if (fieldAt(geo, px, pz) || geo.ridge(px, pz) > 0.16) return false;
    }
    return lo > WATER_Y + 1.1 && hi < 30 && hi - lo < 1.7;
  };
  const lands: { realm: RealmId | -1; want: number; at: (k: number) => [number, number] }[] = [
    ...REALM_DEFS.map((r) => ({
      realm: r.id, want: RUINS.home,
      at: (k: number): [number, number] => {
        const a = r.angle + (hash2(k, r.id, geo.seed + 811) - 0.5) * 1.9, rad = FRONTIER_R + 70 + hash2(k, r.id, geo.seed + 812) * (WORLD_R - 190 - FRONTIER_R);
        return [Math.cos(a) * rad, Math.sin(a) * rad];
      },
    })),
    {
      realm: -1 as const, want: RUINS.frontier,
      at: (k: number): [number, number] => {
        const a = hash2(k, 7, geo.seed + 813) * Math.PI * 2, rad = 90 + hash2(k, 7, geo.seed + 814) * (FRONTIER_R - 150);
        return [Math.cos(a) * rad, Math.sin(a) * rad];
      },
    },
  ];
  for (const land of lands) {
    let got = 0;
    for (let k = 0; k < 900 && got < land.want; k++) {
      const [x, z] = land.at(k), kind = KINDS[land.realm][got];
      if (!fits(x, z, RUIN_REACH[kind])) continue;
      out.push({ kind, realm: land.realm, x, z, turn: hash2(k, 3, geo.seed + 815) * Math.PI * 2, seed: 1000 + out.length * 37 });
      got++;
    }
  }
  return out;
}

const places: Record<number, string[]> = {
  0: ['Aldric', 'Westmere', 'Lumen', 'Fairholt', 'High Downs'],
  1: ['White Ash', 'Hazelwood', 'Gloaming', 'Willowmere', 'Thornvale'],
  2: ['Frostholm', 'Skadi', 'White Fell', 'Wintermere', 'Rimewatch'],
  [-1]: ['Black March', 'Grey Vale', 'Red Ford', 'Seven Oaks', 'Ashfield'],
};
const monuments: Record<RuinKind, string> = {
  tower: 'Broken Watch', chapel: 'Lost Chapel', aqueduct: 'Drowned Arches',
  colonnade: 'Nine Pillars', colossus: 'Fallen King',
};

/** Draw place names without replacement from a separate stream; names never change combat rolls. */
export function nameRuins(ruins: Ruin[], seed: number) {
  const rng = new Rng(seed);
  const remaining = new Map<number, string[]>();
  return ruins.map((ruin, index) => {
    const names = remaining.get(ruin.realm) ?? [...places[ruin.realm]];
    remaining.set(ruin.realm, names);
    const [place] = names.splice(rng.int(0, names.length-1), 1);
    return { ...ruin, id: 'ruin-' + index, name: 'The ' + monuments[ruin.kind] + ' of ' + place };
  });
}

// ---------- solid ground: the walls a mover can't pass ----------

/** The ruins' measurements, shared with the renderer (`src/render/ruins.ts`) that builds them. */
/** A round tower: wall from R - T to about R + 0.3 at the foot, in SEGS wedges; the breach is wedge 0 and 1. */
export const TOWER = { R: 3.3, T: 0.75, SEGS: 20 };
/** A chapel: W across, L long, walls T thick; the east gable at -z, the west door (DOOR wide) at +z. */
export const CHAPEL = { W: 6.6, L: 12, T: 0.7, DOOR: 3.6 };
/** An aqueduct: five piers PIER wide and DEEP through, GAP apart, in a row along x. */
export const AQUEDUCT = { GAP: 4.6, PIER: 1.35, DEEP: 1.7, PIERS: 5 };
/** A colonnade: N columns PITCH apart along x; one, chosen by the seed, has fallen. */
export const COLONNADE = { N: 6, PITCH: 2.5 };
/**
 * How high a tower's wall still stands at joint `b` round it: nothing at the breach (the first
 * wedge), tallest across from it and a little round, and ragged all the way.
 */
export function towerEdge(b: number, seed: number) {
  const { SEGS } = TOWER, PEAK = 12, t = ((b % SEGS) + SEGS) % SEGS;
  if (t < 2) return 0.3 + t * 0.35;
  const up = Math.max(0, 1 - Math.abs(t - PEAK) / (t < PEAK ? PEAK - 1 : SEGS + 0.6 - PEAK));
  return 0.9 + Math.pow(up, 1.3) * 8.2 + (hash2(t, 1, seed) - 0.5) * 1.1;
}
/** How many drums a standing column of a colonnade keeps (WHOLE when it is whole), and how tall that stands. */
export const COLUMN = { WHOLE: 5, DRUM: 0.9, BASE: 0.84 };
export const columnDrums = (i: number, seed: number) => hash2(i, 2, seed) < 0.42 ? 1 + Math.floor(hash2(i, 3, seed) * 3) : COLUMN.WHOLE;
/** Which of a colonnade's columns has fallen. */
export const fallenColumn = (seed: number) => 1 + Math.floor(hash2(seed, 1, 71) * (COLONNADE.N - 2));

/**
 * A wall line in the world, and how far beyond the mover's own radius it keeps one off the line:
 * half the wall's thickness, more or less. The keeps and houses keep 0.9.
 */
export interface Wall { ax: number; az: number; bx: number; bz: number; pad: number; /** how high it stands (for the camera) */ h: number; /** how thick */ t: number }

/**
 * Something solid in the country: its walls, a circle round all of them for going round it, and,
 * for those with an inside to stand in (a tower, a chapel, a barn), which ground is inside, the way
 * in, and the spot just outside it. Movers steer by this (`World.route`); `walls` is what stops them.
 */
export interface Obstacle {
  x: number; z: number;
  /** a circle round every wall, with room for a mover to pass outside it */
  r: number;
  walls: Wall[];
  inside?: (x: number, z: number) => boolean;
  /** just inside the way in, and just outside it */
  door?: { x: number; z: number };
  entry?: { x: number; z: number };
}

type Frame = (lx: number, lz: number) => { x: number; z: number };
/** A ruin's frame, as the renderer turns it: `rotateY(turn)` takes local +x to (cos, -sin). */
const ruinFrame = (r: Ruin): Frame => {
  const cs = Math.cos(r.turn), sn = Math.sin(r.turn);
  return (lx, lz) => ({ x: r.x + lx * cs + lz * sn, z: r.z - lx * sn + lz * cs });
};

/** A wall in a frame: its two ends, its pad and its height. */
type Line = [number, number, number, number, number, number];

function build(at: Frame, centre: { x: number; z: number }, lines: Line[], room?: (lx: number, lz: number) => boolean, door?: [number, number], entry?: [number, number], local?: (x: number, z: number) => { lx: number; lz: number }): Obstacle {
  const walls = lines.map(([ax, az, bx, bz, pad, h]) => { const a = at(ax, az), b = at(bx, bz); return { ax: a.x, az: a.z, bx: b.x, bz: b.z, pad, h, t: pad * 2 }; });
  let r = 0;
  for (const w of walls) r = Math.max(r, Math.hypot(w.ax - centre.x, w.az - centre.z) + w.pad, Math.hypot(w.bx - centre.x, w.bz - centre.z) + w.pad);
  const o: Obstacle = { x: centre.x, z: centre.z, r: r + 0.8, walls };
  if (room && local) o.inside = (x, z) => { const p = local(x, z); return room(p.lx, p.lz); };
  if (door) o.door = at(door[0], door[1]);
  if (entry) o.entry = at(entry[0], entry[1]);
  return o;
}

/** Undoes a frame: a world point in the frame's local terms, for a frame turned `turn` the renderer's way. */
const ruinLocal = (r: Ruin) => {
  const cs = Math.cos(r.turn), sn = Math.sin(r.turn);
  return (x: number, z: number) => { const dx = x - r.x, dz = z - r.z; return { lx: dx * cs - dz * sn, lz: dx * sn + dz * cs }; };
};

/** A box's four sides, centred at (cx, cz), hx by hz, turned `rot` within the frame. */
function box(cx: number, cz: number, hx: number, hz: number, pad: number, h: number, rot = 0): Line[] {
  const cs = Math.cos(rot), sn = Math.sin(rot);
  const p = (u: number, v: number) => [cx + u * cs + v * sn, cz - u * sn + v * cs];
  const q = [p(-hx, -hz), p(hx, -hz), p(hx, hz), p(-hx, hz)];
  return q.map((a, i) => [a[0], a[1], q[(i + 1) % 4][0], q[(i + 1) % 4][1], pad, h]);
}

/** What stops a mover at a ruin. */
export function ruinObstacle(r: Ruin): Obstacle {
  const at = ruinFrame(r), local = ruinLocal(r), centre = { x: r.x, z: r.z };
  switch (r.kind) {
    case 'tower': {
      // the wall's wedges, through the middle of the wall, open across the breach (wedges 0 and 1);
      // the two beside it stop short by the wall's half thickness, so the gap is as wide as drawn
      const { R, T, SEGS } = TOWER, mid = R - T / 2 + 0.15, pad = 0.5, trim = pad / mid, lines: Line[] = [];
      for (let k = 2; k < SEGS; k++) {
        const a0 = (k / SEGS) * Math.PI * 2 + (k === 2 ? trim : 0), a1 = ((k + 1) / SEGS) * Math.PI * 2 - (k === SEGS - 1 ? trim : 0);
        // as high as the lower end of the wedge
        const h = Math.min(towerEdge(k, r.seed), towerEdge(k + 1, r.seed));
        lines.push([Math.cos(a0) * mid, Math.sin(a0) * mid, Math.cos(a1) * mid, Math.sin(a1) * mid, pad, h]);
      }
      const gate = (Math.PI * 2 * 1) / SEGS; // the breach's middle
      return build(at, centre, lines, (x, z) => Math.hypot(x, z) < R - T, [Math.cos(gate) * (R - T - 0.8), Math.sin(gate) * (R - T - 0.8)], [Math.cos(gate) * (R + 2), Math.sin(gate) * (R + 2)], local);
    }
    case 'chapel': {
      const { W, L, T, DOOR } = CHAPEL, hx = W / 2, hz = L / 2, pad = T / 2 + 0.05;
      return build(at, centre, [
        [-hx, -hz, hx, -hz, pad, 4.6], // the east gable
        [-hx, -hz, -hx, hz, pad, 0.9], [hx, -hz, hx, hz, pad, 0.9], // the side walls, sills and all (the lowest length 0.9 m)
        [-hx, hz, -DOOR / 2, hz, pad, 2.3], [DOOR / 2, hz, hx, hz, pad, 2.3], // the west front, either side of the door
      ], (x, z) => Math.abs(x) < hx - T && Math.abs(z) < hz - T, [0, hz - 1.2], [0, hz + 2.2], local);
    }
    case 'aqueduct': {
      const { GAP, PIER, DEEP, PIERS } = AQUEDUCT, pitch = GAP + PIER, lines: Line[] = [];
      // each pier on its plinth, with the arches' span between them left open; the last has fallen to a stump
      for (let i = 0; i < PIERS; i++) lines.push(...box(-pitch * 2 + i * pitch, 0, (PIER + 0.3) / 2, (DEEP + 0.3) / 2, 0.05, i === PIERS - 1 ? 1.3 : 3.3));
      return build(at, centre, lines);
    }
    case 'colonnade': {
      const { N, PITCH } = COLONNADE, x0 = -((N - 1) * PITCH) / 2, fell = fallenColumn(r.seed), lines: Line[] = [];
      // a short cross at each column still standing, so there is room to walk between them
      for (let i = 0; i < N; i++) {
        if (i === fell) continue;
        const x = x0 + i * PITCH, h = COLUMN.BASE + 0.2 + columnDrums(i, r.seed) * COLUMN.DRUM;
        lines.push([x - 0.3, 0, x + 0.3, 0, 0.25, h], [x, -0.3, x, 0.3, 0.25, h]);
      }
      return build(at, centre, lines);
    }
    case 'colossus':
      // the plinth with the feet on it, the trunk where it lies, and the head beside it
      return build(at, centre, [...box(0, 0, 2.6, 2.0, 0.1, 1.4), ...box(0.6, 6.4, 2.3, 2.5, 0.1, 1.5, 0.45), ...box(-4.6, 5.4, 1.1, 1.1, 0.1, 2)]);
  }
}

/** What stops a mover at a farm: its mill, solid all round, and its barn, open at the door. */
export function farmObstacles(f: Farm): Obstacle[] {
  const cs = Math.cos(f.face), sn = Math.sin(f.face);
  const farm: Frame = (lx, lz) => ({ x: f.x + lx * cs - lz * sn, z: f.z + lx * sn + lz * cs });
  const r = MILL_FOOT[f.realm], n = 8, ring: Line[] = [];
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    ring.push([Math.cos(a0) * r, Math.sin(a0) * r, Math.cos(a1) * r, Math.sin(a1) * r, 0.15, 7]);
  }
  const mill = build(farm, farm(0, 0), ring);
  // the barn stands at STEAD.barn, turned the renderer's way (`rotateY(turn - face)` about its own foot)
  const B = STEAD.barn, foot = farm(B.x, B.z), t = B.turn - f.face, bc = Math.cos(t), bs = Math.sin(t);
  const barnAt: Frame = (lx, lz) => ({ x: foot.x + lx * bc + lz * bs, z: foot.z - lx * bs + lz * bc });
  const barnLocal = (x: number, z: number) => { const dx = x - foot.x, dz = z - foot.z; return { lx: dx * bc - dz * bs, lz: dx * bs + dz * bc }; };
  const { w, d, door } = BARN, hx = w / 2, hz = d / 2, pad = 0.2;
  const barn = build(barnAt, foot, [
    [-hx, -hz, hx, -hz, pad, 3.7], [-hx, hz, hx, hz, pad, 3.7], [-hx, -hz, -hx, hz, pad, 3.7],
    [hx, -hz, hx, -door / 2, pad, 3.7], [hx, door / 2, hx, hz, pad, 3.7],
  ], (x, z) => Math.abs(x) < hx - 0.3 && Math.abs(z) < hz - 0.3, [hx - 1.2, 0], [hx + 2.2, 0], barnLocal);
  return [mill, barn];
}

/** The wall lines of a ruin or farm building, in the world: what `World` adds to its segments. */
export function footprint(thing: Ruin | Farm): Wall[] {
  return 'kind' in thing ? ruinObstacle(thing).walls : farmObstacles(thing).flatMap((o) => o.walls);
}
