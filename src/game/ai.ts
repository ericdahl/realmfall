/** How monsters, soldiers, guards and wandering adventurers decide what to do. */
import { dummyThink } from './practice';
import { formationGoal } from './formation';
import { crewing, inert } from './siege';
import { ABILITIES, blastWeight, BOSSES, CLASSES, conColor, EMBERS, offensiveRune, SONG_RADIUS, type AbilityDef } from './data';
import { siteById, homeLevel, FRONTIER_R } from './geo';
import type { Entity } from './types';
import { FORGE_MIDDLE, onVent, dungeonAt, walkable } from './dungeon';
import { exit, inside, shun, type Hazard } from './hazards';
import { hideFrom, oddity } from './bossMoves';
import { dist, angleTo, type World } from './world';
import { WORLD_BOSS, bossToFight, worldBossGivesUp } from './worldBoss';
import { harms } from './mezWake';
import { inIsleBossReach, isleBossGivesUp, isleBossWalk } from './isleBoss';
import { VET_AGGRO } from './veteran';
import { HOWL } from './affixes';
import { PIPER, bonesOf, burrowTick, burst, rebury } from './behaviours';
import { SLEEPERS, aggroOf } from './night';
import { answerAsk } from './asks';
import { ally, partyFallsBack, partyFoe, partyMove } from './parties';
import { keepsTarget, mayEngage } from './expeditions';

const LEASH = 70;

function validTarget(w: World, e: Entity): Entity | null {
  const t = w.get(e.target);
  if (!t || t.dead || !w.hostile(e, t) || !w.canSee(e, t)) return null;
  return t;
}

function topThreat(w: World, e: Entity): Entity | null {
  let best: Entity | null = null, bv = -1;
  for (const [id, v] of e.threat) {
    const o = w.get(id);
    if (!o || o.dead || !w.hostile(e, o)) {
      e.threat.delete(id);
      continue;
    }
    if (dist(e, o) > 90 || !w.canSee(e, o)) continue;
    // the mesmerized are left asleep while anyone else is standing
    const score = w.has(o, 'mez') ? v * 1e-6 : v;
    if (score > bv) { bv = score; best = o; }
  }
  const taunt = e.effects.find((f) => f.type === 'taunt');
  if (taunt) {
    const t = w.get(taunt.src);
    if (t && !t.dead && w.canSee(e, t)) return t;
  }
  return best;
}

/**
 * Companions, a warband the player commands and the sharper groups of the war: they take care not to
 * wake what their side has mesmerized.
 */
function follower(w: World, e: Entity): boolean {
  return e.kind === 'companion' || (e.kind === 'soldier' && (w.war.band(e)?.follow !== undefined || !!w.war.skillOf(e)?.careful));
}

/**
 * Whether a healer looks round for someone to heal this moment. A soldier of a slow group only notices
 * the hurt now and then: each look that finds nobody leaves it a while before the next.
 */
function heals(w: World, e: Entity): boolean {
  if (e.kind !== 'soldier' || w.t >= (e.ai.healAt ?? 0)) {
    if (healSomeone(w, e)) return true;
    const react = w.war.skillOf(e)?.react ?? 0;
    if (react > 0) e.ai.healAt = w.t + react * (0.5 + w.rng.next());
  }
  return false;
}

/** Would this ability hurt a mesmerized enemy caught in its circle? */
export function wouldWake(w: World, e: Entity, ab: string, tgt: Entity | undefined): boolean {
  const def = ABILITIES[ab];
  if (def.target !== 'pbaoe' && def.target !== 'enemyAoe') return false;
  if (!harms(def)) return false;
  const c = def.target === 'pbaoe' ? e : tgt;
  if (!c) return false;
  let wake = false;
  w.near(c.x, c.z, (def.radius ?? 8) + 1, (o) => {
    if (!wake && w.hostile(e, o) && w.has(o, 'mez') && (!def.falloff || w.blastReaches(e, o))) wake = true;
  });
  return wake;
}

// Only commit to a blast when a pack is already here and someone else is holding it.
function canBlast(w: World, e: Entity, ab: AbilityDef) {
  if (w.t < (e.ai.blastRetryAt ?? 0) || e.hp < e.maxHp * 0.5) return false;
  let weight = 0, occupied = 0, pressing = 0;
  w.near(e.x, e.z, 4, o => {
    if (inert(o) || !w.hostile(e, o) || !w.canSee(e, o) || !w.blastReaches(e, o)) return;
    weight += blastWeight(ab, dist(e, o));
    const opponent = w.get(o.target);
    if (opponent === e) pressing++;
    else if (opponent && !opponent.dead && w.hostile(o, opponent)) occupied++;
  });
  // Worth more than two full hits, with someone else holding the front line.
  return weight >= 2.2 && occupied >= 2 && !pressing && !wouldWake(w, e, ab.id, e);
}

function try_(w: World, e: Entity, ab: string, target: Entity | null = null): boolean {
  if (!e.abilities.includes(ab)) return false;
  if ((e.cds[ab] ?? 0) > w.t || e.cast) return false;
  const tgt = target ?? w.get(e.target);
  if ((follower(w, e) || (e.ai.blastRetryAt ?? 0) > w.t) && wouldWake(w, e, ab, tgt)) return false;
  if (w.canUse(e, ab, tgt) !== null) return false;
  // Focus where the caster already stands. Don't change movement or hazard avoidance.
  if (e.cls === 'runecarver' && offensiveRune(ab) && !w.has(e, 'focus') &&
      e.power >= e.maxPower * (ABILITIES[ab].cost + ABILITIES.focus.cost) / 100 && w.canUse(e, 'focus', e) === null) {
    w.useAbility(e, 'focus', e.id);
  }
  return w.useAbility(e, ab, tgt?.id ?? null) === null;
}

