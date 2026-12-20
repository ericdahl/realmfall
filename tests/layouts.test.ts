import { describe, expect, it } from 'vitest';
import { DUNGEONS, HOME_DUNGEONS, dungeonAt, layout, los, route, startOf, walkable, type DungeonDef, type Rect } from '../src/game/dungeon';
import { World } from '../src/game/world';

const overlap = (a: Rect, b: Rect) => ({ w: Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), d: Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) });

/** Rooms joined to each other, by index. */
function links(d: DungeonDef) {
  return d.rects.map((a, i) => d.rects.map((_, j) => j).filter((j) => {
    if (i === j) return false;
    const o = overlap(a, d.rects[j]);
    return o.w > 0 && o.d > 0;
  }));
}
const roomOf = (d: DungeonDef, x: number, z: number) => d.rects.findIndex((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);

/** Walk from a to b by `route` alone, keeping `radius` clear of the walls; true on arrival. */
function walk(d: DungeonDef, ax: number, az: number, bx: number, bz: number, radius: number) {
  let x = ax, z = az;
  for (let i = 0; i < 8000; i++) {
    if (Math.hypot(bx - x, bz - z) < 1) return true;
    const wp = route(d, x, z, bx, bz);
    const dd = Math.hypot(wp.x - x, wp.z - z);
    x += ((wp.x - x) / dd) * Math.min(0.5, dd);
    z += ((wp.z - z) / dd) * Math.min(0.5, dd);
    if (!walkable(d, x, z, radius)) return false;
  }
  return false;
}

describe('dungeon layouts', () => {
  for (const d of DUNGEONS) {
    describe(d.name, () => {
      it('joins its rooms with overlaps anyone can pass, inside its own bounds', () => {
        const l = links(d);
        l.forEach((js, i) => js.forEach((j) => {
          const o = overlap(d.rects[i], d.rects[j]);
          expect(Math.min(o.w, o.d), `${d.name} rooms ${i} and ${j}`).toBeGreaterThanOrEqual(d === DUNGEONS[3] ? 2 : 3);
        }));
        for (const r of d.rects)
          for (const [x, z] of [[r.x0 + 0.5, r.z0 + 0.5], [r.x1 - 0.5, r.z1 - 0.5]]) expect(dungeonAt(x, z)).toBe(d);
      });

      it('lets everyone, even the broadest monster, walk from the door to every spawn', () => {
        const s = startOf(d);
        for (const sp of d.spawns) expect(walk(d, s.x, s.z, sp.x, sp.z, 1.2), `${sp.kind} at ${sp.x - d.ox}, ${sp.z - d.oz}`).toBe(true);
      });

      it('spawns every monster on open floor, with room to fight the boss', () => {
        const w = new World(5, { populate: false, headless: true });
        w.spawnInstance(d);
        const mobs = w.list.filter((e) => e.dungeon === d.id);
        expect(mobs.length).toBeGreaterThanOrEqual(d.spawns.length);
        for (const m of mobs) expect(walkable(d, m.x, m.z, m.radius), `${m.name} at ${(m.x - d.ox).toFixed(1)}, ${(m.z - d.oz).toFixed(1)}`).toBe(true);
        const boss = d.spawns.find((x) => x.kind === 'boss')!;
        expect(walkable(d, boss.x - 10, boss.z, 1)).toBe(true);
      });
    });
  }

  for (const d of HOME_DUNGEONS) {
    it(`${d.name} has a loop, an optional room, and a boss out of sight of the door`, () => {
      const l = links(d);
      const edges = l.reduce((n, js) => n + js.length, 0) / 2;
      expect(edges, 'a loop').toBeGreaterThanOrEqual(d.rects.length);
      // the rooms on the way from the door to the boss
      const boss = d.spawns.find((x) => x.kind === 'boss')!;
      const from = roomOf(d, startOf(d).x, startOf(d).z), to = roomOf(d, boss.x, boss.z);
      const prev = new Map<number, number>([[from, -1]]);
      const queue = [from];
      while (queue.length) { const i = queue.shift()!; for (const j of l[i]) if (!prev.has(j)) { prev.set(j, i); queue.push(j); } }
      const onWay = new Set<number>();
      for (let i = to; i >= 0; i = prev.get(i)!) onWay.add(i);
      const optional = d.rects.filter((r, i) => !onWay.has(i) && (r.x1 - r.x0) * (r.z1 - r.z0) >= 300);
      expect(optional.length, 'an optional room').toBeGreaterThanOrEqual(1);
      const hall = d.rects[0];
      for (let x = hall.x0 + 1; x < hall.x1; x += 2)
        for (let z = hall.z0 + 1; z < hall.z1; z += 2) expect(los(d, x, z, boss.x, boss.z)).toBe(false);
    });
  }

  it('sets each boss chamber\'s centrepiece on open floor behind the boss, clear of other furniture', () => {
    for (const d of DUNGEONS) {
      const boss = d.spawns.find((x) => x.kind === 'boss')!;
      const room = d.rects.find((r) => boss.x > r.x0 && boss.x < r.x1 && boss.z > r.z0 && boss.z < r.z1)!;
      const { x, z } = d.seat;
      expect(x > room.x0 && x < room.x1 && z > room.z0 && z < room.z1, d.name).toBe(true);
      expect(walkable(d, x, z, 2), d.name).toBe(true);
      expect(Math.hypot(x - boss.x, z - boss.z), d.name).toBeGreaterThan(8);
      for (const p of d.pieces) expect(Math.hypot(p.x - x, p.z - z), d.name).toBeGreaterThan(p.r + 8);
    }
  });

  it('gives each home dungeon a plan of its own', () => {
    const plans = HOME_DUNGEONS.map((d) => JSON.stringify(d.rects.map((r) => [r.x0 - d.ox, r.z0 - d.oz, r.x1 - d.ox, r.z1 - d.oz])));
    expect(new Set(plans).size).toBe(HOME_DUNGEONS.length);
  });

  it('walks on from a doorway it has stopped right in, however narrow', () => {
    for (const d of DUNGEONS) {
      const ends = [startOf(d), ...d.spawns.filter((s) => s.kind === 'boss')];
      for (const door of layout(d).doors) {
        // in it, or a hair to one side: the way on is somewhere else than where it stands
        for (const [ox, oz] of [[0, 0], [0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]]) {
          const x = door.x + ox, z = door.z + oz;
          if (!walkable(d, x, z)) continue;
          for (const t of ends) {
            if (Math.hypot(t.x - x, t.z - z) < 1) continue;
            const wp = route(d, x, z, t.x, t.z);
            expect(Math.hypot(wp.x - x, wp.z - z), `${d.id} door ${door.x},${door.z} +${ox},${oz}`).toBeGreaterThan(0.3);
          }
        }
      }
    }
  });
});
