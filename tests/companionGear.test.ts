import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/game/world';
import { BOSSES, MOB_BY_ID, classFor, type Role } from '../src/game/data';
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

describe('what a companion remembers of fights, keeps and giants', () => {
  const remembered = (w: World) => w.logs.filter((l) => /will remember/.test(l.text)).map((l) => l.text);

  /** One fight of the hero's party against a monster of `level`, over once nobody has fought for a while. */
  function fight(w: World, watch: FightWatch, level: number, fallen?: Entity) {
    const p = w.player!;
    const mob = w.add(w.makeMob(MOB_BY_ID.grey_wolf, level, p.x + 6, p.z));
    mob.target = w.companions()[0].id;
    w.companions()[0].lastCombat = w.t;
    watch.update(w);
    if (fallen) w.kill(fallen, mob);
    w.remove(mob);
    w.t += TRAIT.over + 1;
    watch.update(w);
    for (const c of w.companions()) if (c.dead) Object.assign(c, { dead: false, hp: c.maxHp });
  }

  it('ten, fifty and a hundred fights on their feet are remembered, each once; easy kills and falls don’t count', () => {
    const { w, c } = captain();
    const tank = hire(w, 'tank');
    hire(w, 'healer');
    const watch = new FightWatch();
    // a grey wolf is no fight to remember
    fight(w, watch, 5, undefined);
    expect(c.party.map((m) => m.shared)).toEqual([undefined, undefined]);
    for (let i = 0; i < 9; i++) fight(w, watch, 20);
    expect(c.party.map((m) => m.shared)).toEqual([9, 9]);
    // the tank falls in the tenth: only the healer has ten behind them
    fight(w, watch, 20, tank);
    expect(c.party.map((m) => m.shared)).toEqual([9, 10]);
    expect(c.party[1].memories).toEqual(['fights:10']);
    expect(remembered(w)).toEqual([`${c.party[1].name} will remember ten fights at your side.`]);
    fight(w, watch, 20);
    expect(c.party[0].memories).toEqual(['fights:10']);
    expect(c.party[1].memories).toEqual(['fights:10']);
    c.party[1].shared = 49;
    fight(w, watch, 20);
    fight(w, watch, 20);
    expect(c.party[1].memories).toEqual(['fights:10', 'fights:50']);
    c.party[1].shared = 99;
    for (let i = 0; i < 3; i++) fight(w, watch, 20);
    expect(c.party[1].memories).toEqual(['fights:10', 'fights:50', 'fights:100']);
    expect(remembered(w).at(-1)).toBe(`${c.party[1].name} will remember a hundred fights at your side.`);
    expect(remembered(w)).toHaveLength(4);
    // the traits' count goes on as before: the tank's run started again at their fall
    expect(c.party[0].tally?.fights).toBe(6);
  });

  it('the first keep their realm takes with them by is remembered, and no other, and only by those on their feet near it', () => {
    const w = new World(7, { headless: true });
    const ch = World.newChar('Bot', 0, classFor(0, 'tank'), 7);
    ch.level = 20;
    ch.copper = 1e9;
    const p = w.spawnPlayer(ch);
    for (const r of ['tank', 'healer', 'caster'] as const) expect(w.hire(r, 0)).toBeNull();
    const bySlot = (n: number) => w.companions().find((x) => x.slot === n)!;
    const guard = (realm: number) => w.list.find((e) => e.kind === 'guard' && e.realm === realm)!;
    /** The keep goes to another realm first if it is ours, then the company stands by its flag and realm 0 takes it. */
    const take = (id: string, before = () => {}) => {
      const k = w.keeps.find((x) => x.site.id === id)!;
      if (k.owner === 0) { k.attackers.set(1, 100); w.war.lordSlain(w.get(k.lordId)!, guard(1)); }
      for (const e of [p, ...w.companions()]) { e.x = k.site.x + 8 + (e.slot ?? -1); e.z = k.site.z; }
      before();
      k.attackers.set(0, 100);
      w.war.lordSlain(w.get(k.lordId)!, guard(0));
      expect(k.owner).toBe(0);
      return k;
    };
    // the first: the caster is down and the healer far off
    const k0 = take('keep00', () => { w.kill(bySlot(2), p); bySlot(1).x += 500; });
    expect(ch.party.map((m) => m.memories)).toEqual([['keep:keep00'], undefined, undefined]);
    expect(remembered(w)).toEqual([`${ch.party[0].name} will remember the taking of ${k0.site.name}.`]);
    for (const c of w.companions()) if (c.dead) Object.assign(c, { dead: false, hp: c.maxHp });
    // a second keep: the tank keeps the first; the other two have their first now
    const k1 = take('keep01');
    expect(ch.party.map((m) => m.memories)).toEqual([['keep:keep00'], ['keep:keep01'], ['keep:keep01']]);
    expect(remembered(w).at(-1)).toBe(`${ch.party[1].name} and ${ch.party[2].name} will remember the taking of ${k1.site.name}.`);
    // another realm's capture is nothing to remember
    const k2 = w.keeps.find((x) => x.owner !== 0 && x.site.id !== 'keepC')!;
    for (const e of [p, ...w.companions()]) { e.x = k2.site.x + 8; e.z = k2.site.z; }
    const other = k2.owner === 1 ? 2 : 1;
    k2.attackers.set(other, 100);
    w.war.lordSlain(w.get(k2.lordId)!, guard(other));
    expect(remembered(w)).toHaveLength(2);
  });

  it('a world boss the party has a share in is remembered by those near it', () => {
    const { w, c } = captain();
    hire(w, 'tank');
    hire(w, 'healer');
    const p = w.player!;
    const b = BOSSES.bergelmir;
    const boss = w.add(w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 5, p.z, undefined, { boss: b }));
    boss.worldBoss = 2;
    Object.assign(w.companions()[1], { x: p.x + 400 });
    w.damage(boss, p, boss.hp + 1, 'melee', false, 'hit');
    expect(boss.dead).toBe(true);
    expect(c.party.map((m) => m.memories)).toEqual([['giant:bergelmir'], undefined]);
    expect(remembered(w)).toEqual([`${c.party[0].name} will remember the fall of Bergelmir.`]);
    // one the party had no share in is not
    const other = w.add(w.makeMob(MOB_BY_ID[BOSSES.ser_aldous.mob], 20, p.x + 5, p.z, undefined, { boss: BOSSES.ser_aldous }));
    other.worldBoss = 0;
    const stranger = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 20, p.x + 9, p.z));
    w.damage(other, stranger, other.hp + 1, 'melee', false, 'hit');
    expect(other.dead).toBe(true);
    expect(remembered(w)).toHaveLength(1);
  });
});