/** Walks into weapon or spell range of the target and fights. */
function fight(w: World, e: Entity, t: Entity, dt: number) {
  e.target = t.id;
  e.attacking = true;
  const d = dist(e, t) - t.radius - e.radius;
  const role = e.cls ? CLASSES[e.cls].arch : null;
  const mob = e.mob;
  // a Bard has no weapon to speak of and sings from the back
  const caster = role === 'caster' || mob?.caster || e.cls === 'bard';
  const archer = role === 'archer' || mob?.ranged;
  const wantRange = caster ? 26 : archer ? 24 : e.weapon.range - 0.3;

  // Healing comes first for healers.
  if (role === 'healer' && !e.cast) {
    if (heals(w, e)) return;
  }

  if (e.cast) {
    // hold a spell or shot that would wake someone the party has just put under
    const aim = w.get(e.cast.target);
    if (aim && aim !== e && w.hostile(e, aim) && w.has(aim, 'mez') && follower(w, e)) w.interrupt(e, 'You hold your attack.');
    e.facing = angleTo(e, t);
    return;
  }

  // Hidden: get behind the target and open with Ambush, Garrote or a plain Stab.
  if (role === 'stealther' && e.stealthed) {
    e.attacking = !!e.queuedStyle;
    if (e.queuedStyle) return;
    const reach = t.radius + e.radius + 0.9;
    const bx = t.x - Math.cos(t.facing) * reach, bz = t.z - Math.sin(t.facing) * reach;
    // A hired stealther gives the flank a few seconds. Out of time, with the enemy turned on it,
    // or with a wall where it meant to stand, it goes straight in and opens with what it can.
    const hired = e.kind === 'companion', dg = hired ? dungeonAt(t.x, t.z) : null;
    const direct = hired && (w.t >= (e.ai.stalk?.until ?? 0) || t.target === e.id || (!!dg && !walkable(dg, bx, bz, e.radius)));
    if (!direct && d > 12 && d < 25 && try_(w, e, 'shadowstep', t)) return;
    const behind = !w.styleBlocked(e, t, ABILITIES.ambush);
    const knows = (ab: string) => e.abilities.includes(ab);
    if (d <= e.weapon.range && (behind || !knows('ambush') || direct)) {
      e.facing = angleTo(e, t);
      e.queuedStyle = behind && knows('ambush') ? 'ambush' : knows('garrote') ? 'garrote' : 'stab';
      e.attacking = true;
      return;
    }
    if (direct) w.moveToward(e, t.x, t.z, dt, (e.weapon.range - 0.5 + t.radius + e.radius) * 0.95);
    else if (hired) { const to = flank(e, t, reach); w.moveToward(e, to.x, to.z, dt, 0.3); }
    else w.moveToward(e, bx, bz, dt, 0.3);
    return;
  }

  if (role === 'caster') {
    const blast = e.abilities.find(id => ABILITIES[id]?.falloff);
    if (blast && canBlast(w, e, ABILITIES[blast]) && try_(w, e, blast, e)) return;
  }

  // Kiting: casters push away from melee once they have rooted it.
  if (role === 'caster' && d < 7) {
    for (const ab of ['frost_nova', 'sunflare', 'flame_ring', 'rune_blast']) if (try_(w, e, ab)) return;
    if (!w.has(t, 'root')) for (const ab of ['root', 'mana_bind', 'binding_rune']) if (try_(w, e, ab, t)) return;
    if (w.has(t, 'root') || w.has(t, 'snare')) {
      const a = angleTo(t, e);
      w.moveToward(e, e.x + Math.cos(a) * 10, e.z + Math.sin(a) * 10, dt);
      return;
    }
  }

  if (mob?.ranged && backOff(w, e, t, d, dt)) return;

  if (d > wantRange) {
    // Hired singers can help the company while closing into range.
    if (e.kind === 'companion' && (e.cls === 'bard' || e.cls === 'skald')) keepSong(w, e, true);
    const stop = (caster || archer ? wantRange : e.weapon.range - 0.5) + t.radius + e.radius;
    w.moveToward(e, t.x, t.z, dt, stop * 0.95);
    // instants while closing
    if (role === 'archer' && d < 40) try_(w, e, 'quick_shot', t);
    if (role === 'tank' && d > 8 && d < 20 && t.target !== e.id) try_(w, e, 'entangle', t);
    return;
  }
  e.facing = angleTo(e, t);

  if (mob) {
    if (mobAbilities(w, e, t, d)) return;
    if (mob.caster && d > e.weapon.range) {
      w.moveToward(e, t.x, t.z, dt, e.weapon.range * 0.9 + t.radius + e.radius);
      return;
    }
    if (e.abilities.includes('venom') && !e.queuedStyle && w.rng.chance(0.02)) e.queuedStyle = 'venom';
    return;
  }

  switch (role) {
    case 'tank': {
      if (t.cast && try_(w, e, 'shield_bash', t)) return;
      if (e.cls === 'warden') {
        const mode = w.riposteMode(e);
        if (mode === 'counter' || (mode === 'ready' && w.guardCue(e, t))) try_(w, e, 'riposte', t);
      }
      if (e.hp < e.maxHp * 0.5) try_(w, e, 'rally', e);
      if (e.hp < e.maxHp * 0.35) try_(w, e, 'bulwark', e);
      // Time Berserk for a swing while wounded. If the enemy is striking
      // back, wait for Rally or another buff that covers the armour penalty.
      if (e.cls === 'huskarl' && e.swingAt <= w.t && e.hp > e.maxHp * 0.35 && e.hp <= e.maxHp * 0.7 &&
          (t.target !== e.id || w.buffSum(e, 'armor') >= 0.2)) try_(w, e, 'berserk', e);
      if (t.target === e.id) try_(w, e, 'thorn_skin', e);
      if (countAllies(w, e, 15) >= 3) try_(w, e, 'war_cry', e);
      if (e.endu < 25) try_(w, e, 'second_wind', e);
      if ((w.has(e, 'snare') || w.has(e, 'root')) && d > 4) try_(w, e, 'stand_fast', e);
      if (countNear(w, e, e, 6) >= 3) {
        for (const ab of ['sweeping_blow', 'whirling_axe']) try_(w, e, ab, t);
        if (!w.has(t, 'snare')) try_(w, e, 'briar_patch', e);
      }
      weaponStyles(w, e);
      break;
    }
    case 'archer': {
      if (d < 5) {
        try_(w, e, 'quick_shot', t);
        try_(w, e, 'dazzle', t);
        if (e.hp < e.maxHp * 0.6) try_(w, e, 'evasion', e);
        if (e.hp < e.maxHp * 0.5) try_(w, e, 'shimmer', e);
        if (e.hp < e.maxHp * 0.4) try_(w, e, 'fleet_foot', e);
        return; // melee with the dagger
      }
      if (e.hp < e.maxHp * 0.5 && t.target !== e.id) try_(w, e, 'field_dressing', e);
      if (e.endu < 25) try_(w, e, 'second_wind', e);
      if (t.target === e.id && t.weapon.range > 6) try_(w, e, 'dazzle', t);
      if (!w.has(t, 'snare') && !w.has(t, 'root') && t.weapon.range < 6 && t.target === e.id && d < 16 && try_(w, e, 'pinning_shot', t)) return;
      if (!w.has(t, 'snare') && t.weapon.range < 6 && try_(w, e, 'crippling_arrow', t)) return;
      if (!w.has(t, 'dot') && w.rng.chance(0.3) && try_(w, e, 'barbed_arrow', t)) return;
      if (t.target !== e.id && try_(w, e, 'piercing_shot', t)) return;
      if (try_(w, e, 'quick_shot', t)) return;
      if (countNear(w, e, t, 8) >= 3 && try_(w, e, 'volley', t)) return;
      if (t.target !== e.id && try_(w, e, 'critical_shot', t)) return;
      try_(w, e, 'aimed_shot', t);
      break;
    }
    case 'caster': {
      if (e.power < e.maxPower * 0.1) return; // melee with the staff
      if (e.hp < e.maxHp * 0.6) for (const ab of ['arcane_shield', 'mana_ward']) if (try_(w, e, ab, e)) break;
      if (t.cast && try_(w, e, 'dread', t)) return;
      if (mezSomeone(w, e, t)) return;
      // A full stack earns a single-target Starfall if it can still land in time.
      const mark = w.embers(e, t);
      if (mark?.count === EMBERS.max && mark.until > w.t + ABILITIES.meteor.cast! && try_(w, e, 'meteor', t)) return;
      if (countNear(w, e, t, 9) >= 3) for (const ab of AOE_NUKES) if (try_(w, e, ab, t)) return;
      if (!w.has(t, 'snare') && t.weapon.range < 6) for (const ab of ['frost_lance', 'void_bolt']) if (try_(w, e, ab, t)) return;
      if (!w.has(t, 'dot')) for (const ab of ['immolate', 'entropy', 'wither']) if (try_(w, e, ab, t)) return;
      if (e.hp < e.maxHp * 0.7) for (const ab of ['soul_siphon', 'unmaking', 'drain_life']) if (try_(w, e, ab, t)) return;
      try_(w, e, 'arcane_surge', e);
      // Use a mark after urgent drains and control. Don't divert Void specialists to rank-one Light.
      const distortion = w.distortion(e, t);
      if (distortion && w.powerLevel(e, ABILITIES.light_bolt) >= 0.65 * e.level) {
        for (const id of ['radiant_lance', 'light_bolt']) {
          if (w.t + ABILITIES[id].cast! < distortion.until && try_(w, e, id, t)) return;
        }
      }
      // nukes from the highest line first; the slow ones half the time
      const nukes = NUKES.filter((ab) => e.abilities.includes(ab)).sort((x, y) => w.powerLevel(e, ABILITIES[y]) - w.powerLevel(e, ABILITIES[x]));
      for (const ab of nukes) {
        if ((ABILITIES[ab].cast ?? 0) > 3 && w.rng.chance(0.5)) continue;
        if (try_(w, e, ab, t)) return;
      }
      break;
    }
    case 'stealther': {
      if (!e.effects.some((f) => f.type === 'imbue')) for (const ab of ['deadly_poison', 'crippling_poison']) if (try_(w, e, ab, e)) break;
      if (e.hp < e.maxHp * 0.25 && try_(w, e, 'vanish', e)) return;
      if (e.hp < e.maxHp * 0.6) try_(w, e, 'night_veil', e);
      if (t.target === e.id) try_(w, e, 'blind', t);
      try_(w, e, 'frenzy', e);
      try_(w, e, 'shadow_dance', e);
      if (countNear(w, e, e, 6) >= 3) {
        for (const ab of ['fan_of_knives', 'howl']) try_(w, e, ab, t);
        if (e.hp < e.maxHp * 0.5) try_(w, e, 'smoke_bomb', e);
      }
      if (d > 6) try_(w, e, 'pounce', t);
      if (!e.queuedStyle && e.endu > 15) {
        const knows = (ab: string) => e.abilities.includes(ab);
        const last = e.lastStyle?.id;
        if (last === 'twist' && knows('eviscerate')) e.queuedStyle = 'eviscerate';
        else if (last === 'stab' && knows('twist')) e.queuedStyle = 'twist';
        else if (knows('low_blow') && !w.styleBlocked(e, t, ABILITIES.low_blow)) e.queuedStyle = 'low_blow';
        else if (!w.has(t, 'dot') && knows('rend')) e.queuedStyle = 'rend';
        else if (!w.has(t, 'dot') && knows('moonblade')) e.queuedStyle = 'moonblade';
        else e.queuedStyle = 'stab';
      }
      break;
    }
    case 'singer': {
      keepSong(w, e, true);
      if (wakeSomeone(w, e)) return;
      if (t.cast) for (const ab of ['jarring_note', 'discord', 'silencing_shout']) if (try_(w, e, ab, t)) return;
      if (e.cls === 'bard' && e.power > e.maxPower * 0.15 && healSomeone(w, e)) return;
      if (mezSomeone(w, e, t)) return;
      // swarmed, and nobody near is asleep already: put the lot under and step out
      if (e.hp < e.maxHp * 0.6 && countNear(w, e, e, 7) >= 2) for (const ab of ['hush', 'dirge']) if (try_(w, e, ab, e)) return;
      // it has turned on the singer: make it think again, if there is someone else to think of
      if (t.target === e.id && t.threat.size > 1) for (const ab of ['forgotten_face', 'forgetting_tune']) if (try_(w, e, ab, t)) return;
      if ((w.has(e, 'snare') || w.has(e, 'root')) && d > 4) for (const ab of ['safe_conduct', 'onset']) if (try_(w, e, ab, e)) break;
      if (!w.has(t, 'snare') && t.weapon.range < 6 && t.target !== e.id && d > 6) try_(w, e, 'halting_cry', t);
      for (const ab of ['bellow', 'sharp_note']) if (try_(w, e, ab, t)) return;
      weaponStyles(w, e);
      break;
    }
    case 'healer': {
      if (t.cast) for (const ab of ['holy_stun', 'thunderstrike']) if (try_(w, e, ab, t)) return;
      if (d > 6 && e.power > e.maxPower * 0.4) {
        if (!w.has(t, 'snare') && t.weapon.range < 6 && t.target === e.id && try_(w, e, 'gale', t)) return;
        if (!w.has(t, 'dot')) for (const ab of ['holy_fire', 'swarm']) if (try_(w, e, ab, t)) return;
        for (const ab of ['smite', 'sting', 'spark']) if (try_(w, e, ab, t)) return;
      }
      break;
    }
  }
}

