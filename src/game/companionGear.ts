/**
 * What a hired companion carries and what they have become: gear the hero hands them from the
 * backpack, and up to two traits earned from what they have lived through. Both are kept on the
 * saved `PartyMember`, so they follow a companion through reloads, deaths and new bodies.
 *
 * Gear is kept simple: each piece's bonuses (stats and health) are added to the companion's
 * numbers for their level, and a weapon's damage is used if it beats the default for their level.
 * Given armour's armour factor is not counted.
 */
import { CLASSES, STATS, STAT_NAMES, classFor } from './data';
import { classDerived } from './stats';
import { BAG_SIZE, canWear, canWield, type Item, type Slot } from './items';
import type { Entity, PartyMember } from './types';
import type { World } from './world';
import { fightRemembered, worthyFight } from './memories';

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

export type TraitId = 'steady' | 'scarred' | 'giantkiller' | 'frontier' | 'lifebinder';

export interface TraitDef { id: TraitId; name: string; earned: string; effect: string }

/** What earns each, and how much it does. The order is the order they are checked in. */
export const TRAIT = {
  steady: { fights: 30, hp: 1.05 },
  scarred: { falls: 10, taken: 0.95 },
  giantkiller: { bosses: 3, dmg: 1.08 },
  frontier: { keeps: 2, dmg: 1.05 },
  lifebinder: { healed: 50_000, heal: 1.06 },
  /** a companion keeps the first two they earn */
  most: 2,
  /** "being there": alive and this close */
  reach: 60,
  /** a fight is over once nobody in the party has fought for this long (as companions get back up) */
  over: 10,
};

export const TRAITS: Record<TraitId, TraitDef> = {
  steady: { id: 'steady', name: 'Steady', earned: '30 fights in a row without falling', effect: '+5% health' },
  scarred: { id: 'scarred', name: 'Scarred', earned: 'Fallen 10 times', effect: 'Takes 5% less damage' },
  giantkiller: { id: 'giantkiller', name: 'Giantkiller', earned: 'There for 3 dungeon bosses’ deaths', effect: '+8% damage to elites, lieutenants and bosses' },
  frontier: { id: 'frontier', name: 'Frontier hand', earned: 'There for 2 keep captures', effect: '+5% damage to soldiers, guards and lords' },
  lifebinder: { id: 'lifebinder', name: 'Lifebinder', earned: 'Healed 50 000 health', effect: 'Heals 6% stronger' },
};

export interface Tally { fights: number; falls: number; bosses: number; keeps: number; healed: number }

const fresh = (): Tally => ({ fights: 0, falls: 0, bosses: 0, keeps: 0, healed: 0 });

/** The hero's saved company member behind a companion's body, if it is one of theirs. */
export function memberOf(w: World, e: Entity | undefined): PartyMember | undefined {
  if (!e || e.kind !== 'companion' || e.slot == null || !w.player || e.leader !== w.player.id) return undefined;
  return w.char?.party[e.slot];
}

export const hasTrait = (m: PartyMember | undefined, t: TraitId) => !!m?.traits?.includes(t);

function tallyOf(m: PartyMember) {
  return (m.tally ??= fresh());
}

/** Whether a companion of this member's class can use an item, or why not. */
export function giveRefusal(w: World, m: PartyMember, it: Item): string | null {
  const cls = classFor(w.char!.realm, m.role);
  if (!canWield(it, cls)) return `${m.name} can’t fight with that.`;
  if (!canWear(it, w.char!.level)) return `You must be level ${it.level - 2} to hand that on.`;
  return null;
}

/** One of a companion's numbers before and after a piece is handed over. */
export interface GiveChange { label: string; from: number; to: number }

/** What handing a piece to one companion would do, worked out from the same numbers their body uses. */
export interface GivePreview {
  /** why they can't take it, or null */
  refusal: string | null;
  /** what they carry in that slot now, which comes back to the backpack */
  back?: Item;
  /** each number that would change: health, damage, block, power, then stats in their usual order */
  changes: GiveChange[];
  /** a piece whose armour is all it offers: companions don't count armour */
  armourOnly: boolean;
  /** a weapon that hits no harder than what they would fight with anyway */
  belowFloor: boolean;
}

/**
 * What giving `it` to the companion in `slot` would change, by the rules their body follows
 * (`classDerived` with what they carry): stat and health bonuses add up, a weapon counts only
 * above the damage their level already gives, and armour doesn't count. Changes nothing.
 */
