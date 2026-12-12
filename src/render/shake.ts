/**
 * A short, small camera shake for the few moments that deserve one: a heavy blow on the hero, a
 * boss's marked ground landing close, a keep gate breaking, a charge rushing past. Trauma adds up
 * to 1 and drains away; the offset goes as its square, so small knocks barely show and big ones
 * die off quickly. The wobble is a few sines, not random, so the same calls give the same shake.
 */

/** How fast the level drains, a second. */
export const SHAKE_DECAY = 1.6;
/** The largest offset: metres sideways and up, and radians of roll. Inside the 0.35 m the camera
 * already keeps from walls (`sight.ts`) and the 0.4 m it keeps underground, so a shake never puts
 * it inside one. */
export const SHAKE_MAX = 0.22, SHAKE_ROLL = (1.1 * Math.PI) / 180;

/** Between -1 and 1: three sines of different speeds, offset by a phase. */
function wobble(t: number, phase: number) {
  return (Math.sin(t * 17 * 2 * Math.PI + phase) * 0.5 + Math.sin(t * 23 * 2 * Math.PI + phase * 2.1) * 0.3 + Math.sin(t * 31 * 2 * Math.PI + phase * 3.7) * 0.2);
}

export class Shake {
  level = 0;
  private t = 0;

  /** More shake, up to the full amount. */
  add(trauma: number) {
    if (trauma > 0) this.level = Math.min(1, this.level + trauma);
  }

  /** Moves the clock on and says how far to push the camera now. */
  update(dt: number): { x: number; y: number; roll: number } {
    this.t += dt;
    this.level = Math.max(0, this.level - SHAKE_DECAY * dt);
    const k = this.level * this.level;
    if (k === 0) return { x: 0, y: 0, roll: 0 };
    return { x: k * SHAKE_MAX * wobble(this.t, 0), y: k * SHAKE_MAX * wobble(this.t, 1.3), roll: k * SHAKE_ROLL * wobble(this.t, 2.6) };
  }
}

/** How much a thing at `d` metres shakes, from `full` at 0 down to nothing at `reach`. */
export const falloff = (full: number, d: number, reach: number) => Math.max(0, full * (1 - d / reach));
