/**
 * Where and when a piece of gear came to the hero: what it came from, the place, Heroic or not,
 * and the hero's day. It is written once, when the item reaches the backpack, and travels with
 * the item from then on: worn, handed to a companion, given back. Only ids and the place's name
 * are kept; the words are worked out when the item is shown. Nothing here draws on the `Rng`.
 */
import { BOSSES, MOB_BY_ID, NAMED } from './data';
import { DAY_SECONDS, type World } from './world';
import type { Entity } from './types';
import type { Item } from './items';

/** Where an item came from. `src` is an id, never the item's name: see `originText`. */
export interface ItemOrigin {
  /**
   * What it came from: `boss:<boss id>` (a dungeon's boss or lieutenant, or a world boss),
   * `named:<name>` (a named monster), `mob:<mob id>` or `mob:<mob id>:<affix>` (a champion),
   * `company:<realm>` (an enemy company's captain), `task:<kind>` (a task's reward) or `shop`.
   */
  src: string;
  /** a name the id can't give back: an enemy company's */
  name?: string;
  /** the place, as the banner named it then */
  at?: string;
  /** won in a dungeon on Heroic */
  heroic?: true;
  /** the hero's day, counted from 1 */
  day: number;
}

/** The hero's day for this much play: the first 24 minutes are day 1. */
export function heroDay(played: number) {
  return Math.floor(Math.max(0, played) / DAY_SECONDS) + 1;
}

/** The record for an item a slain monster drops, from what it was and where it fell. */
export function dropOrigin(w: World, d: Entity): ItemOrigin {
  const src = d.boss ? `boss:${d.boss}`
    : d.named ? `named:${d.name}`
    : `mob:${d.mob?.id ?? 'unknown'}${d.affix ? `:${d.affix}` : ''}`;
  return place(w, { src, x: d.x, z: d.z, heroic: w.heroic && !!d.dungeon });
}

/** The record for an item the hero is given or buys where they stand: a task's reward, a captain's, a merchant's. */
export function handedOrigin(w: World, src: string, name?: string): ItemOrigin {
  const p = w.player;
  return place(w, { src, name, x: p?.x ?? 0, z: p?.z ?? 0, heroic: false });
}

function place(w: World, o: { src: string; name?: string; x: number; z: number; heroic: boolean }): ItemOrigin {
  const out: ItemOrigin = { src: o.src, at: w.geo.zoneAt(o.x, o.z).name, day: heroDay(w.char?.played ?? 0) };
  if (o.name) out.name = o.name;
  if (o.heroic) out.heroic = true;
  return out;
}

const TASKS: Record<string, string> = {
  bounty: 'A bounty’s reward',
  relic: 'The realm’s thanks for a relic',
  defence: 'A farmer’s gift for a defence',
};

const article = (s: string) => (/^[aeiou]/i.test(s) ? 'an' : 'a');
/** "The Ash Sentinel" in the middle of a sentence, and "Keeper of Coals" as "the Keeper of Coals". */
const inSentence = (s: string) => (/^\w+ of /.test(s) ? `the ${s}` : s.replace(/^The /, 'the '));

/** What the item came from, in words: "Won from the Keeper of Coals". Anything this version doesn't know reads as unknown. */
export function sourceText(o: ItemOrigin): string {
  const [kind, id = '', extra] = o.src.split(':');
  if (kind === 'boss' && BOSSES[id]) return `Won from ${inSentence(BOSSES[id].name)}`;
  if (kind === 'named' && NAMED.some((n) => n.name === id)) return `Won from ${inSentence(id)}`;
  if (kind === 'mob' && MOB_BY_ID[id]) {
    const what = extra && /^[a-z]+$/.test(extra) ? `${extra} ${MOB_BY_ID[id].name}` : MOB_BY_ID[id].name;
    return `Won from ${article(what)} ${what}`;
  }
  if (kind === 'company' && o.name) return `Won from the captain of the ${o.name}`;
  if (kind === 'task' && TASKS[id]) return TASKS[id];
  if (kind === 'shop') return 'Bought from a merchant';
  return 'Won from an unknown foe';
}

/** The whole line: "Won from the Keeper of Coals · Cinder Vault · day 12". Plain text: escape it to show it. */
export function originText(o: ItemOrigin): string {
  const where = o.at ? `${o.at}${o.heroic ? ' (Heroic)' : ''}` : o.heroic ? 'Heroic' : '';
  return [sourceText(o), where, `day ${o.day}`].filter(Boolean).join(' · ');
}

/** The line for an item with no record: kept for Superior and Artifact pieces, which someone may want to ask after. */
export function itemHistory(it: Item): string | null {
  if (it.origin) return originText(it.origin);
  return it.rarity >= 2 ? 'Where it was won wasn’t written down' : null;
}

/**
 * A saved record made safe to keep: dropped if it has no id, its fields kept only if they are
 * of the right kind. An id this version doesn't know is kept as it is, so it comes back unchanged.
 */
export function cleanOrigin(o: unknown): ItemOrigin | undefined {
  if (!o || typeof o !== 'object') return undefined;
  const r = o as Record<string, unknown>;
  if (typeof r.src !== 'string' || !r.src) return undefined;
  const day = typeof r.day === 'number' && Number.isFinite(r.day) && r.day >= 1 ? Math.floor(r.day) : 1;
  const out: ItemOrigin = { src: r.src, day };
  if (typeof r.name === 'string' && r.name) out.name = r.name;
  if (typeof r.at === 'string' && r.at) out.at = r.at;
  if (r.heroic === true) out.heroic = true;
  return out;
}
