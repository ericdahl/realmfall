/**
 * Heroic dungeons: the three home dungeons again, for a company at the level cap. Every monster
 * five levels up and 15% tougher, a pack one larger, the bosses' moves a quarter more often and
 * their rage at 30%, and loot that is better but still wearable.
 */

/** Heroic is offered from this level. */
export const HEROIC_FROM = 20;
/** Every spawn this many levels up, with this much more health. */
export const HEROIC_UP = 5, HEROIC_HP = 1.15;
/** Bosses' and lieutenants' signature moves come a quarter more often: their timings times this. */
export const HEROIC_MOVES = 1 / 1.25;
/** Bosses and lieutenants enrage below this share of their health. */
export const HEROIC_ENRAGE = 0.3;
/** No item dropped on Heroic is above this level, so a level-20 hero can wear all of it. */
export const HEROIC_ITEM_CAP = 22;
/** The boss drops this many Artifacts, and its own named item as one of them this often. */
export const HEROIC_BOSS_ITEMS = 3, HEROIC_BOSS_NAMED = 0.6;
/** A pack's elite drops Fine or better this often, Superior a share of those. */
export const HEROIC_ELITE_DROP = 0.4, HEROIC_ELITE_SUPERIOR = 0.2;

/** What the door says of Heroic. */
export const HEROIC_LINE = 'On Heroic every monster is five levels higher and tougher, each pack has one more, and the lieutenants and boss strike more often and rage sooner. The loot is better, and all of it fits a level-20 hero.';

/** Why a hero of this level can't go in on Heroic, or null if they can. */
export function heroicBlocked(level: number, vault: boolean): string | null {
  if (vault) return 'The Cinder Vault has no Heroic way in.';
  if (level < HEROIC_FROM) return `Heroic is for heroes of level ${HEROIC_FROM}.`;
  return null;
}
