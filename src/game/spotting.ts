import type { Entity, Team } from './types';
import type { World } from './world';

/** How far anyone sees an enemy, in metres. */
export const SIGHT_R = 90;
/** Eyes and heads above the feet, and a lookout's eyes above a keep's ground. */
export const EYE = 1.6;
export const KEEP_EYE = 14;
/** How long the last place an enemy was seen stays marked, in seconds. */
export const LAST_SEEN = 20;
/** Seconds between looks round: spotting runs a few times a second, not every frame. */
export const SPOT_EVERY = 0.25;

/** Someone of another realm: monsters, townsfolk and doors are not looked out for. */
export const isEnemy = (realm: Team, e: Entity) =>
  !e.dead && e.realm !== realm && e.kind !== 'mob' && e.kind !== 'npc' && e.kind !== 'door';

export interface LastSeen { id: number; x: number; z: number; t: number }

/** The enemies a realm's side can see round one spot, and where those it lost sight of were last seen. */
export class Spotter {
  private seen = new Map<number, { x: number; z: number }>();
  private lost = new Map<number, LastSeen>();
  private at = -Infinity;

  update(w: World, realm: Team, x: number, z: number, r: number) {
    if (w.t >= this.at && w.t - this.at < SPOT_EVERY) return;
    this.at = w.t;
    const now = new Map<number, { x: number; z: number }>();
    w.near(x, z, r, (e) => {
      if (isEnemy(realm, e) && w.spotted(realm, e)) now.set(e.id, { x: e.x, z: e.z });
    });
    for (const [id, at] of this.seen) if (!now.has(id) && !w.get(id)?.dead) this.lost.set(id, { id, ...at, t: w.t });
    for (const [id, s] of this.lost) if (now.has(id) || w.t - s.t >= LAST_SEEN) this.lost.delete(id);
    this.seen = now;
  }

  shows(e: Entity) {
    return this.seen.has(e.id);
  }

  /** The last-seen marks, each with how much of it is left, from 1 when it was lost down to 0. */
  marks(t: number) {
    return [...this.lost.values()].map((s) => ({ ...s, fade: Math.max(0, 1 - (t - s.t) / LAST_SEEN) })).filter((m) => m.fade > 0);
  }
}
