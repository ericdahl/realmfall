/** Travel slots in metres behind and to the right of the party leader. */
import { dungeonAt, los, walkable } from './dungeon';
import { KEEP_HALF } from './geo';
import { clearWalk, inIsles } from './isles';
import type { Entity } from './types';
import type { World } from './world';

export const FORMATIONS = { close: 'Close', spread: 'Spread', file: 'Single file', guard: 'Guard healer' };
export type Formation = keyof typeof FORMATIONS;
type Slot = readonly [back: number, side: number];

const close: Slot[] = [[3, -2.2], [3, 2.2], [5.5, 0]];
const spread: Slot[] = [[3.5, -7], [3.5, 7], [8, 0]];
const file: Slot[] = [[2.2, 0], [4.4, 0], [6.6, 0]];

function offset(w: World, slot: number): Slot {
  if (w.regrouping) return close[slot];
  switch (w.formation) {
    case 'close': return close[slot];
    case 'spread': return spread[slot];
    case 'file': return file[slot];
    case 'guard': {
      // Protect the first living healer in roster order even after a revive changes IDs.
      const hires = w.companions();
      const healer = w.char!.party.findIndex((m, i) => m.role === 'healer' && hires.some(c => c.slot === i && !c.dead));
      if (healer < 0) return close[slot];
      if (slot === healer) return [4.5, 0];
      const firstGuard = healer === 0 ? 1 : 0;
      return [3.4, slot === firstGuard ? -1.9 : 1.9];
    }
  }
}

/** Narrow up before the opening. Let moveToward route each follower around intervening corners. */
export function formationGoal(w: World, e: Entity, p: Entity) {
  const slot = e.slot ?? 0;
  const c = Math.cos(w.formationFacing), s = Math.sin(w.formationFacing);
  const at = ([back, side]: Slot) => ({ x: p.x - c * back - s * side, z: p.z - s * back + c * side });
  const d = dungeonAt(p.x, p.z), isle = inIsles(p.x, p.z);
  const fits = (g: { x: number; z: number }) => {
    if (d) return walkable(d, g.x, g.z, e.radius) && los(d, p.x, p.z, g.x, g.z);
    if (isle) return inIsles(g.x, g.z) && clearWalk((x, z) => w.geo.height(x, z), p.x, p.z, g.x, g.z, 1);
    return true;
  };
  if (!d && !isle) {
    for (const k of w.keeps) {
      const { u, v } = w.worldToKeep(k.site, p.x, p.z);
      if (Math.abs(u - KEEP_HALF) < 8 && Math.abs(v) < 4) return at(file[slot]);
    }
  }
  const desired = at(offset(w, slot));
  if (fits(desired)) return desired;
  const narrow = at(file[slot]);
  if (fits(narrow)) return narrow;
  // The leader may already be around a bend. Shorten the column until the slot is on this floor.
  for (let back = file[slot][0] - 1; back > 0.5; back--) {
    const g = at([back, 0]);
    if (fits(g)) return g;
  }
  return p;
}
