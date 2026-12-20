/**
 * The practice yard: a drill hall under the Captain's barracks where a hero tries their skills on a
 * practice target. The game runs it on a copy of the hero in a page of its own that never saves
 * (see `?practice` in main.ts), so nothing done here reaches the real hero, their company, the war,
 * its dice or the saves. Within that copy the fighting is the ordinary fighting: the same blows,
 * misses, armour and resists, against a target that never fights back, never dies and never pays.
 *
 * A target is set up from a few presets (its level against the hero's, its armour, how much spell
 * damage it shrugs off, and whether it stands still, turns slowly or keeps casting), with a wounded
 * friend beside it to heal. A 30-second sample counts what the hero did, from the same numbers the
 * fight used, and starts the dice afresh from a fixed seed, so the same moves give the same sample.
 */
import { MOB_BY_ID, conColor } from './data';
import { DUNGEONS, DUNGEON_X, STARTER_Z, startOf, type DungeonDef } from './dungeon';
import { Rng } from './rng';
import type { CharSave, Entity } from './types';
import type { World } from './world';

export const PRACTICE = {
  /** the dice a sample starts from */
  seed: 551,
  /** how long a sample runs, in seconds */
  sample: 30,
  /** a turning target's speed, radians a second (a full turn in about 20 seconds) */
  turn: 0.3,
  /** a casting target begins a spell this often, and takes this long over it */
  castEvery: 6,
  castTime: 3,
  /** what the wounded friend is left with on a reset */
  wounded: 0.35,
  /** the target's health: plenty for a sample, and it is made whole again whenever it would fall */
  hpMul: 40,
};

export type Choice<T extends string> = { id: T; label: string };

export const LEVELS = [
  { id: 'below', label: 'Two levels below you', d: -2 },
  { id: 'even', label: 'Your level', d: 0 },
  { id: 'above', label: 'Two levels above you', d: 2 },
  { id: 'far', label: 'Four levels above you', d: 4 },
] as const;
export const ARMOUR = [
  { id: 'none', label: 'No armour', mul: 0 },
  { id: 'usual', label: 'Armoured like a monster of its level', mul: 1 },
  { id: 'heavy', label: 'Heavily armoured (twice that)', mul: 2 },
] as const;
export const RESIST = [
  { id: 'none', label: 'Takes spells as they come', v: 0 },
  { id: 'some', label: 'Shrugs off a quarter of spell damage', v: 0.25 },
  { id: 'half', label: 'Shrugs off half of spell damage', v: 0.5 },
] as const;
export const MOTION = [
  { id: 'still', label: 'Stands still' },
  { id: 'turning', label: 'Turns slowly' },
  { id: 'casting', label: 'Casts a spell every 6 seconds' },
] as const;

export type LevelId = typeof LEVELS[number]['id'];
export type ArmourId = typeof ARMOUR[number]['id'];
export type ResistId = typeof RESIST[number]['id'];
export type MotionId = typeof MOTION[number]['id'];

export interface PracticeSetup { level: LevelId; armour: ArmourId; resist: ResistId; motion: MotionId; friend: boolean }

export const DEFAULT_SETUP: PracticeSetup = { level: 'even', armour: 'usual', resist: 'none', motion: 'still', friend: true };

/** What a sample counts: only the hero's own doing. */
export interface Tally {
  /** skills and spells the hero set going (a style readied counts once) */
  used: number;
  /** skills refused for want of power or endurance */
  short: number;
  /** blows and spells of the hero's that landed on an enemy */
  hits: number;
  /** ticks of the hero's wounds and poisons on an enemy (not counted as blows) */
  ticks: number;
  /** of the hero's, those missed, or evaded, parried or blocked */
  missed: number;
  /** of the hero's spells, those resisted outright */
  resisted: number;
  /** health taken off enemies, as the fight counted it (after armour, resists and wards) */
  dealt: number;
  /** health restored to anyone; what would have gone past full is not counted */
  healed: number;
  /** enemy casts the hero broke off */
  interrupts: number;
}

