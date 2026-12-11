/**
 * What each keep is worth to the realm that holds it. Highcrown opens the Cinder Vault stair; each
 * of the other six gives its holder one perk. Perks follow who holds what right now: nothing is
 * saved, and a perk goes the moment its keep is lost.
 *
 * Thorn hedges and the levy change the war itself, so every realm, the computer's too, gets them.
 * The other four only matter to a hero, so they count for the player's realm alone.
 */
import type { Team } from './types';
import type { World } from './world';

export type PerkId = 'forges' | 'watchfires' | 'healers' | 'hedges' | 'levy' | 'hunters';

export interface Perk {
  id: PerkId;
  name: string;
  /** what it does, as the holder is told */
  text: string;
  /** what its taking means, as realm chat says it: "Wolfmark is ours: 10% more realm points from kills." */
  ours: string;
  /** what goes with the keep when it is lost: "Wolfmark is lost, and its hunters with it." */
  lost: string;
}

export const KEEP_PERKS: Record<string, Perk> = {
  keep00: { id: 'forges', ours: 'the Merchant sells 10% cheaper', name: 'Harrow forges', text: 'the Merchant sells 10% cheaper', lost: 'its forges' },
  keep01: { id: 'watchfires', ours: 'we see enemies 30% farther', name: 'Watchfires', text: 'your realm sees enemies 30% farther on the minimap', lost: 'its watchfires' },
  keep10: { id: 'healers', ours: 'we rise from death with 85% health and power', name: 'Moss healers', text: 'you release from death with 85% health and power', lost: 'its healers' },
  keep11: { id: 'hedges', ours: 'our keep gates have 25% more health', name: 'Thorn hedges', text: 'the gates of every keep your realm holds have 25% more health', lost: 'its thorn hedges' },
  keep20: { id: 'levy', ours: 'our warbands march out one stronger', name: 'Jarnfell levy', text: 'your warbands and hordes march out with one more soldier', lost: 'its levy' },
  keep21: { id: 'hunters', ours: '10% more realm points from kills', name: 'Wolfmark hunters', text: '10% more realm points from kills', lost: 'its hunters' },
};

/** The Merchant's prices with the Harrow forges. */
export const FORGES_PRICE = 0.9;
/** How much farther a realm with Brightwatch's watchfires sees. */
export const WATCHFIRE_SIGHT = 1.3;
/** Health and power after release, with and without the Moss healers. */
export const RELEASE_SHARE = 0.6, HEALERS_RELEASE_SHARE = 0.85;
/** A keep gate's health with Thornhold's hedges. */
export const HEDGES_GATE = 1.25;
/** Realm points from kills with the Wolfmark hunters. */
export const HUNTERS_RP = 1.1;

const SITE_OF = Object.fromEntries(Object.entries(KEEP_PERKS).map(([site, p]) => [p.id, site])) as Record<PerkId, string>;

/** The site id of the keep that gives this perk. */
export const perkSite = (id: PerkId) => SITE_OF[id];

/** Does `realm` hold the keep that gives `id`? */
export function hasPerk(w: World, realm: Team, id: PerkId): boolean {
  if (realm === -1) return false;
  const site = SITE_OF[id];
  return w.keeps.some((k) => k.site.id === site && k.owner === realm);
}

/** A hero's perk: held by the player's realm, if there is a player. */
export function heroPerk(w: World, id: PerkId): boolean {
  const p = w.player;
  return !!p && hasPerk(w, p.realm, id);
}

/** The perks a realm holds now, in keep order. */
export function perksOf(w: World, realm: Team): Perk[] {
  return w.keeps.filter((k) => k.owner === realm && KEEP_PERKS[k.site.id]).map((k) => KEEP_PERKS[k.site.id]);
}
