import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, BOSSES, MOB_BY_ID, NAMED, type ClassId } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { NAMED_IDS, NAMED_ITEMS, makeNamed, namedItemOf, type ItemEffectId } from '../src/game/itemEffects';
import { Rng } from '../src/game/rng';
import { itemHistory } from '../src/game/provenance';
import type { Entity } from '../src/game/types';

type Inner = {
  swing(a: Entity, d: Entity, ranged: boolean): void;
  thorns(d: Entity, a: Entity, amount: number): void;
  weaponHit(a: Entity, d: Entity, amount: number, melee: boolean): void;
  defenseRoll(a: Entity, d: Entity, kind: 'spell'): string;
  loot(d: Entity, con: string): void;
};

/** A level 20 hero out in the homeland, wearing `id` if given, and a monster beside it that hits back for nothing. */
function setup(id?: ItemEffectId, cls: ClassId = 'warden') {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Bearer', 0, cls, 7);
  ch.level = 20;
  ch.specs = autoSpec(cls, 20, BUILDS[cls][0]);
  ch.x = -606; ch.z = 350;
  if (id) ch.equip[NAMED_ITEMS[id].slot] = makeNamed(new Rng(1), cls, 20, id);
  const p = w.spawnPlayer(ch);
  const m = w.add(w.makeMob(MOB_BY_ID.brigand, 18, p.x + 2, p.z));
  m.hp = m.maxHp = 1e6;
  return { w, ch, p, m, inner: w as unknown as Inner };
}

