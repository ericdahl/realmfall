/** Turns the simulation's events into sounds: the hero's fights up close, other fights quieter by distance. */
import { ABILITIES, type AbilityDef } from '../game/data';
import type { Entity, GameEvent } from '../game/types';
import type { World } from '../game/world';
import { breachHeard } from './distantBattle';
import { STRIKES } from '../render/strikeFx';
import { VoiceGate, lineFor, utterance, voiceLevel, type Line } from './voicePlan';
import { musicCue, sfx, type Blow, type BuffKind, type Charge, type HealSize, type Place, type Release, type SongVoice } from './audio';

/** Other people's fights are heard this far away. */
const HEAR = 32;

let yaw = 0;
/** The camera's heading, so sounds to the left come from the left speaker. */
export function setListener(cameraYaw: number) {
  yaw = cameraYaw;
}

let charging: Charge | null = null;
/** who is speaking, so no more than two voices sound at once */
const gate = new VoiceGate();
/** Sounds from fights the hero isn't in, per second; a keep siege would otherwise be a wall of noise. */
let budget = 0, budgetAt = 0;

const SPELL = new Set(['fire', 'cold', 'energy', 'holy', 'light', 'void', 'nature']);

/**
 * Item pickups, at most one sound every `LOOT_GAP` seconds: a pickup waits `LOOT_HOLD` for any that
 * come with it (a boss drops two or three at once), and the rarest of them is the one heard.
 */
export const LOOT_GAP = 0.15, LOOT_HOLD = 0.05;
export class LootGate {
  private pending: { rarity: number; at: number } | null = null;
  private playedAt = -Infinity;

  offer(rarity: number, now: number) {
    if (this.pending) this.pending.rarity = Math.max(this.pending.rarity, rarity);
    else this.pending = { rarity, at: now };
  }

  /** The rarity to sound now, if one is due. */
  due(now: number): number | null {
    const p = this.pending;
    if (!p || now - p.at < LOOT_HOLD || now - this.playedAt < LOOT_GAP) return null;
    this.pending = null;
    this.playedAt = now;
    return p.rarity;
  }
}
const loot = new LootGate();

/** How a spell's release should sound, from what it does. */
function shape(ab: AbilityDef): Release {
  const fx = ab.effects ?? [];
  return {
    aoe: ab.target === 'enemyAoe' || ab.target === 'pbaoe',
    big: (ab.cast ?? 0) >= 3 || (ab.power?.[1] ?? 0) >= 9,
    drain: !!ab.drain,
    stun: fx.some((f) => f.type === 'stun'),
    root: fx.some((f) => f.type === 'root'),
  };
}

function healSize(ab: AbilityDef): HealSize {
  if (ab.school === 'void') return 'dark';
  if (ab.target === 'pbaoeAlly') return 'group';
  if (ab.effects?.some((f) => f.type === 'hot')) return ab.school === 'ranged' ? 'bandage' : 'hot';
  return (ab.power?.[1] ?? 0) >= 12 ? 'big' : 'normal';
}

/** The sound of a self or group buff, or of an instant without damage. */
function buffKind(ab: AbilityDef): BuffKind {
  const fx = ab.effects ?? [];
  if (fx.some((f) => f.type === 'absorb')) return 'ward';
  if (ab.id === 'taunt' || ab.id === 'war_cry') return 'shout';
  switch (ab.school) {
    case 'holy': case 'light': return 'holy';
    case 'energy': case 'cold': case 'fire': return 'arcane';
    case 'void': return 'shadow';
    case 'nature': return 'nature';
    default: return ab.keepsHidden ? 'stealth' : 'martial';
  }
}

/**
 * How long after the blow its impact is heard: an arrow's or a bolt's flight. Lightning and a beam
 * are there the moment they are cast, so their crack comes at once.
 */
export function landsAfter(ab: AbilityDef | undefined, arrow: boolean, spell: boolean, a: Entity | undefined, b: Entity | undefined) {
  if (!(arrow || spell) || (ab && STRIKES.has(ab.id)) || !a || !b) return 0;
  return Math.max(0.12, Math.hypot(a.x - b.x, a.z - b.z) / (arrow ? 60 : 38));
}