const freshTally = (): Tally => ({ used: 0, short: 0, hits: 0, ticks: 0, missed: 0, resisted: 0, dealt: 0, healed: 0, interrupts: 0 });

export interface Sample { start: number; end: number; tally: Tally; done: boolean }

/** The drill hall: an entrance hall, a short way through, and the hall itself, well clear of any dungeon. */
export const YARD: DungeonDef = (() => {
  const ox = DUNGEON_X, oz = -2 * STARTER_Z;
  const box = (x0: number, z0: number, x1: number, z1: number) => ({ x0: x0 + ox, z0: z0 + oz, x1: x1 + ox, z1: z1 + oz });
  return {
    id: 'practice_yard', realm: -1, name: 'The Drill Hall', theme: 'crypt', levels: [1, 1],
    blurb: 'A vaulted hall under the barracks where the Captain’s recruits learn their trade.',
    ox, oz,
    rects: [box(-10, -10, 10, 10), box(9, -4, 16, 4), box(15, -16, 51, 16)],
    rooms: [0, 1, 2],
    headroom: [6, 6, 10],
    spawns: [],
    seat: { x: ox + 48, z: oz, ry: -Math.PI / 2 },
    pieces: [],
  } as DungeonDef;
})();

/** Where the target and the friend stand, and where the hero starts a sample from. */
export const SPOTS = {
  target: { x: YARD.ox + 33, z: YARD.oz },
  friend: { x: YARD.ox + 29, z: YARD.oz - 6 },
  hero: { x: YARD.ox + 26, z: YARD.oz },
};

/**
 * The hero as they go down to practise: a copy sharing nothing with the saved hero, alone (the
 * company waits upstairs). Whatever happens to it is thrown away with the practice page.
 */
export function practiceCopy(c: CharSave): CharSave {
  const copy = structuredClone(c);
  copy.party = [];
  return copy;
}

/** Lets the drill hall be entered (practice pages only, as `openTrials` does for trial plans). */
export function openYard() {
  if (!DUNGEONS.includes(YARD)) DUNGEONS.push(YARD);
}

/** The practice under way in a practice page's world. */
export class Practice {
  setup: PracticeSetup = { ...DEFAULT_SETUP };
  targetId: number | null = null;
  friendId: number | null = null;
  sample: Sample | null = null;
  /** the last sample to finish */
  last: Sample | null = null;
  /** goes up whenever the setup or a sample changes, so a view knows to redraw */
  version = 0;

  constructor(private w: World) {}

  get target() { return this.targetId != null ? this.w.get(this.targetId) : undefined; }
  get friend() { return this.friendId != null ? this.w.get(this.friendId) : undefined; }

  /** Takes the hero into the drill hall, alone, and sets out the targets. */
  enter() {
    const w = this.w, p = w.player!;
    openYard();
    w.clearInstance();
    w.instance = YARD.id;
    const s = startOf(YARD);
    Object.assign(p, { x: s.x, z: s.z, facing: s.facing, target: null, attacking: false });
    this.place();
    w.log('You go down to the Drill Hall. This is practice: nothing done here is kept, and the real you waits by the Captain.', 'system');
  }

  /** Changes the targets to fit a new setup, and starts over. */
  configure(setup: Partial<PracticeSetup>) {
    this.setup = { ...this.setup, ...setup };
    this.place();
  }

