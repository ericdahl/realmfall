import { describe, it, expect } from 'vitest';
import { Geo, FRONTIER_R, WORLD_R, sectorOf } from '../src/game/geo';
import { fbm, smoothstep, lerp } from '../src/game/noise';

const SEED = 7;
const geo = new Geo(SEED);

/** Geo.raw before summits: what every point a hero can reach must still be. */
function oldRaw(x: number, z: number) {
  const s = SEED, r = Math.hypot(x, z);
  const n = fbm(x / 320 + 13.1, z / 320 - 7.7, s);
  const detail = fbm(x / 55, z / 55, s + 7) - 0.5;
  const sector = sectorOf(x, z);
  const home = smoothstep(FRONTIER_R - 30, FRONTIER_R + 50, r);
  let hillAmp = 38;
  if (sector === 2) hillAmp = lerp(38, 54, home);
  if (sector === 1) hillAmp = lerp(38, 30, home);
  let h = 5 + (n - 0.47) * hillAmp + detail * 6;
  const rg = geo.ridge(x, z);
  const peaks = fbm(x / 40, z / 40, s + 33);
  return lerp(h, 70 + peaks * 70, rg);
}

/** Every point of the map on a grid. */
function* grid(step: number) {
  for (let x = -WORLD_R; x <= WORLD_R; x += step)
    for (let z = -WORLD_R; z <= WORLD_R; z += step)
      if (Math.hypot(x, z) <= WORLD_R) yield { x, z };
}

describe('mountain summits and saddles', () => {
  it('the ranges climb to separate summits, and the crest keeps low saddles between them', () => {
    const tops: { x: number; z: number; h: number }[] = [];
    let crest = 0, low = 0, highest = 0;
    for (const { x, z } of grid(10)) {
      const h = geo.raw(x, z);
      highest = Math.max(highest, h);
      if (geo.ridge(x, z) >= 0.999) {
        crest++;
        if (h < 125) low++;
      }
      if (h > 160) tops.push({ x, z, h });
    }
    expect(highest).toBeGreaterThan(170);
    expect(low / crest).toBeGreaterThan(1 / 3);
    // separate summits: the highest point of each group, at least 250 m from any taller one
    tops.sort((a, b) => b.h - a.h);
    const summits: typeof tops = [];
    for (const t of tops) if (summits.every((s) => Math.hypot(s.x - t.x, s.z - t.z) >= 250)) summits.push(t);
    expect(summits.length).toBeGreaterThanOrEqual(6);
  });

  it('ground a hero can reach is exactly where it was', () => {
    let checked = 0;
    for (const { x, z } of grid(20)) {
      if (geo.ridge(x, z) >= 0.7) continue;
      expect(geo.raw(x, z)).toBe(oldRaw(x, z));
      checked++;
    }
    expect(checked).toBeGreaterThan(10000);
  });
});
