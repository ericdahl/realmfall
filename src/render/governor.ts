/**
 * Keeps the game moving on a machine that cannot draw it at full sharpness: when frames come
 * slowly it draws fewer pixels and lets the browser stretch them, and it goes back up when
 * there is time to spare. The world costs most per pixel, so this is the quickest way to buy
 * frames without taking anything out of the picture.
 */

/** A frame slower than this is one the player feels as a stutter (about 22 a second). */
export const SLOW_MS = 45;
/** A frame at least this quick leaves room to draw more (about 42 a second). */
export const QUICK_MS = 24;
/** The frame time it aims for when it has to cut. */
const AIM_MS = 30;
/** The fewest pixels it will draw, as a share of each side of the full picture. */
export const FLOOR = 0.4;
/** Slow frames in a row, and how long they must last together, before it cuts: one hitch is not a slow machine. */
const SLOW_RUN = 3, SLOW_FOR = 400;
/** Quick frames in a row, and how long they must last together, before it sharpens again. */
const QUICK_RUN = 45, QUICK_FOR = 1500;

export class Governor {
  /** The share of each side of the full picture now drawn: 1 is full sharpness. */
  scale = 1;
  private slow = 0;
  private slowMs = 0;
  private quick = 0;
  private quickMs = 0;

  /** Takes how long the last frame took, in milliseconds; true when the scale has changed. */
  frame(ms: number): boolean {
    if (!(ms > 0)) return false;
    if (ms > SLOW_MS) {
      this.quick = this.quickMs = 0;
      this.slow++;
      this.slowMs += ms;
      if (this.slow < SLOW_RUN || this.slowMs < SLOW_FOR || this.scale <= FLOOR) return false;
      // the cost of a frame goes with its pixels, which go with the square of the scale
      const cut = Math.min(0.85, Math.max(0.5, Math.sqrt(AIM_MS / (this.slowMs / this.slow))));
      this.scale = Math.max(FLOOR, this.scale * cut);
      this.slow = this.slowMs = 0;
      return true;
    }
    this.slow = this.slowMs = 0;
    if (ms > QUICK_MS) {
      this.quick = this.quickMs = 0;
      return false;
    }
    this.quick++;
    this.quickMs += ms;
    if (this.quick < QUICK_RUN || this.quickMs < QUICK_FOR || this.scale >= 1) return false;
    this.scale = Math.min(1, this.scale * 1.15);
    this.quick = this.quickMs = 0;
    return true;
  }

  /** Back to full sharpness, forgetting what it has seen. */
  reset() {
    this.scale = 1;
    this.slow = this.slowMs = this.quick = this.quickMs = 0;
  }
}
