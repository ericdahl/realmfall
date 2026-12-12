import { describe, expect, it } from 'vitest';
import { BOSSES, classFor } from '../src/game/data';
import { HOME_DUNGEONS, UNDERDEEP } from '../src/game/dungeon';
import type { RealmId } from '../src/game/geo';
import { HEROIC_BOSS_ITEMS, HEROIC_ENRAGE, HEROIC_HP, HEROIC_ITEM_CAP, HEROIC_MOVES } from '../src/game/heroic';
import { canWear } from '../src/game/items';
import { movesOf } from '../src/game/bossMoves';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World } from '../src/game/world';

function hero(level = 20, realm: RealmId = 0, seed = 70) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Bot', realm, classFor(realm, 'tank'), seed);
  ch.level = level;
  ch.specs = autoSpec(ch.cls, level, BUILDS[ch.cls][0]);
  const p = w.spawnPlayer(ch);
  p.lastCombat = -99;
  return { w, ch, p };
}

const inside = (w: World, id: string) => w.list.filter((e) => e.dungeon === id && e.kind === 'mob');

/** Everything a dungeon spawns, normal and Heroic, side by side. */
function both(id: string) {
  const a = hero(), b = hero();
  expect(a.w.enterDungeon(id)).toBeNull();
  expect(b.w.enterDungeon(id, true)).toBeNull();
  return { normal: inside(a.w, id), heroic: inside(b.w, id), w: b.w, p: b.p };
}