/** Chains sword or axe styles: a reply to a parry or block first, then the next link, then the opener. */
function weaponStyles(w: World, e: Entity) {
  if (e.queuedStyle || e.endu <= 20) return;
  const ld = e.lastDefense;
  const knows = (ab: string) => e.abilities.includes(ab);
  const last = e.lastStyle?.id;
  if (ld && ld.kind === 'parry' && !ld.timed && w.t - ld.t < 4 && knows('riposte')) e.queuedStyle = 'riposte';
  else if (ld && ld.kind === 'block' && w.t - ld.t < 4 && knows('shield_slam')) e.queuedStyle = 'shield_slam';
  else if (last === 'backhand' && knows('executioner')) e.queuedStyle = 'executioner';
  else if (last === 'slash' && knows('backhand')) e.queuedStyle = 'backhand';
  else if (last === 'gash' && knows('skullsplitter')) e.queuedStyle = 'skullsplitter';
  else if (last === 'cleave' && knows('gash')) e.queuedStyle = 'gash';
  else if (knows('slash') || knows('cleave')) e.queuedStyle = knows('slash') ? 'slash' : 'cleave';
}

const TRAVEL_SONGS = ['road_song', 'wayfarers_air', 'march_of_the_north'];
const FIGHT_SONGS = ['song_of_iron', 'ballad_of_clarity', 'song_of_the_wellspring', 'song_of_breath', 'song_of_the_hearth'];

/** Singers keep a song going: the best one they know for a fight, the travel song otherwise. */
function keepSong(w: World, e: Entity, fighting: boolean): boolean {
  const knows = (ab: string) => e.abilities.includes(ab);
  let want = (fighting ? FIGHT_SONGS.find(knows) : undefined) ?? TRAVEL_SONGS.find(knows);
  const leader = e.kind === 'companion' ? w.get(e.leader) : undefined;
  if (leader && knows('song_of_the_hearth')) {
    // Switch early enough to cover the crossing, then allow two pulses for recovery.
    w.near(e.x, e.z, SONG_RADIUS, ally => {
      if (ally.dead || (ally !== leader && ally.leader !== leader.id)) return;
      if ((fighting || w.t - ally.lastHurt < 5) && ally.hp <= ally.maxHp * 0.65) e.ai.hearthUntil = w.t + 6;
    });
    if ((e.ai.hearthUntil ?? 0) > w.t) want = 'song_of_the_hearth';
  }
  if (leader && knows('song_of_breath')) {
    const foe = w.get(leader.target);
    const pushing = fighting || w.t - leader.lastCombat < 4 || (foe && !foe.dead && w.hostile(leader, foe));
    // Hold through a brief pause or a change of footing. On the open road keep Wayfarer's Air.
    if (pushing && leader.sprinting && leader.moved > 0 && dist(e, leader) <= SONG_RADIUS) {
      e.ai.breathUntil = w.t + 2;
    }
    if ((e.ai.breathUntil ?? 0) > w.t) want = 'song_of_breath';
  }
  if (!want || e.song === want) return false;
  return try_(w, e, want, e);
}

/** Wakes a mesmerized friend: the player first, then whoever is nearest. */
function wakeSomeone(w: World, e: Entity): boolean {
  let asleep: Entity | null = null;
  w.near(e.x, e.z, 30, (o) => {
    if (o === e || o.dead || !w.friendly(e, o) || !w.has(o, 'mez')) return;
    if (!asleep || o.kind === 'player' || (asleep.kind !== 'player' && dist(e, o) < dist(e, asleep))) asleep = o;
  });
  if (!asleep) return false;
  const who: Entity = asleep;
  if (dist(e, who) < 14 && try_(w, e, 'rousing_shout', e)) return true;
  for (const ab of ['rousing_verse', 'awaken']) if (try_(w, e, ab, who)) return true;
  return false;
}

const MEZZES = ['stillness', 'mistsleep', 'nightmare', 'lullaby', 'sleeping_air'];

/**
 * Puts another enemy to sleep so the fight is one fewer: a healer first, then a caster, then
 * whoever is nearest. Never the one we are fighting, anyone a friend is fighting, or anyone bleeding,
 * since the next hit would only wake it.
 */
function mezSomeone(w: World, e: Entity, t: Entity): boolean {
  const ab = MEZZES.find((a) => e.abilities.includes(a) && (e.cds[a] ?? 0) <= w.t);
  if (!ab || w.t < (e.ai.mezAt ?? 0)) return false;
  e.ai.mezAt = w.t + 4;
  const range = ABILITIES[ab].range ?? 30;
  const taken = new Set<number>();
  w.near(e.x, e.z, range + 30, (o) => { if (o !== e && !o.dead && o.target != null && w.friendly(e, o) && (o.attacking || o.cast || o.kind === 'player')) taken.add(o.target); });
  let best: Entity | null = null, bs = -Infinity;
  let awake = 0, scripted = false;
  w.near(e.x, e.z, range + 15, (o) => {
    if (o.dead || !w.hostile(e, o)) return;
    if (o.ai.mode !== 'combat' && o.kind !== 'player') return; // let sleeping wolves lie
    if (o.rank === 'boss' || o.rank === 'mini') scripted = true;
    if (!w.has(o, 'mez')) awake++;
    if (o === t || taken.has(o.id) || !w.canMez(o) || w.has(o, 'dot') || dist(e, o) > range) return;
    if (!w.canSee(e, o) || !w.los(e, o)) return;
    const arch = o.cls ? CLASSES[o.cls].arch : null;
    const score = (arch === 'healer' || (o.mob && o.abilities.some((a) => ABILITIES[a]?.heal)) ? 200 : arch === 'caster' || o.mob?.caster ? 100 : 0) - dist(e, o);
    if (score > bs) { bs = score; best = o; }
  });
  // A hireling leaves the lullabies to its leader unless a real pack has come: three or more awake, and no
  // boss or lieutenant, whose adds are better killed than left to wake at the worst moment.
  if (follower(w, e) && (scripted || awake < 3)) return false;
  if (!best) return false;
  const one: Entity = best;
  // a pack of them, and nobody we are fighting among them: the chorus takes the lot
  if (e.abilities.includes('slumber_chorus')) {
    const r = (ABILITIES.slumber_chorus.radius ?? 9) + 1;
    let more = 0, spoiled = false;
    w.near(one.x, one.z, r, (o) => {
      if (o === one || o.dead || !w.hostile(e, o)) return;
      if (o === t || taken.has(o.id)) spoiled = true;
      else if (w.canMez(o)) more++;
    });
    if (more >= 1 && !spoiled && try_(w, e, 'slumber_chorus', one)) return true;
  }
  return try_(w, e, ab, one);
}

const AOE_NUKES = ['meteor', 'dawnstrike', 'great_rune', 'hailstorm'];
const NUKES = ['lightning', 'radiant_lance', 'oblivion', 'fire_bolt', 'light_bolt', 'rune_bolt', 'ice_shard', 'void_bolt', 'drain_life', 'frost_lance'];

function countAllies(w: World, e: Entity, r: number) {
  let n = 0;
  w.near(e.x, e.z, r, (o) => { if (o !== e && w.friendly(e, o)) n++; });
  return n;
}

/** Monsters use whatever they have: mends on hurt friends, blasts when foes are close, bolts at range. */
/** Calls a monster makes at a moment of its own script, never as an ordinary spell. */
const SCRIPTED = new Set(['greyjaw_call', 'forsworn_rally', 'pack_howl', 'band_call', 'champion_howl', 'raise_bones']);
/** A caster looks after its side before it attacks: heals and wards come first. */
const tending = (id: string) => !!ABILITIES[id] && (ABILITIES[id].heal || ABILITIES[id].target === 'ally' || ABILITIES[id].target === 'pbaoeAlly');