describe('named items', () => {
  it('names a real monster as the one source of each', () => {
    for (const n of Object.values(NAMED_ITEMS)) {
      if (n.boss) expect(BOSSES[n.boss], n.id).toBeTruthy();
      else expect(NAMED.some((x) => x.name === n.named), n.id).toBe(true);
    }
    const made = makeNamed(new Rng(3), 'wizard', 20, 'fang');
    expect(made).toMatchObject({ name: 'Greyjaw’s Fang', effect: 'fang', rarity: 3, slot: 'weapon', weapon: 'staff' });
  });

  it('Greyjaw’s Fang: melee hits sometimes open a bleeding wound', () => {
    const bleeds = (id?: ItemEffectId) => {
      const { m, p, inner } = setup(id);
      let n = 0;
      for (let i = 0; i < 150; i++) { m.effects = []; inner.swing(p, m, false); if (m.effects.some((f) => f.type === 'dot')) n++; }
      return n;
    };
    expect(bleeds('fang')).toBeGreaterThan(3);
    expect(bleeds('fang')).toBeLessThan(40);
    expect(bleeds()).toBe(0);
  });

  it('Varric’s Oath: a ward against a blow that would bring you low, once every two minutes', () => {
    const { w, p, m } = setup('oath');
    p.hp = p.maxHp * 0.25;
    w.damage(p, m, Math.round(p.maxHp * 0.1), 'melee', false, 'hit');
    expect(p.effects.some((f) => f.type === 'absorb')).toBe(true);
    expect(p.hp).toBeCloseTo(p.maxHp * 0.25, 0);
    p.effects = [];
    w.damage(p, m, Math.round(p.maxHp * 0.1), 'melee', false, 'hit');
    expect(p.effects.some((f) => f.type === 'absorb')).toBe(false);
    w.t += 121;
    w.damage(p, m, Math.round(p.maxHp * 0.05), 'melee', false, 'hit');
    expect(p.effects.some((f) => f.type === 'absorb')).toBe(true);
    const bare = setup();
    bare.p.hp = bare.p.maxHp * 0.25;
    bare.w.damage(bare.p, bare.m, 50, 'melee', false, 'hit');
    expect(bare.p.effects.some((f) => f.type === 'absorb')).toBe(false);
  });

  it('Oldroot’s Bark: a twentieth of a melee blow goes back to the attacker', () => {
    const { p, m, inner } = setup('bark');
    inner.thorns(p, m, 1000);
    expect(m.maxHp - m.hp).toBe(50);
    const bare = setup();
    bare.inner.thorns(bare.p, bare.m, 1000);
    expect(bare.m.hp).toBe(bare.m.maxHp);
  });

  it('Hrungnir’s Tread: the first hit on a fresh enemy lands a quarter harder', () => {
    const { w, p, m } = setup('tread');
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(m.maxHp - m.hp).toBe(125);
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(m.maxHp - m.hp).toBe(225);
    const hurt = w.add(w.makeMob(MOB_BY_ID.brigand, 18, p.x + 3, p.z));
    hurt.hp = hurt.maxHp * 0.5;
    const before = hurt.hp;
    w.damage(hurt, p, 10, 'melee', false, 'hit');
    expect(before - hurt.hp).toBe(10);
    const bare = setup();
    bare.w.damage(bare.m, bare.p, 100, 'melee', false, 'hit');
    expect(bare.m.maxHp - bare.m.hp).toBe(100);
  });

  it('The Barrow King’s Greaves: 8% more after two seconds standing still, until you move', () => {
    const { w, p, m } = setup('signet');
    w.tick(0.05);
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(m.maxHp - m.hp).toBe(100);
    for (let i = 0; i < 45; i++) w.tick(0.05);
    let hp = m.hp;
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(hp - m.hp).toBe(108);
    p.x += 1;
    w.tick(0.05);
    hp = m.hp;
    w.damage(m, p, 100, 'melee', false, 'hit');
    expect(hp - m.hp).toBe(100);
  });

  it('Rotheart Sap-gloves: heals cast and taken are 8% stronger', () => {
    const { w, p, m } = setup('sap');
    p.hp = 10;
    w.heal(p, p, 100);
    expect(p.hp).toBe(118);
    const ally = w.add(w.makeCombatant('soldier', 'cleric', 0, 20, p.x, p.z, 'Friend'));
    ally.hp = 10;
    w.heal(ally, p, 100);
    expect(ally.hp).toBe(118);
    // someone else healing someone else: no
    m.hp = 10;
    w.heal(m, ally, 100);
    expect(m.hp).toBe(110);
    const bare = setup();
    bare.p.hp = 10;
    bare.w.heal(bare.p, bare.p, 100);
    expect(bare.p.hp).toBe(110);
  });

  it('Hrimthurs’ Rime: hits slow, once every twelve seconds for each target', () => {
    const { w, p, m, inner } = setup('rime');
    inner.weaponHit(p, m, 50, true);
    expect(m.effects.filter((f) => f.type === 'snare')).toHaveLength(1);
    m.effects = [];
    inner.weaponHit(p, m, 50, true);
    expect(m.effects.some((f) => f.type === 'snare')).toBe(false);
    const other = w.add(w.makeMob(MOB_BY_ID.brigand, 18, p.x + 3, p.z));
    inner.weaponHit(p, other, 50, true);
    expect(other.effects.some((f) => f.type === 'snare')).toBe(true);
    w.t += 12.1;
    inner.weaponHit(p, m, 50, true);
    expect(m.effects.some((f) => f.type === 'snare')).toBe(true);
    const bare = setup();
    bare.inner.weaponHit(bare.p, bare.m, 50, true);
    expect(bare.m.effects.some((f) => f.type === 'snare')).toBe(false);
  });

  it('The Regent’s Tithe: each kill gives back 4% of health and power', () => {
    const { w, p, m } = setup('tithe', 'wizard');
    p.hp = 100; p.power = 10;
    w.kill(m, p);
    expect(p.hp).toBeCloseTo(100 + p.maxHp * 0.04, 5);
    expect(p.power).toBeCloseTo(10 + p.maxPower * 0.04, 5);
    const bare = setup(undefined, 'wizard');
    bare.p.hp = 100;
    bare.w.kill(bare.m, bare.p);
    expect(bare.p.hp).toBe(100);
  });

  it('The Pale Seer’s Veil: the first spell that gets through is resisted, once every 45 seconds', () => {
    const { w, p, m, inner } = setup('veil');
    m.level = 30;
    expect(inner.defenseRoll(m, p, 'spell')).toBe('resist');
    const after = Array.from({ length: 20 }, () => inner.defenseRoll(m, p, 'spell'));
    expect(after.filter((r) => r === 'hit').length).toBeGreaterThan(15);
    w.t += 45.1;
    expect(inner.defenseRoll(m, p, 'spell')).toBe('resist');
    const bare = setup();
    bare.m.level = 30;
    const plain = Array.from({ length: 20 }, () => bare.inner.defenseRoll(bare.m, bare.p, 'spell'));
    expect(plain.filter((r) => r === 'hit').length).toBeGreaterThan(15);
  });

  it('Coalheart: after an interrupted cast, the next within six seconds is 40% faster', () => {
    const castFor = (id: ItemEffectId | undefined, wait: number) => {
      const { w, p, m } = setup(id, 'wizard');
      p.target = m.id;
      m.x = p.x + 15;
      expect(w.useAbility(p, 'fire_bolt')).toBeNull();
      w.interrupt(p, 'You are interrupted!');
      w.t += wait;
      expect(w.useAbility(p, 'fire_bolt')).toBeNull();
      return p.cast!.end - p.cast!.start;
    };
    const plain = castFor(undefined, 1);
    expect(castFor('coal', 1)).toBeCloseTo(plain / 1.4, 5);
    expect(castFor('coal', 6.5)).toBeCloseTo(plain, 5);
  });

  it('drops from its own monster and no other, and is never sold in bulk', () => {
    const dropsOf = (setupMob: (e: Entity) => void) => {
      const { ch, m, inner } = setup();
      setupMob(m);
      const got = new Set<string>();
      let n = 0;
      for (let i = 0; i < 60; i++) {
        ch.bag = [];
        inner.loot(m, 'red');
        for (const it of ch.bag) if (it.effect) { got.add(it.effect); n++; }
      }
      return { got: [...got], n };
    };
    const king = dropsOf((e) => { e.rank = 'boss'; e.boss = 'barrow_king'; e.name = 'The Barrow King'; });
    expect(king.got).toEqual(['signet']);
    expect(king.n).toBeGreaterThan(8);
    expect(king.n).toBeLessThan(35);
    expect(dropsOf((e) => { e.rank = 'mini'; e.boss = 'pale_seer'; e.name = 'The Pale Seer'; }).got).toEqual(['veil']);
    expect(dropsOf((e) => { e.named = true; e.name = 'Old Greyjaw'; }).got).toEqual(['fang']);
    expect(dropsOf((e) => { e.rank = 'boss'; e.boss = 'ash_sentinel'; e.name = 'The Ash Sentinel'; }).got).toEqual([]);
    expect(dropsOf(() => {}).got).toEqual([]);
    for (const id of NAMED_IDS) {
      const n = NAMED_ITEMS[id];
      const e = { boss: n.boss, named: !!n.named, name: n.named ?? 'x' } as Entity;
      expect(namedItemOf(e)?.id).toBe(id);
    }

    const { w: shop, ch } = setup();
    ch.bag = [makeNamed(new Rng(4), 'warden', 1, 'bark')];
    ch.copper = 0;
    shop.sellSpares();
    expect(ch.bag.map((it) => it.effect)).toEqual(['bark']);
  });

  it('remembers the monster that dropped it, by what it was and not by the item’s name', () => {
    const { ch, m, inner } = setup();
    m.named = true; m.name = 'Old Greyjaw';
    let fang;
    for (let i = 0; i < 60 && !fang; i++) {
      ch.bag = [];
      inner.loot(m, 'red');
      fang = ch.bag.find((it) => it.effect === 'fang');
    }
    expect(fang?.origin).toMatchObject({ src: 'named:Old Greyjaw', day: 1 });
    expect(itemHistory(fang!)).toMatch(/^Won from Old Greyjaw · .+ · day 1$/);
    // the same item made by hand, as an old save would have it, claims no kill
    const made = makeNamed(new Rng(4), 'warden', 20, 'fang');
    expect(made.origin).toBeUndefined();
    expect(itemHistory(made)).toBe('Where it was won wasn’t written down');
  });
});

