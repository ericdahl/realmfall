import { describe, it, expect, beforeEach, vi } from 'vitest';
import { World } from '../src/game/world';
import { BAG_ORDERS, bagComparator, isBagOrder, type BagOrder } from '../src/game/bagSort';
import { SLOTS, makeItem, type Item } from '../src/game/items';
import { Rng } from '../src/game/rng';
import { loadSettings, saveSettings } from '../src/ui/save';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
});

/** A level 10 Warden and a backpack of mixed loot: slots, rarities, levels, and two identical copies. */
function hero() {
  const w = new World(7, { headless: true, populate: false });
  const ch = World.newChar('Sorter', 0, 'warden', 7);
  ch.level = 10;
  w.spawnPlayer(ch);
  const rng = new Rng(5);
  const bag: Item[] = [];
  let uid = 500;
  for (const slot of ['feet', 'weapon', 'helm', 'hands', 'chest', 'legs'] as const) {
    for (const rarity of [0, 2, 1] as const) bag.push({ ...makeItem(rng, 'warden', 4 + (uid % 7), { slot, rarity }), uid: uid++ });
  }
  const twin = { ...bag[3], uid: 900 }, twin2 = { ...bag[3], uid: 899 };
  bag.push(twin, twin2);
  ch.bag = bag;
  return { w, ch };
}

describe('backpack orders', () => {
  it('each order sorts as it says, and ties fall by uid', () => {
    const { w, ch } = hero();
    w.sortBag('slot');
    const slots = ch.bag.map((it) => SLOTS.indexOf(it.slot));
    expect(slots).toEqual([...slots].sort((a, b) => a - b));
    w.sortBag('rarity');
    const rar = ch.bag.map((it) => it.rarity);
    expect(rar).toEqual([...rar].sort((a, b) => b - a));
    w.sortBag('level');
    const lv = ch.bag.map((it) => it.level);
    expect(lv).toEqual([...lv].sort((a, b) => b - a));
    // the two identical copies sit together, lower uid first, in every order
    for (const order of BAG_ORDERS) {
      w.sortBag(order);
      const at = ch.bag.findIndex((it) => it.uid === 899);
      expect(ch.bag[at + 1].uid, order).toBe(900);
    }
  });

  it('upgrades first is the order the button always had', () => {
    const { w, ch } = hero();
    const shuffled = [...ch.bag];
    w.sortBag();
    const byDefault = ch.bag.map((it) => it.uid);
    ch.bag = shuffled;
    w.sortBag('upgrades');
    expect(ch.bag.map((it) => it.uid)).toEqual(byDefault);
  });

  it('sorting a sorted backpack changes nothing, from any starting order', () => {
    for (const order of BAG_ORDERS) {
      const { w, ch } = hero();
      const rng = new Rng(9);
      for (let k = 0; k < 4; k++) {
        ch.bag.sort(() => rng.next() - 0.5);
        w.sortBag(order);
        const once = ch.bag.map((it) => it.uid);
        w.sortBag(order);
        expect(ch.bag.map((it) => it.uid), order).toEqual(once);
        if (k === 0) continue;
        expect(once, `${order} is the same from every start`).toEqual(firstOf(order));
      }
    }
    function firstOf(order: BagOrder) {
      const { w, ch } = hero();
      w.sortBag(order);
      return ch.bag.map((it) => it.uid);
    }
  });

  it('compares the same whoever asks, and draws nothing from the world', () => {
    const { w, ch } = hero();
    const rngBefore = JSON.stringify(w.rng);
    const cmp = bagComparator('rarity', ch);
    expect(cmp(ch.bag[0], ch.bag[0])).toBe(0);
    for (const a of ch.bag) for (const b of ch.bag) if (a !== b) expect(Math.sign(cmp(a, b))).toBe(-Math.sign(cmp(b, a)));
    w.sortBag('level');
    expect(JSON.stringify(w.rng)).toBe(rngBefore);
  });
});

describe('the sort preference', () => {
  it('starts as the button always was: upgrades first, by hand', () => {
    expect(loadSettings()).toMatchObject({ bagOrder: 'upgrades', autoSort: false });
  });

  it('is kept between visits, and an unknown order falls back to upgrades first', () => {
    saveSettings({ ...loadSettings(), bagOrder: 'rarity', autoSort: true });
    expect(loadSettings()).toMatchObject({ bagOrder: 'rarity', autoSort: true });
    store.set('realmfall.settings', JSON.stringify({ bagOrder: 'colour', autoSort: 'yes' }));
    expect(loadSettings()).toMatchObject({ bagOrder: 'upgrades', autoSort: false });
    expect(isBagOrder('slot')).toBe(true);
    expect(isBagOrder('constructor')).toBe(false);
  });
});
