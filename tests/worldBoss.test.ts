import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { classFor, BOSSES, type Role } from '../src/game/data';
import { BUILDS, autoSpec } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { roadDist, siteById, REALM_DEFS, type RealmId } from '../src/game/geo';
import { WORLD_BOSS, awakeBoss, findLairs, inZone } from '../src/game/worldBoss';
import { movesOf } from '../src/game/bossMoves';
import { inside } from '../src/game/hazards';
import { situation } from '../src/ui/musicPlan';
import type { Entity } from '../src/game/types';
import { HUNTERS_RP, heroPerk } from '../src/game/perks';

/** A level-`level` tank hero of a realm in Superior gear of their level, with companions of these roles. */
function party(realm: RealmId, level: number, roles: Role[], seed = 7) {
  const w = new World(seed, { headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Warder', realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, level, { slot: s, rarity: 2, quality: 0.93 });
  ch.copper = 1e6;
  const p = w.spawnPlayer(ch);
  for (const r of roles) expect(w.hire(r)).toBeNull();
  return { w, ch, p };
}

/** Wakes the realm's world boss now, rather than at its hour. */
function wakeNow(w: World, realm: RealmId) {
  w.worldBoss[realm].next = w.t + 1;
  w.run(2.1);
  const b = awakeBoss(w, realm);
  expect(b).toBeTruthy();
  return b!;
}

/** Takes the adventurers out of the world, so nothing but the test goes near the boss. */
const noAdventurers = (w: World) => { for (const e of w.list.slice()) if (e.kind === 'adventurer') w.remove(e); };

const put = (w: World, e: Entity, x: number, z: number) => { e.x = x; e.z = z; e.y = w.geo.standY(x, z); };

/** Stands the hero 20 m from the lair on the town's side, with the party round them. */
function toLair(w: World, p: Entity, realm: RealmId) {
  const lair = w.worldBoss[realm].lair, town = siteById(`town${realm}`);
  const a = Math.atan2(town.z - lair.z, town.x - lair.x);
  put(w, p, lair.x + Math.cos(a) * 20, lair.z + Math.sin(a) * 20);
  w.gatherParty(false);
}

/**
 * Plays the fight as a player would: hit the boss, turn on whatever of its dead comes for you,
 * and step out of marked ground. True if it falls with the hero standing.
 */
function fight(w: World, p: Entity, b: Entity, secs: number) {
  const dt = 0.05;
  for (let i = 0; i < secs / dt && !b.dead && !p.dead; i++) {
    const add = w.list.find((m) => m.kind === 'mob' && !m.dead && m !== b && m.target === p.id && Math.hypot(m.x - p.x, m.z - p.z) < 12);
    const foe = add ?? b;
    p.target = foe.id;
    p.attacking = true;
    const h = w.hazards.find((h) => h.stage === 'warning' && h.boss === b.id && inside(h.shape, p, 1));
    if (h) {
      const a = Math.atan2(p.z - b.z, p.x - b.x) + Math.PI / 2;
      w.moveToward(p, p.x + Math.cos(a) * 6, p.z + Math.sin(a) * 6, dt, 0);
    } else if (Math.hypot(foe.x - p.x, foe.z - p.z) > foe.radius + 2) w.moveToward(p, foe.x, foe.z, dt, foe.radius + 1.5);
    w.tick(dt);
  }
  return b.dead && !p.dead;
}

const said = (w: World, from: number, re: RegExp) => w.logs.slice(from).filter((l) => re.test(l.text));

describe('world bosses', () => {
  it('lairs once per realm by the seed, deep in the homeland and clear of roads, camps and doors', () => {
    for (const seed of [1, 7, 42]) {
      const w = new World(seed, { headless: true });
      expect(findLairs(w)).toEqual(w.worldBossLair);
      expect(new World(seed, { headless: true }).worldBossLair).toEqual(w.worldBossLair);
      w.worldBossLair.forEach((l, r) => {
        const town = siteById(`town${r}`);
        const d = Math.hypot(l.x - town.x, l.z - town.z);
        expect(d).toBeGreaterThanOrEqual(WORLD_BOSS.near);
        expect(d).toBeLessThanOrEqual(WORLD_BOSS.far);
        expect(roadDist(l.x, l.z)).toBeGreaterThanOrEqual(WORLD_BOSS.fromRoad);
        for (const c of w.camps) expect(Math.hypot(c.x - l.x, c.z - l.z)).toBeGreaterThanOrEqual(WORLD_BOSS.fromCamp);
        for (const e of w.entrances) expect(Math.hypot(e.x - l.x, e.z - l.z)).toBeGreaterThanOrEqual(WORLD_BOSS.fromCamp);
        expect(w.geo.ridge(l.x, l.z)).toBeLessThan(0.12);
        expect(w.geo.height(l.x, l.z)).toBeGreaterThan(1.5);
        expect(REALM_DEFS[r].zones).toContain(w.geo.zoneAt(l.x, l.z).name);
      });
    }
  });

  it('warns the realm a minute ahead, wakes at its lair on the hour, and is marked for its own realm only', () => {
    const { w, p } = party(2, 20, []);
    noAdventurers(w);
    const first = WORLD_BOSS.first[2];
    w.t = first - WORLD_BOSS.warn - 2;
    let from = w.logs.length;
    w.run(1);
    expect(said(w, from, /waking/)).toHaveLength(0);
    w.run(2);
    const zone = inZone(w.geo.zoneAt(w.worldBoss[2].lair.x, w.worldBoss[2].lair.z).name);
    expect(said(w, from, /waking/).map((l) => l.text)).toEqual([`The ice cracks in ${zone}. Something old is waking.`]);
    w.run(WORLD_BOSS.warn - 4);
    expect(awakeBoss(w, 2)).toBeUndefined();
    from = w.logs.length;
    w.run(3);
    const b = awakeBoss(w, 2)!;
    expect(b.name).toBe('Bergelmir');
    expect(b.level).toBe(WORLD_BOSS.level);
    expect(b.rank).toBe('boss');
    expect(Math.hypot(b.x - w.worldBoss[2].lair.x, b.z - w.worldBoss[2].lair.z)).toBeLessThan(13);
    expect(said(w, from, /Bergelmir has woken/)).toHaveLength(1);
    // the other realms' heroes hear nothing of it
    expect(said(w, 0, /Ser Aldous|Grandfather Thorn/)).toHaveLength(0);
    // and the next wakes forty minutes after this one
    expect(w.worldBoss[2].next).toBe(first + WORLD_BOSS.every);
    void p;
  });

  it('goes back to sleep after fifteen minutes with no one fighting it', () => {
    const { w } = party(0, 20, []);
    noAdventurers(w);
    const b = wakeNow(w, 0);
    w.run(10);
    // nothing near it all the while: skip ahead on the clock
    w.t += WORLD_BOSS.idle - 15;
    w.run(2);
    expect(awakeBoss(w, 0)).toBe(b);
    const from = w.logs.length;
    w.run(7);
    expect(awakeBoss(w, 0)).toBeUndefined();
    expect(w.get(b.id)).toBeUndefined();
    expect(said(w, from, /Ser Aldous sinks back into the earth\./)).toHaveLength(1);
  });

  it('keeps to its lair, and goes home and heals once the fight is given up', () => {
    const { w, p } = party(1, 20, []);
    noAdventurers(w);
    const b = wakeNow(w, 1);
    toLair(w, p, 1);
    p.target = b.id;
    p.attacking = true;
    for (let i = 0; i < 200 && b.hp === b.maxHp; i++) {
      w.moveToward(p, b.x, b.z, 0.05, b.radius + 1.5);
      w.tick(0.05);
    }
    expect(b.hp).toBeLessThan(b.maxHp);
    expect(b.ai.mode).toBe('combat');
    // the hero runs far off: it waits a while, never following past its reach
    p.attacking = false;
    p.target = null;
    const lair = w.worldBoss[1].lair;
    put(w, p, lair.x + 200, lair.z);
    w.run(WORLD_BOSS.lost - 5);
    expect(b.ai.mode).toBe('combat');
    expect(Math.hypot(b.x - lair.x, b.z - lair.z)).toBeLessThan(WORLD_BOSS.leash);
    w.run(60);
    expect(b.hp).toBe(b.maxHp);
    expect(b.ai.mode === 'idle' || b.ai.mode === 'wander').toBe(true);
    expect(Math.hypot(b.x - lair.x, b.z - lair.z)).toBeLessThan(13);
  });

  it('calls the realm’s adventurers of level 14 and up from 400 m, and they say so', () => {
    const { w } = party(0, 20, []);
    noAdventurers(w);
    const lair = w.worldBoss[0].lair;
    const town = siteById('town0');
    const a = Math.atan2(town.z - lair.z, town.x - lair.x);
    const at = (d: number) => ({ x: lair.x + Math.cos(a) * d, z: lair.z + Math.sin(a) * d });
    const mk = (level: number, d: number, realm: RealmId = 0) => {
      const { x, z } = at(d);
      const e = w.makeCombatant('adventurer', classFor(realm, 'tank'), realm, level, x, z, `Adv${level}_${d}_${realm}`);
      e.ai.mode = 'hunt';
      return w.add(e);
    };
    const strong = mk(16, 300), weak = mk(12, 300), far = mk(18, 0);
    put(w, far, lair.x + Math.cos(a) * 470, lair.z + Math.sin(a) * 470);
    const from = w.logs.length;
    const b = wakeNow(w, 0);
    w.run(2);
    expect(strong.ai.huntId).toBe(b.id);
    expect(weak.ai.huntId).not.toBe(b.id);
    expect(far.ai.huntId).not.toBe(b.id);
    expect(said(w, from, /^\[Region\] Adv16_300_0: .*Ser Aldous/)).toHaveLength(1);
    // the strong one walks there and joins in
    const d0 = Math.hypot(strong.x - b.x, strong.z - b.z);
    w.run(40);
    expect(Math.hypot(strong.x - b.x, strong.z - b.z) < d0 - 100 || b.dmgBy.has(strong.id)).toBe(true);
  });

  it('pays a party that did a twentieth of its damage, once, and not one that did less', () => {
    const outcome = (share: number) => {
      const { w, ch, p } = party(2, 20, []);
      noAdventurers(w);
      const b = wakeNow(w, 2);
      const helper = w.add(w.makeCombatant('adventurer', classFor(2, 'tank'), 2, 20, b.x + 3, b.z, 'Helper'));
      b.dmgBy.set(p.id, share * 1000);
      b.dmgBy.set(helper.id, (1 - share) * 1000);
      const rp = ch.rp, bag = ch.bag.length, copper = ch.copper, from = w.logs.length;
      w.kill(b, helper);
      w.run(1);
      const fell = said(w, from, /^Bergelmir has fallen in /).length;
      const rpFor = Math.round(WORLD_BOSS.rp * (heroPerk(w, 'hunters') ? HUNTERS_RP : 1));
      return { rpFor, got: ch.rp - rp, items: ch.bag.slice(bag), copper: ch.copper - copper, fell, again: () => { const n = ch.rp; w.run(30); return ch.rp - n; } };
    };
    const paid = outcome(0.06);
    expect(paid.got).toBe(paid.rpFor);
    expect(paid.items.map((i) => i.rarity).sort()).toEqual([2, 3]);
    expect(paid.items.every((i) => i.level === WORLD_BOSS.itemLevel)).toBe(true);
    expect(paid.items.find((i) => i.rarity === 3)!.name.startsWith('Bergelmir’s')).toBe(true);
    expect(paid.copper).toBeGreaterThan(0);
    expect(paid.fell).toBe(1);
    expect(paid.again()).toBe(0);
    const unpaid = outcome(0.01);
    expect(unpaid.got).toBe(0);
    expect(unpaid.items).toHaveLength(0);
    // the realm still hears it fall
    expect(unpaid.fell).toBe(1);
  });

  it('writes its fall into the chronicle, and the hero\'s part only when the party earned its reward', () => {
    for (const share of [0.06, 0.01]) {
      const { w, ch, p } = party(2, 20, []);
      noAdventurers(w);
      const b = wakeNow(w, 2);
      const helper = w.add(w.makeCombatant('adventurer', classFor(2, 'tank'), 2, 20, b.x + 3, b.z, 'Helper'));
      b.dmgBy.set(p.id, share * 1000);
      b.dmgBy.set(helper.id, (1 - share) * 1000);
      w.kill(b, helper);
      w.run(1);
      expect(w.chronicle.shared.filter((e) => e.kind === 'boss').map((e) => e.boss)).toEqual(['bergelmir']);
      expect(w.chronicle.heroes[ch.id]?.map((e) => [e.key, e.did]) ?? []).toEqual(share > 0.05 ? [[w.chronicle.shared.find((e) => e.kind === 'boss')!.key, ['boss']]] : []);
    }
  });

  for (const realm of [0, 1, 2] as RealmId[]) {
    const id = WORLD_BOSS.ids[realm];
    it(`${BOSSES[id].name}: both moves mark open ground, and the boss music plays`, () => {
      const { w, p } = party(realm, 20, []);
      noAdventurers(w);
      const b = wakeNow(w, realm);
      toLair(w, p, realm);
      p.maxHp = p.hp = 1e7; // to see every move, not to win
      p.target = b.id;
      p.attacking = true;
      const seen = new Set<string>();
      let music = false;
      for (let i = 0; i < 20 * 60 && seen.size < 2; i++) {
        if (Math.hypot(b.x - p.x, b.z - p.z) > b.radius + 2) w.moveToward(p, b.x, b.z, 0.05, b.radius + 1.5);
        w.tick(0.05);
        for (const h of w.hazards) if (h.boss === b.id) {
          seen.add(h.ab);
          expect(Number.isFinite(h.shape.x) && Number.isFinite(h.shape.z)).toBe(true);
          expect(w.geo.zoneAt(h.shape.x, h.shape.z).kind).toBe('home');
        }
        music ||= !!situation(w)?.boss;
      }
      expect([...seen].sort()).toEqual(movesOf(id).map((m) => m.ab).sort());
      expect(music).toBe(true);
    });
  }

  it('falls to a hero with three companions; not to a hero alone', () => {
    const results: boolean[] = [];
    for (const seed of [7, 11]) {
      const { w, p } = party(1, 20, ['healer', 'caster', 'archer'], seed);
      const b = wakeNow(w, 1);
      toLair(w, p, 1);
      results.push(fight(w, p, b, 300));
    }
    expect(results).toEqual([true, true]);
    const { w, p } = party(1, 20, [], 7);
    noAdventurers(w);
    const b = wakeNow(w, 1);
    toLair(w, p, 1);
    expect(fight(w, p, b, 300)).toBe(false);
    expect(b.hp).toBeGreaterThan(b.maxHp * 0.5);
  }, 120000);

  it('brings fallen adventurers back out of town', () => {
    const w = new World(7, { headless: true });
    const a = w.list.find((e) => e.kind === 'adventurer' && e.realm === 1)!;
    const { name, level, cls } = a;
    w.kill(a, a);
    w.run(20);
    expect(w.list.some((e) => e.kind === 'adventurer' && e.name === name)).toBe(false);
    w.run(100);
    const back = w.list.find((e) => e.kind === 'adventurer' && e.name === name && !e.dead)!;
    expect(back).toBeTruthy();
    expect([back.level, back.cls]).toEqual([level, cls]);
    const town = siteById('town1');
    // The adventurer can already be chasing prey by 120s. Check where they returned.
    expect(Math.hypot(back.spawn.x - town.x, back.spawn.z - town.z)).toBeCloseTo(30);
  }, 60000);
});
