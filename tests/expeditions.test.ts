import { describe, expect, it } from 'vitest';
import { classFor, type Role } from '../src/game/data';
import { HOME_DUNGEONS, dungeonById, roomAt, route, startOf, walkable, type DungeonDef } from '../src/game/dungeon';
import type { RealmId } from '../src/game/geo';
import { CHALLENGES, HEROIC_BOSS_ITEMS, challengeById } from '../src/game/heroic';
import { EXPEDITION, barredRooms, mayEngage, roundsOf, walkLength, type Expedition } from '../src/game/expeditions';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World, dist } from '../src/game/world';

const ONLY = [challengeById('expeditions')!];

/** A level-20 hero at the door of a home dungeon, whose doors offer only Rival Expeditions. */
function hero(seed = 70, realm: RealmId = 0) {
  const w = new World(seed, { populate: false, headless: true });
  w.challengeList = ONLY;
  const ch = World.newChar('Bot', realm, classFor(realm, 'tank'), seed);
  ch.level = 20;
  ch.specs = autoSpec(ch.cls, 20, BUILDS[ch.cls][0]);
  const p = w.spawnPlayer(ch);
  p.lastCombat = -99;
  return { w, ch, p };
}

/** In a dungeon with the challenge, after both expeditions have come in, the hero waiting at the way in. */
function arrived(id = 'barrowdeep', seed = 70) {
  const h = hero(seed);
  expect(h.w.enterDungeon(id, true, true)).toBeNull();
  h.w.run(EXPEDITION.arrive[1] + 1);
  return { ...h, d: dungeonById(id)! };
}

const people = (w: World, x: Expedition) => x.ids.map((id) => w.get(id)).filter((e): e is Entity => !!e && !e.dead);
const mobs = (w: World) => w.list.filter((e) => e.kind === 'mob' && !e.dead && e.dungeon === w.instance);
const onHero = (w: World, x: Expedition) => people(w, x).some((m) => m.target != null && w.partyIds().has(m.target));

/** Takes the dungeon's monsters out, all but its boss and any spared, so a test's hero meets only the expeditions. */
function clearMobs(w: World, ...spare: Entity[]) {
  for (const e of mobs(w)) if (e.rank !== 'boss' && !spare.includes(e)) w.remove(e);
}

/** Stands an expedition in a knot at (x, z). */
function standAt(w: World, x: Expedition, at: { x: number; z: number }) {
  people(w, x).forEach((m, k) => Object.assign(m, { x: at.x + (k % 2), z: at.z + k - 1, target: null, attacking: false }));
}

/** A walk from `a` to `b` along the dungeon's doorways, point by point, half a metre apart. */
function walk(d: DungeonDef, a: { x: number; z: number }, b: { x: number; z: number }) {
  const out: { x: number; z: number }[] = [];
  let x = a.x, z = a.z;
  for (let n = 0; n < 4000 && Math.hypot(b.x - x, b.z - z) > 0.3; n++) {
    const w = route(d, x, z, b.x, b.z);
    const l = Math.hypot(w.x - x, w.z - z);
    if (l < 1e-6) break;
    const s = Math.min(0.5, l);
    x += ((w.x - x) / l) * s;
    z += ((w.z - z) / l) * s;
    out.push({ x, z });
  }
  return { points: out, reached: Math.hypot(b.x - x, b.z - z) <= 0.3 };
}


/**
 * A whole run, played by script: a level-20 hero and three companions walk from the way in to each
 * pack in turn, nearest first, fight it for six seconds and finish it, then go on to the boss. The
 * hero is kept on their feet, so the run always reaches the boss. Watches, every tick, that nobody
 * of an expedition stands or fights in a barred room, and how many take on the party at once.
 */