function mobAbilities(w: World, e: Entity, t: Entity, d: number): boolean {
  const order = e.abilities.some(tending) ? [...e.abilities.filter(tending), ...e.abilities.filter((id) => !tending(id))] : e.abilities;
  for (const id of order) {
    const ab = ABILITIES[id];
    if (!ab || SCRIPTED.has(id) || ab.kind === 'style' || (e.cds[id] ?? 0) > w.t) continue;
    if (ab.heal) {
      let hurt: Entity | null = null;
      w.near(e.x, e.z, ab.range ?? 25, (o) => { if (!hurt && o.kind === 'mob' && !o.dead && !w.hostile(e, o) && o.hp < o.maxHp * 0.6 && w.los(e, o)) hurt = o; });
      if (hurt && w.useAbility(e, id, (hurt as Entity).id) === null) return true;
      continue;
    }
    if (ab.target === 'pbaoe') {
      if (countNear(w, e, e, (ab.radius ?? 8) - 1) >= 1 && w.rng.chance(0.4) && w.useAbility(e, id) === null) return true;
      continue;
    }
    if (ab.target === 'ally' || ab.target === 'pbaoeAlly') {
      if (ward(w, e, id)) return true;
      continue;
    }
    if (ab.target !== 'enemy') continue;
    if (id === 'rush') {
      if (d > 7 && d < 24 && w.useAbility(e, id, t.id) === null) return true;
      continue;
    }
    if (ab.kind === 'spell') {
      // bolts now and then from range; most monsters still close in to fight
      if (d > 5 && w.rng.chance(0.5) && w.useAbility(e, id, t.id) === null) {
        e.cds[id] = w.t + w.rng.range(5, 8);
        return true;
      }
      continue;
    }
    if (d <= (ab.range ?? 5) && w.useAbility(e, id, t.id) === null) return true;
  }
  return false;
}

/**
 * A grove warden's ward: on a packmate in the fight without one, whoever the enemy is hitting first;
 * the shelter of the grove, once two of the pack are fighting unwarded. A hit stops either cast.
 */
function ward(w: World, e: Entity, id: string): boolean {
  const ab = ABILITIES[id];
  const range = ab.target === 'pbaoeAlly' ? (ab.radius ?? 15) - 2 : ab.range ?? 25;
  const bare: Entity[] = [];
  w.near(e.x, e.z, range, (o) => {
    if (o.kind === 'mob' && !o.dead && (o === e || o.ai.mode === 'combat') && !w.has(o, 'absorb') && w.los(e, o)) bare.push(o);
  });
  if (!bare.length) return false;
  if (ab.target === 'pbaoeAlly') {
    if (bare.length < 2 || w.useAbility(e, id) !== null) return false;
  } else {
    const hit = (o: Entity) => w.t - o.lastCombat < 3 ? 1 : 0;
    bare.sort((a, b) => hit(b) - hit(a) || a.hp / a.maxHp - b.hp / b.maxHp);
    if (w.useAbility(e, id, bare[0].id) !== null) return false;
  }
  const p = w.player;
  if (p && e.named && id.startsWith('grove') && dist(p, e) < 40) w.log(`${e.name} calls on the grove to shelter its kin. Strike it to break the spell!`, 'hit-in');
  return true;
}

/** How long a hired stealther spends working round to a target's back, once there, before settling for an ordinary attack. */
export const STALK_TIME = 3;

/**
 * Where a stealther heads to come up behind `t`: straight for its back from the rear half, and
 * otherwise round its side at arm's length, whichever way is shorter, so as not to walk through it.
 */
function flank(e: Entity, t: Entity, reach: number) {
  const at = Math.atan2(e.z - t.z, e.x - t.x);
  let turn = t.facing + Math.PI - at;
  turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
  if (Math.abs(turn) < 1) return { x: t.x - Math.cos(t.facing) * reach, z: t.z - Math.sin(t.facing) * reach };
  const a = at + Math.sign(turn) * 0.9, ring = reach + 0.8;
  return { x: t.x + Math.cos(a) * ring, z: t.z + Math.sin(a) * ring };
}

/**
 * A hired stealther, not yet in the fight, slips into the shadows when the company goes for
 * something that is not already coming for it, and has until `stalk.until` to get behind it:
 * the walk there and `STALK_TIME` more. `fight` does the creeping and the opening.
 */
function stalk(w: World, e: Entity, t: Entity) {
  const walk = () => (dist(e, t) / Math.max(1, w.speedOf(e)));
  if (e.stealthed) {
    // hidden from before, or the company has turned on something else: a fresh approach
    if (e.ai.stalk?.id !== t.id) e.ai.stalk = { id: t.id, until: w.t + STALK_TIME + walk() };
    return;
  }
  if (t.target === e.id || dist(e, t) - t.radius - e.radius < 3) return;
  if (try_(w, e, 'stealth', e)) e.ai.stalk = { id: t.id, until: w.t + STALK_TIME + walk() };
}

function countNear(w: World, e: Entity, t: Entity, r: number) {
  let n = 0;
  w.near(t.x, t.z, r, (o) => { if (w.hostile(e, o)) n++; });
  return n;
}

/** Below this share of their health someone in the company is in danger, and a hired healer puts them before everything. */
export const TRIAGE_CRITICAL = 0.4;
/** A healer tops up anyone who weighs in below this. */
const HEAL_BELOW = 0.68;
/** How far a heal for everyone near reaches (Sanctuary, Refrain). */
const GROUP_HEAL_R = 15;
/** How hurt someone is, as a healer weighs it: the share of their health left, the player's counted a little lower. */
const urgency = (o: Entity) => o.hp / o.maxHp - (o.kind === 'player' ? 0.08 : 0);

/** Someone a healer could cast on this moment: alive, on their side, in sight and within a heal's reach. */
function reachable(w: World, e: Entity, o: Entity) {
  if (o === e) return !e.dead;
  return w.friendly(e, o) && dist(e, o) <= 30 && w.los(e, o);
}

/** Could `e` use this now, were their hands free? Asks without casting anything. */
function ready(w: World, e: Entity, ab: string, tgt: Entity): boolean {
  if (!e.abilities.includes(ab) || (e.cds[ab] ?? 0) > w.t) return false;
  const cast = e.cast;
  e.cast = null;
  const ok = w.canUse(e, ab, tgt) === null;
  e.cast = cast;
  return ok;
}

/**
 * The best a hired healer has ready for one patient: a ward on someone nearly gone, Renew, a heal
 * for everyone near when three are hurt and the patient stands among them, then the biggest heal
 * that fits. Someone in danger is not kept waiting on a slow song for the whole room.
 */
function tend(w: World, e: Entity, tgt: Entity, hurt: number): boolean {
  const left = tgt.hp / tgt.maxHp, dire = left < TRIAGE_CRITICAL;
  if (left < 0.35 && !w.has(tgt, 'absorb')) for (const ab of ['shield_of_faith', 'fates_ward']) if (try_(w, e, ab, tgt)) return true;
  if (!w.has(tgt, 'hot') && try_(w, e, 'renew', tgt)) return true;
  if (hurt >= 3 && dist(e, tgt) <= GROUP_HEAL_R) for (const ab of dire ? ['sanctuary'] : ['sanctuary', 'refrain']) if (try_(w, e, ab, e)) return true;
  if (dire && try_(w, e, 'greater_mend', tgt)) return true;
  return try_(w, e, 'mend', tgt);
}

/** The company as a hired healer finds it: who of the party and who else of the realm can be healed now, each worst first. */
function patients(w: World, e: Entity) {
  const party = w.partyIds(), mine: Entity[] = [], others: Entity[] = [];
  w.near(e.x, e.z, 30, (o) => { if (reachable(w, e, o)) (party.has(o.id) ? mine : others).push(o); });
  const worst = (a: Entity, b: Entity) => urgency(a) - urgency(b) || a.id - b.id;
  return { mine: mine.sort(worst), others: others.sort(worst) };
}

/**
 * A hired healer looks to the company first. Anyone of the party in danger comes before everything,
 * the worst off who can be reached first. Then the mesmerized are woken and the party topped up.
 * Only with the party sound is a spell spared for a guard or a soldier fighting alongside. Someone
 * who cannot be healed (down, out of sight, too far) never holds up someone who can.
 */
function tendCompany(w: World, e: Entity): boolean {
  const { mine, others } = patients(w, e), hurt = countHurt(w, e);
  const dire = mine.filter((o) => o.hp / o.maxHp < TRIAGE_CRITICAL);
  for (const o of dire) if (tend(w, e, o, hurt)) return true;
  // nobody of ours is about to die: wake whoever has been mesmerized, the player first
  const asleep = mine.filter((o) => o !== e && w.has(o, 'mez')).sort((a, b) => +(b.kind === 'player') - +(a.kind === 'player'))[0];
  if (asleep && !dire.length && try_(w, e, 'awaken', asleep)) return true;
  const worn = mine.filter((o) => !dire.includes(o) && urgency(o) < HEAL_BELOW);
  for (const o of worn) if (tend(w, e, o, hurt)) return true;
  if (dire.length || worn.length) return false;
  for (const o of others) if (urgency(o) < HEAL_BELOW && tend(w, e, o, hurt)) return true;
  return false;
}