describe('Heroic dungeons', () => {
  it('is refused below level 20, with a reason, and at the Cinder Vault', () => {
    const { w } = hero(19);
    const why = w.enterDungeon('barrowdeep', true);
    expect(why).toMatch(/level 20/);
    expect(w.instance).toBeNull();
    expect(hero(20).w.enterDungeon(UNDERDEEP.id, true)).toMatch(/no Heroic/);
  });

  for (const d of HOME_DUNGEONS) {
    it(`${d.name}: monsters five levels higher, 15% tougher, and every pack one larger`, () => {
      const { normal, heroic, w } = both(d.id);
      expect(w.heroic).toBe(true);
      expect(Math.min(...normal.map((e) => e.level))).toBe(13);
      expect(Math.max(...normal.map((e) => e.level))).toBe(18);
      expect(Math.min(...heroic.map((e) => e.level))).toBe(18);
      expect(Math.max(...heroic.map((e) => e.level))).toBe(23);
      const packs = d.spawns.filter((s) => s.kind === 'pack');
      expect(heroic.length).toBe(normal.length + packs.length);
      // the same monster, five levels up, with 15% more health than one made at that level
      const boss = heroic.find((e) => e.rank === 'boss')!;
      const plain = hero().w.makeMob(boss.mob!, boss.level, 0, 0, undefined, { boss: BOSSES[boss.boss!] });
      expect(boss.maxHp).toBe(Math.round(plain.maxHp * HEROIC_HP));
      expect(boss.hp).toBe(boss.maxHp);
    });
  }

  it('says Heroic in the zone name, and leaving clears it: the next normal entry is back to 13 to 18', () => {
    const { w, p } = hero();
    expect(w.enterDungeon('rotheart', true)).toBeNull();
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow (Heroic)');
    expect(w.logs.some((l) => /on Heroic\. Its monsters are levels 18 to 23/.test(l.text))).toBe(true);
    expect(w.leaveDungeon()).toBeNull();
    expect(w.heroic).toBe(false);
    p.lastCombat = -99;
    expect(w.enterDungeon('rotheart')).toBeNull();
    expect(w.zoneAt(p.x, p.z).name).toBe('Rotheart Hollow');
    const lv = inside(w, 'rotheart').map((e) => e.level);
    expect([Math.min(...lv), Math.max(...lv)]).toEqual([13, 18]);
  });

  /** The company beside the boss, and the boss on the hero. */
  function atBoss(heroic: boolean, id = 'barrowdeep') {
    const { w, p } = hero(20, HOME_DUNGEONS.find((d) => d.id === id)!.realm as RealmId);
    expect(w.enterDungeon(id, heroic)).toBeNull();
    const boss = inside(w, id).find((e) => e.rank === 'boss')!;
    for (const e of inside(w, id)) if (e !== boss) w.remove(e);
    Object.assign(p, { x: boss.x - 4, z: boss.z, hp: 1e7, maxHp: 1e7 });
    boss.target = p.id; boss.threat.set(p.id, 10); boss.ai.mode = 'combat';
    return { w, p, boss };
  }

  it('brings the boss’s first move round sooner, and its rage at 30%', () => {
    const due = (heroic: boolean) => {
      const { w, boss } = atBoss(heroic, 'hrimgard');
      const t0 = w.t;
      w.tick(0.05);
      return boss.cds[`next_${movesOf('hrimthurs')[0].ab}`] - t0;
    };
    const normal = due(false), heroic = due(true);
    expect(normal).toBeCloseTo(movesOf('hrimthurs')[0].first, 1);
    expect(heroic).toBeCloseTo(movesOf('hrimthurs')[0].first * HEROIC_MOVES, 1);
    // Hrimthurs rages at 25% on normal; on Heroic already at 30%
    expect(BOSSES.hrimthurs.enrageAt).toBeLessThan(HEROIC_ENRAGE);
    for (const h of [false, true]) {
      const { w, boss } = atBoss(h, 'hrimgard');
      boss.hp = boss.maxHp * 0.27;
      w.bossTick(boss);
      expect(!!boss.enraged, `heroic=${h}`).toBe(h);
    }
  });

  it('a boss kill gives three Artifacts, a lieutenant one, and nothing a level-20 hero can’t wear', () => {
    const { w, p } = atBoss(true);
    const c = w.char!;
    c.bag = [];
    const boss = inside(w, 'barrowdeep').find((e) => e.rank === 'boss')!;
    boss.dmgBy.set(p.id, boss.maxHp);
    w.kill(boss, p);
    const arts = c.bag.filter((it) => it.rarity === 3);
    expect(arts.length).toBe(HEROIC_BOSS_ITEMS);
    // the lieutenants and packs, killed over and over: every drop wearable at 20, a lieutenant's always an Artifact
    const minis: Entity[] = [], elites: Entity[] = [];
    for (let k = 0; k < 20; k++) {
      p.lastCombat = -99;
      w.leaveDungeon(); p.lastCombat = -99;
      expect(w.enterDungeon('barrowdeep', true)).toBeNull();
      for (const e of inside(w, 'barrowdeep')) (e.rank === 'mini' ? minis : e.rank === 'elite' ? elites : []).push(e);
      for (const e of inside(w, 'barrowdeep')) {
        if (e.rank === 'boss') continue;
        c.bag = c.bag.slice(-10);
        const had = c.bag.length;
        e.dmgBy.set(p.id, e.maxHp);
        w.kill(e, p);
        if (e.rank === 'mini') expect(c.bag.slice(had).some((it) => it.rarity === 3), e.name).toBe(true);
        for (const it of c.bag) {
          expect(it.level).toBeLessThanOrEqual(HEROIC_ITEM_CAP);
          expect(canWear(it, 20)).toBe(true);
        }
      }
    }
    expect(minis.length).toBe(40);
    expect(elites.length).toBeGreaterThan(0);
  });

  it('is offered for no level below 20 and normal entry is unchanged', () => {
    const { w } = hero(18);
    expect(w.enterDungeon('hrimgard')).toBeNull();
    expect(w.heroic).toBe(false);
    const lv = inside(w, 'hrimgard').map((e) => e.level);
    expect([Math.min(...lv), Math.max(...lv)]).toEqual([13, 18]);
  });
});
