import { describe, expect, it } from 'vitest';
import { World, TICK } from '../src/game/world';
import { CLASSES, type ClassId } from '../src/game/data';
import { makeItem, SLOTS } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import { dungeonAt } from '../src/game/dungeon';
import { LEVELS, PRACTICE, Practice, SPOTS, YARD, backFrom, practiceCopy, report, tripOf, type PracticeSetup, type Tally } from '../src/game/practice';
import type { GameEvent } from '../src/game/types';

/**
 * A hero of `cls` at `level`, kitted out as `?autostart&level=` does, gone down to the Drill Hall
 * in a world of its own (a practice page's world: nothing else in it).
 */
function yard(cls: ClassId, setup: Partial<PracticeSetup> = {}, level = 20) {
  const w = new World(7, { populate: false, headless: true });
  const c = World.newChar('Bot', CLASSES[cls].realm, cls, 7);
  c.level = level;
  const r = new Rng(5);
  for (const s of SLOTS) c.equip[s] = makeItem(r, cls, level, { slot: s, rarity: 1 });
  c.specs = autoSpec(cls, level, BUILDS[cls][0]);
  w.spawnPlayer(c);
  const pr = new Practice(w);
  w.practice = pr;
  pr.enter();
  pr.configure(setup);
  return { w, pr, p: w.player!, ch: w.char! };
}

/**
 * One whole sample from a reset: `act` is called before each tick, with the tick's number, and
 * sees every event of the tick before. Returns the tally and every event of the sample.
 */
function sample(w: World, pr: Practice, act: (i: number, seen: GameEvent[]) => void) {
  pr.reset();
  pr.startSample();
  const seen: GameEvent[] = [];
  let i = 0;
  while (pr.sample) {
    const from = w.events.length;
    act(i++, seen);
    w.tick(TICK);
    seen.push(...w.events.slice(from));
    w.events.length = 0;
  }
  return { tally: pr.last!.tally, seen, ticks: i };
}

/** Swings at the target, and readies `style` whenever it can. */
const fighter = (w: World, pr: Practice, style?: string) => (i: number) => {
  const p = w.player!, t = pr.target!;
  if (i === 0) {
    p.x = t.x - 2.5;
    p.z = t.z;
    p.facing = 0;
    p.target = t.id;
    p.attacking = true;
  }
  if (style && i % 10 === 0 && !p.queuedStyle) w.useAbility(p, style);
};