/**
 * A hired healer part-way through a spell at the enemy drops it when one of the company is in
 * danger and there is something ready to cast on them. A heal already under way is left to land.
 */
function dropForTheDying(w: World, e: Entity): boolean {
  const aim = e.cast && w.get(e.cast.target);
  if (!aim || !w.hostile(e, aim)) return false;
  const saves = ['shield_of_faith', 'fates_ward', 'greater_mend', 'mend', 'renew'];
  const dying = patients(w, e).mine.find((o) => o.hp / o.maxHp < TRIAGE_CRITICAL && saves.some((ab) => ready(w, e, ab, o)));
  if (!dying) return false;
  w.interrupt(e, 'You break off to heal.');
  return tendCompany(w, e);
}

function healSomeone(w: World, e: Entity): boolean {
  if (e.kind === 'companion') return tendCompany(w, e);
  let best: Entity | null = null, bf = HEAL_BELOW;
  let asleep: Entity | null = null;
  w.near(e.x, e.z, 30, (o) => {
    if (o !== e && !w.friendly(e, o)) return;
    if (inert(o)) return;
    if (o !== e && !o.dead && w.has(o, 'mez') && (!asleep || o.kind === 'player')) asleep = o;
    const f = o.hp / o.maxHp;
    const bias = o.kind === 'player' ? 0.08 : 0;
    if (f - bias < bf) { bf = f - bias; best = o; }
  });
  // nobody is about to die: wake whoever has been mesmerized, the player first
  if (asleep && (!best || bf > 0.4) && try_(w, e, 'awaken', asleep)) return true;
  if (!best) return false;
  const tgt: Entity = best;
  if (tgt.hp / tgt.maxHp < 0.35 && !w.has(tgt, 'absorb')) for (const ab of ['shield_of_faith', 'fates_ward']) if (try_(w, e, ab, tgt)) return true;
  if (!w.has(tgt, 'hot') && try_(w, e, 'renew', tgt)) return true;
  if (countHurt(w, e) >= 3) for (const ab of ['sanctuary', 'refrain']) if (try_(w, e, ab, e)) return true;
  if (tgt.hp / tgt.maxHp < 0.4 && try_(w, e, 'greater_mend', tgt)) return true;
  return try_(w, e, 'mend', tgt);
}

/** How many a heal for everyone near would do some good: the healer and the living of their side within its reach, hurt. */
function countHurt(w: World, e: Entity) {
  let n = 0;
  w.near(e.x, e.z, GROUP_HEAL_R, (o) => { if ((o === e || w.friendly(e, o)) && o.hp < o.maxHp * 0.7) n++; });
  return n;
}

// ---------- monsters ----------

export function thinkMob(w: World, e: Entity, dt: number) {
  const ai = e.ai;
  e.moved = 0;
  if (e.dummy) { dummyThink(w, e, dt); return; }
  if (w.controlled(e)) {
    // a stun or a mesmerize spoils a charge, but not the moments it stands winded
    if (e.charge && e.charge.stage !== 'winded') w.endCharge(e);
    return;
  }
  if (e.briar != null || e.image != null) { oddity(w, e); return; }
  const def = e.mob!;
  if (ai.mode === 'return') {
    const left = w.moveToward(e, e.spawn.x, e.spawn.z, dt, 0.5);
    if (left < 1) {
      ai.mode = 'idle';
      e.hp = e.maxHp;
      e.threat.clear();
      e.dmgBy.clear();
      if (def.lurks) e.stealthed = true;
      if (def.burrows) rebury(e);
      // a boss that wins resets its script
      if (e.enraged) { e.enraged = false; e.dmgMul /= 1.5; e.speed /= 1.2; }
      if (e.boss) e.phase = 0;
      delete e.cds.charge;
      delete e.cds.greyjaw_call;
      delete e.cds.forsworn_rally;
      delete e.cds.band_call;
      delete e.cds.champion_howl;
      for (const k of Object.keys(e.cds)) if (k.startsWith('next_')) delete e.cds[k];
    }
    return;
  }
  if (ai.mode === 'combat' || ai.mode === 'flee' || ai.mode === 'fetch') {
    // underground, a trapdoor spider waits to come up beside its prey; with no prey left, it comes up and goes home
    if (e.burrowed) {
      const prey = w.get(e.target);
      if (prey && !prey.dead) burrowTick(w, e, prey);
      else { rebury(e); evade(w, e); }
      return;
    }
    const t = topThreat(w, e) ?? validTarget(w, e);
    const far = Math.hypot(e.x - e.spawn.x, e.z - e.spawn.z);
    if (e.worldBoss != null || e.isleBoss) {
      // a world boss keeps near its lair, and gives up only once no one has fought it there for a while;
      // the Ashwalker near where it was caught, and off the harbour
      if (e.isleBoss ? isleBossGivesUp(w, e, t) : worldBossGivesUp(w, e, t)) { evade(w, e); return; }
      if (!t || (e.isleBoss ? !inIsleBossReach(w, e, t) : Math.hypot(t.x - e.spawn.x, t.z - e.spawn.z) > WORLD_BOSS.leash)) {
        // one who has run out of its reach is forgotten, so it turns on whoever is still there
        if (t) { e.threat.delete(t.id); if (e.target === t.id) e.target = null; }
        e.attacking = false;
        if (far > 4) w.moveToward(e, e.spawn.x, e.spawn.z, dt, 2, 0.6);
        return;
      }
    } else if (!t || far > LEASH) {
      evade(w, e);
      return;
    }
    if (def.flees && e.affix !== 'swift' && !ai.fled && e.hp < e.maxHp * 0.22) {
      ai.fled = true;
      ai.mode = 'flee';
      ai.restUntil = w.t + 4;
      if (w.player && dist(w.player, e) < 40) w.log(`The ${e.name} turns to flee!`, 'system');
    }
    if (ai.mode === 'fetch') {
      fetchKin(w, e, t, dt);
      return;
    }
    if (e.cast?.ab === 'pack_howl') return;
    if (def.fetches && callKin(w, e, t)) return;
    // a brigand chief, pulled, calls the outlaws near him into the fight
    if (e.abilities.includes('band_call') && !e.cds.band_call && try_(w, e, 'band_call', t)) {
      e.target = t.id;
      e.cds.band_call = Infinity;
      e.attacking = false;
      w.say(e, 'To me! Take them!');
      return;
    }
    if (e.cast?.ab === 'band_call') return;
    // a howling champion, brought to half health, calls its camp: a blow in time stops it
    if (e.affix === 'howling' && !e.cds.champion_howl && e.hp <= e.maxHp * HOWL.at && try_(w, e, 'champion_howl', t)) {
      e.target = t.id;
      e.cds.champion_howl = Infinity;
      e.attacking = false;
      return;
    }
    if (e.cast?.ab === 'champion_howl') return;
    // a bone piper stops to play up a skeleton, two at most: a blow in time spoils the tune
    if (e.abilities.includes('raise_bones') && bonesOf(w, e).length < PIPER.max && try_(w, e, 'raise_bones', t)) {
      // every so often, counted from the start of the tune, whether or not it is spoiled
      e.cds.raise_bones = w.t + PIPER.every;
      e.target = t.id;
      e.attacking = false;
      return;
    }
    if (e.cast?.ab === 'raise_bones') return;
    if (ai.mode === 'flee') {
      if (w.t > (ai.restUntil ?? 0)) ai.mode = 'combat';
      const a = angleTo(t, e);
      e.attacking = false;
      w.moveToward(e, e.x + Math.cos(a) * 10, e.z + Math.sin(a) * 10, dt, 0, 0.8);
      return;
    }
    if (e.abilities.includes('greyjaw_call') && e.hp <= e.maxHp * 0.6 && !e.cds.greyjaw_call && try_(w, e, 'greyjaw_call', t)) {
      e.target = t.id;
      e.cds.greyjaw_call = Infinity;
      e.attacking = false;
      return;
    }
    if (e.cast?.ab === 'greyjaw_call') return;
    // Ser Varric calls the marches to him once, at half health: fight him away from the other camps
    if (e.abilities.includes('forsworn_rally') && e.hp <= e.maxHp * 0.5 && !e.cds.forsworn_rally && try_(w, e, 'forsworn_rally', t)) {
      e.target = t.id;
      e.cds.forsworn_rally = Infinity;
      e.attacking = false;
      w.say(e, 'Forsworn! To me!');
      return;
    }
    if (e.cast?.ab === 'forsworn_rally') return;
    // a trapdoor spider kept away too long digs in, and comes up beside its prey
    if (def.burrows && burrowTick(w, e, t)) return;
    if (w.chargeTick(e, t, dt)) return;
    if (e.boss || def.enrage) {
      if (e.boss && !(e.phase! & (1 << 30))) {
        e.phase! |= 1 << 30;
        const line = BOSSES[e.boss].say;
        if (line) w.say(e, line);
      }
      w.bossTick(e);
      if (w.vent?.boss === e.id) return;
      // winding up a blow along a line or a cone, it faces down it and holds still
      const aim = e.cast ? w.hazards.find((h) => h.boss === e.id && h.stage === 'warning' && h.shape.kind !== 'circle') : undefined;
      if (aim && aim.shape.kind !== 'circle') { e.facing = aim.shape.dir; e.attacking = false; return; }
    }
    fight(w, e, t, dt);
    separate(w, e, t);
    return;
  }
  // idle or wandering: look for trouble
  // by night wolves grow bold, brigands drowse and some beasts sleep
  const night = w.isNight(), aggro = aggroOf(def, night);
  if (aggro > 0 && w.t >= ai.think) {
    ai.think = w.t + 0.4 + w.rng.next() * 0.4;
    // Veteran monsters notice the hero's party from farther off; everyone else at the usual reach
    const reach = aggro * (e.named ? 1.3 : 1), vet = w.char?.veteran ? reach * VET_AGGRO : reach;
    const t = w.nearest(e, vet, (o) => (o.kind === 'player' || o.kind === 'adventurer' || o.kind === 'soldier' || (!!def.frontier && o.kind === 'companion')) && (vet === reach || o.kind === 'player' || dist(e, o) <= reach) &&
      w.hostile(e, o) && conColor(o.level, e.level) !== 'grey' && w.canSee(e, o) && w.los(e, o));
    if (t) {
      if (def.burrows && e.stealthed) burst(w, e);
      e.target = t.id;
      e.threat.set(t.id, 1);
      ai.mode = 'combat';
      w.engage(t, e);
      return;
    }
  }
  // the Ashwalker walks its circuit
  if (e.isleBoss) { isleBossWalk(w, e, dt); return; }
  // a buried trapdoor spider stays where it lies
  if (ai.mode === 'idle' && !def.burrows && !(night && SLEEPERS.has(def.id))) {
    if ((ai.wanderAt ?? 0) < w.t) {
      ai.wanderAt = w.t + w.rng.range(6, 18);
      if (w.rng.chance(0.5)) {
        const a = w.rng.range(0, Math.PI * 2), r = w.rng.range(3, 12);
        ai.goal = { x: e.spawn.x + Math.cos(a) * r, z: e.spawn.z + Math.sin(a) * r };
        ai.mode = 'wander';
      }
    }
  } else if (ai.mode === 'wander' && ai.goal) {
    if (w.moveToward(e, ai.goal.x, ai.goal.z, dt, 0.3, 0.35) < 0.5) ai.mode = 'idle';
  }
}

