import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { MOB_BY_ID, mobXp, CON_XP, conColor } from '../src/game/data';
import { reachesAt } from '../src/game/geo';
import { dungeonAt } from '../src/game/dungeon';
import { AFFIXES, CHAMPION_LEVEL, CHAMP_HP, FRENZY, HOWL, MEND, SWIFT, THORNS, WARD, affixesFor, canChampion, type AffixId } from '../src/game/affixes';
import { autoSpec, BUILDS } from '../src/game/specs';
import type { Entity } from '../src/game/types';

type Inner = {
  weaponHit(a: Entity, d: Entity, amount: number, melee: boolean): void;
  thorns(d: Entity, a: Entity, amount: number): void;
  reward(d: Entity, killer: Entity): void;
  loot(d: Entity, con: string): void;
};

/** A level-8 hero in a quiet homeland and, beside it, one monster: a champion if `affix` is given. */
function setup(affix?: AffixId, mob = 'grey_wolf', level = 8) {
  const w = new World(5, { headless: true, populate: false });
  const ch = World.newChar('Hunter', 0, 'warden', 5);
  ch.level = 8;
  ch.specs = autoSpec('warden', 8, BUILDS.warden[0]);
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  const m = w.add(w.makeMob(MOB_BY_ID[mob], level, p.x + 3, p.z, undefined, { affix }));
  return { w, ch, p, m, inner: w as unknown as Inner };
}

const champions = (w: World) => w.list.filter((e) => e.kind === 'mob' && e.affix);

