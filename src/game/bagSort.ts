/**
 * How the backpack can be ordered. Upgrades first is how the Sort button always worked; the
 * others put a slot, a rarity or a level together. Every order ends on the item's uid, so two
 * identical copies always fall the same way, and sorting a sorted backpack changes nothing.
 */
import { SLOTS, isUpgrade, itemScore, type Item, type Slot } from './items';
import type { ClassId } from './data';

export type BagOrder = 'upgrades' | 'slot' | 'rarity' | 'level';
export const BAG_ORDERS: readonly BagOrder[] = ['upgrades', 'slot', 'rarity', 'level'];
export const BAG_ORDER_NAMES: Record<BagOrder, string> = { upgrades: 'Upgrades first', slot: 'Slot', rarity: 'Rarity', level: 'Level' };

/** What the hero wears and can wear: all an order needs to know of them. */
interface Wearer { equip: Partial<Record<Slot, Item>>; level: number; cls: ClassId }

/** The comparison for an order: rarity and level go from highest, slots go head to foot as the Character window lists them. */
export function bagComparator(order: BagOrder, ch: Wearer): (a: Item, b: Item) => number {
  const slot = (it: Item) => SLOTS.indexOf(it.slot);
  switch (order) {
    case 'slot': return (a, b) => slot(a) - slot(b) || b.rarity - a.rarity || b.level - a.level || a.uid - b.uid;
    case 'rarity': return (a, b) => b.rarity - a.rarity || b.level - a.level || slot(a) - slot(b) || a.uid - b.uid;
    case 'level': return (a, b) => b.level - a.level || b.rarity - a.rarity || slot(a) - slot(b) || a.uid - b.uid;
    default: {
      const up = (it: Item) => (isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls) ? 0 : 1);
      return (a, b) => up(a) - up(b) || slot(a) - slot(b) || itemScore(b) - itemScore(a) || a.uid - b.uid;
    }
  }
}

/** Is this an order this version knows? A saved preference from elsewhere falls back to upgrades first. */
export const isBagOrder = (v: unknown): v is BagOrder => BAG_ORDERS.includes(v as BagOrder);
