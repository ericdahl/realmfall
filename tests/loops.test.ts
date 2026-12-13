import { describe, expect, it } from 'vitest';
import { DUNGEONS, TRIAL_DUNGEONS, arc, layout, los, openLine, openTrials, rectsAt, roomAt, route, slide, startOf, walkable, type DungeonDef } from '../src/game/dungeon';
import { Exploration } from '../src/render/explore';
import { World } from '../src/game/world';
import { classFor } from '../src/game/data';
import { BUILDS, autoSpec } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { checkPlan, walk } from './planCheck';

openTrials();
const T = TRIAL_DUNGEONS[0];
/** A point in the trial, in metres from its entrance hall's centre. */
const P = (x: number, z: number) => ({ x: T.ox + x, z: T.oz + z });
/** The solid core the chamber splits round, and the pack in the antechamber beyond it. */
const CORE = { x0: T.ox + 36, x1: T.ox + 64, z0: T.oz + 52, z1: T.oz + 70 };
const farPack = T.spawns[1];

describe('plans of any shape', () => {
  for (const d of [...DUNGEONS]) it(`${d.name} passes the plan checks`, () => expect(checkPlan(d)).toEqual([]));

  it('lays a curved burrow of squares, each overlapping the next by 3 m or more', () => {
    const b = arc(0, 0, 30, 0, Math.PI, 7, 3);
    expect(b.length).toBeGreaterThan(25);
    for (let i = 1; i < b.length; i++) {
      const [a, c] = [b[i - 1], b[i]];
      expect(Math.min(a[2], c[2]) - Math.max(a[0], c[0])).toBeGreaterThanOrEqual(3);
      expect(Math.min(a[3], c[3]) - Math.max(a[1], c[1])).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps every old dungeon a room per rectangle, as before', () => {
    for (const d of DUNGEONS.filter((x) => !(TRIAL_DUNGEONS as DungeonDef[]).includes(x))) {
      expect(d.rooms).toBeUndefined();
      expect(layout(d).rooms).toBe(d.rects.length);
    }
  });
});

describe('the trial burrow', () => {
  it('passes the plan checks, and stays out of the game until opened', () => {
    expect(checkPlan(T)).toEqual([]);
    expect(T.starter).toBe(true);
  });

  it('is a handful of rooms however many squares its burrow is made of', () => {
    const L = layout(T);
    expect(T.rects.length).toBeGreaterThan(20);
    expect(L.rooms).toBe(7);
    // the whole burrow is one room
    expect(roomAt(T, P(12, 5).x, P(12, 5).z)).toBe(roomAt(T, P(43, 38).x, P(43, 38).z));
    // the chamber is one, all the way round its core; the antechamber is another
    const ring = [P(50, 44), P(30, 60), P(70, 60), P(50, 78)].map((p) => roomAt(T, p.x, p.z));
    expect(new Set(ring).size).toBe(1);
    expect(roomAt(T, farPack.x, farPack.z)).not.toBe(ring[0]);
    expect(roomAt(T, P(50, 60).x, P(50, 60).z)).toBe(-1);
  });

  it('reveals the burrow and the chamber whole, and keeps the antechamber\'s pack hidden until someone looks through the far door', () => {
    const s = startOf(T);
    const ex = new Exploration(T, s.x, s.z);
    // from the hall, the burrow's mouth is in sight, so all of it opens
    expect(ex.seenAt(P(43, 38).x, P(43, 38).z)).toBe(true);
    expect(ex.seenAt(farPack.x, farPack.z)).toBe(false);
    // into the near lobe: the whole chamber opens, but the antechamber is round the core
    let x = s.x, z = s.z;
    const go = (tx: number, tz: number) => {
      for (let i = 0; i < 4000 && Math.hypot(tx - x, tz - z) > 1; i++) {
        const wp = route(T, x, z, tx, tz);
        const dd = Math.hypot(wp.x - x, wp.z - z);
        x += ((wp.x - x) / dd) * Math.min(0.5, dd);
        z += ((wp.z - z) / dd) * Math.min(0.5, dd);
        ex.update(x, z, 0.05);
        expect(ex.seenAt(x, z)).toBe(true);
      }
    };
    go(P(50, 46).x, P(50, 46).z);
    for (let i = 0; i < 10; i++) ex.update(x, z, 0.05);
    expect(ex.seenAt(P(50, 80).x, P(50, 80).z)).toBe(true);
    expect(ex.seenAt(farPack.x, farPack.z)).toBe(false);
    expect(los(T, x, z, farPack.x, farPack.z)).toBe(false);
    // partway up the west way: still nothing through the far door
    go(P(31, 56).x, P(31, 56).z);
    for (let i = 0; i < 10; i++) ex.update(x, z, 0.05);
    expect(ex.seenAt(farPack.x, farPack.z)).toBe(false);
    // into the far lobe, before the door: the antechamber comes into sight
    go(P(46, 78).x, P(46, 78).z);
    for (let i = 0; i < 10; i++) ex.update(x, z, 0.05);
    expect(ex.seenAt(farPack.x, farPack.z)).toBe(true);
  });

  it('takes the shorter way round the core, from either side, in both directions', () => {
    const boss = T.spawns.find((s) => s.kind === 'boss')!;
    const side = (fx: number, fz: number, tx: number, tz: number) => {
      const path: { x: number; z: number }[] = [];
      expect(walk(T, fx, fz, tx, tz, 1.2, path)).toBe(true);
      const by = path.filter((p) => p.z > CORE.z0 && p.z < CORE.z1);
      expect(by.length).toBeGreaterThan(0);
      for (const p of by) expect(p.x < CORE.x0 || p.x > CORE.x1).toBe(true);
      return by[0].x < CORE.x0 ? 'west' : 'east';
    };
    expect(side(P(28, 42).x, P(28, 42).z, boss.x, boss.z)).toBe('west');
    expect(side(P(72, 42).x, P(72, 42).z, boss.x, boss.z)).toBe('east');
    expect(side(P(30, 80).x, P(30, 80).z, P(30, 42).x, P(30, 42).z)).toBe('west');
    expect(side(P(70, 80).x, P(70, 80).z, P(70, 42).x, P(70, 42).z)).toBe('east');
  });

  it('never sees past a corner of the core, however close the line runs', () => {
    const rng = new Rng(3);
    let checked = 0;
    for (let i = 0; i < 3000; i++) {
      const a = P(24 + rng.next() * 52, 38 + rng.next() * 48), b = P(24 + rng.next() * 52, 38 + rng.next() * 48);
      if (!rectsAt(T, a.x, a.z).length || !rectsAt(T, b.x, b.z).length) continue;
      // sampled every 2 cm: firmly in the rock somewhere, or firmly on the floor all the way
      let rock = false, floor = true;
      for (let t = 0; t <= 1; t += 0.02 / Math.hypot(b.x - a.x, b.z - a.z)) {
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        if (!rectsAt(T, x, z, -0.03).length) rock = true;
        if (!rectsAt(T, x, z, 0.03).length) floor = false;
      }
      if (rock) { expect(openLine(T, a.x, a.z, b.x, b.z)).toBe(false); checked++; }
      else if (floor) { expect(openLine(T, a.x, a.z, b.x, b.z)).toBe(true); checked++; }
    }
    expect(checked).toBeGreaterThan(1500);
    // past the core's south-west corner from the near lobe into the west way, a tenth of a metre
    // either side of it: sampling the line would have seen through both
    const c = P(36, 52);
    expect(openLine(T, c.x + 2.9, c.z - 3, c.x - 3.1, c.z + 3)).toBe(true);
    expect(openLine(T, c.x + 3.1, c.z - 3, c.x - 2.9, c.z + 3)).toBe(false);
  });

  it('stops a long step at the wall instead of passing through the core, and slides along it', () => {
    const a = P(33, 60), b = P(68, 60);
    expect(walkable(T, a.x, a.z, 0.6) && walkable(T, b.x, b.z, 0.6)).toBe(true);
    const got = slide(T, a.x, a.z, b.x, b.z, 0.6);
    expect(got.x).toBeLessThanOrEqual(CORE.x0 - 0.6 + 1e-9);
    // a fast diagonal into the core's west face slides north along it
    const s = slide(T, a.x, a.z, a.x + 5, a.z + 4, 0.6);
    expect(s.x).toBeLessThanOrEqual(CORE.x0 - 0.6 + 1e-9);
    expect(s.z).toBeGreaterThan(a.z + 3.5);
    expect(walkable(T, s.x, s.z, 0.6)).toBe(true);
  });

  it('leaves the den, which has a single way out, by that way', () => {
    const corner = P(38, 130);
    expect(walk(T, corner.x, corner.z, startOf(T).x, startOf(T).z)).toBe(true);
  });

  it('a party goes in, fights round the core, regroups and comes back out together', () => {
    const w = new World(11, { headless: true });
    const cls = classFor(1, 'tank');
    const ch = World.newChar('Warder', 1, cls, 11);
    ch.level = 14;
    ch.specs = autoSpec(cls, 14, BUILDS[cls][0]);
    const rng = new Rng(11);
    for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 13, { slot: s, rarity: 1, quality: 0.93 });
    ch.copper = 1e6;
    const p = w.spawnPlayer(ch);
    for (const r of ['healer', 'caster', 'archer'] as const) expect(w.hire(r)).toBeNull();
    expect(w.enterDungeon(T.id)).toBeNull();
    const dt = 0.05;
    const mobs = () => w.list.filter((e) => e.dungeon === T.id && !e.dead && e.kind === 'mob');
    // every spawn in turn, the far lobe by the east way round, fighting whatever comes
    for (const stop of [T.spawns[0], P(69, 62), P(50, 80), farPack, T.spawns[2]]) {
      for (let i = 0; i < 20 * 240; i++) {
        expect(p.dead).toBe(false);
        const foes = mobs().filter((m) => m.ai.mode === 'combat' || m.target);
        const near = mobs().filter((m) => Math.hypot(m.x - p.x, m.z - p.z) < 14);
        const next = [...foes, ...near].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
        if (!next && Math.hypot(stop.x - p.x, stop.z - p.z) < 2) break;
        if (next) {
          p.target = next.id;
          p.attacking = true;
          const reach = next.radius + 2;
          const wp = route(T, p.x, p.z, next.x, next.z);
          if (Math.hypot(next.x - p.x, next.z - p.z) > reach + 0.5) w.moveToward(p, wp.x, wp.z, dt, Math.hypot(wp.x - next.x, wp.z - next.z) < 0.1 ? reach : 0);
          else if (!p.queuedStyle && p.endu > 15) w.useAbility(p, 'slash');
        } else {
          p.attacking = false;
          const wp = route(T, p.x, p.z, stop.x, stop.z);
          w.moveToward(p, wp.x, wp.z, dt);
        }
        w.tick(dt);
        for (const e of [p, ...w.companions()]) if (!e.dead) expect(walkable(T, e.x, e.z, 0), `${e.name} at ${(e.x - T.ox).toFixed(1)}, ${(e.z - T.oz).toFixed(1)}`).toBe(true);
      }
    }
    expect(mobs().length).toBe(0);
    // home through the burrow: the party keeps up, and nobody is left behind the core
    const s = startOf(T);
    for (let i = 0; i < 20 * 120 && Math.hypot(s.x - p.x, s.z - p.z) > 1.5; i++) {
      const wp = route(T, p.x, p.z, s.x, s.z);
      w.moveToward(p, wp.x, wp.z, dt);
      w.tick(dt);
    }
    for (let i = 0; i < 20 * 8; i++) w.tick(dt);
    expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeLessThan(1.5);
    for (const c of w.companions()) {
      expect(c.dead).toBe(false);
      expect(Math.hypot(c.x - p.x, c.z - p.z), c.name).toBeLessThan(14);
    }
    expect(w.leaveDungeon()).toBeNull();
    expect(T.realm === 1 && !rectsAt(T, p.x, p.z).length).toBe(true);
  }, 120000);
});

