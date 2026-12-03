import * as THREE from 'three';
import { sectorOf, type Geo } from '../game/geo';

/**
 * The lowlands' weather. Rain comes in showers on a schedule worked out from the world's clock, so
 * it is the same for everyone and the same every time a test asks. Hroth and the high ground keep
 * their snow (`Life.snowOver`); it does not rain there.
 */

/** A shower can begin every this many seconds; about one chance in three comes to something. */
export const SHOWER_EVERY = 560;

/** How hard it is raining over the lowlands at a time on the world's clock, 0 (fair) to 1 (pouring). */
export function showerAt(t: number) {
  // two slow swells beat against each other: where both run high the cloud closes and it rains
  const swell = Math.sin((t * Math.PI * 2) / SHOWER_EVERY - 1.2) * Math.sin((t * Math.PI * 2) / (SHOWER_EVERY * 2.37) + 0.9);
  return THREE.MathUtils.smoothstep(swell, 0.5, 0.85);
}

/** How much of a shower reaches a place: all of it on low ground, none in Hroth or up where it snows. */
export function rainOver(geo: Geo, x: number, z: number) {
  if (sectorOf(x, z) === 2) return 0;
  return 1 - THREE.MathUtils.smoothstep(geo.height(x, z), 38, 56);
}

/** Wet ground: every ground material reads it, and the renderer sets it as rain falls and dries. */
export const wetness = { value: 0 };

/** Each frame: the rain eases toward what the sky is doing, and the ground wets fast and dries slowly. */
export function easeWeather(rain: number, target: number, dt: number) {
  return rain + (target - rain) * Math.min(1, dt * 0.35);
}
export function easeWet(wet: number, rain: number, dt: number) {
  return rain > wet ? wet + (rain - wet) * Math.min(1, dt * 0.5) : wet + (rain - wet) * Math.min(1, dt * 0.03);
}
