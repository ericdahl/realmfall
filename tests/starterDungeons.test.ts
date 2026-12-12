import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { BOSSES, classFor, type Role } from '../src/game/data';
import { HOME_DUNGEONS, STARTER_DUNGEONS, STARTER_Z, DUNGEON_X, dungeonAt, route, type DungeonDef } from '../src/game/dungeon';
import { BUILDS, autoSpec } from '../src/game/specs';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { homeLevel, roadDist, siteById, type RealmId } from '../src/game/geo';
import type { Entity } from '../src/game/types';

/** A tank hero of a realm at a level, in Fine gear a level below theirs, with companions of these roles. */
function party(realm: RealmId, level: number, roles: Role[], seed = 11) {
  const w = new World(seed, { headless: true });
  const cls = classFor(realm, 'tank');
  const ch = World.newChar('Warder', realm, cls, seed);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  const rng = new Rng(seed);
  for (const s of SLOTS) ch.equip[s] = makeItem(rng, cls, Math.max(1, level - 1), { slot: s, rarity: 1, quality: 0.93 });
  ch.copper = 1e6;
  const p = w.spawnPlayer(ch);
  for (const r of roles) expect(w.hire(r)).toBeNull();
  return { w, ch, p, cls };
}

const inside = (w: World, d: DungeonDef) => w.list.filter((e) => e.dungeon === d.id && !e.dead && e.kind === 'mob');

/**
 * Plays a dungeon through as a player would: walk to each spawn in turn, fight whatever comes,
 * rest between fights. True if the boss falls with the hero standing.
 */
function clear(w: World, p: Entity, d: DungeonDef, opener: string) {
  expect(w.enterDungeon(d.id)).toBeNull();
  const dt = 0.05;
  const fighting = () => inside(w, d).filter((m) => m.ai.mode === 'combat' || m.target);
  for (const s of d.spawns) {
    for (let i = 0; i < 20 * 400; i++) {
      if (p.dead) return false;
      const foes = fighting();
      const here = inside(w, d).filter((m) => Math.hypot(m.spawn.x - s.x, m.spawn.z - s.z) < 9);
      if (!foes.length && !here.length) break;
      const next = (foes.length ? foes : here).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (!foes.length && (p.hp < p.maxHp * 0.85 || w.companions().some((c) => !c.dead && c.maxPower && c.power < c.maxPower * 0.6))) {
        // rest before the next pull
        p.attacking = false;
        w.tick(dt);
        continue;
      }
      p.target = next.id;
      p.attacking = true;
      const reach = next.radius + 2;
      if (Math.hypot(next.x - p.x, next.z - p.z) > reach + 0.5) {
        // through each doorway on the way, and up to arm's length of the foe at the end
        const wp = route(d, p.x, p.z, next.x, next.z);
        const last = Math.hypot(wp.x - next.x, wp.z - next.z) < 0.1;
        w.moveToward(p, wp.x, wp.z, dt, last ? reach : 0);
      } else if (!p.queuedStyle && p.endu > 15) w.useAbility(p, opener);
      w.tick(dt);
    }
  }
  return !p.dead && !inside(w, d).some((m) => m.rank === 'boss');
}

