/**
 * What the map and the minimap mark for the Shattered Isles and the way there: the hero's own
 * realm's ferry on the mainland, and on the isles their named places, the landing, the boat home,
 * the cave and the peak. Plain data, so the map, the minimap and the tests agree on what is shown.
 */
import { FERRY_LEVELS, homeFerry } from './ferry';
import { ISLE_POINTS, islesOpen, type IslePointKind } from './isles';
import type { World } from './world';

export type MarkKind = 'ferry' | 'boat' | 'landing' | 'cave' | 'summit' | 'place' | 'boss';

export interface MapMark {
  kind: MarkKind;
  name: string;
  x: number;
  z: number;
  /** the plan point's id (isles.ts), for a mark that is one */
  id?: string;
}

/** The hero's own realm's ferry while ferries sail, or null: a ferry that doesn't sail is never shown. */
export function ferryMark(w: World): MapMark | null {
  if (!islesOpen() || !w.char || !w.ferries.length) return null;
  const f = homeFerry(w.ferries, w.char.realm);
  return f ? { kind: 'ferry', name: `Ferry to the Shattered Isles (${FERRY_LEVELS[0]}–${FERRY_LEVELS[1]})`, x: f.x, z: f.z } : null;
}

const KINDS: Partial<Record<IslePointKind, MarkKind>> = { landing: 'landing', cave: 'cave', summit: 'summit' };

/**
 * Every mark on the isles' chart: each named place of the plan (not the bare trail junctions), and
 * the boat home. `boss` is a roaming boss the party knows of, while it lives; leave it out and none
 * is shown. Nothing marks what lies inside the cave.
 */
export function isleMarks(w: World, boss?: { name: string; x: number; z: number } | null): MapMark[] {
  const out: MapMark[] = [];
  for (const p of ISLE_POINTS) if (p.kind !== 'trail') out.push({ kind: KINDS[p.kind] ?? 'place', name: p.name, x: p.x, z: p.z, id: p.id });
  out.push({ kind: 'boat', name: 'Boat home', x: w.isleDock.boat.x, z: w.isleDock.boat.z });
  if (boss) out.push({ kind: 'boss', name: boss.name, x: boss.x, z: boss.z });
  return out;
}
