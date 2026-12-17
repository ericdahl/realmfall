import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, CLASSES, MOB_BY_ID, WEAPONS, REALM_WEAPONS, canWield, type ClassId, type WeaponKind } from '../src/game/data';
import { classDerived, loadout } from '../src/game/stats';
import { makeItem, isUpgrade } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { autoSpec, BUILDS } from '../src/game/specs';
import { migrateChar } from '../src/ui/save';
import type { CharSave, Entity } from '../src/game/types';

/** Each realm weapon, the class that can take it up, and the kit it trades against. */
const FAMILIES: { kind: WeaponKind; cls: ClassId; kit: WeaponKind }[] = [
  { kind: 'spear', cls: 'thornguard', kit: 'sword' },
  { kind: 'halberd', cls: 'warden', kit: 'sword' },
  { kind: 'greatsword', cls: 'huskarl', kit: 'axe' },
  { kind: 'greataxe', cls: 'huskarl', kit: 'axe' },
];

function hero(cls: ClassId, level = 20, seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', CLASSES[cls].realm, cls, seed);
  c.level = level;
  c.specs = autoSpec(cls, level, BUILDS[cls][0]);
  c.x = -606; c.z = 350;
  const p = w.spawnPlayer(c);
  return { w, c, p };
}

/** A realm weapon from the fixture the realm tickets will replace with merchants. */
function give(c: CharSave, kind: WeaponKind, level = c.level) {
  const it = makeItem(new Rng(level * 13), c.cls, level, { weapon: kind, rarity: 0, quality: 0.94 });
  c.bag.push(it);
  return it;
}

/** A target that stays put: a boar pinned where it stands, too tough to die, that never fights back. */
function dummy(w: World, p: Entity, gap: number) {
  const m = w.makeMob(MOB_BY_ID.boar, p.level, p.x, p.z);
  m.z = p.z - gap - p.radius - m.radius;
  m.maxHp = m.hp = 1e9;
  w.add(m);
  const at = { x: m.x, z: m.z };
  p.facing = Math.atan2(m.z - p.z, m.x - p.x);
  p.target = m.id;
  p.attacking = true;
  // held stunned, so it neither fights back nor gives up and walks home, and every swing that doesn't miss lands
  m.effects.push({ type: 'stun', name: 'Training post', start: 0, until: Infinity, value: 0, src: m.id });
  return { m, hold: () => { m.x = at.x; m.z = at.z; } };
}

/** Swings, and damage done by auto-attacks alone, over some seconds. */
function fight(w: World, p: Entity, gap: number, seconds: number) {
  const { m, hold } = dummy(w, p, gap);
  const swings: number[] = [];
  let dmg = 0;
  for (let i = 0; i < seconds * 20; i++) {
    w.events.length = 0;
    hold();
    w.tick(0.05);
    for (const ev of w.events) {
      if (ev.type === 'swing' && ev.id === p.id) swings.push(w.t);
      if (ev.type === 'dmg' && ev.id === m.id && ev.src === p.id) dmg += ev.amount;
    }
  }
  return { swings, dmg, m };
}

