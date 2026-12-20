import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/game/world';
import { classFor, type Role } from '../src/game/data';
import { BAG_SIZE, makeItem, type Item } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { itemHistory } from '../src/game/provenance';
import { loadChars } from '../src/ui/save';
import { FightWatch, TRAIT, checkTraits, giveGear, givePreview, giveRefusal, traitDamage, traitHeal, traitHp } from '../src/game/companionGear';
import type { Entity } from '../src/game/types';

function captain(level = 20, seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', 0, classFor(0, 'tank'), seed);
  c.level = level;
  c.copper = 1e9;
  c.x = -606; c.z = 350;
  w.spawnPlayer(c);
  return { w, c };
}

function hire(w: World, role: Role) {
  expect(w.hire(role)).toBeNull();
  return w.companions().at(-1)!;
}

/** An item for a companion's class, put in the hero's backpack. */
function bagged(w: World, role: Role, opts: Parameters<typeof makeItem>[3] = {}): Item {
  const it = makeItem(new Rng(3), classFor(w.char!.realm, role), w.char!.level, { rarity: 2, quality: 1, ...opts });
  w.char!.bag.push(it);
  return it;
}

describe('companion gear', () => {
  it('a weapon the companion can’t fight with is refused, and stays in the backpack', () => {
    const { w, c } = captain();
    hire(w, 'caster');
    // a sword for a caster's class
    const sword = makeItem(new Rng(3), classFor(0, 'tank'), 20, { slot: 'weapon', weapon: 'sword', rarity: 2 });
    c.bag.push(sword);
    expect(giveRefusal(w, c.party[0], sword)).toMatch(/can’t fight with that/);
    expect(giveGear(w, 0, sword.uid)).not.toBeNull();
    expect(c.bag).toContain(sword);
    expect(c.party[0].gear?.weapon).toBeUndefined();
  });

  it('an item above the hero’s reach is refused', () => {
    const { w, c } = captain(10);
    hire(w, 'tank');
    const helm = makeItem(new Rng(3), classFor(0, 'tank'), 20, { slot: 'helm', rarity: 2 });
    c.bag.push(helm);
    expect(giveGear(w, 0, helm.uid)).toMatch(/level 18/);
  });

  it('giving raises the companion’s health and stats, and an old piece comes back in its place', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    const hp0 = t.maxHp, str0 = t.stats.str;
    const a = bagged(w, 'tank', { slot: 'chest' });
    a.bonuses = { hp: 120, str: 10 };
    expect(giveGear(w, 0, a.uid)).toBeNull();
    expect(c.bag).not.toContain(a);
    expect(c.party[0].gear?.chest).toBe(a);
    expect(t.maxHp).toBe(hp0 + 120);
    expect(t.stats.str).toBe(str0 + 10);
    // a second chest swaps with the first, which goes back where the new one was
    const b = bagged(w, 'tank', { slot: 'chest' });
    b.bonuses = { hp: 40 };
    const at = c.bag.indexOf(b);
    expect(giveGear(w, 0, b.uid)).toBeNull();
    expect(c.bag[at]).toBe(a);
    expect(c.party[0].gear?.chest).toBe(b);
    expect(t.maxHp).toBe(hp0 + 40);
  });

  it('a given weapon better than their own raises their weapon damage', () => {
    const { w } = captain();
    const t = hire(w, 'tank');
    const own = t.weapon.dps;
    const blade = bagged(w, 'tank', { slot: 'weapon' });
    blade.dps = own * 2;
    expect(giveGear(w, 0, blade.uid)).toBeNull();
    expect(t.weapon.dps).toBeCloseTo(own * 2);
  });

  it('gear outlives a reload and a new body', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    const a = bagged(w, 'tank', { slot: 'legs' });
    a.bonuses = { hp: 77 };
    giveGear(w, 0, a.uid);
    const hp = w.companions()[0].maxHp;
    const w2 = new World(8, { populate: false, headless: true });
    w2.spawnPlayer(JSON.parse(JSON.stringify(c)));
    expect(w2.companions()[0].maxHp).toBe(hp);
  });

  it('dismissing gives the gear back, and waits while the backpack is too full', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    const a = bagged(w, 'tank', { slot: 'feet' });
    giveGear(w, 0, a.uid);
    while (c.bag.length < BAG_SIZE) c.bag.push(makeItem(new Rng(c.bag.length), classFor(0, 'tank'), 5, { slot: 'hands' }));
    expect(w.dismiss(0)).toMatch(/Make room first/);
    expect(c.party.length).toBe(1);
    c.bag.pop();
    expect(w.dismiss(0)).toBeNull();
    expect(c.party.length).toBe(0);
    expect(c.bag).toContain(a);
  });

  it('a piece keeps where it was won through a companion, a reload and back', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    const a = bagged(w, 'tank', { slot: 'feet' });
    a.origin = { src: 'boss:cinder_keeper', at: 'The Cinder Vault', heroic: true, day: 12 };
    const story = { ...a.origin };
    expect(giveGear(w, 0, a.uid)).toBeNull();
    expect(c.party[0].gear?.feet?.origin).toEqual(story);
    const w2 = new World(8, { populate: false, headless: true });
    const c2 = JSON.parse(JSON.stringify(c)) as typeof c;
    w2.spawnPlayer(c2);
    expect(w2.dismiss(0)).toBeNull();
    const back = c2.bag.find((it) => it.uid === a.uid)!;
    expect(back.origin).toEqual(story);
    expect(itemHistory(back)).toBe('Won from the Keeper of Coals · The Cinder Vault (Heroic) · day 12');
  });
});

