import { afterEach, describe, expect, it } from 'vitest';
import { BOSSES, classFor, type Role } from '../src/game/data';
import { isleDock } from '../src/game/ferry';
import { inside } from '../src/game/hazards';
import { planIsleCamps } from '../src/game/isleCamps';
import { ISLE_BOSS, awakeIsleBoss, isleBossMayStand, islePatrol } from '../src/game/isleBoss';
import { ISLE_ARRIVAL, ISLES, inIsles, isleHeight, islePoint, previewIsles } from '../src/game/isles';
import { makeItem, SLOTS } from '../src/game/items';
import { movesOf } from '../src/game/bossMoves';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { WORLD_BOSS } from '../src/game/worldBoss';
import { World } from '../src/game/world';

const SEEDS = [7, 1234, 99, 31337, 5, 2024];

/** A level-20 tank of Eldwyn in Fine gear of level 20, with companions of these roles, landed on the isles. */
function landed(seed: number, roles: Role[] = ['healer', 'caster', 'archer']) {
  previewIsles();
  const w = new World(seed, { populate: false, headless: true });
  const cls = classFor(1, 'tank');
  const ch = World.newChar('Islander', 1, cls, seed);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  ch.copper = 1e6;
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, 20, { slot: s, rarity: 1, quality: 0.93 });
  const p = w.spawnPlayer(ch);
  for (const r of roles) expect(w.hire(r)).toBeNull();
  p.lastCombat = -100;
  expect(w.toIsles()).toBeNull();
  return { w, p, ch };
}

/** Wakes the Ashwalker now, rather than at its hour. */
function wakeNow(w: World) {
  w.isleBoss!.next = w.t + 1;
  w.run(2.1);
  const b = awakeIsleBoss(w);
  expect(b).toBeTruthy();
  return b!;
}

const put = (w: World, e: Entity, x: number, z: number) => { e.x = x; e.z = z; e.y = w.geo.standY(x, z); };
const said = (w: World, from: number, re: RegExp) => w.logs.slice(from).filter((l) => re.test(l.text));
const bosses = (w: World) => w.list.filter((e) => e.isleBoss && !e.dead);

/** Stands the party 18 m from the Ashwalker, on its outward side, as a party that has walked up to it. */
function approach(w: World, p: Entity, b: Entity) {
  const top = islePoint('summit');
  const a = Math.atan2(b.z - top.z, b.x - top.x);
  put(w, p, b.x + Math.cos(a) * 18, b.z + Math.sin(a) * 18);
  w.gatherParty(false);
}

/** Plays the fight as a player would: hit it, and step out of marked ground. True if it falls with the hero standing. */
function fight(w: World, p: Entity, b: Entity, secs: number) {
  const dt = 0.05;
  for (let i = 0; i < secs / dt && !b.dead && !p.dead; i++) {
    p.target = b.id;
    p.attacking = true;
    const h = w.hazards.find((h) => h.stage === 'warning' && h.boss === b.id && inside(h.shape, p, 1));
    if (h) {
      const a = Math.atan2(p.z - b.z, p.x - b.x) + (h.shape.kind === 'line' ? Math.PI / 2 : 0);
      w.moveToward(p, p.x + Math.cos(a) * 8, p.z + Math.sin(a) * 8, dt, 0);
    } else if (Math.hypot(b.x - p.x, b.z - p.z) > b.radius + 2) w.moveToward(p, b.x, b.z, dt, b.radius + 1.5);
    w.tick(dt);
  }
  return b.dead && !p.dead;
}

