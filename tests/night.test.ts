import { describe, expect, it } from 'vitest';
import { quarries } from '../src/game/bounty';
import { MOB_BY_ID, NAMED, classFor } from '../src/game/data';
import type { RealmId } from '../src/game/geo';
import { NIGHT_NAMED_UP, NIGHT_RISE, NIGHT_XP, PUP_NIGHT, WOLF_NIGHT, nightNo } from '../src/game/night';
import { GUARDIANS, ruinLevel } from '../src/game/relic';
import { World, DAY_SECONDS, DAY_START } from '../src/game/world';

/** The world time at day-fraction `f` (0 is midnight) on day `day`, days counted from when the world starts, so the dawn after a day's dusk is on that same day. */
const at = (f: number, day = 0) => (((f - DAY_START + 1) % 1) + day) * DAY_SECONDS;
const NOON = 0.5, DUSK = 0.75 + 1.5 / 24, MIDNIGHT = 0.999, DAWN = 0.25;

function hero(realm: RealmId = 0, level = 10, populate = true) {
  const w = new World(7, { headless: true, populate });
  const ch = World.newChar('Owl', realm, classFor(realm, 'tank'), 7);
  ch.level = level;
  const p = w.spawnPlayer(ch);
  return { w, ch, p };
}

/** Moves the clock on to `t` and lets a couple of seconds pass. */
function until(w: World, t: number) {
  w.t = Math.max(w.t, t - 1.5);
  w.run(2);
}

const risen = (w: World) => w.nights.risen.map((id) => w.get(id)!).filter((e) => e && !e.dead);
const homeRuins = (w: World) => w.landmarks.filter((r) => r.realm !== -1);