describe('companion traits', () => {
  const fake = (o: Partial<Entity>) => o as Entity;

  it('each is earned at its count, two at most, and each does what it says', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    const m = c.party[0];
    const hp0 = t.maxHp;
    m.tally = { fights: TRAIT.steady.fights - 1, falls: 0, bosses: 0, keeps: 0, healed: 0 };
    checkTraits(w);
    expect(m.traits).toEqual([]);
    m.tally.fights++;
    checkTraits(w);
    expect(m.traits).toEqual(['steady']);
    expect(t.maxHp).toBe(Math.round(hp0 * TRAIT.steady.hp));
    expect(traitHp(w, t)).toBe(TRAIT.steady.hp);
    m.tally.bosses = TRAIT.giantkiller.bosses;
    m.tally.falls = TRAIT.scarred.falls;
    m.tally.keeps = TRAIT.frontier.keeps;
    checkTraits(w);
    // Scarred comes before Giantkiller; there is no room for a third
    expect(m.traits).toEqual(['steady', 'scarred']);
    expect(traitDamage(w, t, fake({ kind: 'mob' }))).toBe(TRAIT.scarred.taken);
    expect(traitDamage(w, fake({ kind: 'mob', rank: 'boss' }), t)).toBe(1);
  });

  it('a Giantkiller and a Frontier hand hit their marks harder, and only those', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    c.party[0].traits = ['giantkiller', 'frontier'];
    expect(traitDamage(w, fake({ kind: 'mob', rank: 'boss' }), t)).toBeCloseTo(TRAIT.giantkiller.dmg);
    expect(traitDamage(w, fake({ kind: 'mob', named: true }), t)).toBeCloseTo(TRAIT.giantkiller.dmg);
    expect(traitDamage(w, fake({ kind: 'guard' }), t)).toBeCloseTo(TRAIT.frontier.dmg);
    expect(traitDamage(w, fake({ kind: 'mob' }), t)).toBe(1);
  });

  it('a healer becomes a Lifebinder after enough healing; others never do', () => {
    const { w, c } = captain();
    const h = hire(w, 'healer');
    hire(w, 'tank');
    const [hm, tm] = c.party;
    hm.tally = { fights: 0, falls: 0, bosses: 0, keeps: 0, healed: TRAIT.lifebinder.healed };
    tm.tally = { fights: 0, falls: 0, bosses: 0, keeps: 0, healed: TRAIT.lifebinder.healed };
    checkTraits(w);
    expect(hm.traits).toEqual(['lifebinder']);
    expect(tm.traits).toEqual([]);
    expect(traitHeal(w, h)).toBe(TRAIT.lifebinder.heal);
  });

  it('a fight counts once it is over, but not for whoever fell in it', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    hire(w, 'healer');
    const watch = new FightWatch();
    t.lastCombat = w.t;
    watch.update(w);
    w.t += 5;
    watch.update(w);
    expect(c.party[0].tally?.fights ?? 0).toBe(0);
    w.kill(t, w.player!);
    expect(c.party[0].tally?.falls).toBe(1);
    w.t += TRAIT.over;
    watch.update(w);
    expect(c.party[0].tally?.fights).toBe(0);
    expect(c.party[1].tally?.fights).toBe(1);
  });

  it('an old save’s company loads with no gear and no traits, and fights as before', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    const save = JSON.parse(JSON.stringify(c));
    save.version = 15;
    for (const m of save.party) { delete m.gear; delete m.traits; delete m.tally; }
    const store = new Map<string, string>([['realmfall.chars', JSON.stringify([save])]]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    const [back] = loadChars();
    const w2 = new World(8, { populate: false, headless: true });
    w2.spawnPlayer(back);
    const b = w2.companions()[0];
    expect(b.maxHp).toBe(t.maxHp);
    expect(b.weapon.dps).toBe(t.weapon.dps);
    expect(traitDamage(w2, fake({ kind: 'mob', rank: 'boss' }), b)).toBe(1);
    vi.unstubAllGlobals();
  });
});