describe('Hearth and other wards', () => {
  function ready(oath = false) {
    const { w, p, m } = setup(oath ? 'oath' : undefined);
    p.hp = p.maxHp = 1000;
    const song = 'song_of_the_hearth';
    w.addEffect(p, p, ABILITIES[song].effects![0], 0, 0, song);
    return { w, p, hit: (n: number) => w.damage(p, m, n, 'melee', false, 'hit') };
  }

  it('checks health after existing absorption, including a shield depleted this tick', () => {
    const { w, p, hit } = ready();
    w.addEffect(p, p, { type: 'absorb', name: 'Mana Ward', value: 0.3, dur: 20 });
    hit(200);
    hit(650);
    expect(p.hp).toBe(450);
    expect(p.cds['song:hearth']).toBeUndefined();
    hit(50);
    hit(20);
    expect(p.hp).toBe(400);
    expect(p.effects.find(f => f.name === 'Hearth Ward')?.value).toBe(40);
    w.addEffect(p, p, { type: 'absorb', name: 'Mana Ward', value: 0.3, dur: 20 });
    expect(p.effects.some(f => f.name === 'Hearth Ward')).toBe(false);
    hit(300);
    expect(p.hp).toBe(400);
  });

  it('Varric’s Oath absorbs first, even when it replaces an active Hearth ward', () => {
    const { p, hit } = ready(true);
    hit(600);
    expect(p.hp).toBe(400);
    hit(250);
    expect(p.hp).toBe(300);
    expect(p.effects.some(f => f.name === 'Hearth Ward')).toBe(false);
    const crossing = ready(true);
    crossing.hit(850);
    expect(crossing.p.hp).toBe(300);
    crossing.hit(70);
    expect(crossing.p.hp).toBe(290);
  });
});