export function givePreview(w: World, slot: number, it: Item): GivePreview {
  const ch = w.char!, m = ch.party[slot];
  const cls = classFor(ch.realm, m.role);
  const body = w.companions().find((c) => c.slot === slot);
  const level = body?.level ?? ch.level;
  const now: Partial<Record<Slot, Item>> = { ...(m.gear ?? {}) };
  const next: Partial<Record<Slot, Item>> = { ...now, [it.slot]: it };
  const held = (g: Partial<Record<Slot, Item>>) => (Object.values(g).some(Boolean) ? g : undefined);
  const a = classDerived(cls, level, undefined, undefined, body?.race, held(now));
  const b = classDerived(cls, level, undefined, undefined, body?.race, held(next));
  // the multipliers applyDerived puts on health
  const hpMul = (body?.hpMul ?? 1) * (hasTrait(m, 'steady') ? TRAIT.steady.hp : 1);
  const changes: GiveChange[] = [];
  const add = (label: string, from: number, to: number) => { if (from !== to) changes.push({ label, from, to }); };
  add('health', Math.round(a.maxHp * hpMul), Math.round(b.maxHp * hpMul));
  add('DPS', Math.round(a.weapon.dps * 10) / 10, Math.round(b.weapon.dps * 10) / 10);
  add('block', Math.round(a.block * 100), Math.round(b.block * 100));
  add('power', a.maxPower, b.maxPower);
  for (const st of STATS) add(STAT_NAMES[st], a.stats[st], b.stats[st]);
  const bonuses = Object.values(it.bonuses).some((v) => !!v);
  return {
    refusal: giveRefusal(w, m, it),
    back: now[it.slot],
    changes,
    armourOnly: !!it.af && it.slot !== 'weapon' && !bonuses,
    belowFloor: it.slot === 'weapon' && !!it.dps && it.dps <= classDerived(cls, level).weapon.dps,
  };
}

/**
 * Hands an item from the backpack to the companion in `slot`. Whatever they had in its slot comes
 * back to the backpack where the item was. Returns why not, or null when it is done. With `who`,
 * it is given only if that member is still the one in `slot`: a list drawn before someone left
 * can't hand a piece to whoever took their place.
 */
export function giveGear(w: World, slot: number, uid: number, who?: PartyMember): string | null {
  const ch = w.char!;
  const m = ch.party[slot];
  const i = ch.bag.findIndex((it) => it.uid === uid);
  if (!m || (who && m !== who)) return 'They are no longer in your company.';
  if (i < 0) return 'That is no longer in your backpack.';
  const it = ch.bag[i];
  const no = giveRefusal(w, m, it);
  if (no) return no;
  const gear = (m.gear ??= {});
  const old = gear[it.slot];
  ch.bag.splice(i, 1);
  gear[it.slot] = it;
  if (old) ch.bag.splice(i, 0, old);
  const body = w.companions().find((c) => c.slot === slot);
  if (body) w.applyDerived(body);
  w.log(`You give the ${it.name} to ${m.name}.${old ? ` The ${old.name} goes back in your backpack.` : ''}`, 'system');
  return null;
}

/** Everything a member carries, in slot order. */
export function carried(m: PartyMember): Item[] {
  return Object.values(m.gear ?? {}).filter((it): it is Item => !!it);
}

/** Why a member can't be sent away yet (their gear won't fit in the backpack), or null. */
export function dismissRefusal(w: World, slot: number): string | null {
  const ch = w.char!, m = ch.party[slot];
  if (!m) return null;
  const n = carried(m).length, room = BAG_SIZE - ch.bag.length;
  if (n <= room) return null;
  return `${m.name} carries ${n} item${n > 1 ? 's' : ''} of yours and your backpack has room for ${room}. Make room first.`;
}

/** A leaving member's gear goes back to the backpack. */
export function takeBack(w: World, m: PartyMember) {
  const items = carried(m);
  w.char!.bag.push(...items);
  m.gear = {};
  if (items.length) w.log(`${m.name} gives back ${items.length === 1 ? `the ${items[0].name}` : `${items.length} items`}.`, 'system');
}

/** What a companion's gear adds to the numbers for their level. */
export function gearOf(w: World, e: Entity): Partial<Record<Slot, Item>> | undefined {
  const g = memberOf(w, e)?.gear;
  return g && Object.values(g).some(Boolean) ? g : undefined;
}

/** A companion's own traits on how hard a blow lands: theirs dealt, or theirs taken. */
export function traitDamage(w: World, d: Entity, a: Entity): number {
  let mul = 1;
  const am = memberOf(w, a);
  if (am?.traits) {
    if (hasTrait(am, 'giantkiller') && (d.rank || d.named)) mul *= TRAIT.giantkiller.dmg;
    if (hasTrait(am, 'frontier') && (d.kind === 'soldier' || d.kind === 'guard' || d.kind === 'lord')) mul *= TRAIT.frontier.dmg;
  }
  if (hasTrait(memberOf(w, d), 'scarred')) mul *= TRAIT.scarred.taken;
  return mul;
}

