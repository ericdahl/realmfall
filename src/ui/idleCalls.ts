/**
 * Monsters heard before they are seen: out of a fight, now and then one near the hero growls,
 * chitters, rattles or mutters to itself, from where it stands. Sparse, so the wilds carry warnings
 * and not a din: one call every few seconds at most, none in a fight or just after.
 *
 * Who calls and what they say is decided here; the calls go through the same voice gate as a
 * fight's voices (`sounds.ts`), so an event's voice always wins over an idle one.
 */
import type { Entity } from '../game/types';
import type { World } from '../game/world';
import { isNightAt } from '../game/spotting';
import { IDLE_LEN } from './audio';
import { VOICES, voiceOf, type IdleNoise, type IdleUtter, type Line } from './voicePlan';

export const IDLE = {
  /** how far off a monster may call from */
  reach: 45,
  /** a howl carries much farther, and is answered from this far */
  howlReach: 150, answerFrom: 120,
  /** after one howls, the answer comes this many seconds later */
  answer: [1, 2] as [number, number],
  /** a hidden lurker is heard only this close */
  whisper: 12,
  /** seconds between calls, in all: picked at random each time */
  gap: [4, 7] as [number, number],
  /** none in a fight, nor this long after one */
  quiet: 5,
  /** how often to look for a caller when none was found */
  scan: 1,
  /** at night, how often a wolf howls rather than growls */
  howlChance: 0.4,
  /** how often a brigand laughs rather than mutters */
  laughChance: 0.25,
};

/** A call is a voice (`IdleUtter`) or a noise (`IdleNoise`). */
export type IdleCall = { utter: IdleUtter } | { noise: IdleNoise };

const WOLVES = new Set(['young_wolf', 'grey_wolf', 'ice_wolf', 'dire_wolf']);
const BRIGANDS = new Set(['brigand', 'brigand_shieldman', 'brigand_archer', 'brigand_chief']);
/** Each kind's idle call; a wolf's and a brigand's depend on the hour and a roll. */
const CALLS: Record<string, IdleCall> = {
  boar: { utter: 'snuffle' }, bear: { utter: 'huff' }, rat: { utter: 'squeak' },
  spider: { noise: 'chitter' }, trapdoor_spider: { noise: 'chitter' }, ice_crawler: { noise: 'chitter' },
  shore_crab: { noise: 'clack' },
  skeleton: { noise: 'rattle' }, wight: { noise: 'rattle' }, bone_piper: { noise: 'rattle' }, fallen: { noise: 'rattle' }, oathbreaker: { noise: 'rattle' },
  ghoul: { utter: 'rasp' },
  wisp: { noise: 'hum' }, sprite: { noise: 'hum' }, rime_shardling: { noise: 'hum' },
  treant: { utter: 'creak' }, spriggan: { utter: 'creak' }, grove_warden: { utter: 'creak' },
  troll: { utter: 'mutter' }, ogre: { utter: 'mutter' }, frost_giant: { utter: 'mutter' }, rime_jotun: { utter: 'mutter' },
  storm_harpy: { utter: 'screech' },
  cultist: { utter: 'mutter' }, grave_caller: { utter: 'mutter' },
  // the mistborn keep their voices low; their seers mutter over the mist
  mist_sentinel: { utter: 'mutter' }, mist_archer: { utter: 'mutter' }, mist_seer: { utter: 'whisper' },
  ice_wraith: { utter: 'whisper' },
  // the Shattered Isles' own: wreckers grumble, the drowned garrison rattles, the temple's keepers pray under their breath
  wrecker: { utter: 'mutter' }, wreck_lookout: { utter: 'mutter' }, drowned_legionary: { noise: 'rattle' },
  ash_priest: { utter: 'whisper' }, cinder_acolyte: { utter: 'whisper' }, basalt_guardian: { utter: 'mutter' },
  cinder_giant: { utter: 'mutter' },
};

/** What a monster of this kind says to itself now, or null if it keeps quiet. */
export function idleCallOf(mobId: string, night: boolean, roll: number): IdleCall | null {
  if (WOLVES.has(mobId)) {
    if (night && roll < IDLE.howlChance) return { noise: 'howl' };
    return { utter: roll < (night ? 0.7 : 0.5) ? 'growl' : 'pant' };
  }
  if (BRIGANDS.has(mobId)) return { utter: roll < IDLE.laughChance ? 'laugh' : 'mutter' };
  return CALLS[mobId] ?? null;
}

/** A monster that might call: where it is, and whether it is fighting or hidden. */
export interface IdleCandidate { id: number; x: number; z: number; busy: boolean; hidden: boolean; lurks: boolean }

/** Whether a candidate may call to a hero at this distance. */
export function canCall(c: IdleCandidate, d: number) {
  if (c.busy || d > IDLE.reach) return false;
  // a lurker is heard, faintly, before it is seen; nothing else hidden makes a sound
  return !c.hidden || (c.lurks && d <= IDLE.whisper);
}

