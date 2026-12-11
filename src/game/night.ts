/**
 * Monsters of the night. From an hour after sunset to an hour before sunrise the homeland ruins
 * wake: two of the realm's guardian kinds rise at each, and on some nights a named one walks at
 * one of them. They sink away at dawn, unless they are in a fight; then they go when it ends.
 * By night wolves grow bold, and boars, bears, rats and crabs sleep.
 */
import { MOB_BY_ID, NAMED, type MobDef } from './data';
import { DAY_SECONDS, DAY_START } from './world';
import { FRONTIER_R } from './geo';
import { GUARDIANS, ruinLevel, searchSpot } from './relic';
import { Rng } from './rng';
import type { Entity } from './types';
import type { World } from './world';

/** How many monsters rise at each homeland ruin at nightfall. */
export const NIGHT_RISE = 2;
/** The share of nights a realm's named night monster walks, and how far above its ruin's level. */
export const NIGHT_NAMED = 0.5, NIGHT_NAMED_UP = 2;
/** Monsters that only exist at night pay this much more experience. */
export const NIGHT_XP = 1.1;
/** By night wolves notice from this much farther; young wolves, that only fight back by day, from this far. */
export const WOLF_NIGHT = 1.4, PUP_NIGHT = 8;
/** By night swordsmen in a brigand camp notice from this much of their reach: a stealther can pass. */
export const BRIGAND_NIGHT = 0.5;
/** What sleeps at night: they neither wander nor start a fight. */
export const SLEEPERS: ReadonlySet<string> = new Set(['boar', 'bear', 'rat', 'shore_crab']);

/** How far a monster of this kind notices trouble, by night or by day. */
export function aggroOf(def: MobDef, night: boolean) {
  if (!night) return def.aggro;
  if (def.variant === 'wolf') return def.aggro > 0 ? def.aggro * WOLF_NIGHT : PUP_NIGHT;
  if (def.id === 'brigand') return def.aggro * BRIGAND_NIGHT;
  if (SLEEPERS.has(def.id)) return 0;
  return def.aggro;
}

/** Which night it is: counted from noon to noon, so each night has one number. */
export const nightNo = (t: number) => Math.floor(t / DAY_SECONDS + DAY_START + 0.5);

export class NightWatch {
  /** the night monsters standing, by id */
  risen: number[] = [];
  /** whether it was night at the last look; null before the first */
  private was: boolean | null = null;

  constructor(private w: World) {}

  /** The homeland ruins, realm by realm. */
  private ruins(realm?: number) {
    return this.w.landmarks.filter((r) => r.realm !== -1 && (realm === undefined || r.realm === realm));
  }

  /** The ruin a realm's named night monster walks at: always the same one for a seed. */
  namedRuin(realm: number) {
    const home = this.ruins(realm);
    return home.length ? new Rng(this.w.seed * 131 + realm * 17 + 409).pick(home) : undefined;
  }

  /** Whether a realm's named night monster walks on this night. */
  namedWalks(realm: number, night: number) {
    return new Rng(this.w.seed * 977 + night * 31 + realm * 7 + 409).chance(NIGHT_NAMED);
  }

  /** Once a second: nightfall raises the ruins, and by day the night's monsters sink away when free. */
  update() {
    const w = this.w, night = w.isNight();
    if (night && this.was === false) this.announce();
    if (night && !this.was) this.fall();
    this.was = night;
    if (night || !this.risen.length) return;
    this.risen = this.risen.filter((id) => {
      const e = w.get(id);
      if (!e) return false;
      if (e.dead) return true;
      if (e.ai.mode === 'combat') return true;
      w.remove(e);
      return false;
    });
  }

  /** Dusk, told to a hero out in a homeland. */
  private announce() {
    const p = this.w.player;
    if (!p || p.dead || this.w.instance || Math.hypot(p.x, p.z) <= FRONTIER_R) return;
    this.w.log('Night falls. The ruins stir.', 'system');
  }

  private fall() {
    const w = this.w, k = nightNo(w.t);
    const relic = w.relic.task();
    for (const r of this.ruins()) {
      // a ruin where a relic is being recovered keeps to its own guardians
      if (relic && !relic.found && relic.ruin === r.id) continue;
      const realm = r.realm as 0 | 1 | 2;
      const lvl = Math.max(1, Math.min(21, ruinLevel(r)));
      const at = searchSpot(r), rng = new Rng(w.seed * 389 + k * 53 + r.seed);
      const kinds = GUARDIANS[realm];
      for (let i = 0; i < NIGHT_RISE; i++) this.raise(MOB_BY_ID[kinds[i % 2]], Math.max(1, lvl - i), at, rng);
      const named = NAMED.find((n) => n.night && n.realm === realm);
      if (named && this.namedRuin(realm) === r && this.namedWalks(realm, k) && !w.list.some((e) => e.name === named.name && !e.dead)) {
        this.raise(MOB_BY_ID[named.mob], Math.min(21, lvl + NIGHT_NAMED_UP), at, rng, named.name);
      }
    }
  }

  private raise(def: MobDef, level: number, at: { x: number; z: number }, rng: Rng, name?: string) {
    const w = this.w;
    const a = rng.range(0, Math.PI * 2), d = rng.range(3, 7);
    const m: Entity = w.makeMob(def, level, at.x + Math.cos(a) * d, at.z + Math.sin(a) * d, name);
    m.stealthed = false;
    m.night = true;
    m.respawn = undefined;
    m.facing = rng.range(0, Math.PI * 2);
    w.add(m);
    this.risen.push(m.id);
  }
}

/** The target frame's line for what night makes of a monster, or '' if nothing. */
export function nightTrait(w: World, e: Entity): string {
  if (e.night) return e.named ? 'Named · walks by night' : 'Night-risen: sinks away at dawn';
  if (!w.isNight() || !e.mob) return '';
  if (SLEEPERS.has(e.mob.id) && e.ai.mode === 'idle') return 'Asleep';
  if (e.mob.variant === 'wolf') return 'Bold in the dark';
  return '';
}