  /** The targets afresh for the setup, the hero made whole with every cooldown over, and no sample. */
  place() {
    const w = this.w, p = w.player!;
    for (const id of [this.targetId, this.friendId]) {
      const e = id != null ? w.get(id) : undefined;
      if (e) w.remove(e);
    }
    this.targetId = this.friendId = null;
    const st = this.setup;
    const level = Math.max(1, Math.min(60, p.level + LEVELS.find((l) => l.id === st.level)!.d));
    const t = w.makeMob(MOB_BY_ID.brigand, level, SPOTS.target.x, SPOTS.target.z);
    t.name = 'practice target';
    t.maxHp = t.hp = Math.round(t.maxHp * PRACTICE.hpMul);
    t.af = t.af * ARMOUR.find((a) => a.id === st.armour)!.mul;
    t.facing = Math.PI; // toward the hero's side of the hall
    t.abilities = ['dark_mend'];
    t.dummy = { motion: st.motion, resist: RESIST.find((r) => r.id === st.resist)!.v, nextCast: w.t + 2 };
    w.add(t);
    this.targetId = t.id;
    if (st.friend) {
      const f = w.makeCombatant('guard', p.cls!, p.realm as 0 | 1 | 2, p.level, SPOTS.friend.x, SPOTS.friend.z, 'Wounded recruit');
      f.dummy = { motion: 'still', resist: 0, friend: true };
      f.facing = Math.PI;
      w.add(f);
      this.friendId = f.id;
    }
    this.reset();
  }

  /**
   * Back to the start: the targets whole (the friend wounded again), the hero on their mark, whole
   * and rested with every cooldown over and nothing on them, and no sample under way.
   */
  reset() {
    const w = this.w, p = w.player!;
    this.freshen();
    Object.assign(p, { x: SPOTS.hero.x, z: SPOTS.hero.z, facing: 0, target: this.targetId, attacking: false });
    p.effects = [];
    if (p.stealthed) w.unhide(p);
    this.sample = null;
    this.version++;
  }

  /**
   * A 30-second sample from now. The targets start whole, the hero whole and rested with every
   * cooldown over (where they stand, and anything they put on themselves, they keep: an opening
   * from hiding behind the target can be set up first), the count at nothing, and the dice from
   * the practice seed, with the world's seconds counted from now. So the same moves give the same sample.
   */
  startSample() {
    const w = this.w;
    this.freshen();
    w.rng = new Rng(PRACTICE.seed);
    w.restartSecond();
    this.sample = { start: w.t, end: w.t + PRACTICE.sample, tally: freshTally(), done: false };
    this.version++;
  }

  /** The targets as they were set out, and the hero whole and rested, wherever they stand. */
  private freshen() {
    const w = this.w, p = w.player!;
    const t = this.target, f = this.friend;
    for (const e of [t, f]) if (e) { e.effects = []; e.cast = null; e.threat.clear(); e.dmgBy.clear(); }
    if (t) { t.hp = t.maxHp; t.facing = Math.PI; t.dummy!.nextCast = w.t + 2; }
    if (f) f.hp = Math.round(f.maxHp * PRACTICE.wounded);
    Object.assign(p, {
      hp: p.maxHp, power: p.maxPower, endu: 100, cds: {}, cast: null, queuedCast: null, queuedStyle: null,
      lastStyle: null, lastDefense: null, swingAt: 0, lastCombat: -99,
    });
    p.threat.clear();
    p.dmgBy.clear();
  }

  /** Each tick: a sample that has run its time is over. */
  tick() {
    const s = this.sample;
    if (s && !s.done && this.w.t >= s.end) {
      s.done = true;
      this.last = s;
      this.sample = null;
      this.version++;
      this.w.log(`Sample over. ${report(s).join(' ')}`, 'system');
    }
  }

  private get counting() {
    const s = this.sample;
    return s && !s.done ? s.tally : null;
  }

  // what the world tells it, for the hero only
  used() { const t = this.counting; if (t) t.used++; }
  refused(kind: string) { const t = this.counting; if (t && kind === 'resource') t.short++; }
  hit(a: Entity, amount: number, tick: boolean) {
    const t = this.counting;
    if (!t || a !== this.w.player) return;
    if (tick) t.ticks++;
    else t.hits++;
    t.dealt += amount;
  }
  avoided(a: Entity, res: string) {
    const t = this.counting;
    if (!t || a !== this.w.player) return;
    if (res === 'resist') t.resisted++;
    else t.missed++;
  }
  healed(src: Entity, real: number) { const t = this.counting; if (t && src === this.w.player) t.healed += real; }
  interrupted(by: Entity) { const t = this.counting; if (t && by === this.w.player) t.interrupts++; }
}

