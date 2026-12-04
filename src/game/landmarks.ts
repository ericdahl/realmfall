import { FRONTIER_R, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, type Geo, type RealmId } from './geo';
import { hash2, Rng } from './rng';
import { fieldAt, orchards } from './farmland';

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