export function playEvents(w: World, events: GameEvent[]) {
  const p = w.player;
  if (!p) return;
  const now = performance.now() / 1000;
  budget = Math.min(10, budget + (now - budgetAt) * 10);
  budgetAt = now;

  const right = { x: -Math.sin(yaw), z: Math.cos(yaw) };
  /** Where an entity is heard from; null if too far, or over budget for a fight we're not in. */
  const place = (e: Entity | undefined, involved: boolean, delay = 0): Place | null => {
    if (!e) return involved ? { delay } : null;
    const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz);
    const pan = d > 1 ? ((dx * right.x + dz * right.z) / d) * Math.min(1, d / 8) * 0.7 : 0;
    if (involved) return { pan, delay, vol: d > 12 ? Math.max(0.55, 1 - (d - 12) / 60) : 1 };
    if (d > HEAR || budget < 1) return null;
    budget--;
    const f = 1 - d / HEAR;
    return { pan, delay, vol: 0.12 + 0.45 * f * f, wet: 0.15 + 0.3 * (1 - f), minor: true };
  };

  /** a melee swing waiting to hear whether it landed */
  const swings = new Map<number, { target: number; blow: Blow; ranged: boolean }>();
  /** what each attacker just did, so a miss or block knows if it was an arrow or a spell */
  const last = new Map<number, { ab?: AbilityDef; ranged: boolean }>();
  /** one sound per attacker and outcome per frame: a sweeping blow on six enemies is one blow */
  const heard = new Set<string>();

  /** this frame's voices that want to be heard, with how far off each is */
  const said: { line: Line; d: number }[] = [];
  for (const ev of events) {
    const line = lineFor(ev, w);
    if (line) {
      const e = w.get(line.id);
      if (e) said.push({ line, d: Math.hypot(e.x - p.x, e.z - p.z) });
    }
    switch (ev.type) {
      case 'swing': {
        const a = w.get(ev.id);
        if (!a) break;
        const ranged = !!a.weapon.ranged;
        last.set(ev.id, { ranged });
        const involved = ev.id === p.id || ev.target === p.id;
        if (ranged) {
          const pl = place(a, involved);
          if (pl) sfx.bow(pl);
        }
        swings.set(ev.id, { target: ev.target, ranged, blow: { weapon: a.weapon.kind, style: !!ev.style } });
        break;
      }
      case 'dmg': {
        const src = w.get(ev.src), tgt = w.get(ev.id);
        const involved = ev.src === p.id || ev.id === p.id;
        const swing = swings.get(ev.src);
        if (swing) swings.delete(ev.src);
        const prior = last.get(ev.src);
        const ab = swing ? undefined : prior?.ab;
        const arrow = swing ? swing.ranged : ev.school === 'arrow' || ev.school === 'ranged' || !!prior?.ranged;
        const spell = SPELL.has(ev.school) || (ev.result === 'resist') || (!!ab && SPELL.has(ab.school) && !!ab.power);
        const key = `${ev.src}:${ev.result}:${ev.school}`;
        if (ev.school !== 'bleed') {
          if (heard.has(key)) break;
          heard.add(key);
        }
        if (ev.school === 'bleed') {
          // a damage-over-time tick: only on the hero, or on what the hero is hurting
          if (involved) sfx.dot(place(tgt, true) ?? {});
          break;
        }
        const pl = place(tgt ?? src, involved, landsAfter(ab, arrow, spell, src, tgt));
        if (!pl) break;
        const blow: Blow = swing?.blow ?? { weapon: src?.weapon.kind };
        blow.crit = ev.crit;
        if (ev.result === 'hit') {
          if (spell) sfx.impact(ev.school, ev.crit, pl);
          else if (arrow) sfx.arrowHit(ev.crit, pl);
          else if (tgt?.kind === 'door') sfx.door(blow, pl);
          else sfx.hit(blow, pl);
        } else if (ev.result === 'resist') sfx.resist(pl);
        else if (arrow) ev.result === 'block' ? sfx.block(blow, pl, true) : sfx.arrowWhiz(pl);
        else if (spell) sfx.resist(pl);
        else if (ev.result === 'miss') sfx.miss(blow, pl);
        else if (ev.result === 'evade') sfx.evade(blow, pl);
        else if (ev.result === 'parry') sfx.parry(blow, pl);
        else if (ev.result === 'block') sfx.block(blow, pl);
        break;
      }
      case 'charge': {
        const e = w.get(ev.id);
        const pl = e && place(e, e.charge?.target === p.id);
        if (!pl) break;
        if (ev.stage === 'windup') sfx.hoofScrape(pl);
        else if (ev.stage === 'rush') sfx.chargeRush(pl);
        break;
      }
      case 'castStart': {
        const ab = ABILITIES[ev.ab];
        if (!ab) break;
        if (ab.id === 'greyjaw_call') {
          const wolf = w.get(ev.id), pl = place(wolf, wolf?.target === p.id);
          if (pl) sfx.wolfBreath(pl);
          break;
        }
        if (ev.id === p.id) {
          charging?.stop();
          if (ab.kind === 'shot') { sfx.draw(); charging = null; }
          else charging = sfx.charge(ab.school, p.cast ? p.cast.end - p.cast.start : ab.cast ?? 2, !!ab.heal);
        }
        break;
      }
      case 'castEnd': {
        const ab = ABILITIES[ev.ab];
        if (!ab) break;
        if (ab.id === 'greyjaw_call') {
          const wolf = w.get(ev.id), pl = place(wolf, wolf?.target === p.id);
          if (pl && ev.ok) sfx.wolfHowl(pl);
          break;
        }
        const mine = ev.id === p.id;
        if (mine) {
          charging?.stop();
          charging = null;
        }
        if (!ev.ok) {
          if (mine && ab.kind === 'shot') sfx.bowSlack();
          else if (mine && ab.kind === 'spell') sfx.fizzle();
          break;
        }
        const e = w.get(ev.id);
        last.set(ev.id, { ab, ranged: ab.kind === 'shot' });
        const pl = place(e, mine);
        if (!pl) break;
        if (ab.kind === 'shot') sfx.bow(pl, (ab.cast ?? 0) >= 2.5);
        else if (ab.heal) sfx.heal(healSize(ab), pl);
        else sfx.release(ab.school, shape(ab), pl);
        break;
      }
      case 'ability': {
        // an instant: no cast, so this is the only cue it went off
        const ab = ABILITIES[ev.ab];
        if (!ab) break;
        const e = w.get(ev.id);
        last.set(ev.id, { ab, ranged: ab.school === 'ranged' && ab.bonus !== undefined });
        const pl = place(e, ev.id === p.id || ev.target === p.id);
        if (!pl) break;
        if (ab.song) {
          // struck up, not stopped: by now the singer's song is this one
          if (e?.song === ab.id && e.realm !== -1) sfx.song(e.realm as SongVoice, pl);
        } else if (ab.effects?.some((f) => f.type === 'silence' || f.type === 'forget')) sfx.discord(pl);
        else if (ab.heal) sfx.heal(healSize(ab), pl);
        else if (ab.school === 'ranged' && ab.target === 'enemy' && ab.bonus !== undefined) sfx.bow(pl);
        else if (SPELL.has(ab.school) && (ab.power || ab.target === 'enemy' || ab.target === 'pbaoe')) sfx.release(ab.school, shape(ab), pl);
        else if (ab.school === 'melee' && ab.bonus !== undefined) { /* a weapon blow: its hit or miss carries the sound */ }
        else sfx.buff(buffKind(ab), pl);
        break;
      }
      case 'heal': {
        if (ev.amount <= 0) break;
        const mine = ev.src === p.id, onMe = ev.id === p.id;
        if (!mine && !onMe) break;
        if (ev.tick) sfx.healTick(place(w.get(ev.id), true) ?? {});
        // someone else's heal lands on the hero; the hero's own heals sound as they are cast
        else if (onMe && !mine) sfx.heal('small');
        break;
      }
      case 'buff':
        if (ev.id === p.id && ev.name === 'Stealth') sfx.buff('stealth');
        else if (ev.name === 'Mesmerized' || ev.name === 'Awaken' || ev.name === 'Woken') {
          // the hero's own sleep and waking are always heard; anyone else's only close by
          const pl = place(w.get(ev.id), ev.id === p.id || ev.id === p.target);
          if (pl) (ev.name === 'Mesmerized' ? sfx.lullaby : sfx.wake)(pl);
        }
        break;
      case 'death': {
        if (ev.id === p.id) { sfx.death(); musicCue('death'); charging?.stop(); charging = null; break; }
        const d = w.get(ev.id);
        if (!d) break;
        const mine = d.dmgBy.has(p.id) || p.target === ev.id;
        // a boss the hero fought, down: the music rises to it
        if (d.rank === 'boss' && (mine || [...w.partyIds()].some((id) => d.dmgBy.has(id)))) musicCue('boss');
        const pl = place(d, mine);
        if (pl) sfx.kill(pl);
        break;
      }
      case 'discover': sfx.coin(); break;
      case 'levelup':
        // a realm rank comes as a realmUp too, and sounds there
        if ((ev.level as number) > 0) { sfx.level(); musicCue('level'); }
        break;
      case 'realmUp':
        (ev.rank ? sfx.realmRank : sfx.realmLevel)(p.realm as number);
        break;
      case 'loot':
        if (ev.lost) sfx.bagFull();
        else if (ev.potion) sfx.potion();
        else loot.offer(ev.rarity, now);
        break;
      case 'task':
        (ev.stage === 'paid' ? sfx.paid : sfx.task)();
        break;
      case 'learn':
        sfx.learn();
        break;
      case 'capture': {
        if ((ev.realm as number) < 0) break;
        const k = w.keeps[ev.keep];
        sfx.capture(ev.realm, ev.from, p.realm, k ? Math.hypot(k.site.x - p.x, k.site.z - p.z) : Infinity);
        break;
      }
      case 'breach': {
        const k = w.keeps[ev.keep];
        if (!k) break;
        const dx = k.site.x - p.x, dz = k.site.z - p.z, d = Math.hypot(dx, dz);
        if (d < 120) { sfx.breach({ vol: Math.max(0.3, 1 - d / 120) }); break; }
        // farther off, a boom that carries, late as sound is over the ground
        const far = breachHeard(d, (dx * right.x + dz * right.z) / d);
        if (far) sfx.breach(far);
        break;
      }
    }
  }
  // the voices, no more than two at once: the hero's and a boss's first, then the nearest
  for (const { line, d } of gate.pick(said, now)) {
    const e = w.get(line.id)!;
    const dx = e.x - p.x, dz = e.z - p.z;
    const pan = d > 1 ? ((dx * right.x + dz * right.z) / d) * Math.min(1, d / 8) * 0.7 : 0;
    const far = Math.max(0, d - 30);
    sfx.speak(utterance(line.voice, line.utter), {
      vol: line.id === p.id ? 0.8 : voiceLevel(d, line.reach), pan,
      wet: Math.min(0.6, 0.2 + d / 200), delay: far / 343, lp: far > 0 ? Math.max(900, 6000 - far * 40) : undefined, minor: line.prio < 2,
    });
  }
  // a blow that landed but made no damage: a ward or shield spell soaked it all
  for (const [id, s] of swings) {
    if (s.ranged) continue;
    const pl = place(w.get(s.target), id === p.id || s.target === p.id);
    if (pl) sfx.absorbed(pl);
  }
  const found = loot.due(now);
  if (found !== null) sfx.item(found);
  // the hero's cast ended without an event (death, a new zone): don't leave it humming
  if (charging && !p.cast) { charging.stop(); charging = null; }
}