describe('comparing a piece before giving it', () => {
  /** The numbers the preview speaks of, read off a companion's body. */
  const numbers = (e: Entity) => ({ health: e.maxHp, DPS: Math.round(e.weapon.dps * 10) / 10, block: Math.round(e.block * 100), power: e.maxPower, ...Object.fromEntries(Object.entries(e.stats).map(([k, v]) => [({ str: 'Strength', con: 'Constitution', dex: 'Dexterity', int: 'Intelligence', pie: 'Piety' } as Record<string, string>)[k], v])) });

  it('says what armour bonuses would add, and the body has exactly that once given', () => {
    const { w, c } = captain();
    const t = hire(w, 'tank');
    const a = bagged(w, 'tank', { slot: 'chest' });
    a.bonuses = { hp: 60, con: 6, str: 4 };
    const before = numbers(t) as Record<string, number>;
    const pv = givePreview(w, 0, a);
    expect(pv.refusal).toBeNull();
    expect(pv.back).toBeUndefined();
    expect(pv.changes.map((x) => x.label)).toEqual(['health', 'Strength', 'Constitution']);
    for (const x of pv.changes) expect(x.from, x.label).toBe(before[x.label]);
    expect(giveGear(w, 0, a.uid, c.party[0])).toBeNull();
    const after = numbers(t) as Record<string, number>;
    for (const x of pv.changes) expect(after[x.label], x.label).toBe(x.to);
    // and nothing it didn't mention moved
    for (const k of Object.keys(before)) if (!pv.changes.some((x) => x.label === k)) expect(after[k], k).toBe(before[k]);
  });

  it('a weapon below the damage their level gives changes nothing, and says so', () => {
    const { w } = captain();
    const t = hire(w, 'tank');
    const blunt = bagged(w, 'tank', { slot: 'weapon' });
    blunt.dps = t.weapon.dps / 2;
    blunt.bonuses = {};
    const pv = givePreview(w, 0, blunt);
    expect(pv.belowFloor).toBe(true);
    expect(pv.changes.find((x) => x.label === 'DPS')).toBeUndefined();
    const sharp = bagged(w, 'tank', { slot: 'weapon' });
    sharp.dps = t.weapon.dps * 1.5;
    sharp.bonuses = {};
    const up = givePreview(w, 0, sharp).changes.find((x) => x.label === 'DPS')!;
    expect(up.to).toBeGreaterThan(up.from);
    giveGear(w, 0, sharp.uid);
    expect(Math.round(t.weapon.dps * 10) / 10).toBe(up.to);
  });

  it('an unusable weapon is refused, with the reason the give itself gives', () => {
    const { w, c } = captain();
    hire(w, 'healer');
    const bow = makeItem(new Rng(4), classFor(0, 'archer'), 20, { slot: 'weapon', rarity: 2 });
    c.bag.push(bow);
    const pv = givePreview(w, 0, bow);
    expect(pv.refusal).toBe(giveRefusal(w, c.party[0], bow));
    expect(pv.refusal).toMatch(/can’t fight with that/);
    expect(giveGear(w, 0, bow.uid)).toBe(pv.refusal);
    expect(c.bag).toContain(bow);
  });

  it('armour with no bonuses is a swap in looks only, and names what comes back', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    const old = bagged(w, 'tank', { slot: 'helm' });
    old.bonuses = { con: 3 };
    giveGear(w, 0, old.uid);
    const plain = bagged(w, 'tank', { slot: 'helm' });
    plain.bonuses = {};
    plain.af = 99;
    const pv = givePreview(w, 0, plain);
    expect(pv.back).toBe(old);
    expect(pv.armourOnly).toBe(true);
    // the old piece's Constitution goes with it
    expect(pv.changes.map((x) => x.label)).toEqual(['health', 'Constitution']);
    const bare = bagged(w, 'tank', { slot: 'feet' });
    bare.bonuses = {};
    bare.af = 50;
    expect(givePreview(w, 0, bare)).toMatchObject({ changes: [], armourOnly: true });
    expect(c.party[0].gear?.feet).toBeUndefined();
  });

  it('a list drawn before a companion left gives to no one else, and nothing is lost or copied', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    hire(w, 'healer');
    const it = bagged(w, 'tank', { slot: 'legs' });
    const shown = [...c.party];
    expect(w.dismiss(0)).toBeNull();
    // the healer is now in slot 0; the tank's row still says slot 0
    expect(giveGear(w, 0, it.uid, shown[0])).toMatch(/no longer in your company/);
    expect(c.bag.filter((x) => x.uid === it.uid)).toHaveLength(1);
    expect(c.party[0].gear?.legs).toBeUndefined();
    // a full backpack: a swap still fits, as one piece goes out for one that comes back
    const a = bagged(w, 'healer', { slot: 'hands' });
    giveGear(w, 0, a.uid);
    while (c.bag.length < BAG_SIZE) c.bag.push(makeItem(new Rng(c.bag.length + 7), classFor(0, 'healer'), 10, { slot: 'hands' }));
    const b = c.bag[c.bag.length - 1];
    expect(givePreview(w, 0, b).back).toBe(a);
    expect(giveGear(w, 0, b.uid, c.party[0])).toBeNull();
    expect(c.bag.length).toBe(BAG_SIZE);
    expect(c.bag).toContain(a);
    expect(c.party[0].gear?.hands).toBe(b);
  });
});
