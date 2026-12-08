import * as THREE from 'three';
import { SHOWER_EVERY, mistAt, rainOver, showerAt } from '../game/weather';

/** The schedule of the weather is the simulation's (`game/weather.ts`), so sight can take it in; here it is drawn. */
export { SHOWER_EVERY, mistAt, rainOver, showerAt };

/**
 * The lowlands' weather. Rain comes in showers on a schedule worked out from the world's clock, so
 * it is the same for everyone and the same every time a test asks. Hroth and the high ground keep
 * their snow (`Life.snowOver`); it does not rain there.
 */

/** Wet ground: every ground material reads it, and the renderer sets it as rain falls and dries. */
export const wetness = { value: 0 };

/** Each frame: the rain eases toward what the sky is doing, and the ground wets fast and dries slowly. */
export function easeWeather(rain: number, target: number, dt: number) {
  return rain + (target - rain) * Math.min(1, dt * 0.35);
}
export function easeWet(wet: number, rain: number, dt: number) {
  return rain > wet ? wet + (rain - wet) * Math.min(1, dt * 0.5) : wet + (rain - wet) * Math.min(1, dt * 0.03);
}

/**
 * How bright a rainbow stands opposite the sun: after rain, while the ground is still wet, by day,
 * and only while the sun is low enough that the bow clears the horizon.
 */
export function rainbowAt(wet: number, rain: number, day: number, sunY: number) {
  if (sunY <= 0.02) return 0;
  const s = THREE.MathUtils.smoothstep;
  // the bow stands 42 degrees from the point opposite the sun: a sun higher than that buries it
  return s(wet, 0.12, 0.5) * (1 - s(rain, 0.08, 0.45)) * day * (1 - s(sunY, 0.48, 0.64));
}

/** A strike's light: a hard pulse, a breath, and a weaker second one. Over in half a second. */
export function flashAt(age: number) {
  if (age < 0 || age > 0.6) return 0;
  return Math.exp(-age * 16) + (age > 0.16 ? 0.55 * Math.exp(-(age - 0.16) * 13) : 0);
}

/** The least and most seconds between strikes in the heaviest rain. */
export const STRIKE_GAP = [9, 26] as const;

/**
 * Thunderstorms in the heaviest part of a shower. Each strike lights the cloud at once and is heard
 * later, the later the farther off it fell. It only decides when: the scene shows the light and the
 * game plays the sound.
 */
export class Storm {
  /** How brightly the cloud is lit this frame, 0 to about 1.5. */
  flash = 0;
  private wait = 5;
  private age = 9;
  private near = 0;
  private thunderIn = -1;

  /**
   * Takes the frame's seconds and how hard it rains; `rand` gives 0..1. Returns how near a strike
   * was (0 far, 1 overhead) on the frame its thunder arrives, otherwise null.
   */
  update(dt: number, rain: number, rand: () => number = Math.random): number | null {
    const heavy = THREE.MathUtils.smoothstep(rain, 0.55, 0.9);
    this.age += dt;
    if (heavy > 0) {
      // the clock to the next strike only runs while it pours
      this.wait -= dt * heavy;
      if (this.wait <= 0 && this.thunderIn < 0) {
        this.wait = STRIKE_GAP[0] + rand() * (STRIKE_GAP[1] - STRIKE_GAP[0]);
        this.near = rand();
        this.age = 0;
        // sound falls behind light by three seconds a kilometre
        this.thunderIn = 0.35 + (1 - this.near) * 5.5;
      }
    }
    this.flash = flashAt(this.age) * (0.4 + 0.6 * this.near);
    if (this.thunderIn >= 0) {
      this.thunderIn -= dt;
      if (this.thunderIn < 0) return this.near;
    }
    return null;
  }
}