function scriptedRun(id: string, seed: number, challenge = true) {
  const w = new World(seed, { populate: false, headless: true });
  w.challengeList = ONLY;
  const ch = World.newChar('Bot', 0, classFor(0, 'tank'), seed);
  ch.level = 20;
  ch.specs = autoSpec(ch.cls, 20, BUILDS[ch.cls][0]);
  ch.copper = 1e6;
  const p = w.spawnPlayer(ch);
  p.lastCombat = -99;
  for (const r of ['healer', 'caster', 'archer'] as Role[]) expect(w.hire(r)).toBeNull();
  expect(w.enterDungeon(id, true, challenge)).toBeNull();
  const d = dungeonById(id)!, s = startOf(d), barred = barredRooms(d);
  const stops = d.spawns.filter((k) => k.kind !== 'boss').sort((a, b) => walkLength(d, s, a) - walkLength(d, s, b));
  const out = { encounters: 0, most: 0, barred: 0, artifacts: 0, extra: 0 };
  const on = [false, false];
  const step = () => {
    Object.assign(p, { hp: 1e7, maxHp: 1e7 });
    w.tick(0.05);
    const party = w.partyIds();
    let n = 0;
    w.expeditions.forEach((x, i) => {
      const ms = people(w, x);
      const now = ms.some((m) => m.target != null && party.has(m.target));
      if (now && !on[i]) out.encounters++;
      on[i] = now;
      if (now) n++;
      for (const m of ms) {
        const t = w.get(m.target);
        if (barred.includes(roomAt(d, m.x, m.z)) || (t && party.has(t.id) && barred.includes(roomAt(d, t.x, t.z)))) out.barred++;
      }
    });
    out.most = Math.max(out.most, n);
    out.extra = Math.max(out.extra, w.list.filter((e) => e.expedition != null && !e.dead).length);
  };
  const goTo = (g: { x: number; z: number }) => {
    for (let k = 0; k < 4000 && dist(p, g) > 3; k++) {
      const wp = route(d, p.x, p.z, g.x, g.z), l = Math.hypot(wp.x - p.x, wp.z - p.z), st = Math.min(l, 0.3);
      if (l > 1e-6) { p.x += ((wp.x - p.x) / l) * st; p.z += ((wp.z - p.z) / l) * st; }
      step();
    }
  };
  for (const g of stops) {
    goTo(g);
    for (let k = 0; k < 120; k++) step();
    for (const m of mobs(w)) if (m.rank !== 'boss' && dist(m, g) < 18) { m.dmgBy.set(p.id, m.maxHp); w.kill(m, p); }
    for (let k = 0; k < 60; k++) step();
  }
  const boss = mobs(w).find((e) => e.rank === 'boss')!;
  goTo(boss);
  for (let k = 0; k < 200; k++) step();
  ch.bag = [];
  boss.dmgBy.set(p.id, boss.maxHp);
  w.kill(boss, p);
  out.artifacts = ch.bag.filter((it) => it.rarity === 3).length;
  return out;
}