describe('realm weapons', () => {
  it('each belongs to its realm’s frontline fighter, and archers and casters keep their own', () => {
    for (const { kind, cls } of FAMILIES) {
      expect(canWield(cls, kind)).toBe(true);
      for (const other of Object.keys(CLASSES) as ClassId[]) if (other !== cls) expect(canWield(other, kind)).toBe(false);
    }
    expect([...REALM_WEAPONS].sort()).toEqual(FAMILIES.map((f) => f.kind).sort());
    expect(loadout('thornguard', 'spear')).toMatchObject({ kind: 'spear', twoHanded: false, shield: true });
    for (const { kind, cls } of FAMILIES.slice(1)) expect(loadout(cls, kind)).toMatchObject({ kind, twoHanded: true, shield: false });
    // someone else's weapon, or none, leaves the class's own kit
    expect(loadout('warden', 'greataxe')).toMatchObject({ kind: 'sword', shield: true });
    expect(loadout('yeoman', 'halberd')).toMatchObject({ kind: 'bow', ranged: true, shield: false });
    expect(loadout('wizard')).toMatchObject({ kind: 'staff', shield: false });
    expect(classDerived('cleric', 10).shield).toBe(true);
  });

  for (const { kind, cls, kit } of FAMILIES) {
    it(`a ${CLASSES[cls].name} equips the ${kind}, swaps back to the ${kit}, and keeps it through a reload`, () => {
      const { w, c, p } = hero(cls);
      expect(p.weapon.kind).toBe(kit);
      expect(p.shield).toBe(true);
      const kitItem = c.equip.weapon;
      const it = give(c, kind);
      // a different grip is a choice, not an upgrade the bag would push on you
      expect(isUpgrade(it, c.equip.weapon, c.level, c.cls)).toBe(false);
      w.equip(it.uid);
      expect(c.equip.weapon).toBe(it);
      const lo = loadout(cls, kind);
      expect(p.weapon).toMatchObject({ kind, speed: WEAPONS[kind].speed, range: WEAPONS[kind].range });
      expect(p.weapon.dps).toBeCloseTo(it.dps!, 5);
      expect(p.shield).toBe(lo.shield);
      expect(p.block > 0).toBe(lo.shield);

      // selling spares keeps the kit for switching back
      w.sellSpares();
      expect(c.bag).toContain(kitItem);

      // save and reload with the realm weapon in hand
      const saved = JSON.parse(JSON.stringify(c)) as CharSave;
      migrateChar(saved);
      const w2 = new World(9, { populate: false, headless: true });
      const p2 = w2.spawnPlayer(saved);
      expect(saved.equip.weapon.weapon).toBe(kind);
      expect(p2.weapon).toMatchObject({ kind, speed: lo.speed, range: lo.range });
      expect(p2.shield).toBe(lo.shield);

      // and back to the kit: the shield returns
      w2.equip(saved.bag.find((x) => x.uid === kitItem.uid)!.uid);
      expect(p2.weapon.kind).toBe(kit);
      expect(p2.shield).toBe(true);
      expect(p2.block).toBeGreaterThan(0);
      expect(w2.canUse(p2, 'shield_bash', p2)).not.toBe('You need a shield for that!');
    });
  }

  it('a new Warden can buy the Footman’s Halberd, trade the shield for reach and equip the sword again', () => {
    const { w, c, p } = hero('warden', 1);
    const sword = c.equip.weapon;
    const halberd = w.shopStock().find(item => item.weapon === 'halberd')!;
    expect(w.buy(halberd)).toBe(true);
    w.equip(c.bag.find(item => item.weapon === 'halberd')!.uid);
    expect(p.shield).toBe(false);
    expect(p.weapon.kind).toBe('halberd');
    w.equip(sword.uid);
    expect(p.shield).toBe(true);
  });

  it('a fresh Huskarl buys both starter weapons and returns to the shield kit after loading', () => {
    const { w, c, p } = hero('huskarl', 1);
    const kit = c.equip.weapon.uid;
    const stock = w.shopStock();
    for (const kind of ['greatsword', 'greataxe']) {
      const item = stock.find(i => i.weapon === kind)!;
      expect(w.buy(item)).toBe(true);
      w.equip(c.bag.find(i => i.weapon === kind)!.uid);
      expect(p.weapon.kind).toBe(kind);
      expect(p.block).toBe(0);
      expect(p.shield).toBe(false);
    }
    const restored = new World(7, { populate: false, headless: true });
    const loaded = restored.spawnPlayer(JSON.parse(JSON.stringify(w.dump())));
    expect(loaded.weapon.kind).toBe('greataxe');
    restored.equip(kit);
    expect(loaded.weapon.kind).toBe('axe');
    expect(loaded.shield).toBe(true);
  });

  it('nobody else can equip a realm weapon', () => {
    const { w, c, p } = hero('warden', 10);
    const axe = give(c, 'greataxe');
    const worn = c.equip.weapon;
    w.equip(axe.uid);
    expect(c.equip.weapon).toBe(worn);
    expect(p.weapon.kind).toBe('sword');
    expect(w.logs.some((l) => l.text.includes('Only Huskarls can fight with that.'))).toBe(true);
    expect(isUpgrade(axe, worn, c.level, c.cls)).toBe(false);
  });

  it('a spear lands from outside sword reach and misses beyond its own', () => {
    const sword = WEAPONS.sword.range, spear = WEAPONS.spear.range;
    expect(spear).toBeGreaterThan(sword + 1);
    // a sword can't reach this far
    {
      const { w, p } = hero('thornguard');
      expect(fight(w, p, (sword + spear) / 2, 8).swings).toHaveLength(0);
    }
    // the spear can
    {
      const { w, c, p } = hero('thornguard', 1);
      const stock = w.shopStock();
      expect(stock.some(it => it.weapon === 'sword')).toBe(true);
      expect(w.buy(stock.find(it => it.weapon === 'spear')!)).toBe(true);
      w.equip(c.bag.find(it => it.weapon === 'spear')!.uid);
      expect(p.shield).toBe(true);
      expect(fight(w, p, (sword + spear) / 2, 8).dmg).toBeGreaterThan(0);
      w.equip(c.bag.find(it => it.weapon === 'sword')!.uid);
      expect(p.weapon.kind).toBe('sword');
    }
    // but not beyond its own reach
    {
      const { w, c, p } = hero('thornguard');
      w.equip(give(c, 'spear').uid);
      expect(fight(w, p, spear + 1, 8).swings).toHaveLength(0);
    }
  });

  it('swings come as often as the weapon says', () => {
    for (const { kind, cls } of FAMILIES) {
      const { w, c, p } = hero(cls);
      w.equip(give(c, kind).uid);
      const { swings } = fight(w, p, 2, 30);
      const gaps = swings.slice(1).map((t, i) => t - swings[i]);
      for (const g of gaps) expect(g).toBeCloseTo(WEAPONS[kind].speed, 1);
    }
  });

  it('two-handers never block, and shield actions say why they can’t be used', () => {
    const blocks = (cls: ClassId, kind?: WeaponKind) => {
      const { w, c, p } = hero(cls, 20, 11);
      if (kind) w.equip(give(c, kind).uid);
      const m = w.makeMob(MOB_BY_ID.brigand, 20, p.x, p.z - 2);
      m.maxHp = m.hp = 1e9;
      p.maxHp = p.hp = 1e9;
      w.add(m);
      m.target = p.id;
      m.attacking = true;
      p.facing = Math.atan2(m.z - p.z, m.x - p.x);
      let n = 0;
      for (let i = 0; i < 20 * 240; i++) {
        w.events.length = 0;
        p.facing = Math.atan2(m.z - p.z, m.x - p.x);
        w.tick(0.05);
        for (const ev of w.events) if (ev.type === 'dmg' && ev.id === p.id && ev.result === 'block') n++;
      }
      return { n, w, p, m };
    };
    expect(blocks('warden').n).toBeGreaterThan(0);
    for (const { kind, cls } of FAMILIES) {
      const { n, w, p, m } = blocks(cls, kind);
      if (WEAPONS[kind].twoHanded) {
        expect(n).toBe(0);
        expect(w.canUse(p, 'shield_bash', m)).toBe('You need a shield for that!');
        expect(w.styleBlocked(p, m, ABILITIES.shield_slam)).toBe('You need a shield for that!');
        // an ordinary style still lands
        const style = cls === 'warden' ? 'slash' : 'cleave';
        expect(w.canUse(p, style, m)).toBeNull();
      } else {
        expect(n).toBeGreaterThan(0);
        expect(w.canUse(p, 'shield_bash', m)).toBeNull();
      }
    }
  }, 90000);

  it('only the class a realm weapon was made for gets its damage; an old weapon of another kind still counts', () => {
    const lvl = 20;
    const halberd = makeItem(new Rng(1), 'warden', lvl, { weapon: 'halberd', quality: 1 });
    const oldSword = makeItem(new Rng(1), 'warden', lvl, { slot: 'weapon', quality: 1 });
    expect(classDerived('warden', lvl, { weapon: halberd }).weapon.dps).toBeCloseTo(halberd.dps!, 5);
    expect(classDerived('huskarl', lvl, { weapon: halberd }).weapon.dps).toBeLessThan(halberd.dps!);
    expect(classDerived('huskarl', lvl, { weapon: halberd }).weapon.kind).toBe('axe');
    expect(classDerived('huskarl', lvl, { weapon: oldSword }).weapon.dps).toBeCloseTo(oldSword.dps!, 5);
  });

  it('a sword-and-shield hero from before realm weapons keeps every ability; archers and casters keep theirs', () => {
    for (const cls of ['warden', 'thornguard', 'huskarl', 'yeoman', 'wizard', 'cleric'] as ClassId[]) {
      const old = JSON.parse(JSON.stringify(World.newChar('Old', CLASSES[cls].realm, cls, 3))) as CharSave;
      for (const it of Object.values(old.equip)) delete (it as { speed?: number }).speed;
      migrateChar(old);
      const w = new World(4, { populate: false, headless: true });
      const p = w.spawnPlayer(old);
      expect(p.weapon.kind).toBe(CLASSES[cls].weapon);
      expect(p.shield).toBe(CLASSES[cls].block > 0);
      const m = w.makeMob(MOB_BY_ID.boar, 1, p.x, p.z - 2);
      w.add(m);
      for (const ab of p.abilities) expect(w.canUse(p, ab, ab === 'shield_bash' ? m : undefined)).not.toBe('You need a shield for that!');
    }
  });

  /**
   * The baseline for the realm weapon tickets. At an equal level and quality a two-hander does 15%
   * more damage per second than the kit it replaces, and the spear the same as the sword; how often
   * each swings only changes how big each hit is. Auto-attacks alone on a training post for five
   * minutes at level 20 bear it out, give or take the dice.
   */
  it('equal-level sustained damage: two-handers a little ahead of sword and shield, the spear even', () => {
    const dealt = (cls: ClassId, kind: WeaponKind) => {
      const { w, c, p } = hero(cls, 20, 5);
      // Background warbands otherwise consume the training post's random rolls as they fight.
      w.war.everySecond = () => {};
      w.equip(give(c, kind).uid);
      return { dps: p.weapon.dps, dmg: fight(w, p, 2, 300).dmg, hit: p.weapon.dps * p.weapon.speed };
    };
    const kit = { thornguard: dealt('thornguard', 'sword'), warden: dealt('warden', 'sword'), huskarl: dealt('huskarl', 'axe') };
    for (const { kind, cls } of FAMILIES) {
      const r = dealt(cls, kind);
      const want = WEAPONS[kind].twoHanded ? 1.15 : 1;
      expect(r.dps / kit[cls as keyof typeof kit].dps).toBeCloseTo(want, 2);
      const ratio = r.dmg / kit[cls as keyof typeof kit].dmg;
      expect(ratio).toBeGreaterThan(want - 0.15);
      expect(ratio).toBeLessThan(want + 0.15);
    }
    // the greataxe hits harder each time, and recovers longer, than the greatsword
    expect(dealt('huskarl', 'greataxe').hit).toBeGreaterThan(dealt('huskarl', 'greatsword').hit * 1.15);
  }, 180000);
});

