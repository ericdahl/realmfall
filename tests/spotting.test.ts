import { describe, expect, it } from 'vitest';
import type { RealmId } from '../src/game/geo';
import { LAST_SEEN, NIGHT_SIGHT, SIGHT_R, SPOT_EVERY, Spotter, sightAt } from '../src/game/spotting';
import type { Entity } from '../src/game/types';
import { showerAt } from '../src/game/weather';
import { DAY_SECONDS, DAY_START, World, dist } from '../src/game/world';

const world = () => new World(70, { populate: false, headless: true });

const put = (w: World, kind: 'soldier' | 'guard' | 'companion', realm: RealmId, x: number, z: number, name = 'Someone') =>
  w.add(w.makeCombatant(kind, 'warden', realm, 20, x, z, name));

/** Lets the world file everyone where they stand, without time for anyone to walk off. */
const settle = (w: World) => w.run(0.05);

/** Steps along a line: the highest the ground rises over the straight line between the two ends. */
const rise = (w: World, ax: number, az: number, bx: number, bz: number) => {
  const ha = w.geo.standY(ax, az), hb = w.geo.standY(bx, bz);
  let top = -Infinity;
  for (let t = 0.1; t < 0.95; t += 0.05) top = Math.max(top, w.geo.height(ax + (bx - ax) * t, az + (bz - az) * t) - (ha + (hb - ha) * t));
  return top;
};

/** The first line `len` metres long, out in the wild and away from the keeps, that passes `test`. */
const findLine = (w: World, len: number, test: (r: number) => boolean) => {
  for (let x = -1000; x <= 1000; x += 37)
    for (let z = -1000; z <= 1000; z += 41) {
      const bx = x + len, bz = z;
      if (Math.hypot(x, z) > 1050 || Math.hypot(bx, bz) > 1050) continue;
      if (w.geo.standY(x, z) < 1 || w.geo.standY(bx, bz) < 1) continue;
      if (w.keeps.some((k) => dist(k.site, { x, z }) < 250 || dist(k.site, { x: bx, z: bz }) < 250)) continue;
      if (test(rise(w, x, z, bx, bz))) return { ax: x, az: z, bx, bz };
    }
  throw new Error('no such line');
};

