import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/game/world';
import { classFor } from '../src/game/data';
import { makeItem, type Item } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { giveGear } from '../src/game/companionGear';
import { loadChars } from '../src/ui/save';

/** A level-10 hero in town with an empty backpack. */
function hero() {
  const w = new World(7, { populate: false, headless: true });
  const c = World.newChar('Pin', 0, classFor(0, 'tank'), 7);
  c.level = 10;
  c.copper = 1e6;
  c.x = -606; c.z = 350;
  c.bag = [];
  w.spawnPlayer(c);
  return { w, c };
}

/** Two copies of a spare weapon with the same name, worse than what is worn, and a spare helm. */
function spares(c: ReturnType<typeof hero>['c']) {
  const a: Item = { ...c.equip.weapon!, uid: 9001, name: 'Side Sword', dps: 1, value: 40 };
  const b: Item = { ...c.equip.weapon!, uid: 9002, name: 'Side Sword', dps: 1, value: 40 };
  const helm: Item = { ...c.equip.helm!, uid: 9003, name: 'Spare Helm', af: 0.1, value: 25, bonuses: {} };
  c.bag.push(a, b, helm);
  return { a, b, helm };
}

describe('pinned items', () => {
  it('a pinned copy can’t be dropped, by any path, until it is unpinned', () => {
    const { w, c } = hero();
    const { a, b } = spares(c);
    expect(w.pin(a.uid)).toBe(true);
    const logs = w.logs.length;
    expect(w.destroy(a.uid)).toBe(false);
    expect(c.bag.map((it) => it.uid)).toContain(a.uid);
    expect(w.logs.slice(logs).map((l) => l.text)).toEqual(['Unpin the Side Sword before dropping it.']);
    // its twin of the same name goes without a word
    expect(w.destroy(b.uid)).toBe(true);
    expect(c.bag.some((it) => it.uid === b.uid)).toBe(false);
    // nothing there, nothing done
    expect(w.destroy(b.uid)).toBe(false);
    expect(w.pin(a.uid)).toBe(false);
    expect(w.destroy(a.uid)).toBe(true);
    expect(c.bag.some((it) => it.uid === a.uid)).toBe(false);
  });

  it('a pinned copy can’t be sold one at a time either', () => {
    const { w, c } = hero();
    const { a } = spares(c);
    w.pin(a.uid);
    const copper = c.copper;
    expect(w.sell(a.uid)).toBe(false);
    expect(c.copper).toBe(copper);
    w.pin(a.uid);
    expect(w.sell(a.uid)).toBe(true);
    expect(c.copper).toBe(copper + a.value);
  });

  it('the bulk sale’s preview is what it sells, and counts the pins it leaves', () => {
    const { w, c } = hero();
    const { a, b, helm } = spares(c);
    w.pin(a.uid);
    const sale = w.spareSale();
    expect(sale.items.map((it) => it.uid).sort()).toEqual([b.uid, helm.uid]);
    expect(sale.copper).toBe(b.value + helm.value);
    expect(sale.pinned).toBe(1);
    const copper = c.copper;
    expect(w.sellSpares()).toBe(sale.copper);
    expect(c.copper).toBe(copper + sale.copper);
    expect(c.bag.map((it) => it.uid)).toEqual([a.uid]);
    expect(w.spareSale()).toEqual({ items: [], copper: 0, pinned: 1 });
  });

  it('a pinned item can still be worn and lent, and keeps its pin through both', () => {
    const { w, c } = hero();
    const better: Item = { ...c.equip.weapon!, uid: 9010, name: 'Good Sword', dps: c.equip.weapon!.dps! + 5, value: 90 };
    const worn = c.equip.weapon!;
    c.bag.push(better);
    w.pin(worn.uid);
    w.pin(better.uid);
    w.equip(better.uid);
    expect(c.equip.weapon!.uid).toBe(better.uid);
    expect(c.equip.weapon!.pinned).toBe(true);
    // what it replaced went back in the pack, pin and all
    expect(c.bag.find((it) => it.uid === worn.uid)?.pinned).toBe(true);

    expect(w.hire('healer')).toBeNull();
    const staff = makeItem(new Rng(3), classFor(0, 'healer'), 10, { rarity: 2, quality: 1, slot: 'weapon' });
    c.bag.push(staff);
    w.pin(staff.uid);
    expect(giveGear(w, 0, staff.uid)).toBeNull();
    expect(c.bag.some((it) => it.uid === staff.uid)).toBe(false);
    expect(w.dismiss(0)).toBeNull();
    expect(c.bag.find((it) => it.uid === staff.uid)?.pinned).toBe(true);
  });

  it('a save from before pins loads with nothing pinned, and a pin survives a save', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    const { w, c } = hero();
    const { a, b } = spares(c);
    w.pin(a.uid);
    const old = JSON.parse(JSON.stringify(c));
    for (const it of old.bag) delete it.pinned;
    localStorage.setItem('realmfall.chars', JSON.stringify([old]));
    const [loaded] = loadChars();
    expect(loaded.bag.every((it: Item) => !it.pinned)).toBe(true);
    localStorage.setItem('realmfall.chars', JSON.stringify([c]));
    const [kept] = loadChars();
    expect(kept.bag.find((it: Item) => it.uid === a.uid)?.pinned).toBe(true);
    expect(kept.bag.find((it: Item) => it.uid === b.uid)?.pinned).toBeUndefined();
    vi.unstubAllGlobals();
  });
});
