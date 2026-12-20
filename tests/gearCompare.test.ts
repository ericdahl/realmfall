import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { ABILITIES, CLASSES, type ClassId, type WeaponKind } from '../src/game/data';
import { autoSpec, BUILDS } from '../src/game/specs';
import { makeItem, type Item } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { blowTaken, gearPreview, heroWearing, swingHit, swingInterval } from '../src/game/gearCompare';
import { estimateAbility } from '../src/game/estimate';

function hero(cls: ClassId, level = 20, seed = 5) {
  const w = new World(seed, { populate: false, headless: true });
  const c = World.newChar('Bot', CLASSES[cls].realm, cls, seed);
  c.level = level;
  c.specs = autoSpec(cls, level, BUILDS[cls][0]);
  c.x = -606; c.z = 350;
  const p = w.spawnPlayer(c);
  return { w, c, p };
}
const item = (cls: ClassId, level: number, opts: Parameters<typeof makeItem>[3], seed = 1) => makeItem(new Rng(seed), cls, level, opts);
const rowOf = (pv: ReturnType<typeof gearPreview>, label: string) => pv.rows.find((r) => r.label.startsWith(label))!;

describe('comparing gear by what it changes', () => {
  it('a legal swap gives exactly what the preview promised', () => {
    for (const [cls, slot] of [['warden', 'chest'], ['wizard', 'hands'], ['yeoman', 'weapon'], ['cleric', 'legs']] as const) {
      const { w, c, p } = hero(cls);
      const it = item(cls, 21, { slot, rarity: 2, quality: 1 }, 7);
      c.bag.push(it);
      const pv = gearPreview(w, p, c.equip, c.hotbar, it);
      expect(pv.why).toBeUndefined();
      const before = { hp: rowOf(pv, 'Health').now, blow: rowOf(pv, 'A 100-point').now, every: rowOf(pv, 'Attacks every').now };
      expect(before).toEqual({ hp: String(p.maxHp), blow: String(blowTaken(w, p)), every: `${swingInterval(w, p).toFixed(1)}s` });
      w.equip(it.uid);
      expect(c.equip[slot]).toBe(it);
      const hit = swingHit(w, p);
      expect(rowOf(pv, 'Health').then).toBe(String(p.maxHp));
      expect(rowOf(pv, 'A 100-point').then).toBe(String(blowTaken(w, p)));
      expect(rowOf(pv, 'Attacks every').then).toBe(`${swingInterval(w, p).toFixed(1)}s`);
      expect(rowOf(pv, 'An attack hits for').then).toBe(`${hit.low}–${hit.high}`);
      if (p.maxPower) expect(rowOf(pv, 'Power').then).toBe(String(p.maxPower));
      // the same skill, now that it is worn
      const skill = pv.rows[pv.rows.length - 1];
      const id = [...c.hotbar, ...p.abilities].find((a): a is string => !!a && skill.label.startsWith(`${ABILITIES[a].name} `))!;
      expect(id, skill.label).toBeTruthy();
      const est = estimateAbility(w, p, id);
      const s = est.damage ?? est.heal ?? est.hot!.tick;
      expect(skill.then).toBe(s.low === s.high ? `${s.low}` : `${s.low}–${s.high}`);
    }
  });

  it('a slow heavy weapon hits harder and less often than a faster one', () => {
    const { w, c, p } = hero('warden');
    const sword = item('warden', 20, { weapon: 'sword' as WeaponKind, rarity: 1, quality: 0.95 }, 3);
    const halberd = item('warden', 20, { weapon: 'halberd' as WeaponKind, rarity: 1, quality: 0.95 }, 3);
    c.equip.weapon = sword;
    w.applyDerived(p);
    const pv = gearPreview(w, p, c.equip, c.hotbar, halberd);
    const every = rowOf(pv, 'Attacks every'), hit = rowOf(pv, 'An attack hits for'), block = rowOf(pv, 'Block');
    expect(every.gain).toBe(false);
    expect(every.change.startsWith('+')).toBe(true);
    expect(hit.gain).toBe(true);
    // two hands leave no room for the shield
    expect(block.then).toBe('0%');
    expect(block.gain).toBe(false);
    // and going back the other way reads the other way round
    const back = gearPreview(w, heroWearing(w, p, { ...c.equip, weapon: halberd }), { ...c.equip, weapon: halberd }, c.hotbar, sword);
    expect(rowOf(back, 'Attacks every').gain).toBe(true);
    expect(rowOf(back, 'Block').gain).toBe(true);
  });

  it('a healer’s piety shows in the heal it casts', () => {
    const { w, c, p } = hero('cleric');
    const plain = item('cleric', 20, { slot: 'helm', rarity: 0, quality: 0.9 }, 2);
    plain.bonuses = {};
    c.equip.helm = plain;
    w.applyDerived(p);
    const holy: Item = { ...plain, uid: plain.uid + 1000, bonuses: { pie: 30 } };
    const pv = gearPreview(w, p, c.equip, ['mend', ...c.hotbar], holy);
    const mend = rowOf(pv, 'Mend heals for');
    expect(mend.gain).toBe(true);
    expect(mend.now).toBe(`${estimateAbility(w, p, 'mend').heal!.low}–${estimateAbility(w, p, 'mend').heal!.high}`);
  });

  it('armour already at its limit changes nothing a blow can feel', () => {
    const { w, c, p } = hero('warden');
    const a = item('warden', 20, { slot: 'feet', rarity: 0, quality: 0.9 }, 4);
    a.bonuses = {};
    c.equip.feet = a;
    p.effects.push({ type: 'buff', stat: 'armor', value: 100, name: 'Stone', start: 0, until: Infinity, src: p.id });
    w.applyDerived(p);
    const b: Item = { ...a, uid: a.uid + 1000, af: (a.af ?? 0) * 1.5 };
    expect(blowTaken(w, p)).toBe(25);
    expect(rowOf(gearPreview(w, p, c.equip, c.hotbar, b), 'A 100-point').gain).toBeNull();
  });

  it('names what a named piece brings, and what taking off one would lose', () => {
    const { w, c, p } = hero('warden');
    const plain = item('warden', 20, { slot: 'hands', rarity: 1 }, 9);
    const named: Item = { ...plain, uid: plain.uid + 1000, effect: 'sap', rarity: 3 };
    c.equip.hands = plain;
    expect(gearPreview(w, p, c.equip, c.hotbar, named).brings).toMatch(/\w/);
    c.equip.hands = named;
    const pv = gearPreview(w, p, c.equip, c.hotbar, plain);
    expect(pv.brings).toBeUndefined();
    expect(pv.loses).toMatch(/\w/);
  });

  it('says why a piece can’t be worn, instead of numbers', () => {
    const { w, c, p } = hero('wizard', 10);
    expect(gearPreview(w, p, c.equip, c.hotbar, item('wizard', 20, { slot: 'chest' })).why).toBe('You can wear it from level 18.');
    const halberd = item('warden', 10, { weapon: 'halberd' as WeaponKind });
    expect(gearPreview(w, p, c.equip, c.hotbar, halberd).why).toMatch(/^Only .+ can fight with this\.$/);
  });

  it('looking changes nothing: no gear, health, money, cooldown or roll', () => {
    const { w, c, p } = hero('yeoman');
    const it = item('yeoman', 20, { slot: 'weapon', weapon: 'bow' as WeaponKind, rarity: 2 }, 11);
    c.bag.push(it);
    p.hp = Math.round(p.maxHp * 0.6);
    const snap = () => JSON.stringify({ rng: w.rng, equip: c.equip, bag: c.bag.map((x) => x.uid), copper: c.copper, hp: p.hp, maxHp: p.maxHp, cds: p.cds, weapon: p.weapon, stats: p.stats });
    const before = snap();
    for (let i = 0; i < 5; i++) gearPreview(w, p, c.equip, c.hotbar, it);
    expect(snap()).toBe(before);
  });
});
