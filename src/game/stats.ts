import { CLASSES, RACES, ARMOR_MUL, WEAPONS, weaponDps, armorAf, mobHp, mobDps, STATS, canWield, type ClassId, type MobDef, type RaceId, type StatId, type WeaponKind } from './data';
import type { Item, Slot } from './items';
import type { Weapon } from './types';
import { raValue, type RealmAbilities } from './realm';

const SLOT_AF: Record<string, number> = { helm: 0.16, chest: 0.3, legs: 0.24, hands: 0.14, feet: 0.16 };

/**
 * How a hero fights with what they hold: the weapon kind, whether it takes both hands, whether a
 * shield goes with it, and the swing and reach it gives. The equipped weapon decides it when the
 * class can wield it; otherwise, and for anyone without gear, the class's own weapon does.
 */
export interface Loadout {
  kind: WeaponKind;
  twoHanded: boolean;
  shield: boolean;
  /** seconds between swings */
  speed: number;
  /** metres of reach */
  range: number;
  ranged: boolean;
}

export function loadout(cls: ClassId, kind?: WeaponKind): Loadout {
  const def = CLASSES[cls];
  const k = kind && WEAPONS[kind] && canWield(cls, kind) ? kind : def.weapon;
  const w = WEAPONS[k];
  const twoHanded = !!w.twoHanded;
  return { kind: k, twoHanded, shield: def.block > 0 && !twoHanded, speed: w.speed, range: w.range, ranged: !!w.ranged };
}

export interface Derived {
  stats: Record<StatId, number>;
  maxHp: number;
  maxPower: number;
  weapon: Weapon;
  af: number;
  parry: number;
  block: number;
  evade: number;
  shield: boolean;
}

/**
 * A class's numbers at a level. `gear` is what the hero wears; without it, the defaults for the level.
 * `given` is what the hero has handed a companion: its bonuses are added to the defaults, and a
 * weapon's damage counts if it beats them; its armour is not counted.
 */
export function classDerived(cls: ClassId, level: number, gear?: Partial<Record<Slot, Item>>, ras?: RealmAbilities, race?: RaceId, given?: Partial<Record<Slot, Item>>): Derived {
  const def = CLASSES[cls];
  const stats = {} as Record<StatId, number>;
  for (const s of STATS) stats[s] = def.base[s] + def.growth[s] * (level - 1);
  if (race) for (const s of STATS) stats[s] += RACES[race].stats[s] ?? 0;
  stats.str += raValue(ras, 'aug_str');
  stats.con += raValue(ras, 'aug_con');
  stats.dex += raValue(ras, 'aug_dex');
  if (def.powerStat) stats[def.powerStat] += raValue(ras, 'aug_acuity');
  let hpBonus = 0;
  let af = 0;
  const lo = loadout(cls, (gear ?? given)?.weapon?.weapon);
  const dpsMul = WEAPONS[lo.kind].dps ?? 1;
  let wdps = weaponDps(level, 0.93) * dpsMul;
  if (gear) {
    for (const it of Object.values(gear)) {
      if (!it) continue;
      for (const s of STATS) stats[s] += it.bonuses[s] ?? 0;
      hpBonus += it.bonuses.hp ?? 0;
      // Outgrown gear still counts for three-quarters of what your level deserves,
      // so a hero who never shops is weaker, not helpless.
      if (it.slot !== 'weapon') af += Math.max(it.af ?? 0, armorAf(level, 0.75)) * (SLOT_AF[it.slot] ?? 0.2);
    }
    // A realm weapon only helps the class it was made for. Any other weapon counts as before, so a
    // hero whose class changed under an old save still fights with what they hold.
    const it = gear.weapon, foreign = !!it?.weapon && it.weapon !== lo.kind && !!WEAPONS[it.weapon]?.wielders;
    const held = foreign ? 0 : it?.dps ?? 0;
    wdps = Math.max(held, weaponDps(level, 0.75) * dpsMul);
  } else {
    af = armorAf(level, 0.93);
    for (const it of Object.values(given ?? {})) {
      if (!it) continue;
      for (const s of STATS) stats[s] += it.bonuses[s] ?? 0;
      hpBonus += it.bonuses.hp ?? 0;
    }
    if (given?.weapon?.dps) wdps = Math.max(wdps, given.weapon.dps);
  }
  af *= ARMOR_MUL[def.armor];
  const maxHp = Math.round((50 + def.hpPerLevel * level + (stats.con - 40) * 2 + hpBonus) * (1 + raValue(ras, 'toughness')));
  const ps = def.powerStat;
  const maxPower = ps ? Math.round(30 + level * 9 + (stats[ps] - 50) * 0.8) : 0;
  return {
    stats, maxHp, maxPower,
    weapon: { kind: lo.kind, dps: wdps, speed: lo.speed, range: lo.range, ranged: lo.ranged },
    af,
    parry: def.parry, block: lo.shield ? def.block : 0, evade: def.evade + Math.max(0, stats.dex - 50) / 1500 + raValue(ras, 'dodger'),
    shield: lo.shield,
  };
}

export function mobDerived(def: MobDef, level: number, hpMul = 1): Derived {
  const w = WEAPONS[def.weapon];
  const stats = { str: 50, con: 50, dex: 50, int: 50, pie: 50 };
  return {
    stats,
    maxHp: Math.round(mobHp(level) * def.hp * hpMul),
    maxPower: def.caster ? 100 : 0,
    weapon: { kind: def.weapon, dps: mobDps(level) * def.dmg, speed: w.speed, range: def.ranged ? 28 : w.range * Math.max(1, def.scale * 0.8), ranged: !!def.ranged },
    af: armorAf(level) * 0.6 * (def.armor ?? 1),
    parry: def.shape === 'humanoid' ? 0.05 : 0, block: 0, evade: def.shape === 'quadruped' ? 0.06 : 0.03,
    shield: false,
  };
}
