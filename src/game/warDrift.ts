/**
 * How the war moved on while nobody was watching. The real war is far too slow to run for the
 * hours a player is away, so a returning player gets a few plausible captures instead: one for
 * every twenty minutes away, the realms that hold least most likely to have taken something, each
 * taking the keep it doesn't hold that lies nearest its own gate.
 */
import { siteById, type RealmId } from './geo';
import type { Rng } from './rng';
import type { Team } from './types';

/** One keep changing hands: its site id, who held it and who took it. */
export interface Flip { keep: string; from: Team; to: Team }

/** Minutes away for each capture, and the most an absence can bring. */
export const DRIFT_MINUTES = 20;
export const DRIFT_MAX = 12;

const REALMS: RealmId[] = [0, 1, 2];

export function driftWar(owners: Record<string, Team>, awayMinutes: number, rng: Rng): { owners: Record<string, Team>; flips: Flip[] } {
  const out = { ...owners };
  const flips: Flip[] = [];
  const n = Math.min(DRIFT_MAX, Math.floor(Math.max(0, awayMinutes) / DRIFT_MINUTES));
  const keeps = Object.keys(out).sort();
  for (let i = 0; i < n; i++) {
    const held = REALMS.map((r) => keeps.filter((k) => out[k] === r).length);
    // fewest keeps weigh 3, the next 2, the most 1; realms holding the same number share a weight
    const levels = [...new Set(held)].sort((a, b) => a - b);
    const takers = REALMS.filter((r) => keeps.some((k) => out[k] !== r));
    if (!takers.length) break;
    const to = rng.weighted(takers, (r) => 3 - levels.indexOf(held[r]));
    const gate = siteById(`gate${to}`);
    let best = '', bestD = Infinity;
    for (const k of keeps) {
      if (out[k] === to) continue;
      const s = siteById(k);
      if (!s) continue;
      const d = Math.hypot(s.x - gate.x, s.z - gate.z);
      if (d < bestD) { bestD = d; best = k; }
    }
    if (!best) break;
    flips.push({ keep: best, from: out[best], to });
    out[best] = to;
  }
  return { owners: out, flips };
}

/** The seed for an absence's captures: the same world and the same save always drift the same way. */
export function driftSeed(worldSeed: number, savedAt: number) {
  let h = Math.imul(worldSeed | 0, 0x9e3779b1) ^ Math.floor(savedAt / 1000);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}