describe('the Ashwalker’s circuit', () => {
  it('rings Cinder Peak on every seed, clear of the camps, the cave, the spit and the harbour, the same every time', () => {
    for (const seed of SEEDS) {
      const route = islePatrol(seed);
      expect(route.length, `seed ${seed}`).toBeGreaterThanOrEqual(5);
      expect(islePatrol(seed)).toEqual(route);
      const camps = planIsleCamps(seed), dock = isleDock(seed);
      const cave = islePoint('cave'), spit = islePoint('spit');
      route.forEach((a, i) => {
        const b = route[(i + 1) % route.length];
        for (let t = 0; t <= 1; t += 0.05) {
          const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
          expect(inIsles(x, z)).toBe(true);
          expect(isleHeight(x, z, seed), `dry at leg ${i} on ${seed}`).toBeGreaterThan(1);
          for (const c of camps) expect(Math.hypot(c.x - x, c.z - z), `${c.id} on ${seed}`).toBeGreaterThanOrEqual(ISLE_BOSS.fromCamp - 0.5);
          expect(Math.hypot(cave.x - x, cave.z - z)).toBeGreaterThanOrEqual(ISLE_BOSS.fromCave - 0.5);
          expect(Math.hypot(spit.x - x, spit.z - z)).toBeGreaterThanOrEqual(ISLE_BOSS.fromSpit - 0.5);
          expect(Math.hypot(ISLE_ARRIVAL.x - x, ISLE_ARRIVAL.z - z)).toBeGreaterThanOrEqual(ISLE_BOSS.safe);
          expect(Math.hypot(dock.boat.x - x, dock.boat.z - z)).toBeGreaterThanOrEqual(ISLE_BOSS.safe);
        }
      });
    }
  });
});

