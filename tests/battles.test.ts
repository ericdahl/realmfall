import { describe, expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { BATTLE_GONE, BATTLE_GRID, BATTLE_POST, battleSize, snapToGrid } from '../src/game/battles';
import type { BandKind, Warband } from '../src/game/war';
import { KEEPS } from '../src/game/geo';

/** A world with no monsters and no groups of its own: the test sends out every group there is. */
function quiet(seed = 3) {
  const w = new World(seed, { headless: true, populate: false });
  Object.assign(w.war as unknown as { nextBand: number[]; nextRoam: number[] }, { nextBand: [1e9, 1e9, 1e9], nextRoam: [1e9, 1e9, 1e9] });
  return w;
}

/** Somewhere out in the frontier, far from every keep. */
function openGround() {
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const p = { x: Math.cos(a) * 220, z: Math.sin(a) * 220 };
    if (KEEPS.every((k) => dist(k, p) > 150)) return p;
  }
  throw new Error('no open ground');
}

/** Sends out a group and stands it, in a loose knot, at (x, z). */
function place(w: World, realm: 0 | 1 | 2, kind: BandKind, x: number, z: number, size?: number) {
  const b = w.war.spawnBand(realm, kind, size);
  b.members.forEach((id, i) => { const e = w.get(id)!; e.x = x + (i % 3) * 2; e.z = z + Math.floor(i / 3) * 2; });
  return b;
}

const kill = (w: World, b: Warband) => { for (const id of b.members) { const e = w.get(id); if (e) w.remove(e); } };

describe('fighting on the war map', () => {
  it('sizes a fight by how many are in it', () => {
    expect(battleSize(3)).toBe('small');
    expect(battleSize(7)).toBe('small');
    expect(battleSize(8)).toBe('medium');
    expect(battleSize(15)).toBe('medium');
    expect(battleSize(16)).toBe('large');
    expect(battleSize(40)).toBe('large');
  });

  it('a field fight between two realms leaves crossed swords of its size near it, which go a while after it ends', () => {
    const w = quiet();
    const at = openGround();
    const a = place(w, 0, 'warband', at.x, at.z, 6);
    const b = place(w, 1, 'warband', at.x + 6, at.z + 6, 6);
    expect(w.battles.markers).toEqual([]);
    // the map hears of it at its next post, at most a minute on
    w.run(BATTLE_POST[1] + 2);
    const marks = w.battles.markers;
    expect(marks.length).toBeGreaterThanOrEqual(1);
    const near = marks.filter((m) => Math.hypot(m.x - at.x, m.z - at.z) < BATTLE_GRID * 1.5);
    expect(near.length).toBeGreaterThanOrEqual(1);
    expect(near.some((m) => m.size === 'medium')).toBe(true);
    // the fight ends; its marker stays up a while, then goes
    kill(w, a);
    kill(w, b);
    w.run(20);
    expect(w.battles.markers.length).toBeGreaterThanOrEqual(1);
    w.run(BATTLE_POST[1] + BATTLE_GONE);
    expect(w.battles.markers).toEqual([]);
  });

  it('a big fight is large, and a realm brawling with itself or with no one is no fight', () => {
    const w = quiet(4);
    const at = openGround();
    place(w, 2, 'horde', at.x, at.z, 16);
    place(w, 0, 'warband', at.x + 8, at.z, 8);
    w.run(BATTLE_POST[1] + 2);
    expect(w.battles.markers.some((m) => m.size === 'large')).toBe(true);

    const calm = quiet(5);
    place(calm, 1, 'warband', at.x, at.z, 8);
    calm.run(BATTLE_POST[1] + 2);
    expect(calm.battles.fights()).toEqual([]);
    expect(calm.battles.markers).toEqual([]);
  });

  it('markers sit in the middle of grid cells and change only at the map\'s posts, 30 to 60 seconds apart', () => {
    const w = quiet(6);
    const at = openGround();
    place(w, 0, 'warband', at.x, at.z, 7);
    place(w, 2, 'warband', at.x + 5, at.z - 5, 7);
    const posts: number[] = [];
    let last = '';
    for (let s = 0; s < 200; s++) {
      w.run(1);
      if (w.battles.postedAt === w.t && posts.at(-1) !== w.t) posts.push(w.t);
      const marks = w.battles.markers;
      for (const m of marks) {
        expect(m.x).toBe(snapToGrid(m.x));
        expect(m.z).toBe(snapToGrid(m.z));
        expect(Math.abs((m.x / BATTLE_GRID) % 1)).toBe(0.5);
      }
      // whatever a marker says (where, how big, when) only changes when the map takes news
      const now = JSON.stringify(marks.map((m) => [m.x, m.z, m.size, m.seen]));
      const gained = marks.some((m) => !last.includes(JSON.stringify([m.x, m.z, m.size, m.seen])));
      if (gained) expect(w.battles.postedAt).toBe(w.t);
      last = now;
    }
    expect(posts.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < posts.length; i++) {
      expect(posts[i] - posts[i - 1]).toBeGreaterThanOrEqual(BATTLE_POST[0] - 1);
      expect(posts[i] - posts[i - 1]).toBeLessThanOrEqual(BATTLE_POST[1] + 1);
    }
  });
});
