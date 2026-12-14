import { afterEach, describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { WATER_Y, WORLD_R } from '../src/game/geo';
import { ISLES, ISLE_POINTS, inIsles, isleHeight, previewIsles } from '../src/game/isles';
import { ferryMark, isleMarks } from '../src/game/mapMarks';
import { World } from '../src/game/world';
import { ISLES_CHART, MAINLAND_FRAME, fromChart, readout, toChart } from '../src/ui/mapFrame';

function hero(seed: number, realm: 0 | 1 | 2) {
  const w = new World(seed, { populate: false, headless: true });
  w.spawnPlayer(World.newChar('Mapper', realm, classFor(realm, 'tank'), seed));
  return w;
}

describe('the maps’ frames', () => {
  it('the mainland’s map is the one it always was', () => {
    for (const [x, z] of [[0, 0], [-WORLD_R, -WORLD_R], [WORLD_R, WORLD_R], [312, -845]]) {
      const k = 720 / (WORLD_R * 2);
      expect(toChart(MAINLAND_FRAME, 720, x, z)).toEqual([(x + WORLD_R) * k, (z + WORLD_R) * k]);
    }
  });

  it('pixels and metres convert both ways, on either map', () => {
    for (const f of [MAINLAND_FRAME, ISLES_CHART]) {
      for (const [x, z] of [[f.x, f.z], [f.x - f.half + 3, f.z + f.half - 7], [f.x + 41.5, f.z - 120]]) {
        const [u, v] = toChart(f, 720, x, z);
        const back = fromChart(f, 720, u, v);
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.z).toBeCloseTo(z, 6);
      }
    }
  });

  it('the isles’ chart sits inside their square, keeps them square, and takes in every shore, place and boat home on several seeds', () => {
    const f = ISLES_CHART;
    expect(f.x - f.half).toBeGreaterThanOrEqual(ISLES.x - ISLES.half);
    expect(f.x + f.half).toBeLessThanOrEqual(ISLES.x + ISLES.half);
    expect(f.z - f.half).toBeGreaterThanOrEqual(ISLES.z - ISLES.half);
    expect(f.z + f.half).toBeLessThanOrEqual(ISLES.z + ISLES.half);
    // closer than the whole square, so the island fills the map
    expect(f.half).toBeLessThan(ISLES.half * 0.85);
    const inside = (x: number, z: number, pad = 0) => Math.abs(x - f.x) <= f.half - pad && Math.abs(z - f.z) <= f.half - pad;
    for (const p of ISLE_POINTS) expect(inside(p.x, p.z, 40), p.id).toBe(true);
    for (const seed of [7, 1234, 99]) {
      const w = hero(seed, 0);
      expect(inside(w.isleDock.boat.x, w.isleDock.boat.z, 20)).toBe(true);
      // every bit of dry land in the isles' square is on the chart
      for (let x = ISLES.x - ISLES.half; x <= ISLES.x + ISLES.half; x += 8) {
        for (let z = ISLES.z - ISLES.half; z <= ISLES.z + ISLES.half; z += 8) {
          if (isleHeight(x, z, seed) > WATER_Y) expect(inside(x, z), `land at ${x}, ${z} on seed ${seed}`).toBe(true);
        }
      }
    }
  });

  it('the coordinates read the same on the mainland, and from the isles’ own middle out there', () => {
    expect(readout(120.4, -300.6)).toBe('120, 301');
    expect(readout(-700, 300)).toBe('-700, -300');
    const land = ISLE_POINTS.find((p) => p.id === 'landing')!;
    expect(inIsles(land.x, land.z)).toBe(true);
    expect(readout(land.x, land.z)).toBe('-168, -88');
    expect(readout(ISLES.x, ISLES.z)).toBe('0, 0');
  });
});

describe('what the maps mark', () => {
  afterEach(() => previewIsles(false));

  it('no ferry while none sails', () => {
    const w = hero(1234, 0);
    expect(ferryMark(w)).toBeNull();
  });

  it('each realm’s own ferry while they sail, wherever the seed put it', () => {
    previewIsles();
    for (const seed of [7, 1234, 99]) {
      for (const realm of [0, 1, 2] as const) {
        const w = hero(seed, realm);
        const f = w.ferries.find((q) => q.realm === realm)!;
        const m = ferryMark(w)!;
        expect(m).toMatchObject({ kind: 'ferry', x: f.x, z: f.z });
        expect(m.name).toBe('Ferry to the Shattered Isles (18–20)');
        expect(inIsles(m.x, m.z)).toBe(false);
      }
    }
  });

  it('on the isles: each named place once, the boat home at its mooring, the cave apart from the boat, and no bare junctions', () => {
    const w = hero(7, 1);
    const marks = isleMarks(w);
    const named = ISLE_POINTS.filter((p) => p.kind !== 'trail');
    expect(marks.filter((m) => m.id).map((m) => m.id)).toEqual(named.map((p) => p.id));
    expect(marks.filter((m) => m.kind === 'landing')).toHaveLength(1);
    expect(marks.filter((m) => m.kind === 'summit')).toHaveLength(1);
    const boat = marks.filter((m) => m.kind === 'boat');
    expect(boat).toEqual([{ kind: 'boat', name: 'Boat home', x: w.isleDock.boat.x, z: w.isleDock.boat.z }]);
    const cave = marks.find((m) => m.kind === 'cave')!;
    expect(Math.hypot(cave.x - boat[0].x, cave.z - boat[0].z)).toBeGreaterThan(100);
    for (const m of marks) expect(inIsles(m.x, m.z), m.name).toBe(true);
    // a roaming boss shows only while the caller knows of it
    expect(marks.some((m) => m.kind === 'boss')).toBe(false);
    const boss = { name: 'the Cinder Wyrm', x: ISLES.x + 40, z: ISLES.z - 20 };
    expect(isleMarks(w, boss).filter((m) => m.kind === 'boss')).toEqual([{ kind: 'boss', ...boss }]);
    expect(isleMarks(w, null).some((m) => m.kind === 'boss')).toBe(false);
  });
});