/** A Lifebinder's heals are stronger. */
export const traitHeal = (w: World, src: Entity) => (hasTrait(memberOf(w, src), 'lifebinder') ? TRAIT.lifebinder.heal : 1);

/** Steady companions have more health. */
export const traitHp = (w: World, e: Entity) => (hasTrait(memberOf(w, e), 'steady') ? TRAIT.steady.hp : 1);

/** Which traits a member has earned by now, in order, whether or not they have room. */
function earnedBy(m: PartyMember, healer: boolean): TraitId[] {
  const t = m.tally ?? fresh();
  const out: TraitId[] = [];
  if (t.fights >= TRAIT.steady.fights) out.push('steady');
  if (t.falls >= TRAIT.scarred.falls) out.push('scarred');
  if (t.bosses >= TRAIT.giantkiller.bosses) out.push('giantkiller');
  if (t.keeps >= TRAIT.frontier.keeps) out.push('frontier');
  if (healer && t.healed >= TRAIT.lifebinder.healed) out.push('lifebinder');
  return out;
}

/** New traits for anyone who has earned one, up to two each; each is announced. */
export function checkTraits(w: World) {
  const ch = w.char;
  if (!ch) return;
  for (const m of ch.party) {
    const have = (m.traits ??= []);
    if (have.length >= TRAIT.most) continue;
    const healer = CLASSES[classFor(ch.realm, m.role)].arch === 'healer';
    for (const t of earnedBy(m, healer)) {
      if (have.length >= TRAIT.most) break;
      if (have.includes(t)) continue;
      have.push(t);
      w.log(`${m.name} has become ${TRAITS[t].name}.`, 'realm');
      const body = w.companions().find((c) => c.slot === ch.party.indexOf(m));
      if (body) w.applyDerived(body);
    }
  }
}

/** A companion has fallen: their run of fights on their feet starts again. */
export function companionFell(w: World, e: Entity) {
  const m = memberOf(w, e);
  if (!m) return;
  const t = tallyOf(m);
  t.falls++;
  t.fights = 0;
  fellThisFight.add(m);
}

/** Members who fell in the fight under way; they don't count it toward Steady. */
const fellThisFight = new WeakSet<PartyMember>();

/** Every companion alive and near `at` was there. */
function there(w: World, at: { x: number; z: number }, add: (t: Tally) => void) {
  for (const c of w.companions()) {
    const m = memberOf(w, c);
    if (m && !c.dead && dist(c, at) <= TRAIT.reach) add(tallyOf(m));
  }
}

/** A dungeon boss has died with companions by. */
export function bossFell(w: World, boss: Entity) {
  if (boss.rank === 'boss' && boss.dungeon) there(w, boss, (t) => t.bosses++);
}

/** The hero's realm has taken a keep with companions by. */
export function keepTaken(w: World, site: { x: number; z: number }) {
  there(w, site, (t) => t.keeps++);
}

/** A companion's heal landed. */
export function healed(w: World, src: Entity, amount: number) {
  const m = amount > 0 ? memberOf(w, src) : undefined;
  if (m) tallyOf(m).healed += amount;
}

/** Each second: when a fight ends, everyone still standing has one more behind them, and traits are checked. */
export class FightWatch {
  private open = false;
  /** something in this fight was no easy kill for the hero, so it may be remembered (memories.ts) */
  private worthy = false;

  update(w: World) {
    const p = w.player, ch = w.char;
    if (!p || !ch || !ch.party.length) { this.open = this.worthy = false; return; }
    let last = p.lastCombat;
    for (const c of w.companions()) last = Math.max(last, c.lastCombat);
    if (w.t - last < 1) {
      this.open = true;
      this.worthy ||= worthyFight(w);
      return;
    }
    if (!this.open || w.t - last < TRAIT.over) return;
    this.open = false;
    const stood: PartyMember[] = [];
    for (const m of ch.party) {
      if (fellThisFight.has(m)) fellThisFight.delete(m);
      else {
        tallyOf(m).fights++;
        stood.push(m);
      }
    }
    if (this.worthy) fightRemembered(w, stood);
    this.worthy = false;
    checkTraits(w);
  }
}

export const traitNames = (m: PartyMember) => (m.traits ?? []).map((t) => TRAITS[t].name);