describe('monsters of the night', () => {
  it('knows night from day by the same sun the sky goes by', () => {
    const { w } = hero(0, 10, false);
    for (const [f, night] of [[NOON, false], [0.76, false], [0.8, true], [0, true], [0.2, true], [0.22, false]] as const) {
      w.t = at(f);
      expect(w.isNight(), `f=${f}`).toBe(night);
    }
  });

  it('at noon no ruin has company; at nightfall each homeland ruin has two of its realm’s guardian kinds, at its level', () => {
    const { w } = hero();
    until(w, at(NOON));
    expect(risen(w)).toHaveLength(0);
    expect(w.list.some((e) => e.night)).toBe(false);
    until(w, at(DUSK));
    const ruins = homeRuins(w);
    expect(ruins.length).toBe(15);
    for (const r of ruins) {
      const here = risen(w).filter((e) => !e.named && Math.hypot(e.x - r.x, e.z - r.z) < 20);
      expect(here, r.name).toHaveLength(NIGHT_RISE);
      const kinds = GUARDIANS[r.realm as RealmId];
      expect(here.map((e) => e.mob!.id).sort()).toEqual([...kinds].sort());
      const lvl = Math.max(1, Math.min(21, ruinLevel(r)));
      for (const e of here) {
        expect(e.level).toBeGreaterThanOrEqual(lvl - 1);
        expect(e.level).toBeLessThanOrEqual(lvl);
        expect(e.respawn).toBeUndefined();
        expect(e.stealthed).toBeFalsy();
      }
    }
  });

  it('tells a hero out in their homeland that night falls, once', () => {
    const { w, p } = hero();
    p.x = 0; p.z = -700;
    until(w, at(0.7));
    until(w, at(DUSK));
    until(w, at(MIDNIGHT));
    expect(w.logs.filter((l) => l.text === 'Night falls. The ruins stir.')).toHaveLength(1);
  });

  it('at dawn the night’s monsters sink away, all but one in a fight, which goes when the fight is over; none pile up', () => {
    const { w, p } = hero(0, 20);
    // only the hero's fight: an adventurer still fighting at dawn would keep its monster up too
    for (const e of w.list.slice()) if (e.kind === 'adventurer') w.remove(e);
    until(w, at(DUSK));
    const busy = risen(w)[0];
    // the hero, unkillable, in a fight with it as the sun comes up
    p.hp = p.maxHp = 1e7;
    Object.assign(p, { x: busy.x + 2, z: busy.z });
    busy.target = p.id; busy.threat.set(p.id, 100); busy.ai.mode = 'combat';
    until(w, at(DAWN + 0.05, 0));
    expect(w.isNight()).toBe(false);
    expect(risen(w)).toEqual([busy]);
    // the hero walks off and the fight is over: it goes
    busy.threat.clear(); busy.target = null; busy.ai.mode = 'idle';
    p.x += 500;
    w.run(1.1);
    expect(risen(w)).toHaveLength(0);
    expect(w.list.some((e) => e.night && !e.dead)).toBe(false);
    // three nights on, there are never more than a night's worth
    for (let d = 1; d <= 3; d++) {
      until(w, at(DUSK, d));
      expect(risen(w).length).toBeLessThanOrEqual(homeRuins(w).length * NIGHT_RISE + 3);
      until(w, at(DAWN + 0.05, d));
      expect(risen(w)).toHaveLength(0);
    }
  });

  it('leaves a ruin where a relic is being recovered to its own guardians', () => {
    const { w, ch } = hero(0, 12);
    let t = null;
    for (let k = 0; k < 20 && !t; k++) { ch.kills = k; t = w.offerRelic(); }
    expect(t).toBeTruthy();
    w.acceptTask(t!);
    const r = w.landmarks.find((x) => x.id === t!.ruin)!;
    until(w, at(DUSK));
    expect(risen(w).filter((e) => Math.hypot(e.x - r.x, e.z - r.z) < 20)).toHaveLength(0);
    expect(risen(w).length).toBeGreaterThan(0);
  });

  /** A monster of `kind` and a hero `d` metres off, on open ground well away from anyone. */
  function face(kind: string, d: number, f: number) {
    const { w, p } = hero(0, 6, false);
    w.t = at(f);
    const def = MOB_BY_ID[kind];
    const lvl = Math.max(def.levels[0], Math.min(def.levels[1], 6));
    p.x = 40; p.z = -760; p.y = w.geo.standY(p.x, p.z);
    p.level = lvl; p.hp = p.maxHp = 1e5;
    const m = w.makeMob(def, lvl, p.x + d, p.z);
    m.stealthed = false;
    w.add(m);
    return { w, p, m };
  }
  const notices = (kind: string, d: number, f: number) => {
    const { w, m } = face(kind, d, f);
    w.run(3);
    return m.ai.mode === 'combat';
  };

  it('wolves notice a hero from farther at night, and young wolves come for them; MOBS is as it was', () => {
    const before = MOB_BY_ID.grey_wolf.aggro;
    const d = before * (1 + WOLF_NIGHT) / 2;
    expect(notices('grey_wolf', d, NOON)).toBe(false);
    expect(notices('grey_wolf', d, MIDNIGHT)).toBe(true);
    expect(notices('young_wolf', PUP_NIGHT - 2, NOON)).toBe(false);
    expect(notices('young_wolf', PUP_NIGHT - 2, MIDNIGHT)).toBe(true);
    expect(MOB_BY_ID.grey_wolf.aggro).toBe(before);
    expect(MOB_BY_ID.young_wolf.aggro).toBe(0);
  });

  it('a boar asleep at night does not wander and does not attack first', () => {
    const { w, m } = face('boar', 3, MIDNIGHT);
    const x = m.x, z = m.z;
    w.run(60);
    expect(m.ai.mode).toBe('idle');
    expect(Math.hypot(m.x - x, m.z - z)).toBeLessThan(0.01);
    // by day it ambles about
    const day = face('boar', 30, NOON);
    w.t = at(NOON);
    let moved = false;
    for (let i = 0; i < 60 && !moved; i++) { day.w.run(1); moved = day.m.ai.mode === 'wander'; }
    expect(moved).toBe(true);
  });

  it('a stealther can slip past a sleepy brigand, but not past a bowman on watch', () => {
    const sword = MOB_BY_ID.brigand.aggro * 0.7, bow = MOB_BY_ID.brigand_archer.aggro * 0.7;
    expect(notices('brigand', sword, NOON)).toBe(true);
    expect(notices('brigand', sword, MIDNIGHT)).toBe(false);
    expect(notices('brigand_archer', bow, MIDNIGHT)).toBe(true);
  });

  it('each realm’s named night monster rises at its ruin on the nights it should, and is never offered as a bounty', () => {
    const { w } = hero(0, 12);
    const seen: Record<number, number> = { 0: 0, 1: 0, 2: 0 };
    for (let d = 0; d < 8; d++) {
      until(w, at(DUSK, d));
      const k = nightNo(w.t);
      for (const realm of [0, 1, 2] as const) {
        const n = NAMED.find((x) => x.night && x.realm === realm)!;
        const e = risen(w).find((x) => x.name === n.name);
        expect(!!e, `${n.name} night ${k}`).toBe(w.nights.namedWalks(realm, k));
        if (!e) continue;
        seen[realm]++;
        const r = w.nights.namedRuin(realm)!;
        expect(Math.hypot(e.x - r.x, e.z - r.z)).toBeLessThan(20);
        expect(e.mob!.id).toBe(n.mob);
        expect(e.level).toBe(Math.min(21, Math.max(1, ruinLevel(r)) + NIGHT_NAMED_UP));
        w.char!.realm = realm;
        w.char!.level = e.level;
        expect(quarries(w).some((q) => q.name === n.name)).toBe(false);
      }
      until(w, at(DAWN + 0.05, d));
    }
    for (const realm of [0, 1, 2]) expect(seen[realm]).toBeGreaterThan(0);
    // and no camp holds one
    const fresh = new World(7, { headless: true });
    expect(fresh.list.some((e) => NAMED.some((n) => n.night && n.name === e.name))).toBe(false);
  });

  it('the same seed gives the same nights', () => {
    const a = hero().w, b = hero().w;
    until(a, at(DUSK)); until(b, at(DUSK));
    const where = (w: World) => risen(w).map((e) => `${e.name}@${e.x.toFixed(2)},${e.z.toFixed(2)}`).sort();
    expect(where(a)).toEqual(where(b));
    for (let k = 0; k < 10; k++) for (const r of [0, 1, 2]) expect(a.nights.namedWalks(r, k)).toBe(b.nights.namedWalks(r, k));
  });

  it('pays a little more for a monster that only walks at night', () => {
    const xpFor = (night: boolean) => {
      const { w, ch, p } = hero(0, 10, false);
      const m = w.makeMob(MOB_BY_ID.skeleton, 10, p.x + 3, p.z);
      m.night = night;
      w.add(m);
      const xp = ch.xp;
      m.dmgBy.set(p.id, m.maxHp);
      w.kill(m, p);
      return ch.xp - xp;
    };
    const day = xpFor(false), night = xpFor(true);
    expect(day).toBeGreaterThan(0);
    expect(night).toBeGreaterThan(day);
    expect(Math.abs(night - day * NIGHT_XP)).toBeLessThanOrEqual(1);
  });
});