/** One of the candidates to call, nearer ones likelier, or null if none may. `roll` is 0..1. */
export function pickCaller<C extends IdleCandidate>(cands: readonly C[], hx: number, hz: number, roll: number): C | null {
  const ok: { c: C; w: number }[] = [];
  let sum = 0;
  for (const c of cands) {
    const d = Math.hypot(c.x - hx, c.z - hz);
    if (!canCall(c, d)) continue;
    const w = 1 / (1 + (d / 12) ** 2);
    ok.push({ c, w });
    sum += w;
  }
  let at = roll * sum;
  for (const o of ok) if ((at -= o.w) < 0) return o.c;
  return ok.length ? ok[ok.length - 1].c : null;
}

/** When the next idle call may come: never two within `IDLE.gap[0]`, none in a fight or `IDLE.quiet` after. */
export class IdleTimer {
  private next = 0;
  private quietUntil = -Infinity;

  /** Whether a call may come at `now`; a fight pushes the next one back. */
  ready(now: number, fighting: boolean) {
    if (fighting) this.quietUntil = now + IDLE.quiet;
    return now >= this.quietUntil && now >= this.next;
  }

  /** One was made: the next waits 4 to 7 seconds (`roll` 0..1). */
  called(now: number, roll: number) { this.next = now + IDLE.gap[0] + (IDLE.gap[1] - IDLE.gap[0]) * roll; }

  /** Nobody could call: look again shortly. */
  missed(now: number) { this.next = now + IDLE.scan; }
}

/** The line a monster's idle call makes, or null if its kind has none (or no voice to say it in). */
export function idleLine(e: Entity, call: IdleCall): Line | null {
  if ('noise' in call) {
    const reach = call.noise === 'howl' ? IDLE.howlReach : IDLE.reach;
    return { id: e.id, voice: { throat: 'beast', f0: 0 }, utter: 'grunt', reach: e.stealthed ? IDLE.whisper : reach, prio: -1, noise: call.noise, dur: IDLE_LEN[call.noise] };
  }
  const voice = voiceOf(e);
  if (!voice) return null;
  return { id: e.id, voice, utter: call.utter, reach: e.stealthed ? IDLE.whisper : VOICES.reach[call.utter], prio: -1 };
}

/** Whether a monster is out of a fight: alive, and after nobody. */
const calm = (e: Entity) => !e.dead && e.target == null && e.ai.mode !== 'combat' && e.ai.mode !== 'flee';

/** Finds the hero's neighbours a call to make now and then; `update` once a frame. */
export class IdleCalls {
  readonly timer = new IdleTimer();
  private answer: { at: number; from: number; x: number; z: number } | null = null;

  constructor(private rand: () => number = Math.random) {}

  /** This frame's idle lines, if any: zero, one, or an answering howl. `now` is game time. */
  update(w: World, now = w.t): Line[] {
    const p = w.player;
    if (!p || p.dead) return [];
    const out: Line[] = [];
    // a howl answered from the next hill, whatever the timer says
    if (this.answer && now >= this.answer.at) {
      const a = this.answer;
      this.answer = null;
      let best: Entity | null = null, bestD = Infinity;
      w.near(a.x, a.z, IDLE.answerFrom, (o) => {
        if (o.id === a.from || o.kind !== 'mob' || !o.mob || !WOLVES.has(o.mob.id) || !calm(o) || o.stealthed) return;
        const d = Math.hypot(o.x - a.x, o.z - a.z);
        // not the howler's own packmate standing beside it
        if (d < 15 || d >= bestD) return;
        best = o; bestD = d;
      });
      const line = best && idleLine(best, { noise: 'howl' });
      if (line) out.push(line);
    }
    const fighting = !!p.attacking || w.t - p.lastCombat < IDLE.quiet;
    if (!this.timer.ready(now, fighting)) return out;
    const cands: (IdleCandidate & { e: Entity })[] = [];
    w.near(p.x, p.z, IDLE.reach, (o) => {
      if (o.kind !== 'mob' || !o.mob || o.dead || o.dungeon !== p.dungeon) return;
      cands.push({ id: o.id, x: o.x, z: o.z, busy: !calm(o) || o.target === p.id, hidden: !!o.stealthed, lurks: !!o.mob.lurks, e: o });
    });
    // anyone near already after the hero: that is a fight
    if (cands.some((c) => c.e.target === p.id)) { this.timer.ready(now, true); return out; }
    const who = pickCaller(cands, p.x, p.z, this.rand());
    const call = who && idleCallOf(who.e.mob!.id, isNightAt(w.dayFrac()), this.rand());
    const line = who && call && idleLine(who.e, call);
    if (!who || !line) { this.timer.missed(now); return out; }
    out.push(line);
    this.timer.called(now, this.rand());
    if (line.noise === 'howl') this.answer = { at: now + IDLE.answer[0] + (IDLE.answer[1] - IDLE.answer[0]) * this.rand(), from: who.id, x: who.x, z: who.z };
    return out;
  }
}
