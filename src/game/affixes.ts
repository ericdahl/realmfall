// Champion monsters: now and then an ordinary monster of a homeland camp is bigger, tougher and
// has one trick the hero must answer, and it always drops something.
import { ABILITIES, WEAPONS, type EffectDef, type MobDef } from './data';
import { dungeonAt } from './dungeon';
import { reachesAt } from './geo';
import type { Rng } from './rng';
import type { Entity } from './types';

export type AffixId = 'frenzied' | 'warded' | 'venomous' | 'thorned' | 'swift' | 'howling' | 'mending';

export interface AffixDef {
  id: AffixId;
  /** the word before its kind's name: "Frenzied grey wolf" */
  name: string;
  /** one line for the target frame */
  trick: string;
  /** the ring under it */
  colour: string;
}

export const AFFIXES: Record<AffixId, AffixDef> = {
  frenzied: { id: 'frenzied', name: 'Frenzied', trick: 'swings 30% faster', colour: '#ff5a3c' },
  warded: { id: 'warded', name: 'Warded', trick: 'a ward returns every 20 seconds', colour: '#7fb8ff' },
  venomous: { id: 'venomous', name: 'Venomous', trick: 'every hit poisons', colour: '#7ce04a' },
  thorned: { id: 'thorned', name: 'Thorned', trick: 'melee blows hurt the striker too', colour: '#c9a23a' },
  swift: { id: 'swift', name: 'Swift', trick: 'runs 30% faster and never flees', colour: '#e8f4ff' },
  howling: { id: 'howling', name: 'Howling', trick: 'calls its camp at half health', colour: '#c070ff' },
  mending: { id: 'mending', name: 'Mending', trick: 'heals when left alone for 4 seconds', colour: '#5ef0c8' },
};
export const AFFIX_IDS = Object.keys(AFFIXES) as AffixId[];

/** the chance for each ordinary monster of a homeland camp, level 5 or more */
export const CHAMPION_CHANCE = 0.06, CHAMPION_LEVEL = 5;
export const CHAMP_HP = 2.2, CHAMP_DMG = 1.25, CHAMP_SCALE = 1.15, CHAMP_XP = 2.5;
/** Fine most of the time, otherwise Superior */
export const CHAMP_SUPERIOR = 0.3;
export const FRENZY = 1.3, SWIFT = 1.3;
export const WARD = { share: 0.2, every: 20 };
export const THORNS = 0.15;
export const VENOM: EffectDef = ABILITIES.venom.effects![0];
export const HOWL = { at: 0.5, reach: 35, cast: 1.5 };
export const MEND = { share: 0.02, after: 4 };

/** Kinds that fight from afar or with spells: no thorns for them, which only answer melee. */
function ranged(def: MobDef) {
  return !!def.ranged || !!WEAPONS[def.weapon]?.ranged || (def.abilities ?? []).some((a) => ABILITIES[a]?.kind === 'spell' && ABILITIES[a]?.power !== undefined);
}

/** The tricks that suit this kind of monster. */
export function affixesFor(def: MobDef): AffixId[] {
  return AFFIX_IDS.filter((a) => (a !== 'howling' || !!def.social) && (a !== 'thorned' || !ranged(def)));
}

/** Can a monster of this kind, here, be a champion? Never in dungeons or the outer reaches, nor a named one, Greyjaw's pack or a mission's troops. */
export function canChampion(def: MobDef, level: number, x: number, z: number, e?: Partial<Entity>) {
  return level >= CHAMPION_LEVEL && !def.dungeon && !def.reaches && def.id !== 'briar' && reachesAt(x, z) === null && !dungeonAt(x, z) &&
    !e?.named && !e?.greyjawPack && !e?.noReward && !e?.rank && !e?.dungeon;
}

/** Rolls for a champion: its trick, or undefined for an ordinary monster. */
export function rollChampion(rng: Rng, def: MobDef): AffixId | undefined {
  if (!rng.chance(CHAMPION_CHANCE)) return undefined;
  const opts = affixesFor(def);
  return opts.length ? rng.pick(opts) : undefined;
}

/** "Frenzied: swings 30% faster" */
export const affixLine = (a: AffixId) => `${AFFIXES[a].name}: ${AFFIXES[a].trick}`;