describe('champion monsters', () => {
  it('about one ordinary homeland monster in seventeen, and none where they don’t belong', () => {
    let eligible = 0, champs = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = new World(seed, { headless: true });
      for (const e of w.list) {
        if (e.kind !== 'mob') continue;
        if (e.affix) {
          champs++;
          expect(e.level).toBeGreaterThanOrEqual(CHAMPION_LEVEL);
          expect(e.named || e.greyjawPack || e.noReward || e.rank || e.dungeon || e.mob!.dungeon || e.mob!.reaches).toBeFalsy();
          expect(reachesAt(e.x, e.z)).toBeNull();
          expect(dungeonAt(e.x, e.z)).toBeUndefined();
          expect(affixesFor(e.mob!)).toContain(e.affix);
          expect(e.name).toBe(`${e.affix} ${e.mob!.name}`);
        }
        if (canChampion(e.mob!, e.level, e.spawn.x, e.spawn.z, e)) eligible++;
      }
    }
    expect(eligible).toBeGreaterThan(300);
    // eligible counts the champions themselves, which are ordinary monsters but for their trick
    const share = champs / eligible;
    expect(share).toBeGreaterThan(0.03);
    expect(share).toBeLessThan(0.09);
  }, 120000);

  it('the same seed gives the same champions in the same camps', () => {
    const where = (w: World) => champions(w).map((e) => `${e.affix}@${e.x.toFixed(2)},${e.z.toFixed(2)}`);
    const a = where(new World(9, { headless: true })), b = where(new World(9, { headless: true }));
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  }, 60000);

  it('is bigger and tougher than its kind', () => {
    const plain = setup().m, champ = setup('swift').m;
    expect(champ.maxHp / plain.maxHp).toBeCloseTo(CHAMP_HP, 1);
    expect(champ.dmgMul).toBeGreaterThan(plain.dmgMul);
    expect(champ.scale).toBeGreaterThan(plain.scale);
    expect(champ.name).toBe('swift grey wolf');
  });

  it('Frenzied: swings 30% faster', () => {
    expect(setup().m.weapon.speed / setup('frenzied').m.weapon.speed).toBeCloseTo(FRENZY, 5);
  });

  it('Warded: starts behind a ward that returns twenty seconds after it breaks', () => {
    const { w, m } = setup('warded');
    w.run(1.05);
    const ward = () => m.effects.find((f) => f.type === 'absorb');
    expect(ward()?.value).toBe(Math.round(m.maxHp * WARD.share));
    m.effects = m.effects.filter((f) => f.type !== 'absorb');
    w.run(WARD.every - 1);
    expect(ward()).toBeUndefined();
    w.run(2.05);
    expect(ward()).toBeTruthy();
  });

  it('Venomous: every hit poisons', () => {
    const plain = setup(), champ = setup('venomous');
    plain.inner.weaponHit(plain.m, plain.p, 40, true);
    champ.inner.weaponHit(champ.m, champ.p, 40, true);
    expect(plain.p.effects.some((f) => f.type === 'dot')).toBe(false);
    expect(champ.p.effects.some((f) => f.type === 'dot')).toBe(true);
  });

  it('Thorned: melee blows hurt the striker', () => {
    const { w, p, m, inner } = setup('thorned');
    w.run(1.05);
    expect(m.effects.find((f) => f.type === 'thorns')?.value).toBe(THORNS);
    const before = p.hp;
    inner.thorns(m, p, 100);
    expect(before - p.hp).toBe(Math.round(100 * THORNS));
    expect(affixesFor(MOB_BY_ID.brigand_archer)).not.toContain('thorned');
  });

  it('Swift: runs 30% faster and never flees', () => {
    const plain = setup(undefined, 'rat', 6), champ = setup('swift', 'rat', 6);
    expect(champ.m.speed / plain.m.speed).toBeCloseTo(SWIFT, 5);
    for (const { w, p, m } of [plain, champ]) {
      w.engage(p, m);
      m.target = p.id; m.threat.set(p.id, 10);
      m.hp = Math.round(m.maxHp * 0.15);
      w.run(1);
    }
    expect(plain.m.ai.fled).toBe(true);
    expect(champ.m.ai.fled).toBeFalsy();
  });

  /** A howling wolf with two of its camp 20 m off, idle; the hero has brought it to just under half health. */
  function howl() {
    const s = setup('howling');
    const { w, p, m } = s;
    const kin = [0, 1].map((i) => w.add(w.makeMob(MOB_BY_ID.grey_wolf, 8, m.x + 20, m.z + (i ? 3 : -3))));
    const far = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 8, m.x + HOWL.reach + 10, m.z));
    w.engage(p, m);
    m.target = p.id; m.threat.set(p.id, 10);
    p.hp = p.maxHp = 1e5;
    m.hp = Math.round(m.maxHp * (HOWL.at - 0.05));
    return { ...s, kin, far };
  }

  it('Howling: at half health it calls its camp; a blow in time stops it', () => {
    const { w, kin, far, m } = howl();
    w.run(HOWL.cast + 1);
    expect(kin.every((k) => k.ai.mode === 'combat')).toBe(true);
    expect(far.ai.mode === 'combat').toBe(false);
    expect(m.cds.champion_howl).toBe(Infinity);
    // stopped: the hero strikes while it howls
    const s2 = howl();
    s2.w.run(0.3);
    expect(s2.m.cast?.ab).toBe('champion_howl');
    s2.w.damage(s2.m, s2.p, 1, 'melee', false, 'hit');
    s2.w.run(HOWL.cast + 1);
    expect(s2.kin.some((k) => k.ai.mode === 'combat')).toBe(false);
    expect(affixesFor(MOB_BY_ID.rat)).not.toContain('howling');
  });

  it('Mending: heals once left alone for four seconds', () => {
    const { w, m } = setup('mending');
    m.hp = Math.round(m.maxHp / 2);
    // in a fight, so it doesn't mend as monsters do when one is over
    m.lastHurt = m.lastCombat = w.t;
    w.run(MEND.after - 1);
    const held = m.hp;
    expect(held).toBeLessThan(m.maxHp * 0.52);
    w.run(3);
    expect(m.hp - held).toBeGreaterThanOrEqual(Math.round(m.maxHp * MEND.share) * 2);
  });

  it('always drops an item, Fine or better, and pays two and a half times the experience', () => {
    const { ch, m, inner } = setup('venomous');
    for (let i = 0; i < 12; i++) {
      ch.bag = [];
      inner.loot(m, 'yellow');
      const items = ch.bag;
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((it) => it.rarity >= 1 && it.rarity <= 2)).toBe(true);
    }
    const pay = (affix?: AffixId) => {
      const { ch, p, m, inner } = setup(affix);
      m.dmgBy.set(p.id, m.maxHp);
      const xp = ch.xp;
      inner.reward(m, p);
      return ch.xp - xp;
    };
    const plain = pay(), champ = pay('mending');
    expect(plain).toBe(Math.round(mobXp(8) * CON_XP[conColor(8, 8)]));
    expect(champ / plain).toBeCloseTo(2.5, 1);
    expect(Object.keys(AFFIXES)).toHaveLength(7);
  });
});