describe('the Ashwalker on the isles', () => {
  afterEach(() => previewIsles(false));

  it('is no part of the mainland: no clock until a party lands, and the homelands’ bosses keep theirs', () => {
    const w = new World(7, { headless: true });
    expect(w.isleBoss).toBeNull();
    expect(w.worldBoss.map((s) => s.next)).toEqual(WORLD_BOSS.first);
    w.run(30);
    expect(w.list.some((e) => e.isleBoss)).toBe(false);
  });

  it('warns those on the isles a minute ahead, then strides out onto its circuit; the mainland hears nothing', () => {
    const { w, p } = landed(7, []);
    const s = w.isleBoss!;
    expect(s.next).toBeCloseTo(w.t + ISLE_BOSS.first, 0);
    // a hero on the mainland when it stirs hears nothing
    w.t = s.next - ISLE_BOSS.warn - 2;
    const home = { x: p.x, z: p.z };
    put(w, p, -700, 300);
    let from = w.logs.length;
    w.run(4);
    expect(said(w, from, /Cinder Peak/)).toHaveLength(0);
    // back on the isles for the next one
    put(w, p, home.x, home.z);
    w.run(ISLE_BOSS.warn);
    w.remove(awakeIsleBoss(w)!);
    s.id = null;
    w.t = s.next - ISLE_BOSS.warn - 2;
    from = w.logs.length;
    w.run(4);
    expect(said(w, from, /shudders under Cinder Peak/)).toHaveLength(1);
    expect(awakeIsleBoss(w)).toBeUndefined();
    w.run(ISLE_BOSS.warn - 2);
    const b = awakeIsleBoss(w)!;
    expect(b.name).toBe(BOSSES.ashwalker.name);
    expect(b.level).toBe(ISLE_BOSS.level);
    expect(b.rank).toBe('boss');
    expect(said(w, from, /strides out of the smoke/)).toHaveLength(1);
    expect(Math.hypot(b.x - s.route[0].x, b.z - s.route[0].z)).toBeLessThan(5);
    expect(bosses(w)).toHaveLength(1);
  });

  it('walks the whole circuit in order, never off its ground, and comes round again', () => {
    const { w } = landed(1234, []);
    const b = wakeNow(w);
    const s = w.isleBoss!;
    const reached: number[] = [];
    let last = s.leg;
    for (let i = 0; i < 400 && reached.length <= s.route.length; i++) {
      w.run(1);
      expect(isleBossMayStand(w, b.x, b.z)).toBe(true);
      expect(b.ai.mode === 'idle' || b.ai.mode === 'wander').toBe(true);
      if (s.leg !== last) { reached.push(last); last = s.leg; }
    }
    // every waypoint in turn, then back round to where it started
    const n = s.route.length;
    expect(reached.slice(0, n)).toEqual(Array.from({ length: n }, (_, i) => (i + 1) % n));
    expect(reached[n]).toBe(1);
    expect(awakeIsleBoss(w)).toBe(b);
  });

  it('skips a waypoint it cannot reach and walks on to the next', () => {
    const { w } = landed(7, []);
    const b = wakeNow(w);
    const s = w.isleBoss!;
    // the next waypoint moved out to sea, where it cannot wade
    const far = { x: ISLES.x + 470, z: ISLES.z - 300 };
    expect(isleHeight(far.x, far.z, 7)).toBeLessThan(-2);
    const blocked = s.leg, after = (blocked + 1) % s.route.length;
    s.route[blocked] = far;
    let t = 0;
    for (; t < 300 && s.leg === blocked; t++) {
      w.run(1);
      expect(isleBossMayStand(w, b.x, b.z)).toBe(true);
    }
    expect(s.leg).toBe(after);
    // it gave up on it once it stopped getting nearer, long before it could have walked there
    expect(t).toBeLessThan(200);
    // and gets to the next as it would have
    const d0 = Math.hypot(s.route[after].x - b.x, s.route[after].z - b.z);
    w.run(20);
    expect(Math.hypot(s.route[after].x - b.x, s.route[after].z - b.z) < d0 - 10 || s.leg !== after).toBe(true);
  });

  it('falls to a level-20 hero with three companions in Fine gear; not to a hero alone', () => {
    for (const seed of [7, 11]) {
      const { w, p } = landed(seed);
      const b = wakeNow(w);
      approach(w, p, b);
      const t0 = w.t;
      expect(fight(w, p, b, 300), `seed ${seed}`).toBe(true);
      expect(w.t - t0).toBeGreaterThan(60);
    }
    const { w, p } = landed(7, []);
    const b = wakeNow(w);
    approach(w, p, b);
    expect(fight(w, p, b, 300)).toBe(false);
    expect(b.hp).toBeGreaterThan(b.maxHp * 0.5);
  }, 120000);

  it('pays the party once, falls once, and walks again no sooner than its cooldown, whatever boat trips come between', () => {
    const { w, p, ch } = landed(7);
    // Run all 20 minutes of the island clock without spawning unrelated mainland battles.
    w.war.everySecond = () => {};
    const b = wakeNow(w);
    approach(w, p, b);
    const rp = ch.rp, bag = ch.bag.length, from = w.logs.length;
    expect(fight(w, p, b, 300)).toBe(true);
    w.run(2);
    expect(said(w, from, /The Ashwalker has fallen/)).toHaveLength(1);
    expect(ch.rp - rp).toBeGreaterThan(0);
    const items = ch.bag.slice(bag);
    expect(items.map((i) => i.rarity).sort()).toEqual([2, 3]);
    expect(items.find((i) => i.rarity === 3)!.name.startsWith('The Ashwalker’s')).toBe(true);
    const s = w.isleBoss!;
    const fell = w.t;
    expect(s.id).toBeNull();
    expect(s.next).toBeGreaterThanOrEqual(fell + ISLE_BOSS.cooldown - 3);
    // home, and back again before it is due: nothing there, and the clock kept
    const next = s.next;
    p.lastCombat = -100;
    expect(w.fromIsles()).toBeNull();
    w.run(ISLE_BOSS.cooldown / 2);
    p.lastCombat = -100;
    expect(w.toIsles()).toBeNull();
    expect(w.isleBoss).toBe(s);
    expect(s.next).toBe(next);
    w.run(next - w.t - 2);
    expect(awakeIsleBoss(w)).toBeUndefined();
    w.run(4);
    expect(bosses(w)).toHaveLength(1);
  }, 60000);

  it('caught, it follows no one far from where it was caught, and once given up goes back, heals and walks on', () => {
    const { w, p } = landed(99, []);
    const b = wakeNow(w);
    approach(w, p, b);
    p.target = b.id;
    p.attacking = true;
    for (let i = 0; i < 200 && b.hp === b.maxHp; i++) {
      w.moveToward(p, b.x, b.z, 0.05, b.radius + 1.5);
      w.tick(0.05);
    }
    expect(b.ai.mode).toBe('combat');
    const caught = { ...b.spawn };
    // the hero runs off, past its tether, along the ridge
    p.attacking = false;
    p.target = null;
    const top = islePoint('summit');
    const a = Math.atan2(caught.z - top.z, caught.x - top.x) + 1.6;
    put(w, p, top.x + Math.cos(a) * 80, top.z + Math.sin(a) * 80);
    for (let i = 0; i < 40; i++) {
      w.run(1);
      expect(Math.hypot(b.x - caught.x, b.z - caught.z)).toBeLessThan(ISLE_BOSS.tether + 5);
    }
    w.run(30);
    expect(b.hp).toBe(b.maxHp);
    expect(b.ai.mode === 'idle' || b.ai.mode === 'wander').toBe(true);
    // on its way again
    const leg = w.isleBoss!.leg;
    w.run(90);
    expect(w.isleBoss!.leg).not.toBe(leg);
  });

  it('cannot be dragged onto the landing: a party that runs for the boat is safe there', () => {
    const { w, p } = landed(7);
    const b = wakeNow(w);
    // the circuit's nearest point to the landing: catch it there
    const s = w.isleBoss!;
    const nearest = s.route.reduce((m, q) => (Math.hypot(q.x - ISLE_ARRIVAL.x, q.z - ISLE_ARRIVAL.z) < Math.hypot(m.x - ISLE_ARRIVAL.x, m.z - ISLE_ARRIVAL.z) ? q : m));
    put(w, b, nearest.x, nearest.z);
    b.spawn = { x: nearest.x, z: nearest.z };
    approach(w, p, b);
    p.target = b.id;
    p.attacking = true;
    for (let i = 0; i < 200 && b.ai.mode !== 'combat'; i++) { w.moveToward(p, b.x, b.z, 0.05, b.radius + 1.5); w.tick(0.05); }
    expect(b.ai.mode).toBe('combat');
    // everyone runs for the landing, and waits there
    p.attacking = false;
    p.target = null;
    w.setRegroup(true);
    let nearestBoss = Infinity;
    for (let i = 0; i < 20 * 90; i++) {
      w.moveToward(p, ISLE_ARRIVAL.x, ISLE_ARRIVAL.z, 0.05, 1);
      w.tick(0.05);
      nearestBoss = Math.min(nearestBoss, Math.hypot(b.x - ISLE_ARRIVAL.x, b.z - ISLE_ARRIVAL.z));
    }
    expect(Math.hypot(p.x - ISLE_ARRIVAL.x, p.z - ISLE_ARRIVAL.z)).toBeLessThan(5);
    expect(nearestBoss).toBeGreaterThan(ISLE_BOSS.safe - 10);
    expect(p.dead).toBe(false);
    expect(b.ai.mode).not.toBe('combat');
  }, 60000);

  it('a party that falls leaves it to heal and walk on; it wakes no second Ashwalker', () => {
    const { w, p } = landed(1234);
    const b = wakeNow(w);
    approach(w, p, b);
    expect(fight(w, p, b, 20)).toBe(false);
    for (const c of w.companions()) w.kill(c, b);
    w.kill(p, b);
    w.run(ISLE_BOSS.lost + 40);
    expect(b.dead).toBe(false);
    expect(b.hp).toBe(b.maxHp);
    expect(bosses(w)).toHaveLength(1);
  }, 60000);

  it('both its moves mark ground it may stand on, and its stride never carries it onto the harbour', () => {
    const { w, p } = landed(7, []);
    const b = wakeNow(w);
    approach(w, p, b);
    p.maxHp = p.hp = 1e7; // to see every move, not to win
    p.target = b.id;
    p.attacking = true;
    const seen = new Set<string>();
    for (let i = 0; i < 20 * 60 && seen.size < 2; i++) {
      if (Math.hypot(b.x - p.x, b.z - p.z) > b.radius + 2) w.moveToward(p, b.x, b.z, 0.05, b.radius + 1.5);
      w.tick(0.05);
      expect(isleBossMayStand(w, b.x, b.z)).toBe(true);
      for (const h of w.hazards) if (h.boss === b.id) {
        seen.add(h.ab);
        expect(inIsles(h.shape.x, h.shape.z)).toBe(true);
      }
    }
    expect([...seen].sort()).toEqual(movesOf('ashwalker').map((m) => m.ab).sort());
  }, 60000);
});