/** How long a monster archer backs away from melee in one fight before it is cornered and stands. */
export const BACK_OFF = 2.5;

/**
 * A monster archer backs off from someone who closes to melee, to shoot from range again.
 * Only for a few steps a fight, and not when it is rooted or snared: after that it is cornered and stands.
 */
function backOff(w: World, e: Entity, t: Entity, d: number, dt: number): boolean {
  const used = e.ai.backed ?? 0;
  // once it starts backing away, it keeps going until it has room to shoot
  if (d > (e.ai.backing ? 8 : 2.5) || used >= BACK_OFF || w.has(e, 'root') || w.has(e, 'snare')) {
    e.ai.backing = false;
    return false;
  }
  const a = angleTo(t, e);
  const x = e.x + Math.cos(a) * 8, z = e.z + Math.sin(a) * 8;
  if (Math.hypot(x - e.spawn.x, z - e.spawn.z) > LEASH - 10) return false;
  if (used === 0 && e.mob?.social) w.say(e, 'Keep back!');
  e.ai.backed = used + dt;
  e.ai.backing = true;
  e.attacking = false;
  w.moveToward(e, x, z, dt);
  return true;
}

/**
 * A badly hurt beast calls to the nearest of its kind that isn't fighting, once a fight. Interrupt
 * the call and it fights on; let it finish and it runs to fetch its packmate, and both come back.
 */
function callKin(w: World, e: Entity, t: Entity): boolean {
  const ai = e.ai;
  if (ai.called || e.hp > e.maxHp * 0.3 || e.boss || e.named) return false;
  ai.called = true;
  const kin = w.nearest(e, KIN_REACH, (o) => o.kind === 'mob' && o.mob?.id === e.mob!.id && !o.dead && (o.ai.mode === 'idle' || o.ai.mode === 'wander') &&
    !w.controlled(o) && Math.hypot(o.x - e.x, o.z - e.z) > 6 && Math.hypot(o.x - e.spawn.x, o.z - e.spawn.z) < LEASH - 15);
  if (!kin) return false;
  ai.kin = kin.id;
  if (!try_(w, e, 'pack_howl', t)) return false;
  e.attacking = false;
  const p = w.player;
  if (p && dist(p, e) < 40) w.log(`The ${e.name} ${e.mob!.variant === 'boar' ? 'squeals' : 'howls'} for its kin!`, 'hit-in');
  return true;
}

const FETCH_NEAR = 7;
/** How far a wounded beast will run for a packmate. */
const KIN_REACH = 30;

/** Running to the packmate it called; there, it sets it on the enemy and both come back. */
function fetchKin(w: World, e: Entity, t: Entity, dt: number) {
  const ai = e.ai;
  const kin = w.get(ai.kin ?? -1);
  e.attacking = false;
  if (!kin || kin.dead || w.t > (ai.restUntil ?? 0)) { ai.mode = 'combat'; return; }
  // close enough for the packmate to see what is after it
  if (dist(e, kin) > FETCH_NEAR) {
    w.moveToward(e, kin.x, kin.z, dt, FETCH_NEAR - 1);
    return;
  }
  if (kin.ai.mode === 'idle' || kin.ai.mode === 'wander') {
    kin.target = t.id;
    kin.ai.mode = 'combat';
    kin.threat.set(t.id, 1);
  }
  ai.mode = 'combat';
}

function evade(w: World, e: Entity) {
  if (w.vent?.boss === e.id) w.vent = null;
  e.charge = undefined;
  e.ai.mode = 'return';
  e.target = null;
  e.attacking = false;
  e.cast = null;
  e.queuedStyle = null;
  e.threat.clear();
  e.ai.fled = false;
  e.ai.backed = 0;
  e.ai.backing = false;
  e.ai.called = false;
}

/** Keeps melee crowds from standing inside one another. */
function separate(w: World, e: Entity, t: Entity) {
  w.near(e.x, e.z, 2, (o) => {
    if (o === e || o === t || o.dead || o.kind === 'door' || o.kind === 'player') return;
    const dx = e.x - o.x, dz = e.z - o.z;
    const d = Math.hypot(dx, dz);
    const min = e.radius + o.radius;
    if (d > 0.01 && d < min) w.moveBy(e, (dx / d) * (min - d) * 0.3, (dz / d) * (min - d) * 0.3);
  });
}

// ---------- people ----------