describe('the practice yard', () => {
  it('is a hall of its own, with the target and a wounded friend in it', () => {
    const { w, pr, p } = yard('warden');
    expect(w.instance).toBe(YARD.id);
    expect(dungeonAt(p.x, p.z)).toBe(YARD);
    const t = pr.target!, f = pr.friend!;
    expect(dungeonAt(t.x, t.z)).toBe(YARD);
    expect(dungeonAt(f.x, f.z)).toBe(YARD);
    expect(w.hostile(p, t)).toBe(true);
    expect(w.hostile(p, f)).toBe(false);
    expect(f.hp).toBe(Math.round(f.maxHp * PRACTICE.wounded));
    // nobody else stirs in a practice world, however long it runs: no war, no guards, no chatter
    w.run(120);
    expect(w.list.map((e) => e.id).sort()).toEqual([p.id, t.id, f.id].sort());
    // the target and the friend never wander, fight or mend
    expect([t.x, t.z, t.hp, f.x, f.z, f.hp]).toEqual([SPOTS.target.x, SPOTS.target.z, t.maxHp, SPOTS.friend.x, SPOTS.friend.z, Math.round(f.maxHp * PRACTICE.wounded)]);
    expect(p.hp).toBe(p.maxHp);
  });

  it('sets the target up from its presets', () => {
    for (const lv of LEVELS) {
      const { pr, p } = yard('warden', { level: lv.id, armour: 'none' });
      expect(pr.target!.level).toBe(p.level + lv.d);
      expect(pr.target!.af).toBe(0);
    }
    const usual = yard('warden', { armour: 'usual' }).pr.target!.af;
    const heavy = yard('warden', { armour: 'heavy' }).pr.target!.af;
    expect(usual).toBeGreaterThan(0);
    expect(heavy).toBe(usual * 2);
    expect(yard('warden', { friend: false }).pr.friend).toBeUndefined();
    expect(yard('warden', { resist: 'half' }).pr.target!.dummy!.resist).toBe(0.5);
  });

  it('counts what the hero did from the fight’s own numbers', () => {
    const { w, pr, p } = yard('warden');
    const t = pr.target!;
    const { tally, seen } = sample(w, pr, fighter(w, pr, 'slash'));
    const mine = seen.filter((e): e is Extract<GameEvent, { type: 'dmg' }> => e.type === 'dmg' && e.src === p.id && e.id === t.id);
    const landed = mine.filter((e) => e.result === 'hit');
    expect(tally.hits).toBeGreaterThan(5);
    expect(tally.hits + tally.ticks).toBe(landed.length);
    expect(tally.missed + tally.resisted).toBe(mine.length - landed.length);
    expect(tally.dealt).toBe(landed.reduce((s, e) => s + e.amount, 0));
    expect(t.maxHp - t.hp).toBe(tally.dealt);
    expect(tally.used).toBeGreaterThan(0);
  });

  it('gives the same sample for the same moves from a reset', () => {
    const { w, pr } = yard('warden', { motion: 'turning' });
    const a = sample(w, pr, fighter(w, pr, 'slash')).tally;
    // whatever happens in between
    w.run(13.37);
    pr.configure({ motion: 'casting' });
    sample(w, pr, fighter(w, pr));
    pr.configure({ motion: 'turning' });
    const b = sample(w, pr, fighter(w, pr, 'slash')).tally;
    expect(b).toEqual(a);
    expect(a.dealt).toBeGreaterThan(0);
  });

  it('compares two weapons', () => {
    const { w, pr, ch } = yard('warden');
    const r = new Rng(9);
    const good = makeItem(r, 'warden', 20, { weapon: 'sword', rarity: 2 });
    const poor = makeItem(r, 'warden', 12, { weapon: 'sword', rarity: 0 });
    const run = (it: typeof good) => {
      ch.bag.push(it);
      w.equip(it.uid);
      return sample(w, pr, fighter(w, pr)).tally;
    };
    const withGood = run(good), withPoor = run(poor);
    expect(withGood.dealt).toBeGreaterThan(withPoor.dealt);
    expect(run(good)).toEqual(withGood);
    expect(run(poor)).toEqual(withPoor);
  });

  it('lets a rear opener land from behind, and only from behind', () => {
    const { w, pr, p } = yard('cutthroat');
    const t = pr.target!;
    const opener = (behind: boolean) => sample(w, pr, (i) => {
      if (i === 0) {
        w.useAbility(p, 'stealth');
        // the target faces the hero's side of the hall: behind it is the far side
        p.x = t.x + (behind ? 1.6 : -1.6);
        p.z = t.z;
        p.facing = behind ? Math.PI : 0;
        p.target = t.id;
      }
      if (i === 2) w.useAbility(p, 'ambush');
      if (i === 3) p.attacking = true;
    });
    const back = opener(true);
    const front = opener(false);
    expect(back.tally.used).toBeGreaterThanOrEqual(2);
    const ambush = back.seen.find((e) => e.type === 'swing' && e.id === p.id && e.style === 'ambush');
    expect(ambush).toBeTruthy();
    expect(front.seen.some((e) => e.type === 'swing' && e.style === 'ambush')).toBe(false);
    // refused for being in front, not for want of endurance
    expect(front.tally.short).toBe(0);
    expect(back.tally.dealt).toBeGreaterThan(front.tally.dealt);
  });

  it('turns a turning target slowly round', () => {
    const { w, pr } = yard('warden', { motion: 'turning' });
    const t = pr.target!;
    const f0 = t.facing;
    w.run(5);
    expect(Math.abs(t.facing - f0)).toBeCloseTo(5 * PRACTICE.turn, 1);
  });

  it('counts healing the wounded friend, no more than they were missing', () => {
    const { w, pr, p } = yard('cleric');
    const f = pr.friend!;
    const { tally, seen } = sample(w, pr, (i) => {
      if (i === 0) p.target = f.id;
      if (i % 20 === 0) {
        w.useAbility(p, 'renew');
        w.useAbility(p, 'mend');
      }
    });
    expect(tally.healed).toBeGreaterThan(0);
    // the friend mends no other way, and nothing past full is counted
    expect(f.hp - Math.round(f.maxHp * PRACTICE.wounded)).toBe(tally.healed);
    expect(seen.filter((e) => e.type === 'heal' && e.src === p.id).length).toBeGreaterThan(1);
    expect(report(pr.last!).join(' ')).toMatch(/Healing: [\d,]+, [\d,]+ a second\./);
  });

  it('counts a spell broken off, and a casting target casts again', () => {
    const { w, pr, p } = yard('warden', { motion: 'casting' });
    const t = pr.target!;
    let broke = 0;
    const { tally } = sample(w, pr, (i) => {
      if (i === 0) { p.x = t.x - 2.5; p.z = t.z; p.facing = 0; p.target = t.id; }
      if (t.cast && !broke && w.t - t.cast.start > 0.5 && !w.useAbility(p, 'shield_bash')) broke = w.t;
    });
    expect(broke).toBeGreaterThan(0);
    expect(tally.interrupts).toBe(1);
    expect(report(pr.last!).join(' ')).toContain('Casts broken: 1.');
    // left alone, it keeps on casting every few seconds
    const from = w.events.length;
    w.run(PRACTICE.castEvery * 2 + 1);
    expect(w.events.slice(from).filter((e) => e.type === 'castStart' && e.id === t.id).length).toBe(2);
  });

  it('counts spells resisted, and takes less from a resisting target', () => {
    const cast = (resist: 'none' | 'half') => {
      const { w, pr, p } = yard('wizard', { resist, armour: 'none' });
      return sample(w, pr, (i) => {
        if (i === 0) p.target = pr.target!.id;
        if (!p.cast) w.useAbility(p, 'fire_bolt');
      }).tally;
    };
    const plain = cast('none'), half = cast('half');
    expect(plain.hits).toBeGreaterThan(5);
    // the same dice: the same spells land, for half
    expect(half.hits).toBe(plain.hits);
    expect(half.dealt / plain.dealt).toBeGreaterThan(0.45);
    expect(half.dealt / plain.dealt).toBeLessThan(0.55);
  });

  it('counts skills refused for want of power', () => {
    const { w, pr, p } = yard('wizard', { armour: 'none' });
    const { tally } = sample(w, pr, (i) => {
      if (i === 0) { p.target = pr.target!.id; p.power = 0; }
      if (i === 1) w.useAbility(p, 'fire_bolt');
    });
    expect(tally.short).toBe(1);
    expect(report(pr.last!).join(' ')).toContain('Refused for want of power or endurance: 1.');
  });

  it('never lets the target fall, and pays nothing for it', () => {
    const { w, pr, p, ch } = yard('warden');
    const t = pr.target!;
    const before = JSON.stringify({ ...ch, x: 0, z: 0 });
    let felled = 0, last = 0;
    for (let n = 0; n < 3; n++) {
      sample(w, pr, (i) => {
        // a blow that would have felled it leaves it whole again
        if (i > 0 && last === 5 && t.hp === t.maxHp) felled++;
        fighter(w, pr, 'slash')(i);
        // brought to the brink, over and over
        if (t.hp > 5) t.hp = 5;
        last = t.hp;
      });
    }
    expect(felled).toBeGreaterThan(10);
    expect(t.dead).toBe(false);
    expect(JSON.stringify({ ...ch, x: 0, z: 0 })).toBe(before);
    expect(w.list.filter((e) => e !== p && e !== t && e !== pr.friend)).toEqual([]);
    expect(p.hp).toBeGreaterThan(0);
  });

  it('starts every sample from nothing, and resets to the start', () => {
    const { w, pr, p } = yard('warden');
    sample(w, pr, fighter(w, pr, 'slash'));
    const t = pr.target!;
    p.cds.slam = w.t + 99;
    p.hp = 1;
    pr.reset();
    expect([p.x, p.z, p.hp, p.power, p.endu, p.cds.slam, t.hp, pr.sample]).toEqual([SPOTS.hero.x, SPOTS.hero.z, p.maxHp, p.maxPower, 100, undefined, t.maxHp, null]);
    pr.startSample();
    const fresh: Tally = { used: 0, short: 0, hits: 0, ticks: 0, missed: 0, resisted: 0, dealt: 0, healed: 0, interrupts: 0 };
    expect(pr.sample!.tally).toEqual(fresh);
    w.run(PRACTICE.sample + 1);
    expect(pr.last!.tally).toEqual(fresh);
    expect(report(pr.last!)).toEqual(['In 30 seconds you set 0 skills going.', 'Nothing was done.']);
  });

  it('takes down a copy of the hero that shares nothing with the saved one', () => {
    const w = new World(7, { populate: false, headless: true });
    const c = World.newChar('Bot', 0, 'warden', 7);
    c.party = [{ role: 'healer', name: 'Ada' } as (typeof c.party)[number]];
    const saved = JSON.stringify(c);
    const copy = practiceCopy(c);
    expect(copy.party).toEqual([]);
    copy.equip.weapon.name = 'Changed';
    copy.bag.push(copy.equip.weapon);
    copy.copper += 100;
    expect(JSON.stringify(c)).toBe(saved);
    void w;
  });

  it('brings the hero back as they went down: no fuller and no fresher', () => {
    const w = new World(7, { populate: false, headless: true });
    w.spawnPlayer(World.newChar('Bot', 0, 'warden', 7));
    const p = w.player!;
    p.hp = Math.round(p.maxHp / 3);
    p.endu = 40;
    p.cds.shield_bash = w.t + 15;
    p.cds.taunt = w.t + 3;
    const trip = tripOf(w, 1_000_000);
    // the round trip is a fresh page: the hero comes back from the save, whole
    const back = new World(7, { populate: false, headless: true });
    back.run(25);
    back.spawnPlayer(w.char!);
    const q = back.player!;
    expect(q.hp).toBe(q.maxHp);
    expect(backFrom(back, trip, 1_000_000 + 5000)).toBe(true);
    expect([q.hp, q.endu]).toEqual([Math.round(p.maxHp / 3), 40]);
    // five seconds away: one cooldown has run out, the other has ten seconds to go
    expect(q.cds.taunt).toBeUndefined();
    expect(q.cds.shield_bash - back.t).toBeCloseTo(10, 5);
    // another hero's trip changes nothing
    const other = World.newChar('Other', 0, 'warden', 7);
    const w2 = new World(7, { populate: false, headless: true });
    w2.spawnPlayer(other);
    expect(backFrom(w2, trip, 1_000_000)).toBe(false);
    expect(w2.player!.hp).toBe(w2.player!.maxHp);
  });
});
