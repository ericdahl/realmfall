/**
 * The lowlands' weather, as the world's clock schedules it. Rain comes in showers worked out from
 * the clock, so it is the same for everyone and the same every time a test asks, and mist lies in
 * the early morning. Hroth and the high ground keep their snow; it does not rain there.
 * The renderer draws it (`render/weather.ts`); the simulation lets it shorten how far anyone sees.
 */
import { sectorOf, type Geo } from './geo';

export const smoothstep = (x: number, lo: number, hi: number) => {
  if (x <= lo) return 0;
  if (x >= hi) return 1;
  const t = (x - lo) / (hi - lo);
  return t * t * (3 - 2 * t);
};

/** A shower can begin every this many seconds; about one chance in three comes to something. */
export const SHOWER_EVERY = 560;

/** How hard it is raining over the lowlands at a time on the world's clock, 0 (fair) to 1 (pouring). */
export function showerAt(t: number) {
  // two slow swells beat against each other: where both run high the cloud closes and it rains
  const swell = Math.sin((t * Math.PI * 2) / SHOWER_EVERY - 1.2) * Math.sin((t * Math.PI * 2) / (SHOWER_EVERY * 2.37) + 0.9);
  return smoothstep(swell, 0.5, 0.85);
}

/** How much of a shower reaches a place: all of it on low ground, none in Hroth or up where it snows. */
export function rainOver(geo: Geo, x: number, z: number) {
  if (sectorOf(x, z) === 2) return 0;
  return 1 - smoothstep(geo.height(x, z), 38, 56);
}

/** How much mist lies on the low ground, from where the day stands (0.25 is sunrise): it gathers before dawn and burns off by mid-morning. */
export function mistAt(dayFrac: number) {
  const s = smoothstep;
  return s(dayFrac, 0.17, 0.245) * (1 - s(dayFrac, 0.275, 0.36));
}