describe('spotting enemies', () => {
  it('an enemy behind a hill is not spotted, though a friend near it sees it', () => {
    const w = world();
    const { ax, az, bx, bz } = findLine(w, 60, (r) => r > 8);
    put(w, 'soldier', 0, ax, az, 'Lookout');
    const foe = put(w, 'soldier', 1, bx, bz, 'Raider');
    settle(w);
    expect(w.spotted(0, foe)).toBe(false);
    put(w, 'companion', 0, bx - 8, bz, 'Mate');
    settle(w);
    expect(w.spotted(0, foe)).toBe(true);
  });

  it('an enemy beyond sight of you and every friend is not spotted; one a soldier near you can see is', () => {
    const w = world();
    const { ax, az, bx, bz } = findLine(w, 130, (r) => r < 0.5);
    const p = put(w, 'soldier', 0, ax, az, 'Hero');
    const foe = put(w, 'soldier', 1, bx, bz, 'Raider');
    settle(w);
    expect(dist(p, foe)).toBeGreaterThan(SIGHT_R);
    expect(w.spotted(0, foe)).toBe(false);
    const spotter = new Spotter();
    spotter.update(w, 0, p.x, p.z, 200);
    expect(spotter.shows(foe)).toBe(false);
    put(w, 'soldier', 0, ax + 60, az, 'Sentry');
    w.run(SPOT_EVERY);
    expect(w.spotted(0, foe)).toBe(true);
    spotter.update(w, 0, p.x, p.z, 200);
    expect(spotter.shows(foe)).toBe(true);
    // the enemy's own side, and the third realm with nobody there, don't count
    expect(w.spotted(2, foe)).toBe(false);
  });

  it('a hidden enemy stays hidden even in plain sight', () => {
    const w = world();
    const { ax, az, bx, bz } = findLine(w, 40, (r) => r < 0.5);
    put(w, 'soldier', 0, ax, az, 'Lookout');
    const foe = put(w, 'soldier', 1, bx, bz, 'Raider');
    foe.stealthed = true;
    settle(w);
    expect(w.spotted(0, foe)).toBe(false);
  });

  it('a keep your realm holds spots enemies round it', () => {
    const w = world();
    let held = 0;
    for (const k of w.keeps) {
      if (k.owner === -1) continue;
      held++;
      const out = Math.atan2(k.site.z, k.site.x);
      const foe = put(w, 'soldier', ((k.owner + 1) % 3) as RealmId, k.site.x + Math.cos(out) * 60, k.site.z + Math.sin(out) * 60, 'Raider');
      settle(w);
      const near = (realm: number) => {
        const them: Entity[] = [];
        w.near(foe.x, foe.z, SIGHT_R, (e: Entity) => { if (!e.dead && e.realm === realm && e.kind !== 'door') them.push(e); });
        return them;
      };
      // only the walls are left to look out from
      for (const e of near(k.owner)) e.dead = true;
      expect(w.spotted(k.owner, foe), k.site.name).toBe(true);
      foe.stealthed = true;
      expect(w.spotted(k.owner, foe), `${k.site.name}, hidden`).toBe(false);
      foe.stealthed = false;
      const other = ((k.owner + 2) % 3) as RealmId;
      if (!w.keeps.some((o) => o.owner === other && dist(o.site, foe) < SIGHT_R + 30) && near(other).length === 0) expect(w.spotted(other, foe), k.site.name).toBe(false);
      w.list.splice(w.list.indexOf(foe), 1);
      w.entities.delete(foe.id);
    }
    expect(held).toBeGreaterThan(0);
  });

  it('sees less far by night and in the rain', () => {
    const w = world();
    /** A time on the world's clock at this point of the day, on a fair day. */
    const at = (frac: number) => {
      for (let day = 0; ; day++) {
        const t = (((frac - DAY_START + 1) % 1) + day) * DAY_SECONDS;
        if (showerAt(t) === 0) return t;
      }
    };
    const { ax, az, bx, bz } = findLine(w, 75, (r) => r < 0.5);
    put(w, 'soldier', 0, ax, az, 'Lookout');
    const foe = put(w, 'soldier', 1, bx, bz, 'Raider');
    settle(w);
    w.t = at(0.5);
    expect(sightAt(w, foe.x, foe.z)).toBeCloseTo(SIGHT_R, 0);
    expect(w.spotted(0, foe)).toBe(true);
    w.t = at(0);
    expect(sightAt(w, foe.x, foe.z)).toBeCloseTo(SIGHT_R * NIGHT_SIGHT, 0);
    expect(w.spotted(0, foe)).toBe(false);
    // at noon in a downpour on low ground, a little less than a fair noon
    let wet = at(0.5);
    while (showerAt(wet) < 0.9) wet += DAY_SECONDS;
    w.t = wet;
    expect(sightAt(w, foe.x, foe.z)).toBeLessThan(SIGHT_R * 0.8);
  });

  it('a lost enemy leaves a last-seen mark that fades out', () => {
    const w = world();
    const { ax, az, bx, bz } = findLine(w, 60, (r) => r < 0.5);
    const p = put(w, 'soldier', 0, ax, az, 'Hero');
    const foe = put(w, 'soldier', 1, bx, bz, 'Raider');
    p.dmgMul = foe.dmgMul = 0;
    settle(w);
    const spotter = new Spotter();
    spotter.update(w, 0, p.x, p.z, 300);
    expect(spotter.shows(foe)).toBe(true);
    expect(spotter.marks(w.t)).toEqual([]);
    const seenAt = { x: foe.x, z: foe.z };
    foe.stealthed = true;
    w.run(0.5);
    spotter.update(w, 0, p.x, p.z, 300);
    expect(spotter.shows(foe)).toBe(false);
    const [mark] = spotter.marks(w.t);
    expect(mark.id).toBe(foe.id);
    expect(Math.hypot(mark.x - seenAt.x, mark.z - seenAt.z)).toBeLessThan(5);
    expect(mark.fade).toBeGreaterThan(0.95);
    w.run(LAST_SEEN / 2);
    spotter.update(w, 0, p.x, p.z, 300);
    const half = spotter.marks(w.t)[0];
    expect(half.fade).toBeGreaterThan(0.4);
    expect(half.fade).toBeLessThan(0.6);
    w.run(LAST_SEEN / 2 + 1);
    spotter.update(w, 0, p.x, p.z, 300);
    expect(spotter.marks(w.t)).toEqual([]);
  });
});
