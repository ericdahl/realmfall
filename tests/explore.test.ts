import { describe, expect, it } from 'vitest';
import { DUNGEONS, TRIAL_DUNGEONS, layout, route, startOf } from '../src/game/dungeon';
import { Exploration } from '../src/render/explore';

describe('exploring a dungeon', () => {
  for (const d of DUNGEONS) {
    it(`${d.name}: starts with only what can be seen from the door, and opens up on the way to the boss`, () => {
      const s = startOf(d);
      const boss = d.spawns.find((x) => x.kind === 'boss')!;
      const ex = new Exploration(d, s.x, s.z);
      expect(ex.seenAt(s.x, s.z)).toBe(true);
      expect(ex.seenAt(boss.x, boss.z)).toBe(false);
      const atStart = ex.seen.filter(Boolean).length;
      expect(atStart).toBeLessThan(d.rects.length / 2);
      // whatever was in sight on arrival is open at once; nothing else is
      ex.seen.forEach((seen, i) => expect(ex.open[i]).toBe(seen ? 1 : 0));
      let x = s.x, z = s.z;
      for (let i = 0; i < 8000 && Math.hypot(boss.x - x, boss.z - z) > 1; i++) {
        const wp = route(d, x, z, boss.x, boss.z);
        const dd = Math.hypot(wp.x - x, wp.z - z);
        x += ((wp.x - x) / dd) * Math.min(0.5, dd);
        z += ((wp.z - z) / dd) * Math.min(0.5, dd);
        ex.update(x, z, 0.05);
        // you have always seen where you stand
        expect(ex.seenAt(x, z)).toBe(true);
      }
      expect(ex.seenAt(boss.x, boss.z)).toBe(true);
      expect(ex.seen.filter(Boolean).length).toBeGreaterThan(atStart);
      for (let i = 0; i < 20; i++) ex.update(x, z, 0.05);
      ex.seen.forEach((seen, i) => { if (seen) expect(ex.open[i]).toBe(1); });
      // a fresh visit starts dark again
      expect(new Exploration(d, s.x, s.z).seenAt(boss.x, boss.z)).toBe(false);
    });
  }

  it('never has more than three rooms over one spot, which is all the roof can track', () => {
    for (const d of [...DUNGEONS, ...TRIAL_DUNGEONS]) {
      const room = layout(d).room;
      for (const r of d.rects)
        for (let x = r.x0 + 0.5; x < r.x1; x++)
          for (let z = r.z0 + 0.5; z < r.z1; z++) expect(new Set(d.rects.flatMap((q, j) => (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1 ? [room[j]] : []))).size).toBeLessThanOrEqual(3);
    }
  });
});
