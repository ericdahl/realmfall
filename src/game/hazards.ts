/**
 * Boss telegraphs: a marked patch of ground, a warning while it fills, then the blow.
 * Shapes and the geometry the simulation, the companions and the renderer share. No DOM.
 */
import type { EffectDef } from './data';

export type HazardShape =
  /** a disc */
  | { kind: 'circle'; x: number; z: number; r: number }
  /** a lane from (x, z) along `dir`, `len` long and `half` either side */
  | { kind: 'line'; x: number; z: number; dir: number; len: number; half: number }
  /** a wedge from (x, z) along `dir`, `len` long, `arc` either side (radians) */
  | { kind: 'cone'; x: number; z: number; dir: number; len: number; arc: number };

export interface Hazard {
  id: number;
  /** who made it; it goes when they die, unless it was poured for a keep */
  boss: number;
  /**
   * poured from a keep's walls (siege.ts): it catches whoever is hostile to the keep's holder, not to
   * its maker, and it lands even if the one who poured it has fallen
   */
  keep?: number;
  /** the ability it belongs to, for the log and the look */
  ab: string;
  shape: HazardShape;
  /** warned, then struck (a moment for the flash), or left burning */
  stage: 'warning' | 'struck' | 'burning';
  /** when the warning began and when the current stage ends */
  start: number;
  until: number;
  /** the height of the ground it is drawn on */
  y: number;
  /** burning ground: when it next scorches whoever stands in it */
  tickAt?: number;
  /** the blow: a share of each victim's health, its school, and what it leaves on them */
  dmg: number;
  school: string;
  effect?: EffectDef;
  /** ground left burning after the blow: how long, and the share of health it takes each second */
  burn?: { dur: number; dps: number };
  /** a hazard that follows its victim until this time, then holds still (a charge's lane) */
  follow?: { id: number; until: number };
  /**
   * Marks that ask for something other than stepping out (everyone else steps out of the rest):
   * knell, a corpse the bell will raise; gaze, the one a stare will dread unless they get out of sight;
   * grave, a grave that opens unless someone stands on it; thorns, a snare that briars whoever it
   * catches (cut them free); wisp, a wisp the boss will feed on (kill it); mirror, a Pale Seer, real or not;
   * restless, the grave of a restless monster (a Heroic challenge), which the party must hold for a
   * whole second. A restless grave's maker is the fallen monster itself, so it outlasts its maker.
   */
  rule?: 'knell' | 'gaze' | 'grave' | 'thorns' | 'wisp' | 'mirror' | 'restless';
  /** a restless grave: since when one of the party has stood on it without a break */
  heldSince?: number;
  /**
   * spiteful ground (a Heroic challenge): left where a spiteful monster fell, so it outlasts its
   * maker. It hurts only the living of the party standing on its own level, and anyone standing
   * where two overlap is hurt once a pulse, not twice.
   */
  spite?: boolean;
  /** the corpse a knell raises, the one a gaze or a snare has fallen on, the wisp fed on, or the Seer */
  who?: number;
  /** goes if its maker's cast is broken off */
  cast?: boolean;
}

/** Ground to get out of: a mark that asks for something else is answered some other way. */
export const shun = (h: Hazard) => !h.rule && h.stage !== 'struck';

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Whether a point (with a body `pad` wide) stands in the shape. */
export function inside(s: HazardShape, p: { x: number; z: number }, pad = 0): boolean {
  const dx = p.x - s.x, dz = p.z - s.z;
  if (s.kind === 'circle') return Math.hypot(dx, dz) < s.r + pad;
  const along = dx * Math.cos(s.dir) + dz * Math.sin(s.dir);
  if (s.kind === 'line') {
    const across = -dx * Math.sin(s.dir) + dz * Math.cos(s.dir);
    return along > -pad && along < s.len + pad && Math.abs(across) < s.half + pad;
  }
  const d = Math.hypot(dx, dz);
  if (d > s.len + pad) return false;
  if (d < pad + 0.5) return true;
  return Math.abs(wrap(Math.atan2(dz, dx) - s.dir)) < s.arc + Math.asin(Math.min(1, pad / d));
}

/** The nearest point at least `margin` outside the shape: where to step to get clear. */
export function exit(s: HazardShape, p: { x: number; z: number }, margin = 1.5): { x: number; z: number } {
  const dx = p.x - s.x, dz = p.z - s.z;
  if (s.kind === 'circle') {
    // straight out from the middle; from the very middle, any way will do
    const d = Math.hypot(dx, dz);
    const [ux, uz] = d > 0.01 ? [dx / d, dz / d] : [1, 0];
    return { x: s.x + ux * (s.r + margin), z: s.z + uz * (s.r + margin) };
  }
  if (s.kind === 'line') {
    // straight out the nearer side
    const across = -dx * Math.sin(s.dir) + dz * Math.cos(s.dir);
    const side = across >= 0 ? 1 : -1;
    const step = s.half + margin - Math.abs(across);
    return { x: p.x - Math.sin(s.dir) * side * step, z: p.z + Math.cos(s.dir) * side * step };
  }
  // a cone: turn out past the nearer edge, at the same distance (or behind the breather)
  const d = Math.hypot(dx, dz);
  const off = wrap(Math.atan2(dz, dx) - s.dir);
  const a = s.dir + (off >= 0 ? 1 : -1) * (s.arc + Math.atan2(margin, Math.max(d, 2)) + 0.15);
  const r = Math.max(d, 2.5);
  return { x: s.x + Math.cos(a) * r, z: s.z + Math.sin(a) * r };
}