export function thinkCombatant(w: World, e: Entity, dt: number) {
  if (e.dummy) { dummyThink(w, e, dt); return; }
  e.moved = 0;
  const ai = e.ai;
  if (w.controlled(e)) return;
  if (e.kind === 'companion') {
    thinkCompanion(w, e, dt);
    return;
  }

  // A soldier whose group has broken runs for safety; one sent after a runner goes for that one.
  if (e.kind === 'soldier' && w.war.fleeing(e)) {
    e.attacking = false;
    e.target = null;
    ai.mode = 'march';
    w.war.soldierMove(e, dt);
    return;
  }
  // one pushing a ram keeps at it
  if (e.kind === 'soldier' && w.war.rams.length && crewing(w, e, dt)) return;
  // an adventurer whose party is falling back breaks off with it
  if (e.kind === 'adventurer' && e.party != null && partyFallsBack(w, e, dt)) return;
  // Choose an enemy.
  let t = topThreat(w, e) ?? validTarget(w, e);
  // one of a Rival Expedition goes only on what it can see, and not past its bounds
  if (t && e.expedition != null && !keepsTarget(w, e, t)) {
    e.threat.delete(t.id);
    if (e.target === t.id) e.target = null;
    t = null;
  }
  const engage = e.kind === 'soldier' ? 34 : e.kind === 'guard' ? 30 : e.kind === 'lord' ? 24 : 18;
  // a roaming group picks its own fights: its soldiers wait for one, or for someone to come at them
  const roams = e.kind === 'soldier' && w.war.roams(e);
  if (w.t >= ai.think) {
    ai.think = w.t + 0.35 + w.rng.next() * 0.3 + (e.kind === 'soldier' ? w.war.skillOf(e)?.react ?? 0 : 0);
    if (!roams && (!t || w.has(t, 'mez') || (e.kind === 'soldier' && t.kind === 'door'))) {
      const pred = (o: Entity) =>
        !w.has(o, 'mez') && w.hostile(e, o) && w.canSee(e, o) && w.los(e, o) && o.kind !== 'door' && (e.kind !== 'adventurer' || o.kind === 'mob') && (o.kind !== 'mob' || e.kind === 'guard' || e.kind === 'adventurer' || o.target != null) &&
        // a party on the road doesn't clear the low country it passes through: only what comes at it
        (e.party == null || o.target != null || conColor(e.level, o.level) !== 'grey') &&
        (e.expedition == null || mayEngage(w, e, o));
      const n = w.nearest(e, engage, pred);
      if (n) t = n;
    }
  }
  // an adventurer joins the fight one of its party is in
  if (!t && e.kind === 'adventurer' && e.party != null) t = partyFoe(w, e);
  // Soldiers following the player fight what the player fights.
  if (e.kind === 'soldier') {
    const b = w.war.band(e);
    const p = b?.follow !== undefined ? w.get(b.follow) : undefined;
    if (p && !p.dead) {
      const pt = w.get(p.target);
      if (pt && w.hostile(e, pt) && w.canSee(e, pt) && dist(p, pt) < 45 && (p.attacking || p.cast || pt.target === p.id || w.t - p.lastCombat < 4)) t = pt;
      // what the commander's side has mesmerized is the commander's to wake
      if (t && w.has(t, 'mez')) t = null;
    } else if (b) {
      // a sharp group all goes for the target it calls; a roaming one falls on the prey it has chosen
      const call = w.war.chasing(e) ?? w.get(b.call ?? b.prey ?? -1);
      if (call && !call.dead && !w.has(call, 'mez') && w.hostile(e, call) && w.canSee(e, call) && dist(e, call) < 60) t = call;
    }
  }
  if (e.cls && CLASSES[e.cls].arch === 'healer' && !e.cast && w.t - e.lastCombat < 12 && heals(w, e)) return;

  // Posts and leashes.
  // A vault patrol meets enemies along its route, even far from its final post.
  const anchor = e.dungeon && e.kind === 'guard' ? e : e.ai.post ?? (e.kind === 'soldier' ? w.war.anchorOf(e) : null);
  if (t && anchor) {
    const leash = e.kind === 'soldier' ? w.war.leash(e) : e.kind === 'lord' ? 30 : 48;
    if (Math.hypot(t.x - anchor.x, t.z - anchor.z) > leash) {
      t = null;
      e.threat.clear();
    }
  }

  if (t) {
    // stealthers slip into the shadows before they close in
    if (e.cls && CLASSES[e.cls].arch === 'stealther' && !e.stealthed && t.target !== e.id && dist(e, t) > 8 && w.t - e.lastCombat > 6) try_(w, e, 'stealth', e);
    ai.mode = 'combat';
    fight(w, e, t, dt);
    return;
  }
  e.attacking = false;
  e.target = null;
  if (e.cast) return;
  if (ai.mode === 'combat') ai.mode = e.kind === 'adventurer' ? 'hunt' : 'idle';
  if (e.cls && CLASSES[e.cls].arch === 'singer' && w.t - e.lastCombat > 3) keepSong(w, e, false);
  // stealthers of a roaming group go about hidden
  if (roams && e.cls && CLASSES[e.cls].arch === 'stealther' && !e.stealthed && w.t - e.lastCombat > 6) try_(w, e, 'stealth', e);

  switch (e.kind) {
    case 'guard':
    case 'lord': {
      const p = ai.post!;
      if (w.moveToward(e, p.x, p.z, dt, 0.4) < 0.6) {
        e.facing = p.facing;
        if (e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.02 * dt * 20 * 0.05);
      }
      return;
    }
    case 'soldier':
      w.war.soldierMove(e, dt);
      return;
    case 'adventurer':
      adventure(w, e, dt);
      return;
  }
}

function adventure(w: World, e: Entity, dt: number) {
  // one of a party goes where the party goes; its leader hunts as anyone alone would
  if (e.party != null && partyMove(w, e, dt)) return;
  const ai = e.ai;
  if (ai.mode === 'rest') {
    if (e.hp >= e.maxHp * 0.95 && e.power >= e.maxPower * 0.9) ai.mode = 'hunt';
    return;
  }
  if (e.hp < e.maxHp * 0.55 || (e.maxPower && e.power < e.maxPower * 0.3)) {
    ai.mode = 'rest';
    return;
  }
  ai.mode = 'hunt';
  // the realm's world boss is awake near by: everyone of the level for it goes
  const wb = bossToFight(w, e);
  if (wb) ai.huntId = wb.id;
  let prey = w.get(ai.huntId);
  if (!wb && (!prey || prey.dead || (prey.target != null && prey.target !== e.id && !ally(w, e, prey.target)))) {
    prey = undefined;
    ai.huntId = undefined;
    let best: Entity | null = null, bd = 140;
    w.near(e.x, e.z, 140, (o) => {
      if (o.kind !== 'mob' || o.dead || o.ai.mode === 'combat' || o.ai.mode === 'return') return;
      const c = conColor(e.level, o.level);
      if (c !== 'blue' && c !== 'yellow' && c !== 'green') return;
      if (Math.hypot(o.x, o.z) < FRONTIER_R + 20) return;
      const d = dist(e, o);
      if (d < bd) { bd = d; best = o; }
    });
    if (best) ai.huntId = (best as Entity).id;
  }
  prey = w.get(ai.huntId);
  if (prey) {
    const d = dist(e, prey);
    const arch = e.cls ? CLASSES[e.cls].arch : 'tank';
    const reach = arch === 'caster' || arch === 'archer' ? 28 : arch === 'healer' ? 24 : arch === 'stealther' ? 6 : 2.5;
    if (arch === 'stealther' && !e.stealthed && d < 30 && w.t - e.lastCombat > 6) try_(w, e, 'stealth', e);
    if (d > reach) w.moveToward(e, prey.x, prey.z, dt, reach - 1);
    else {
      e.target = prey.id;
      if (!e.stealthed) w.engage(e, prey); // a hidden stealther opens with a style instead
      ai.mode = 'combat';
    }
    return;
  }
  // nothing near: walk toward ground that suits our level
  if (!ai.goal || Math.hypot(e.x - ai.goal.x, e.z - ai.goal.z) < 6) {
    const town = siteById(`town${e.realm}`);
    const want = 60 + (e.level - 1) * 27;
    for (let i = 0; i < 12; i++) {
      const a = town.facing + w.rng.range(-1.1, 1.1);
      const x = town.x + Math.cos(a) * want, z = town.z + Math.sin(a) * want;
      if (w.geo.ridge(x, z) < 0.15 && Math.hypot(x, z) > FRONTIER_R + 40 && Math.abs(homeLevel(Math.hypot(x - town.x, z - town.z)) - e.level) <= 2) {
        ai.goal = { x, z };
        break;
      }
    }
    ai.goal ??= { x: town.x, z: town.z };
  }
  w.moveToward(e, ai.goal.x, ai.goal.z, dt, 1, 0.85);
}

export { ABILITIES };

// ---------- companions ----------

/** Whether a healer standing in spiteful ground can land the heal it is casting and still step out before the next bite. */
function healFirst(e: Entity, hz: Hazard): boolean {
  const bite = hz.stage === 'warning' ? hz.until : hz.tickAt ?? 0;
  const out = exit(hz.shape, e, e.radius + 1.2);
  // (at its own pace: it stands still while it casts)
  const walk = Math.hypot(out.x - e.x, out.z - e.z) / Math.max(0.1, e.speed);
  // (and a moment to see that the heal has landed)
  return e.cast!.end + walk + 0.5 < bite;
}

/**
 * Hired companions follow their leader, fight what the leader fights, and defend the party.
 * Tanks go for whatever is hitting someone else; healers keep everyone up and buffed.
 */
