/**
 * Each boss's signature move: a cast bar while a patch of ground is marked, then the blow
 * (see hazards.ts). Stand in the mark and it hurts; step out and it misses. No DOM.
 */
import { ABILITIES, BOSSES, MOB_BY_ID } from './data';
import { dungeonAt, walkable, los as dungeonLos } from './dungeon';
import { inside, type Hazard } from './hazards';
import type { Entity } from './types';
import { dist, angleTo, capNm, type World } from './world';
import { HEROIC_MOVES } from './heroic';
import { VET_BOSS } from './veteran';

interface Move {
  ab: string;
  /** seconds into the fight before the first, and between the rest (a quarter less below half health) */
  first: number;
  every: number;
  /** marks the ground; false if there was nothing to aim at */
  run(w: World, e: Entity, t: Entity): boolean;
  /** whether there is anything for it to work on yet (the Gloamwing needs wisps); it goes as soon as there is */
  ready?(w: World, e: Entity): boolean;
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

/** The Ashwalker's moves (isleBoss.ts): the ring of ground it splits round itself, and the stride it takes down on someone */
export const QUAKE = { r: 10, dmg: 0.3, snare: 0.5, dur: 5 };
export const STRIDE = { dmg: 0.35, lock: 0.7, max: 22, stun: 1.5 };

/** Mother Thistle's briars: how far she reaches, how many she snares, how long they hold */
export const THORNS = { reach: 20, n: 4, r: 1.3, lock: 0.6, dur: 12 };
/** the Gloamwing feeds on its wisps: health back for each one alight when it flickers, at most this many */
export const GLOAM = { reach: 30, r: 1.6, heal: 0.04, most: 3 };
/** the Pale Seer's mirror images: at these shares of health, how far apart, and what her prophecy does */
export const MIRROR = { at: [0.66, 0.33], spread: 7, r: 2, dmg: 0.3, reach: 30 };

/** The wisps alight near the Gloamwing. */
const wisps = (w: World, e: Entity) => w.list.filter((o) => !o.dead && o.mob?.id === 'wisp' && !o.boss && o.dungeon === e.dungeon && dist(o, e) < GLOAM.reach && !w.hostile(e, o));

/** The dead near a boss that a bell could get up: monsters, not bosses, in the same place. */
export function corpses(w: World, e: Entity, r: number) {
  return w.list.filter((o) => o.dead && o.kind === 'mob' && o.mob && o.rank !== 'boss' && o.rank !== 'mini' && o.dungeon === e.dungeon && dist(o, e) < r);
}

/** A blow straight down a line ahead: the Ash Sentinel's, and a world boss's. */
function slam(line: string, every = 11): Move {
  return {
    ab: 'ash_slam', first: 6, every,
    run(w, e, t) {
      w.mark(e, 'ash_slam', { kind: 'line', x: e.x, z: e.z, dir: angleTo(e, t), len: ASHFALL.len, half: ASHFALL.half }, ABILITIES.ash_slam.cast!,
        { dmg: ASHFALL.dmg, school: 'melee', effect: { type: 'stun', dur: 2 } });
      heard(w, e, line);
      return true;
    },
  };
}

/** Frost breathed over a cone ahead. */
function breath(line: string): Move {
  return {
    ab: 'rime_breath', first: 7, every: 13,
    run(w, e, t) {
      w.mark(e, 'rime_breath', { kind: 'cone', x: e.x, z: e.z, dir: angleTo(e, t), len: RIME.len, arc: RIME.arc }, ABILITIES.rime_breath.cast!,
        { dmg: RIME.dmg, school: 'cold', effect: { type: 'snare', dur: 6, value: 0.5 } });
      heard(w, e, line);
      return true;
    },
  };
}

/** Roots heaving in a ring round the boss. */
function roots(line: string): Move {
  return {
    ab: 'root_wave', first: 8, every: 14,
    run(w, e) {
      w.mark(e, 'root_wave', { kind: 'circle', x: e.x, z: e.z, r: ROOTQUAKE.r }, ABILITIES.root_wave.cast!,
        { dmg: ROOTQUAKE.dmg, school: 'nature', effect: { type: 'root', dur: 4 } });
      heard(w, e, line);
      return true;
    },
  };
}

/**
 * A bell that raises the dead: the fallen near the boss if `raise` (the chapel's monsters), and
 * at least `floor` from under the ground beside it.
 */
function knell(line: string, raise: boolean, every = 14, floor = KNELL.floor): Move {
  return {
    ab: 'death_knell', first: 5, every,
    run(w, e) {
      const cast = ABILITIES.death_knell.cast!;
      const dead = raise ? corpses(w, e, KNELL.reach) : [];
      for (const d of dead) {
        w.mark(e, 'death_knell', { kind: 'circle', x: d.x, z: d.z, r: KNELL.r }, cast, { dmg: 0, school: 'void', rule: 'knell', who: d.id, cast: true });
      }
      const dg = dungeonAt(e.x, e.z);
      for (let k = dead.length; k < floor; k++) {
        const a = e.facing + Math.PI / 2 + k * Math.PI;
        const x = e.x + Math.cos(a) * 4, z = e.z + Math.sin(a) * 4;
        if (dg && !walkable(dg, x, z, KNELL.r)) continue;
        w.mark(e, 'death_knell', { kind: 'circle', x, z, r: KNELL.r }, cast, { dmg: 0, school: 'void', rule: 'knell', cast: true });
      }
      heard(w, e, line);
      return true;
    },
  };
}

/** Briars creeping under the nearest few, to hold them fast until they are cut free. */
function briars(line: string): Move {
  return {
    ab: 'thorn_snare', first: 6, every: 16,
    run(w, e, t) {
      const foes = near(w, e, THORNS.reach).filter((o) => o.kind !== 'mob');
      foes.sort((a, b) => (a === t ? -1 : b === t ? 1 : dist(e, a) - dist(e, b)));
      const cast = ABILITIES.thorn_snare.cast!;
      for (const o of foes.slice(0, THORNS.n)) {
        w.mark(e, 'thorn_snare', { kind: 'circle', x: o.x, z: o.z, r: THORNS.r }, cast,
          { dmg: 0, school: 'nature', rule: 'thorns', who: o.id, follow: { id: o.id, until: w.t + cast - THORNS.lock } });
      }
      heard(w, e, line);
      return foes.length > 0;
    },
  };
}

export const MOVES: Record<string, Move | Move[]> = {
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
  ash_sentinel: slam('The Ash Sentinel raises its blade high over its head…'),
  hrimthurs: breath('Hrimthurs draws in a long, freezing breath…'),
  the_rotheart: roots('The floor heaves as the Rotheart’s roots stir beneath it…'),
  sexton_mord: knell('Sexton Mord takes hold of the bell rope. Stun him or silence him before it tolls!', true),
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
  mother_thistle: briars('Mother Thistle sings to the briars, and they creep towards you…'),
  gloamwing: {
    ab: 'gloam_feed', first: 8, every: 15,
    ready: (w, e) => wisps(w, e).length > 0,
    run(w, e) {
      const lights = wisps(w, e).sort((a, b) => dist(e, a) - dist(e, b)).slice(0, GLOAM.most);
      const cast = ABILITIES.gloam_feed.cast!;
      for (const o of lights) {
        w.mark(e, 'gloam_feed', { kind: 'circle', x: o.x, z: o.z, r: GLOAM.r }, cast,
          { dmg: 0, school: 'energy', rule: 'wisp', who: o.id, follow: { id: o.id, until: w.t + cast } });
      }
      heard(w, e, 'The Gloamwing flickers and draws on the wisps round it. Put them out!');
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
  // the world bosses (worldBoss.ts): two moves each, all of them for open ground
  ser_aldous: [
    slam('Ser Aldous lifts his grave-rusted sword high over his head…'),
    knell('Ser Aldous rings the barrow bell at his belt. Stun him or silence him before it tolls!', false, 24, 1),
  ],
  grandfather_thorn: [
    roots('The ground heaves as Grandfather Thorn’s roots stir beneath him…'),
    briars('Grandfather Thorn creaks, and briars creep out across the ground towards you…'),
  ],
  bergelmir: [
    breath('Bergelmir draws in a long, freezing breath…'),
    slam('Bergelmir raises both fists high over his head…', 12),
  ],
  // the Shattered Isles' roaming boss: a ring round itself to step out of, then a stride down on
  // someone behind its foe, marked as a lane, that carries it across the fight
  ashwalker: [
    {
      ab: 'cinder_quake', first: 7, every: 15,
      run(w, e) {
        w.mark(e, 'cinder_quake', { kind: 'circle', x: e.x, z: e.z, r: QUAKE.r }, ABILITIES.cinder_quake.cast!,
          { dmg: QUAKE.dmg, school: 'fire', effect: { type: 'snare', dur: QUAKE.dur, value: QUAKE.snare } });
        heard(w, e, 'The Ashwalker lifts a foot of stone high. Get clear of it!');
        return true;
      },
    },
    {
      ab: 'ash_stride', first: 12, every: 15,
      run(w, e, t) {
        // it turns on someone other than whoever holds it, if it can: the healer, the archer
        const foes = near(w, e, 28).filter((o) => o.kind !== 'mob' && o.id !== t.id);
        const prey = foes.length ? foes.sort((a, b) => dist(e, b) - dist(e, a))[0] : t;
        const cast = ABILITIES.ash_stride.cast!;
        w.mark(e, 'ash_stride', { kind: 'line', x: e.x, z: e.z, dir: angleTo(e, prey), len: Math.min(STRIDE.max, Math.max(6, dist(e, prey) + 3)), half: 1.8 }, cast,
          { dmg: STRIDE.dmg, school: 'melee', effect: { type: 'stun', dur: STRIDE.stun }, follow: { id: prey.id, until: w.t + cast - STRIDE.lock } });
        heard(w, e, prey === w.player ? 'The Ashwalker turns its burning eyes on you, and leans into a stride!' : `The Ashwalker turns its burning eyes on ${prey.name}, and leans into a stride!`);
        return true;
      },
    },
  ],
};

/** The moves whose blow carries the boss down its lane: the hound's charge and the Ashwalker's stride. */
export const CHARGING = new Set(['hunters_mark', 'ash_stride']);

/** The marked-ground moves a boss has, if any. */
export function movesOf(id: string | undefined): Move[] {
  const m = id ? MOVES[id] : undefined;
  return !m ? [] : Array.isArray(m) ? m : [m];
}

/** Whether `ab` is one of this boss's marked-ground moves, whose blow lands from the mark and not the cast. */
export function isMove(id: string | undefined, ab: string) {
  return movesOf(id).some((m) => m.ab === ab);
}

/** The lane a charge would take from the hound through its prey and a little past. */
export function lane(e: Entity, prey: Entity) {
  return { kind: 'line' as const, x: e.x, z: e.z, dir: angleTo(e, prey), len: Math.min(MARK.max, Math.max(6, dist(e, prey) + 3)), half: 1.4 };
}

/** Called from bossTick: starts the boss's move when it is due. */
export function bossMoves(w: World, e: Entity) {
  const ms = movesOf(e.boss);
  if (!ms.length || e.cast) return;
  const t = w.get(e.target);
  if (!t || t.dead || dist(e, t) > 30) return;
  // a Veteran hero and a Heroic dungeon each bring the moves round sooner
  const vet = (w.char?.veteran ? VET_BOSS : 1) * (w.heroic && e.dungeon ? HEROIC_MOVES : 1);
  for (const m of ms) e.cds[`next_${m.ab}`] ??= w.t + m.first * vet;
  // one at a time: the first that is due
  const m = ms.find((m) => w.t >= e.cds[`next_${m.ab}`] && (!m.ready || m.ready(w, e)));
  if (!m) return;
  if (w.useAbility(e, m.ab, t.id) !== null) return;
  const next = w.t + m.every * (e.hp < e.maxHp / 2 ? 0.75 : 1) * vet;
  e.cds[`next_${m.ab}`] = next;
  // and the others wait a little after it, so two never land together
  for (const o of ms) if (o !== m) e.cds[`next_${o.ab}`] = Math.max(e.cds[`next_${o.ab}`], w.t + 4);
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
  } else if (h.rule === 'thorns') {
    const prey = w.get(h.who!);
    if (!prey || prey.dead || !inside(h.shape, prey, prey.radius * 0.5)) return;
    snare(w, boss, prey);
  } else if (h.rule === 'wisp') {
    const o = w.get(h.who!);
    if (o && !o.dead) {
      w.heal(boss, boss, boss.maxHp * GLOAM.heal);
      // it comes back where the last light it fed on is
      w.moveBy(boss, o.x - boss.x, o.z - boss.z);
    }
    const last = !w.hazards.some((x) => x !== h && x.boss === boss.id && x.rule === 'wisp' && x.stage === 'warning');
    if (last) {
      const fed = w.hazards.filter((x) => x.boss === boss.id && x.rule === 'wisp' && (x === h || x.stage === 'struck') && w.get(x.who!) && !w.get(x.who!)!.dead).length;
      heard(w, boss, fed ? `The Gloamwing drinks the light of ${fed === 1 ? 'a wisp' : `${fed} wisps`} and burns brighter!` : 'The Gloamwing gutters: there is no light left for it to feed on.');
    }
  } else if (h.rule === 'mirror') {
    if (h.who !== boss.id) return;
    heard(w, boss, 'The Pale Seer’s prophecy comes true: a killing frost!');
    w.events.push({ type: 'aoe', x: boss.x, z: boss.z, r: MIRROR.reach, school: 'cold', id: boss.id });
    for (const o of near(w, boss, MIRROR.reach)) {
      w.damage(o, boss, Math.max(1, Math.round(o.maxHp * MIRROR.dmg)), 'cold', false, 'hit');
      if (!o.dead) w.addEffect(o, boss, { type: 'snare', dur: 6, value: 0.5 }, 0, 0, h.ab);
    }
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
  // a world boss's are older and frailer: it is fought for longer, and by more
  const m = w.makeMob(MOB_BY_ID.skeleton, Math.max(1, boss.level - (boss.worldBoss != null ? 6 : 3)), h.shape.x, h.shape.z);
  m.dungeon = boss.dungeon;
  m.rose = true; // summoned dead stay down
  m.y = boss.dungeon ? boss.y : w.geo.standY(m.x, m.z);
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

/** Briars spring up round one Mother Thistle's snare caught: held fast, unable to cast, until cut free. */
function snare(w: World, boss: Entity, prey: Entity) {
  const fx = { dur: THORNS.dur };
  w.addEffect(prey, boss, { type: 'root', ...fx }, 0, 0, 'thorn_snare');
  w.addEffect(prey, boss, { type: 'silence', ...fx }, 0, 0, 'thorn_snare');
  const a = angleTo(boss, prey);
  const b = w.makeMob(MOB_BY_ID.briar, boss.level, prey.x + Math.cos(a) * 0.9, prey.z + Math.sin(a) * 0.9);
  Object.assign(b, { dungeon: boss.dungeon, rose: true, noReward: true, briar: prey.id, y: prey.y, facing: a + Math.PI });
  b.cds.withers = w.t + THORNS.dur;
  w.add(b);
  if (prey === w.player) w.log('Briars close round you! You can’t move or cast until they are cut down.', 'hit-in');
  else heard(w, boss, `Briars close round ${prey.name}! Cut ${prey.name} free!`);
}

/** A briar cut down lets go of whoever it held. */
export function cutFree(w: World, b: Entity) {
  const held = w.get(b.briar!);
  if (!held || held.dead) return;
  held.effects = held.effects.filter((f) => f.ab !== 'thorn_snare');
  if (held === w.player) w.log('You are cut free of the briars.', 'system');
  else if (w.player && dist(w.player, held) < 60) w.log(`${capNm(held)} is cut free of the briars.`, 'system');
}

/** The Pale Seer hides among mirror images at set shares of her health, and foretells a killing frost. */
export function mirrors(w: World, e: Entity) {
  if (e.cast) return;
  MIRROR.at.forEach((at, i) => {
    if (e.cast || e.hp / e.maxHp > at || (e.phase! & (1 << i))) return;
    e.phase! |= 1 << i;
    const t = w.get(e.target);
    if (!t || t.dead || w.useAbility(e, 'seer_prophecy', t.id) !== null) return;
    e.attacking = false;
    w.say(e, 'Which of us is real? Choose, and choose well.');
    // she and two images take three places round where she stood, she in any one of them
    const dg = dungeonAt(e.x, e.z);
    const cx = e.x, cz = e.z, real = Math.floor(w.rng.next() * 3);
    const cast = ABILITIES.seer_prophecy.cast!;
    for (let k = 0; k < 3; k++) {
      const a = angleTo(e, t) + Math.PI + ((k - 1) * Math.PI * 2) / 3;
      let x = cx + Math.cos(a) * MIRROR.spread, z = cz + Math.sin(a) * MIRROR.spread;
      if (dg && !walkable(dg, x, z, 1)) { x = cx + Math.cos(a) * 2; z = cz + Math.sin(a) * 2; }
      let who = e;
      if (k === real) w.moveBy(e, x - e.x, z - e.z);
      else {
        who = w.makeMob(MOB_BY_ID[e.mob!.id], e.level, x, z, undefined, { boss: BOSSES.pale_seer });
        Object.assign(who, { dungeon: e.dungeon, rose: true, noReward: true, image: e.id, y: e.y, hp: e.hp, maxHp: e.maxHp, stealthed: false, ai: { ...who.ai, mode: 'combat' } });
        w.add(who);
      }
      who.facing = angleTo(who, t);
      w.mark(e, 'seer_prophecy', { kind: 'circle', x, z, r: MIRROR.r }, cast, { dmg: MIRROR.dmg, school: 'cold', rule: 'mirror', who: who.id, cast: true });
    }
    // she is lost among them: whoever was fighting her has to find her again
    for (const o of w.list) if (o.target === e.id && o.kind !== 'mob') { o.target = null; o.attacking = false; }
    heard(w, e, 'The Pale Seer splits into three and begins to foretell. Only the real one casts: find her and hit her!');
  });
}

/** Briars and mirror images, which only stand there: each goes once its work is done. */
export function oddity(w: World, e: Entity) {
  e.attacking = false;
  if (e.briar != null) {
    const held = w.get(e.briar);
    if (w.t >= (e.cds.withers ?? 0) || !held || held.dead || !held.effects.some((f) => f.ab === 'thorn_snare')) w.remove(e);
    return;
  }
  const real = w.get(e.image!);
  if (!real || real.dead || real.cast?.ab !== 'seer_prophecy') w.remove(e);
  else e.facing = real.facing;
}