describe('the starter dungeons', () => {
  it('lie well clear of the home dungeons and the vault, with levels 7 to 11', () => {
    for (const d of STARTER_DUNGEONS) {
      expect(d.starter).toBe(true);
      expect(d.levels).toEqual([7, 11]);
      expect(d.oz).toBe(STARTER_Z);
      for (const r of d.rects) for (const [x, z] of [[r.x0 + 0.5, r.z0 + 0.5], [r.x1 - 0.5, r.z1 - 0.5]]) expect(dungeonAt(x, z)).toBe(d);
      expect(d.spawns.map((s) => [s.kind, s.level])).toEqual([['pack', 7], ['pack', 8], ['pack', 9], ['mini', 10], ['boss', 11]]);
    }
    // the home dungeons are where and what they were
    HOME_DUNGEONS.forEach((d, realm) => {
      expect([d.ox, d.oz, d.levels]).toEqual([DUNGEON_X + realm * 600, 0, [13, 18]]);
      expect(d.spawns.map((s) => s.level)).toEqual([13, 14, 14, 15, 15, 16, 16, 17, 18]);
      expect(d.starter).toBeUndefined();
    });
  });

  it('each has a door in its homeland in level 7 to 10 country, off the road and clear of camps', () => {
    for (const seed of [1, 7, 42]) {
      const w = new World(seed, { headless: true });
      for (const d of STARTER_DUNGEONS) {
        const doors = w.entrances.filter((en) => en.dungeon === d);
        expect(doors.length).toBe(1);
        const en = doors[0], town = siteById(`town${d.realm}`);
        expect(en.realm).toBe(d.realm);
        const lvl = homeLevel(Math.hypot(en.x - town.x, en.z - town.z));
        expect(lvl).toBeGreaterThanOrEqual(7);
        expect(lvl).toBeLessThanOrEqual(10);
        expect(roadDist(en.x, en.z)).toBeGreaterThan(16);
        for (const c of w.camps) expect(Math.hypot(c.x - en.x, c.z - en.z)).toBeGreaterThan(30);
        for (const o of w.entrances) if (o !== en) expect(Math.hypot(o.x - en.x, o.z - en.z)).toBeGreaterThan(120);
      }
    }
  });

  for (const d of STARTER_DUNGEONS) {
    describe(d.name, () => {
      it('entering brings out its packs, lieutenant and boss at their levels, and leaving resets it', () => {
        const { w, p } = party(d.realm as RealmId, 9, []);
        const en = w.entrances.find((e) => e.dungeon === d)!;
        p.x = en.x; p.z = en.z;
        expect(w.enterDungeon(d.id)).toBeNull();
        const mobs = inside(w, d);
        expect(mobs.length).toBe(d.spawns.reduce((n, s) => n + s.mobs.length + (s.boss ? 1 : 0), 0));
        for (const s of d.spawns) {
          const near = mobs.filter((m) => Math.hypot(m.spawn.x - s.x, m.spawn.z - s.z) < 7);
          if (s.boss) {
            const b = near.find((m) => m.boss === s.boss)!;
            expect(b.name).toBe(BOSSES[s.boss].name);
            expect(b.level).toBe(s.level);
            expect(b.rank).toBe(s.kind === 'boss' ? 'boss' : 'mini');
          }
          for (const m of near.filter((m) => !m.boss)) expect(m.level).toBe(s.kind === 'pack' ? s.level : s.level - 1);
        }
        for (const m of mobs) {
          expect(m.level).toBeGreaterThanOrEqual(7);
          expect(m.level).toBeLessThanOrEqual(11);
        }
        // kill one, leave and come back: it is waiting again
        w.kill(mobs[0], p);
        w.t += 20;
        expect(w.leaveDungeon()).toBeNull();
        expect(inside(w, d).length).toBe(0);
        expect(Math.hypot(p.x - en.x, p.z - en.z)).toBeLessThan(10);
        expect(w.enterDungeon(d.id)).toBeNull();
        expect(inside(w, d).length).toBe(mobs.length);
        expect(w.enterDungeon(d.id, true)).toMatch(/no Heroic/);
      });

      it('its lieutenant and boss do what they are made to', () => {
        const { w, p } = party(d.realm as RealmId, 9, []);
        expect(w.enterDungeon(d.id)).toBeNull();
        for (const s of d.spawns.filter((x) => x.boss)) {
          const def = BOSSES[s.boss!];
          const b = inside(w, d).find((m) => m.boss === s.boss)!;
          expect(b.abilities).toEqual(expect.arrayContaining(def.abilities));
          for (const sm of def.summons ?? []) {
            // bring it just below the line: the help comes
            b.target = p.id;
            b.ai.mode = 'combat';
            b.threat.set(p.id, 1);
            b.hp = Math.floor(b.maxHp * sm.at) - 1;
            const before = inside(w, d).filter((m) => m.mob?.id === sm.mob).length;
            w.bossTick(b);
            expect(inside(w, d).filter((m) => m.mob?.id === sm.mob).length, `${def.name} at ${sm.at}`).toBe(before + sm.n);
          }
          if (def.enrageAt) {
            const dmg = b.dmgMul;
            b.hp = Math.floor(b.maxHp * def.enrageAt) - 1;
            w.bossTick(b);
            expect(b.dmgMul > dmg || b.effects.some((f) => /enrage|rage/i.test(f.name ?? '')), `${def.name} enrages`).toBe(true);
          }
        }
      });

      it('a level-9 hero with two companions clears it; a level-7 hero alone does not', () => {
        const realm = d.realm as RealmId;
        const opener = (cls: string) => (cls === 'huskarl' ? 'cleave' : 'slash');
        let won = 0;
        for (const seed of [11, 12, 13]) {
          const { w, p, cls } = party(realm, 9, ['healer', 'caster'], seed);
          if (clear(w, p, d, opener(cls))) won++;
        }
        expect(won).toBeGreaterThanOrEqual(2);
        let alone = 0;
        for (const seed of [11, 12, 13]) {
          const { w, p, cls } = party(realm, 7, [], seed);
          if (clear(w, p, d, opener(cls))) alone++;
        }
        expect(alone).toBe(0);
      }, 240000);
    });
  }

  it('the door says so: one lieutenant, best with two companions', () => {
    // see dialogPanel; the world's own message on entry says the same
    const { w } = party(0, 9, []);
    const d = STARTER_DUNGEONS[0];
    expect(w.enterDungeon(d.id)).toBeNull();
    expect(w.logs.some((l) => /best with two companions/.test(l.text))).toBe(true);
  });

  it('a starter dungeon’s boss gives no companion an epithet', () => {
    const { w, p, ch } = party(0, 11, ['healer', 'caster']);
    const d = STARTER_DUNGEONS[0];
    expect(w.enterDungeon(d.id)).toBeNull();
    const boss = inside(w, d).find((m) => m.rank === 'boss')!;
    for (const c of w.companions()) { c.x = boss.x + 2; c.z = boss.z; }
    boss.dmgBy.set(p.id, boss.maxHp);
    w.kill(boss, p);
    for (const m of ch.party) expect(m.deed).toBeUndefined();
  });
});