function thinkCompanion(w: World, e: Entity, dt: number) {
  const p = w.get(e.leader);
  if (!p) return;
  const role = CLASSES[e.cls!].arch;
  e.moved = 0;
  // a boss's marked ground: get out of it before it lands (or while it burns). Spiteful ground stings
  // less than a heal mends, so a healer finishes a heal if it lands with time left to step out before
  // the ground next bites (a bite would break it off, and cost the heal as well).
  const hz = w.hazards.find((h) => shun(h) && inside(h.shape, e, e.radius + 0.3) && w.harms(h, e));
  if (hz && !(hz.spite && e.cast && ABILITIES[e.cast.ab]?.heal && healFirst(e, hz))) {
    e.attacking = false;
    if (e.cast) w.interrupt(e, 'Moving out of harm’s way.');
    const to = exit(hz.shape, e, e.radius + 1.2);
    w.moveToward(e, to.x, to.z, dt);
    return;
  }
  if (w.hazards.length && answerMarks(w, e, dt, role)) return;
  const vent = w.vent;
  if (vent?.stage === 'warning' && (onVent(0, e) || onVent(1, e))) {
    // Cross with room to spare, then hold position until the marked half erupts.
    const direction = vent.side === 0 ? 1 : -1;
    e.attacking = false;
    if ((e.x - FORGE_MIDDLE) * direction < 1.5) {
      if (e.cast) w.interrupt(e, 'Moving out of the furnace blast.');
      w.moveToward(e, FORGE_MIDDLE + 2 * direction, e.z, dt);
    } else if (role === 'healer' && !e.cast) healSomeone(w, e);
    return;
  }
  // the hero has asked this one for a heal, an interrupt or a ward: that comes before their own choices
  if (w.asks.length && answerAsk(w, e)) return;
  if (w.regrouping) {
    e.attacking = false;
    e.target = null;
    e.ai.mode = 'idle';
    delete e.ai.stalk;
    if (e.cast) return;
    if (role === 'healer' && healSomeone(w, e)) return;
    followFormation(w, e, p, dt);
    return;
  }
  if (role === 'healer' && e.cast && dropForTheDying(w, e)) return;
  if (role === 'healer' && !e.cast && healSomeone(w, e)) return;
  const party = w.partyIds();
  // the mesmerized are never fair game: the leader wakes them with the first blow, and then they are
  const marked = w.markedRoot();
  const fair = (o: Entity | undefined): o is Entity => !!o && o !== marked && !o.dead && w.hostile(e, o) && w.canSee(e, o) && w.los(e, o) && o.kind !== 'door' && !w.has(o, 'mez');
  let t: Entity | undefined;
  // whatever is after one of us: a tank takes the one hitting someone else
  let onUs: Entity | undefined, onOthers: Entity | undefined;
  w.near(p.x, p.z, 30, (o) => {
    if (!fair(o) || o.target == null || !party.has(o.target)) return;
    if (!onUs || dist(e, o) < dist(e, onUs)) onUs = o;
    if (o.target !== e.id && (!onOthers || dist(e, o) < dist(e, onOthers))) onOthers = o;
  });
  const pt = w.get(p.target);
  if (!p.dead && fair(pt) && dist(p, pt) < 45 && (p.attacking || p.cast || pt.target === p.id || w.t - p.lastCombat < 4)) t = pt;
  if (role === 'tank' && onOthers) t = onOthers;
  t ??= onUs;
  if (!t) {
    const cur = w.get(e.target);
    if (fair(cur) && w.t - e.lastCombat < 6) t = cur;
  }
  if (t) {
    e.ai.mode = 'combat';
    e.sprinting = false;
    // a stealther creeps up only on what the hero has gone for, or what has gone for the company
    if (role === 'stealther' && ((t.target != null && party.has(t.target)) || (t === pt && (p.attacking || !!p.cast)))) stalk(w, e, t);
    fight(w, e, t, dt);
    return;
  }
  // nothing to go for after all: out of the shadows, so as to keep up
  if (role === 'stealther') {
    delete e.ai.stalk;
    if (e.stealthed) w.unhide(e);
  }
  e.attacking = false;
  e.target = null;
  if (e.cast) return;
  e.ai.mode = 'idle';
  if (role === 'singer' && w.t - e.lastCombat > 3 && keepSong(w, e, false)) return;
  // out of a fight, healers keep the party's blessings up
  if (role === 'healer' && w.t - e.lastCombat > 3) {
    for (const ab of ['blessing', 'ward_of_faith', 'resolve', 'foresight', 'haste']) {
      const name = ABILITIES[ab].effects?.[0] && 'name' in ABILITIES[ab].effects![0] ? (ABILITIES[ab].effects![0] as { name: string }).name : '';
      if (e.abilities.includes(ab) && !p.effects.some((f) => f.name === name) && dist(e, p) < 15 && try_(w, e, ab, e)) return;
    }
  }
  followFormation(w, e, p, dt);
}

/**
 * A companion answers a boss's marks that ask for more than stepping out: gets out of sight of a
 * stare that has fallen on it, stuns or silences a bell-ringer, and (unless it holds the boss) stands
 * on a heaving grave no one else has taken, a restless monster's too. True while that has it.
 */
function answerMarks(w: World, e: Entity, dt: number, role: string): boolean {
  let ringer: Entity | undefined;
  for (const h of w.hazards) {
    if (h.stage !== 'warning' || !h.rule) continue;
    const boss = w.get(h.boss);
    if (!boss || !w.hostile(boss, e)) continue;
    if (h.rule === 'gaze' && h.who === e.id) {
      e.attacking = false;
      if (e.cast) w.interrupt(e, 'Getting out of her sight.');
      const to = hideFrom(w, boss, e);
      if (to) w.moveToward(e, to.x, to.z, dt);
      return true;
    }
    if (h.rule === 'knell' && boss.cast?.ab === h.ab && dist(e, boss) < 30 && w.los(e, boss)) ringer = boss;
  }
  if (w.regrouping) return false;
  if (ringer && !e.cast) {
    for (const ab of e.abilities) {
      const fx = ABILITIES[ab].effects ?? [];
      if (fx.some((f) => f.type === 'stun' || f.type === 'silence') && try_(w, e, ab, ringer)) return true;
    }
  }
  // what the rest of the party should be hitting instead: a briar holding one of us (the healer's
  // first), a wisp the Gloamwing is about to feed on, or whichever Pale Seer is really casting
  if (role !== 'healer') {
    const party = w.partyIds();
    let goal: Entity | undefined, best = Infinity;
    for (const o of w.list) {
      if (o.dead || dist(e, o) > 30 || !w.hostile(e, o)) continue;
      let score = Infinity;
      if (o.briar != null && party.has(o.briar)) {
        const held = w.get(o.briar);
        score = (held && held.cls && CLASSES[held.cls].arch === 'healer' ? 0 : 100) + dist(e, o);
      } else if (o.mob?.id === 'wisp' && w.hazards.some((h) => h.rule === 'wisp' && h.who === o.id && h.stage === 'warning')) score = 200 + dist(e, o);
      else if (o.cast?.ab === 'seer_prophecy') score = 0;
      if (score < best) { best = score; goal = o; }
    }
    // (a tank stays on the boss for wisps)
    if (goal && (role !== 'tank' || goal.briar != null || goal.cast?.ab === 'seer_prophecy')) {
      e.ai.mode = 'combat';
      fight(w, e, goal, dt);
      return true;
    }
  }
  if (role === 'tank') return false;
  // a restless grave under a blow about to land waits: stepping out of harm's way comes first
  const underBlow = (g: Hazard) => w.hazards.some((o) => shun(o) && inside(o.shape, g.shape, 0.5) && w.harms(o, e));
  let g = e.ai.grave != null ? w.hazards.find((h) => h.id === e.ai.grave && h.stage === 'warning' && !(h.rule === 'restless' && underBlow(h))) : undefined;
  if (!g) {
    delete e.ai.grave;
    // one answering the hero's call answers it: another can take the grave
    if (w.asks.some((a) => a.by === e.id)) return false;
    const party = [...w.partyIds()].map((id) => w.get(id)).filter((o): o is Entity => !!o && !o.dead);
    let bd = 16;
    for (const h of w.hazards) {
      if (h.stage !== 'warning') continue;
      if (h.rule === 'restless' ? underBlow(h) : h.rule !== 'grave' || !w.hostile(w.get(h.boss) ?? e, e)) continue;
      if (party.some((o) => o !== e && (o.ai.grave === h.id || inside(h.shape, o)))) continue;
      const d = Math.hypot(e.x - h.shape.x, e.z - h.shape.z);
      if (d < bd) { bd = d; g = h; }
    }
    if (!g) return false;
    e.ai.grave = g.id;
  }
  // a healer finishes the heal it has begun before it goes to a restless grave: there is time for both
  if (g.rule === 'restless' && role === 'healer' && e.cast) return false;
  e.attacking = false;
  if (Math.hypot(e.x - g.shape.x, e.z - g.shape.z) > 0.6) {
    if (e.cast) w.interrupt(e, 'Going to hold a grave shut.');
    w.moveToward(e, g.shape.x, g.shape.z, dt);
  } else if (role === 'healer' && !e.cast) healSomeone(w, e);
  return true;
}

function followFormation(w: World, e: Entity, p: Entity, dt: number) {
  const goal = formationGoal(w, e, p);
  const d = dist(e, goal);
  // Preserve the original stopping distances in Close. A column needs tighter spacing.
  const mode = w.regrouping ? 'close' : w.formation;
  const tolerance = mode === 'close' ? 1.2 : mode === 'file' ? 0.22 : 0.75;
  if (d > tolerance) {
    // Hold outside a warning instead of stepping back into it on each tick.
    if (w.hazards.length) {
      const next = w.route(e, goal.x, goal.z);
      const step = Math.min(1, (w.speedOf(e) * dt + 0.2) / Math.max(0.01, dist(e, next)));
      const at = { x: e.x + (next.x - e.x) * step, z: e.z + (next.z - e.z) * step };
      if (w.hazards.some(h => shun(h) && inside(h.shape, at, e.radius + 0.3) && w.harms(h, e))) {
        e.sprinting = false;
        return;
      }
    }
    e.sprinting = d > 9 && e.endu > 15;
    w.moveToward(e, goal.x, goal.z, dt, tolerance / 2);
  } else {
    e.sprinting = false;
    if (dist(p, e) > 0.5) e.facing = p.facing;
  }
}