/** A practice target's own doings, in place of a monster's: it never moves, fights or flees. */
export function dummyThink(w: World, e: Entity, dt: number) {
  const d = e.dummy!;
  e.moved = 0;
  e.target = null;
  e.attacking = false;
  // a stunned or sleeping target neither turns nor begins a spell
  if (d.friend || w.stunned(e) || w.has(e, 'mez')) return;
  if (d.motion === 'turning') e.facing = (e.facing + PRACTICE.turn * dt) % (Math.PI * 2);
  if (d.motion === 'casting' && !e.cast && w.t >= (d.nextCast ?? 0)) {
    // a mending spell on itself: something to break off, and harmless if it isn't
    e.cast = { ab: 'dark_mend', start: w.t, end: w.t + PRACTICE.castTime, target: e.id, focus: false };
    w.events.push({ type: 'castStart', id: e.id, ab: 'dark_mend' });
    d.nextCast = w.t + PRACTICE.castEvery;
  }
}

const n = (x: number) => Math.round(x).toLocaleString('en-GB');
const per = (x: number, s: number) => (s > 0 ? Math.round(x / s) : 0);

/** A sample in a few plain sentences. */
export function report(s: Sample): string[] {
  const t = s.tally, secs = Math.max(1, Math.round(s.end - s.start));
  const tries = t.hits + t.missed + t.resisted;
  const out = [`In ${secs} seconds you set ${t.used} skill${t.used === 1 ? '' : 's'} going.`];
  if (tries) {
    const off = [t.missed ? `${t.missed} missed or turned aside` : '', t.resisted ? `${t.resisted} resisted` : ''].filter(Boolean).join(', ');
    out.push(`${t.hits} of ${tries} blows and spells landed${off ? ` (${off})` : ''}.`);
  }
  if (t.dealt) out.push(`Damage: ${n(t.dealt)}, ${n(per(t.dealt, secs))} a second${t.ticks ? `, counting ${t.ticks} tick${t.ticks === 1 ? '' : 's'} of wounds and poisons` : ''}.`);
  if (t.healed) out.push(`Healing: ${n(t.healed)}, ${n(per(t.healed, secs))} a second.`);
  if (t.interrupts) out.push(`Casts broken: ${t.interrupts}.`);
  if (t.short) out.push(`Refused for want of power or endurance: ${t.short}.`);
  if (!tries && !t.healed && !t.used) out.push('Nothing was done.');
  return out;
}

/** The target's difficulty as the hero sees it, for the panel. */
export const targetCon = (w: World, t: Entity) => conColor(w.player!.level, t.level);

/**
 * How the hero stood when they went down to practise, so they come back as they went: what the
 * save does not keep (health, power, endurance and cooldowns) is noted on the way down.
 */
export interface Trip {
  id: string;
  /** when they went, by the wall clock (ms) */
  at: number;
  hp: number;
  power: number;
  endu: number;
  /** each cooldown's seconds still to run */
  cds: Record<string, number>;
}

export function tripOf(w: World, now: number): Trip {
  const p = w.player!;
  const cds: Record<string, number> = {};
  for (const [k, until] of Object.entries(p.cds)) if (until > w.t) cds[k] = until - w.t;
  return { id: w.char!.id, at: now, hp: p.hp, power: p.power, endu: p.endu, cds };
}

/**
 * The hero back from practice, as they went: no fuller and no fresher. Their cooldowns have run on
 * for the time they were away, and they mend from there as anyone does. False if the trip was
 * another hero's.
 */
export function backFrom(w: World, trip: Trip, now: number): boolean {
  const p = w.player;
  if (!p || w.char?.id !== trip.id) return false;
  const away = Math.max(0, (now - trip.at) / 1000);
  p.hp = Math.max(1, Math.min(p.maxHp, Math.round(trip.hp)));
  p.power = Math.min(p.maxPower, trip.power);
  p.endu = Math.min(100, trip.endu);
  for (const [k, left] of Object.entries(trip.cds)) if (left > away) p.cds[k] = w.t + left - away;
  return true;
}
