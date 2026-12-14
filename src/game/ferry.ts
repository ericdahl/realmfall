/**
 * The ferries to the Shattered Isles (isles.ts): one departure in each realm and one boat home.
 *
 * A realm's departure is the jetty nearest its town (jetties.ts plans them nearest first) that
 * stands in its home country, not out on the frontier, and its boat flies a pennant. A seed whose realm has no jetty puts a ferry post at the edge of town
 * instead, so every realm always has a way out. The boat home is moored off Ashfall Landing, where
 * every party comes ashore and every fallen hero on the isles wakes.
 *
 * It rolls no dice: the same land and jetties give the same ferries. The map reads them from here.
 */
import { REALM_DEFS, TOWN_ARRIVE, WATER_Y, siteById, type Geo, type Jetty, type RealmId } from './geo';
import { isleHeight, islePoint, ISLES } from './isles';

/** The levels the isles are meant for, shown wherever a ferry is offered. */
export const FERRY_LEVELS: [number, number] = [18, 20];
/** How near a departure or the boat home a hero must stand to board. */
export const FERRY_REACH = 7;

export interface Ferry {
  realm: RealmId;
  /** where a hero stands to board: the jetty's deck, or the ferry post */
  x: number;
  z: number;
  /** where a party coming home steps ashore, and the way it faces: inland */
  home: { x: number; z: number; facing: number };
  /** the jetty whose boat is the ferry; null where the seed gave this realm none */
  jetty: Jetty | null;
}

/** Each realm's departure for the isles, in realm order. */
export function planFerries(geo: Geo, jetties: Jetty[] = geo.jetties): Ferry[] {
  return REALM_DEFS.map((r) => {
    // a party sailing home lands in its own country, never out where the war is
    const j = jetties.find((o) => o.realm === r.id && geo.zoneAt(o.x - o.dx * 4, o.z - o.dz * 4).kind === 'home');
    if (j) {
      // board halfway out along the deck; come home on the bank behind it, facing inland
      const at = j.length * 0.5;
      return { realm: r.id, x: j.x + j.dx * at, z: j.z + j.dz * at, home: { x: j.x - j.dx * 4, z: j.z - j.dz * 4, facing: Math.atan2(-j.dz, -j.dx) }, jetty: j };
    }
    // no jetty: a post beside the road into town, a few strides to the right of where travellers arrive
    const t = siteById(`town${r.id}`), side = t.facing + Math.PI / 2;
    const x = t.x + Math.cos(t.facing) * TOWN_ARRIVE + Math.cos(side) * 7, z = t.z + Math.sin(t.facing) * TOWN_ARRIVE + Math.sin(side) * 7;
    return { realm: r.id, x, z, home: { x: x + Math.cos(t.facing) * 2, z: z + Math.sin(t.facing) * 2, facing: t.facing }, jetty: null };
  });
}

/** The ferry a hero of this realm sails home to. */
export function homeFerry(ferries: Ferry[], realm: RealmId): Ferry {
  return ferries.find((f) => f.realm === realm)!;
}

export interface IsleDock {
  /** where a hero stands to board, at the water's edge below the landing */
  x: number;
  z: number;
  /** where the boat rides, in water deep enough to float it, and the way its bow points: out to sea */
  boat: { x: number; z: number; heading: number };
}

/**
 * The boat home: down the beach from Ashfall Landing toward the bay, moored where the water first
 * runs deep. On any seed it lies a short walk from where parties land.
 */
export function isleDock(seed: number): IsleDock {
  const land = islePoint('landing');
  // the landing's bay lies a little west of south of it (isles.ts, BAYS[0])
  const bay = { x: ISLES.x - 172, z: ISLES.z + 150 };
  const len = Math.hypot(bay.x - land.x, bay.z - land.z), dx = (bay.x - land.x) / len, dz = (bay.z - land.z) / len;
  let edge = -1, deep = -1;
  for (let t = 0; t <= 80; t += 0.5) {
    const h = isleHeight(land.x + dx * t, land.z + dz * t, seed);
    if (edge < 0 && h < WATER_Y + 0.3) edge = t;
    if (h < WATER_Y - 1.1) { deep = t; break; }
  }
  if (edge < 0) edge = 18;
  if (deep < 0) deep = edge + 6;
  const at = Math.max(0, edge - 1.5);
  return { x: land.x + dx * at, z: land.z + dz * at, boat: { x: land.x + dx * (deep + 2), z: land.z + dz * (deep + 2), heading: Math.atan2(-dz, dx) } };
}
