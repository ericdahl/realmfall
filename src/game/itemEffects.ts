/**
 * Named items: ten Artifacts, each dropped by one monster and each with one effect that changes how
 * a fight goes. A named item is made for the hero's class like any other Artifact (a Wizard's
 * Greyjaw's Fang is a staff) and then given its name and effect. Effects work only for the player,
 * read from what the hero has on; their cooldowns live in the hero's `cds` under `item:<id>`.
 */
import { makeItem, type Item, type Slot } from './items';
import type { ClassId } from './data';
import type { Entity } from './types';
import type { Rng } from './rng';
import type { World } from './world';

export type ItemEffectId = 'fang' | 'oath' | 'bark' | 'tread' | 'signet' | 'sap' | 'rime' | 'tithe' | 'veil' | 'coal';

export interface NamedItem {
  id: ItemEffectId;
  name: string;
  slot: Slot;
  /** who drops it: a boss or lieutenant by its boss id, or a named monster by its name */
  boss?: string;
  named?: string;
  /** the effect, as the tooltip says it */
  text: string;
}

export const NAMED_ITEMS: Record<ItemEffectId, NamedItem> = {
  fang: { id: 'fang', name: 'Greyjaw’s Fang', slot: 'weapon', named: 'Old Greyjaw', text: 'Melee hits have a 10% chance to open a wound that bleeds for 6 seconds.' },
  oath: { id: 'oath', name: 'Varric’s Oath', slot: 'chest', named: 'Ser Varric the Forsworn', text: 'When a blow would take you below 20% health, a ward soaks up to 15% of your health for 8 seconds. Once every 2 minutes.' },
  bark: { id: 'bark', name: 'Oldroot’s Bark', slot: 'helm', named: 'Oldroot the Wakeful', text: '5% of melee damage you take is dealt back to the attacker.' },
  tread: { id: 'tread', name: 'Hrungnir’s Tread', slot: 'feet', named: 'Hrungnir Frostbrow', text: 'Your first hit on an enemy above 90% health deals 25% more.' },
  signet: { id: 'signet', name: 'The Barrow King’s Greaves', slot: 'legs', boss: 'barrow_king', text: 'After standing still for 2 seconds you deal 8% more, until you move.' },
  sap: { id: 'sap', name: 'Rotheart Sap-gloves', slot: 'hands', boss: 'the_rotheart', text: 'Heals you cast, and heals cast on you, are 8% stronger.' },
  rime: { id: 'rime', name: 'Hrimthurs’ Rime', slot: 'weapon', boss: 'hrimthurs', text: 'Hits slow the target by 20% for 3 seconds. Once every 12 seconds for each target.' },
  tithe: { id: 'tithe', name: 'The Regent’s Tithe', slot: 'hands', boss: 'forge_regent', text: 'Each kill restores 4% of your health and power.' },
  veil: { id: 'veil', name: 'The Pale Seer’s Veil', slot: 'helm', boss: 'pale_seer', text: 'The first spell that would hit you is resisted. Once every 45 seconds.' },
  coal: { id: 'coal', name: 'Coalheart', slot: 'weapon', boss: 'cinder_keeper', text: 'After one of your casts is interrupted, your next cast within 6 seconds is 40% faster.' },
};

export const NAMED_IDS = Object.keys(NAMED_ITEMS) as ItemEffectId[];

/** The numbers behind each effect. */
export const FANG_CHANCE = 0.1, FANG_BLEED = { type: 'dot', dur: 6, value: 0.08 } as const;
export const OATH_BELOW = 0.2, OATH_WARD = 0.15, OATH_DUR = 8, OATH_CD = 120;
export const BARK_BACK = 0.05;
export const TREAD_ABOVE = 0.9, TREAD_MUL = 1.25;
export const SIGNET_STILL = 2, SIGNET_MUL = 1.08;
export const SAP_MUL = 1.08;
export const RIME_SNARE = { type: 'snare', dur: 3, value: 0.2 } as const, RIME_CD = 12;
export const TITHE = 0.04;
export const VEIL_CD = 45;
export const COAL_WINDOW = 6, COAL_HASTE = 1.4;

/** Chances of a named item: one of a boss's two Artifacts, and on top of a lieutenant's or a named monster's drop. */
export const BOSS_NAMED = 0.35, OTHER_NAMED = 0.25;

/** Is this entity the player, with an item of this effect on? */
export function wearing(w: World, e: Entity, id: ItemEffectId): boolean {
  if (e.kind !== 'player' || e !== w.player || !w.char) return false;
  for (const it of Object.values(w.char.equip)) if (it?.effect === id) return true;
  return false;
}

/** The named item a slain monster can drop, if any: bosses and lieutenants by their boss id, named monsters by name. */
export function namedItemOf(d: Entity): NamedItem | undefined {
  for (const n of Object.values(NAMED_ITEMS)) {
    if (n.boss ? d.boss === n.boss : d.named && d.name === n.named) return n;
  }
  return undefined;
}

/** A named item made for a class at a level: an Artifact of its slot, renamed, with its effect. */
export function makeNamed(rng: Rng, cls: ClassId, level: number, id: ItemEffectId): Item {
  const n = NAMED_ITEMS[id];
  const it = makeItem(rng, cls, level, { rarity: 3, slot: n.slot });
  it.name = n.name;
  it.effect = id;
  return it;
}

/** Is a cooldown under this key still running for the entity? */
export function cooling(w: World, e: Entity, key: string) {
  return (e.cds[key] ?? -Infinity) > w.t;
}
