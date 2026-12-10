/**
 * Each boss's signature move: a cast bar while a patch of ground is marked, then the blow
 * (see hazards.ts). Stand in the mark and it hurts; step out and it misses. No DOM.
 */
import { ABILITIES } from './data';
import type { Entity } from './types';
import { dist, angleTo, type World } from './world';

interface Move {
  ab: string;
  /** seconds into the fight before the first, and between the rest (a quarter less below half health) */
  first: number;
  every: number;
  /** marks the ground; false if there was nothing to aim at */
  run(w: World, e: Entity, t: Entity): boolean;
}

const near = (w: World, e: Entity, r: number) => {
  const out: Entity[] = [];
  w.near(e.x, e.z, r, (o) => { if (!o.dead && o.kind !== 'door' && w.hostile(e, o) && w.canSee(e, o)) out.push(o); });
  return out;
};
const heard = (w: World, e: Entity, text: string) => { if (w.player && dist(w.player, e) < 60) w.log(text, 'hit-in'); };

export const COALS = { r: 2.8, dmg: 0.15, burn: { dur: 7, dps: 0.06 }, n: 3 };
export const ASHFALL = { len: 14, half: 1.6, dmg: 0.45 };
export const RIME = { len: 13, arc: 0.5, dmg: 0.35 };
export const ROOTQUAKE = { r: 9, dmg: 0.2 };
export const MARK = { dmg: 0.4, lock: 0.7, max: 24 };

export const MOVES: Record<string, Move> = {
  cinder_keeper: {
    ab: 'coal_throw', first: 5, every: 10,
    run(w, e, t) {
      const foes = near(w, e, 30).filter((o) => o.kind !== 'mob');
      // the one it is fighting first, then the rest, nearest first
      foes.sort((a, b) => (a === t ? -1 : b === t ? 1 : dist(e, a) - dist(e, b)));
      const n = COALS.n + (e.hp < e.maxHp / 2 ? 1 : 0);
      for (const o of foes.slice(0, n)) {
        w.mark(e, 'coal_throw', { kind: 'circle', x: o.x, z: o.z, r: COALS.r }, ABILITIES.coal_throw.cast!,
          { dmg: COALS.dmg, school: 'fire', burn: COALS.burn });
      }
      w.say(e, 'Burn, little moths!');
      return foes.length > 0;
    },
  },
  ash_sentinel: {
    ab: 'ash_slam', first: 6, every: 11,
    run(w, e, t) {
      w.mark(e, 'ash_slam', { kind: 'line', x: e.x, z: e.z, dir: angleTo(e, t), len: ASHFALL.len, half: ASHFALL.half }, ABILITIES.ash_slam.cast!,
        { dmg: ASHFALL.dmg, school: 'melee', effect: { type: 'stun', dur: 2 } });
      heard(w, e, 'The Ash Sentinel raises its blade high over its head…');
      return true;
    },
  },
  hrimthurs: {
    ab: 'rime_breath', first: 7, every: 13,
    run(w, e, t) {
      w.mark(e, 'rime_breath', { kind: 'cone', x: e.x, z: e.z, dir: angleTo(e, t), len: RIME.len, arc: RIME.arc }, ABILITIES.rime_breath.cast!,
        { dmg: RIME.dmg, school: 'cold', effect: { type: 'snare', dur: 6, value: 0.5 } });
      heard(w, e, 'Hrimthurs draws in a long, freezing breath…');
      return true;
    },
  },
  the_rotheart: {
    ab: 'root_wave', first: 8, every: 14,
    run(w, e) {
      w.mark(e, 'root_wave', { kind: 'circle', x: e.x, z: e.z, r: ROOTQUAKE.r }, ABILITIES.root_wave.cast!,
        { dmg: ROOTQUAKE.dmg, school: 'nature', effect: { type: 'root', dur: 4 } });
      heard(w, e, 'The floor heaves as the Rotheart’s roots stir beneath it…');
      return true;
    },
  },
  skadis_hound: {
    ab: 'hunters_mark', first: 6, every: 15,
    run(w, e, t) {
      // it marks someone other than whoever holds it, if it can
      const foes = near(w, e, 30).filter((o) => o.kind !== 'mob' && o.id !== t.id);
      const prey = foes.length ? foes[Math.floor(w.rng.next() * foes.length)] : t;
      const cast = ABILITIES.hunters_mark.cast!;
      w.mark(e, 'hunters_mark', lane(e, prey), cast,
        { dmg: MARK.dmg, school: 'melee', effect: { type: 'stun', dur: 1.5 }, follow: { id: prey.id, until: w.t + cast - MARK.lock } });
      heard(w, e, prey === w.player ? 'Skadi’s Hound howls and fixes its eyes on you!' : `Skadi’s Hound howls and fixes its eyes on ${prey.name}!`);
      return true;
    },
  },
};

/** The lane a charge would take from the hound through its prey and a little past. */
export function lane(e: Entity, prey: Entity) {
  return { kind: 'line' as const, x: e.x, z: e.z, dir: angleTo(e, prey), len: Math.min(MARK.max, Math.max(6, dist(e, prey) + 3)), half: 1.4 };
}

/** Called from bossTick: starts the boss's move when it is due. */
export function bossMoves(w: World, e: Entity) {
  const m = e.boss ? MOVES[e.boss] : undefined;
  if (!m || e.cast) return;
  const t = w.get(e.target);
  if (!t || t.dead || dist(e, t) > 30) return;
  const key = `next_${m.ab}`;
  e.cds[key] ??= w.t + m.first;
  if (w.t < e.cds[key]) return;
  if (w.useAbility(e, m.ab, t.id) !== null) return;
  e.cds[key] = w.t + m.every * (e.hp < e.maxHp / 2 ? 0.75 : 1);
  e.attacking = false;
  if (!m.run(w, e, t)) w.interrupt(e, '');
}