/** For the PR: what the plan costs to work out and to route through. */
describe('costs', () => {
  it('reports layout and route costs', () => {
    const report: string[] = [];
    for (const d of [...DUNGEONS] as DungeonDef[]) {
      const copy = { ...d };
      let t0 = performance.now();
      layout(copy);
      const build = performance.now() - t0;
      const rng = new Rng(9);
      const pts: { x: number; z: number }[] = [];
      while (pts.length < 400) {
        const r = d.rects[rng.int(0, d.rects.length - 1)];
        const x = r.x0 + 1 + rng.next() * (r.x1 - r.x0 - 2), z = r.z0 + 1 + rng.next() * (r.z1 - r.z0 - 2);
        if (walkable(d, x, z, 0.5)) pts.push({ x, z });
      }
      t0 = performance.now();
      let n = 0;
      for (let k = 0; k < 20; k++) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i * 7 + k) % pts.length]; route(d, a.x, a.z, b.x, b.z); n++; }
      const per = ((performance.now() - t0) / n) * 1000;
      t0 = performance.now();
      for (let i = 0; i < n; i++) { const a = pts[i % pts.length], b = pts[(i * 13) % pts.length]; los(d, a.x, a.z, b.x, b.z); }
      const sight = ((performance.now() - t0) / n) * 1000;
      report.push(`${d.name}: ${d.rects.length} rectangles, ${layout(d).rooms} rooms, ${layout(d).doors.length} doors; layout ${build.toFixed(2)} ms once; route ${per.toFixed(1)} µs, sight ${sight.toFixed(1)} µs a call`);
      expect(per).toBeLessThan(200);
    }
    console.log(report.join('\n'));
  });
});