describe('Rival Expeditions', () => {
  it('is a challenge a door can offer, and two parties of the other realms set out when it is taken', () => {
    expect(CHALLENGES.map((c) => c.id)).toContain('expeditions');
    const { w, p } = hero(70, 1);
    expect(w.enterDungeon('rotheart', true, true)).toBeNull();
    expect(w.challenge).toBe('expeditions');
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow (Heroic: Rival Expeditions)');
    expect(w.expeditions.map((x) => [x.realm, x.state, x.arriveAt])).toEqual([[2, 'coming', w.t + 40], [0, 'coming', w.t + 100]]);
    // plain Heroic has none
    p.lastCombat = -99;
    w.leaveDungeon();
    p.lastCombat = -99;
    expect(w.enterDungeon('rotheart', true)).toBeNull();
    expect(w.expeditions).toEqual([]);
  });

  for (const d of HOME_DUNGEONS) {
    it(`${d.name}: two rounds of four rooms each, walked stop to stop without setting foot in the way in or the boss’s chamber`, () => {
      const rounds = roundsOf(d);
      expect(rounds.map((r) => r.length)).toEqual([4, 4]);
      const stops = rounds.flat();
      expect(new Set(stops.map((s) => `${s.x},${s.z}`)).size).toBe(8);
      const barred = barredRooms(d);
      expect(barred).toHaveLength(2);
      for (const r of rounds) {
        for (const s of r) {
          expect(walkable(d, s.x, s.z, 0.5)).toBe(true);
          expect(barred).not.toContain(roomAt(d, s.x, s.z));
        }
        // there and back again
        for (const [a, b] of [...r.slice(1).map((s, k) => [r[k], s]), ...r.slice(1).map((s, k) => [s, r[k]])]) {
          const leg = walk(d, a, b);
          expect(leg.reached, `${d.id} ${a.x},${a.z} → ${b.x},${b.z}`).toBe(true);
          expect(leg.points.some((q) => barred.includes(roomAt(d, q.x, q.z)))).toBe(false);
        }
      }
      // the rounds reach from deep in the dungeon to near its start, each its own way
      const s = startOf(d);
      const near = (r: { x: number; z: number }[]) => Math.min(...r.map((q) => dist(q, s)));
      for (const r of rounds) expect(near(r)).toBeLessThan(90);
    });
  }

  for (const id of HOME_DUNGEONS.map((d) => d.id)) {
    for (const seed of [70, 7]) {
      it(`${id}, seed ${seed}: each comes in on time out of the hero’s sight, three of its realm at level 20, and nothing else changes`, () => {
        const { w, p } = hero(seed);
        expect(w.enterDungeon(id, true, true)).toBeNull();
        const d = dungeonById(id)!;
        const before = mobs(w).length;
        w.run(EXPEDITION.arrive[0] + 1);
        expect(w.expeditions.map((x) => x.state)).toEqual(['round', 'coming']);
        w.run(EXPEDITION.arrive[1] - EXPEDITION.arrive[0]);
        expect(w.expeditions.map((x) => x.state)).toEqual(['round', 'round']);
        for (const x of w.expeditions) {
          const ms = people(w, x);
          expect(ms.map((m) => [m.kind, m.realm, m.level, m.dungeon, m.noReward])).toEqual(Array(3).fill(['guard', x.realm, 20, id, true]));
          expect(ms[0].title).toMatch(/ expedition$/);
          for (const m of ms) expect(barredRooms(d)).not.toContain(roomAt(d, m.x, m.z));
        }
        expect(w.logs.filter((l) => l.text.startsWith('[Heroic] Far off,'))).toHaveLength(2);
        // six fighters more, the monsters as they were: nobody touched them, the hero waiting at the way in
        expect(w.list.filter((e) => e.expedition != null)).toHaveLength(6);
        w.run(120);
        expect(mobs(w).length).toBe(before);
        expect(p.dead).toBe(false);
        expect(p.hp).toBe(p.maxHp);
      });
    }
  }

  it('a whole run in each dungeon: nobody of them in the way in or the boss’s chamber, one at a time at most, and the boss’s Artifacts at the end', () => {
    const runs = Object.fromEntries(HOME_DUNGEONS.map((d) => [d.id, scriptedRun(d.id, 70)]));
    for (const [id, r] of Object.entries(runs)) {
      expect(r.barred, id).toBe(0);
      expect(r.most, id).toBeLessThanOrEqual(1);
      expect(r.extra, id).toBeLessThanOrEqual(6);
      expect(r.artifacts, id).toBe(HEROIC_BOSS_ITEMS);
    }
    // in Barrowdeep one crosses the party's path; in Rotheart the run passes both by
    expect(runs.barrowdeep.encounters).toBeGreaterThan(0);
    expect(runs.rotheart.encounters).toBe(0);
  });

  it('runs the same way twice from the same seed', () => {
    const where = () => {
      const { w } = arrived();
      w.run(60);
      return w.expeditions.flatMap((x) => people(w, x).map((m) => [Math.round(m.x * 100), Math.round(m.z * 100), m.hp]));
    };
    expect(where()).toEqual(where());
  });

  it('leaves the monsters alone, and they it', () => {
    const { w } = arrived();
    const m = people(w, w.expeditions[0])[0], mob = mobs(w)[0];
    expect(w.hostile(m, mob)).toBe(false);
    expect(w.hostile(mob, m)).toBe(false);
    // the other realm's party is fair game
    expect(w.hostile(m, people(w, w.expeditions[1])[0])).toBe(true);
  });

  it('routes crossing: the two fight where they meet, and the beaten one falls back, let go by the other', () => {
    const { w } = arrived('barrowdeep', 70);
    let met = false;
    for (let k = 0; k < 400 && !w.expeditions.some((x) => x.state === 'retreat' || x.state === 'gone'); k++) {
      w.run(0.5);
      met ||= w.expeditions.some((x, i) => people(w, x).some((m) => w.get(m.target)?.expedition === 1 - i));
    }
    expect(met).toBe(true);
    const beaten = w.expeditions.find((x) => x.state !== 'round')!, winner = w.expeditions.find((x) => x !== beaten)!;
    expect(beaten.state === 'retreat' ? w.logs.some((l) => /expedition falls back\.$/.test(l.text)) : beaten.end === 'beaten').toBe(true);
    w.run(2);
    // nobody goes after a party falling back
    expect(people(w, winner).some((m) => w.get(m.target)?.expedition != null)).toBe(false);
  });

  it('neither takes on the hero’s party while it is fighting the dungeon, and only one at a time', () => {
    const { w, p, d } = arrived();
    Object.assign(p, { hp: 1e7, maxHp: 1e7 });
    const [a, b] = w.expeditions;
    const mob = mobs(w).find((e) => e.rank !== 'boss')!;
    clearMobs(w, mob);
    // the hero in a room of a round, an expedition in plain sight of the hero, the other far off
    const spot = a.route[a.route.length - 1];
    Object.assign(p, { x: spot.x, z: spot.z });
    expect(barredRooms(d)).not.toContain(roomAt(d, p.x, p.z));
    standAt(w, a, { x: spot.x + 10, z: spot.z });
    for (const m of people(w, a)) expect(w.los(m, p)).toBe(true);
    expect(people(w, b).some((m) => w.los(m, p))).toBe(false);
    // a monster is on the hero: it waits
    Object.assign(mob, { x: spot.x + 2, z: spot.z + 2 });
    mob.ai.mode = 'combat';
    mob.target = p.id;
    mob.dmgBy.set(p.id, 1);
    w.run(3);
    expect(onHero(w, a)).toBe(false);
    // the monster gone, it comes on
    w.remove(mob);
    w.run(3);
    expect(onHero(w, a)).toBe(true);
    // and while it is on the hero, the other may go for it but not for the hero's party
    const other = people(w, b)[0];
    Object.assign(other, { x: spot.x - 6, z: spot.z });
    expect(w.los(other, p)).toBe(true);
    expect(mayEngage(w, other, p)).toBe(false);
    expect(mayEngage(w, other, people(w, a)[0])).toBe(true);
    // a monster takes no notice of either
    expect(mayEngage(w, other, mobs(w)[0])).toBe(false);
  });

  it('an ambush: struck first, it fights back at once, monster or no', () => {
    const { w, p } = arrived();
    Object.assign(p, { hp: 1e7, maxHp: 1e7 });
    const [a] = w.expeditions;
    const mob = mobs(w).find((e) => e.rank !== 'boss')!;
    clearMobs(w, mob);
    const spot = a.route[a.route.length - 1];
    Object.assign(p, { x: spot.x, z: spot.z });
    standAt(w, a, { x: spot.x + 5, z: spot.z });
    standAt(w, w.expeditions[1], a.route[0]);
    Object.assign(mob, { x: spot.x - 2, z: spot.z });
    mob.ai.mode = 'combat';
    mob.target = p.id;
    const m = people(w, a)[0];
    p.target = m.id;
    p.attacking = true;
    w.run(4);
    expect(m.hp).toBeLessThan(m.maxHp);
    expect(onHero(w, a)).toBe(true);
  });

  it('never takes on anyone in the hall the hero came in by or the boss’s chamber, even in plain sight', () => {
    const { w, p, d } = arrived();
    Object.assign(p, { hp: 1e7, maxHp: 1e7 });
    const [a] = w.expeditions;
    clearMobs(w);
    const s = startOf(d);
    // the hero just inside the way in, the expedition just outside it, looking in
    const door = { x: s.x + 16, z: s.z };
    expect(barredRooms(d)).toContain(roomAt(d, s.x + 8, s.z));
    Object.assign(p, { x: s.x + 8, z: s.z });
    standAt(w, a, door);
    const looking = people(w, a).filter((m) => w.los(m, p) && dist(m, p) <= EXPEDITION.sight);
    expect(looking.length).toBeGreaterThan(0);
    for (const m of looking) expect(mayEngage(w, m, p)).toBe(false);
    w.run(8);
    expect(onHero(w, a)).toBe(false);
    // it never so much as started on the hero
    expect(a.calmUntil).toBe(0);
    expect(p.hp).toBe(p.maxHp);
    for (const m of people(w, a)) expect(barredRooms(d)).not.toContain(roomAt(d, m.x, m.z));
    // nor in the boss's chamber
    const boss = mobs(w).find((e) => e.rank === 'boss')!;
    Object.assign(p, { x: boss.x - 6, z: boss.z });
    standAt(w, a, { x: boss.x - 14, z: boss.z });
    w.run(6);
    expect(onHero(w, a)).toBe(false);
  });

  it('gives up on someone out of its sight, then leaves the hero’s party be for a while', () => {
    const { w, p } = arrived();
    Object.assign(p, { hp: 1e7, maxHp: 1e7 });
    const [a] = w.expeditions;
    clearMobs(w);
    const spot = a.route[a.route.length - 1];
    Object.assign(p, { x: spot.x, z: spot.z });
    standAt(w, a, { x: spot.x + 8, z: spot.z });
    w.run(3);
    expect(onHero(w, a)).toBe(true);
    // the hero is somewhere it cannot see: past a wall, further than it may follow
    const far = a.route[0];
    Object.assign(p, { x: far.x, z: far.z });
    expect(people(w, a).some((m) => w.los(m, p))).toBe(false);
    w.run(EXPEDITION.lost + 1.5);
    expect(onHero(w, a)).toBe(false);
    expect(a.calmUntil).toBeGreaterThan(w.t);
    // back in plain sight while it is calm: it leaves the hero be
    Object.assign(p, { x: spot.x, z: spot.z });
    standAt(w, a, { x: spot.x + 8, z: spot.z });
    w.run(4);
    expect(onHero(w, a)).toBe(false);
    w.run(EXPEDITION.calm);
    expect(onHero(w, a)).toBe(true);
  });

  it('beaten down, falls back to the far end of its round, out of sight, and leaves for good', () => {
    const { w, d } = arrived();
    const [a] = w.expeditions;
    for (const m of people(w, a)) m.hp = Math.round(m.maxHp * 0.3);
    w.run(0.5);
    expect(a.state).toBe('retreat');
    expect(w.logs.some((l) => /expedition falls back\.$/.test(l.text))).toBe(true);
    w.run(EXPEDITION.leave + 5);
    expect(a.state).toBe('gone');
    expect(a.end).toBe('left');
    expect(w.list.some((e) => e.expedition === 0)).toBe(false);
    expect(w.logs.some((l) => l.text.endsWith(`expedition has left ${d.name}.`))).toBe(true);
    w.run(60);
    expect(w.list.some((e) => e.expedition === 0)).toBe(false);
  });

  it('is worth nothing: no experience, coin, loot, realm points or kills', () => {
    const { w, p, ch } = arrived();
    const was = { xp: ch.xp, rp: ch.rp, copper: ch.copper, kills: ch.kills, realmKills: ch.realmKills, bag: ch.bag.length };
    const [a] = w.expeditions;
    for (const m of people(w, a)) {
      m.dmgBy.set(p.id, m.maxHp);
      w.kill(m, p);
    }
    expect(a.end).toBe('beaten');
    expect(w.logs.some((l) => /expedition is beaten\.$/.test(l.text))).toBe(true);
    expect({ xp: ch.xp, rp: ch.rp, copper: ch.copper, kills: ch.kills, realmKills: ch.realmKills, bag: ch.bag.length }).toEqual(was);
  });

  it('the run can still be won after both are beaten, or after they wipe the hero', () => {
    for (const how of ['beaten', 'wipe'] as const) {
      const { w, p, ch } = arrived();
      if (how === 'beaten') {
        for (const x of w.expeditions) for (const m of people(w, x)) { m.dmgBy.set(p.id, 1); w.kill(m, p); }
        expect(w.expeditions.map((x) => x.end)).toEqual(['beaten', 'beaten']);
      } else {
        const [a] = w.expeditions;
        const boss = mobs(w).find((e) => e.rank === 'boss')!;
        clearMobs(w);
        const spot = a.route[a.route.length - 1];
        Object.assign(p, { x: spot.x, z: spot.z });
        standAt(w, a, { x: spot.x + 6, z: spot.z });
        expect(boss.dead).toBe(false);
        for (let k = 0; k < 120 && !p.dead; k++) w.run(0.5);
        expect(p.dead).toBe(true);
        w.release();
        const s = startOf(dungeonById('barrowdeep')!);
        expect(dist(p, s)).toBeLessThan(1);
        // back at the way in, and left be there
        w.run(20);
        expect(p.dead).toBe(false);
        expect(w.expeditions.some((x) => onHero(w, x))).toBe(false);
      }
      ch.bag = [];
      const boss = mobs(w).find((e) => e.rank === 'boss')!;
      boss.dmgBy.set(p.id, boss.maxHp);
      w.kill(boss, p);
      expect(ch.bag.filter((it) => it.rarity === 3), how).toHaveLength(HEROIC_BOSS_ITEMS);
    }
  });

  it('hears a party close by and out of sight, once', () => {
    const { w, p } = arrived();
    const [a] = w.expeditions;
    const lead = people(w, a)[0];
    // somewhere near the leader but out of its sight
    const near = a.route.concat(w.expeditions[1].route).find((s) => dist(s, lead) < EXPEDITION.hear && !w.los(lead, s));
    expect(near).toBeDefined();
    for (const m of people(w, a)) Object.assign(m, { ai: { ...m.ai, post: { x: m.x, z: m.z, facing: 0 } } });
    Object.assign(p, { x: near!.x, z: near!.z });
    w.run(1);
    const heard = w.logs.filter((l) => /voices close by\.$/.test(l.text));
    expect(heard.length).toBeGreaterThanOrEqual(1);
    w.run(5);
    expect(w.logs.filter((l) => /voices close by\.$/.test(l.text))).toHaveLength(heard.length);
  });

  it('goes with the run: leaving ends both, and nothing of them is left', () => {
    const { w, p } = arrived();
    p.lastCombat = -99;
    expect(w.leaveDungeon()).toBeNull();
    expect(w.expeditions).toEqual([]);
    expect(w.list.some((e) => e.expedition != null)).toBe(false);
  });
});
