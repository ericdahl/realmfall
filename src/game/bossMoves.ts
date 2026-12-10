/**
 * Each boss's signature move: a cast bar while a patch of ground is marked, then the blow
 * (see hazards.ts). Stand in the mark and it hurts; step out and it misses. No DOM.
 */
import { ABILITIES, MOB_BY_ID } from './data';
import { dungeonAt, walkable, los as dungeonLos } from './dungeon';
import type { Hazard } from './hazards';
import type { Entity } from './types';
import { dist, angleTo, capNm, type World } from './world';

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
/** the bell raises the dead this near Sexton Mord, and at least this many from under the floor */
export const KNELL = { reach: 25, r: 1.4, floor: 2 };
/** Lady Ashgrave's stare: how far it carries, and what it does to one still in sight */
export const GAZE = { reach: 18, r: 1.5, dmg: 0.2, stun: 4 };
/** the Barrow King's graves: at these shares of health, how many, how far round him, how big, how long they heave */
export const GRAVES = { at: [0.6, 0.3], n: 4, dist: 9, r: 1.6, warn: 5 };

/** The dead near a boss that a bell could get up: monsters, not bosses, in the same place. */
export function corpses(w: World, e: Entity, r: number) {
  return w.list.filter((o) => o.dead && o.kind === 'mob' && o.mob && o.rank !== 'boss' && o.rank !== 'mini' && o.dungeon === e.dungeon && dist(o, e) < r);
}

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
  sexton_mord: {
    ab: 'death_knell', first: 5, every: 14,
    run(w, e) {
      const cast = ABILITIES.death_knell.cast!;
      const dead = corpses(w, e, KNELL.reach);
      for (const d of dead) {
        w.mark(e, 'death_knell', { kind: 'circle', x: d.x, z: d.z, r: KNELL.r }, cast, { dmg: 0, school: 'void', rule: 'knell', who: d.id, cast: true });
      }
      // and the chapel's own dead, under the floor beside him
      const dg = dungeonAt(e.x, e.z);
      for (let k = dead.length; k < KNELL.floor; k++) {
        const a = e.facing + Math.PI / 2 + k * Math.PI;
        const x = e.x + Math.cos(a) * 4, z = e.z + Math.sin(a) * 4;
        if (dg && !walkable(dg, x, z, KNELL.r)) continue;
        w.mark(e, 'death_knell', { kind: 'circle', x, z, r: KNELL.r }, cast, { dmg: 0, school: 'void', rule: 'knell', cast: true });
      }
      heard(w, e, 'Sexton Mord takes hold of the bell rope. Stun him or silence him before it tolls!');
      return true;
    },
  },
  lady_ashgrave: {
    ab: 'dread_gaze', first: 7, every: 15,
    run(w, e, t) {
      // her stare falls on someone other than whoever holds her, if she can find one
      const foes = near(w, e, GAZE.reach).filter((o) => o.kind !== 'mob' && o.id !== t.id);
      const prey = foes.length ? foes[Math.floor(w.rng.next() * foes.length)] : t;
      const cast = ABILITIES.dread_gaze.cast!;
      w.mark(e, 'dread_gaze', { kind: 'circle', x: prey.x, z: prey.z, r: GAZE.r }, cast,
        { dmg: GAZE.dmg, school: 'void', rule: 'gaze', who: prey.id, follow: { id: prey.id, until: w.t + cast } });
      heard(w, e, prey === w.player ? 'Lady Ashgrave fixes her dead stare on you. Get out of her sight!'
        : `Lady Ashgrave fixes her dead stare on ${prey.name}.`);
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

/** The Barrow King's graves heave at set shares of his health: whatever no one holds shut climbs out. */
export function graves(w: World, e: Entity) {
  GRAVES.at.forEach((at, i) => {
    if (e.hp / e.maxHp > at || (e.phase! & (1 << i))) return;
    e.phase! |= 1 << i;
    w.say(e, i ? 'To me, my dead!' : 'Rise, my guard!');
    const dg = dungeonAt(e.x, e.z);
    for (let k = 0; k < GRAVES.n; k++) {
      const a = Math.PI / 4 + (k * Math.PI * 2) / GRAVES.n;
      for (let r = GRAVES.dist; r >= 3; r--) {
        const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
        if (dg && (!walkable(dg, x, z, GRAVES.r) || !dungeonLos(dg, e.x, e.z, x, z))) continue;
        w.mark(e, 'open_graves', { kind: 'circle', x, z, r: GRAVES.r }, GRAVES.warn, { dmg: 0, school: 'grave', rule: 'grave' });
        break;
      }
    }
    heard(w, e, 'The graves round the Barrow King begin to heave. Stand on them to hold them shut!');
  });
}

/** The blow of a mark that asks for something other than stepping out of it. */
export function settle(w: World, h: Hazard, boss: Entity) {
  const foe = w.get(boss.target);
  const fight = (m: Entity) => {
    m.ai.mode = 'combat';
    if (foe && !foe.dead) { m.target = foe.id; m.threat.set(foe.id, 1); }
  };
  if (h.rule === 'knell') {
    const last = !w.hazards.some((o) => o !== h && o.boss === boss.id && o.rule === 'knell' && o.stage === 'warning');
    if (last) heard(w, boss, 'The bell tolls, and the dead get up again!');
    if (h.who == null) return void fight(dig(w, boss, h));
    const d = w.get(h.who);
    if (d?.dead && d.mob) fight(w.raise(d));
  } else if (h.rule === 'gaze') {
    const prey = w.get(h.who!);
    if (!prey || prey.dead) return;
    if (dist(boss, prey) > GAZE.reach || !w.los(boss, prey)) {
      if (prey === w.player) w.log('You slip out of Lady Ashgrave’s sight.', 'system');
      return;
    }
    if (prey === w.player) w.log('Lady Ashgrave’s stare finds you, and dread takes you!', 'hit-in');
    else heard(w, boss, `Dread takes ${prey.name}!`);
    w.damage(prey, boss, Math.max(1, Math.round(prey.maxHp * h.dmg)), h.school, false, 'hit');
    if (!prey.dead) w.addEffect(prey, boss, { type: 'stun', dur: GAZE.stun }, 0, 0, h.ab);
  } else if (h.rule === 'grave') {
    const keeper = w.caught(h, boss)[0];
    if (keeper) {
      if (keeper === w.player) w.log('You stamp the grave shut.', 'system');
      else heard(w, boss, `${capNm(keeper)} holds a grave shut.`);
      return;
    }
    fight(dig(w, boss, h));
    heard(w, boss, 'A skeleton claws its way out of the grave!');
  }
}

/** A skeleton climbs out of the ground under a mark, to fight for the boss. */
function dig(w: World, boss: Entity, h: Hazard) {
  const m = w.makeMob(MOB_BY_ID.skeleton, Math.max(1, boss.level - 3), h.shape.x, h.shape.z);
  m.dungeon = boss.dungeon;
  m.rose = true; // summoned dead stay down
  m.y = boss.y;
  w.add(m);
  return m;
}

/**
 * Somewhere near `e` that a boss's stare can't reach: out of its sight or too far for it, as near
 * as can be found along a straight run. Null if there is nowhere.
 */
export function hideFrom(w: World, boss: Entity, e: Entity): { x: number; z: number } | null {
  const dg = dungeonAt(e.x, e.z);
  let best: { x: number; z: number } | null = null, bd = Infinity;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    for (let r = 3; r <= 26; r += 1.5) {
      const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
      if (dg && (!walkable(dg, x, z, e.radius) || !dungeonLos(dg, e.x, e.z, x, z))) break;
      if (Math.hypot(x - boss.x, z - boss.z) > GAZE.reach + 2 || !w.los(boss, { x, z })) {
        if (r < bd) { bd = r; best = { x, z }; }
        break;
      }
    }
  }
  return best;
}
