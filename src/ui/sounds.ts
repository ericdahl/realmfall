/** Turns the simulation's events into sounds: the hero's fights up close, other fights quieter by distance. */
import { ABILITIES, CLASSES, HEARTH, SONG_RADIUS, type AbilityDef } from '../game/data';
import type { Entity, GameEvent } from '../game/types';
import type { World } from '../game/world';
import { breachHeard } from './distantBattle';
import { STRIKES } from '../render/strikeFx';
import { boltFlight, frostLanceFlight } from '../render/spellFx';
import type { MeleeContacts } from '../render/contact';
import { VoiceGate, lineFor, utterance, voiceLevel, type Line } from './voicePlan';
import { musicCue, sfx, type Blow, type BuffKind, type Charge, type HealSize, type MonsterSound, type Place, type Release, type SongVoice } from './audio';
import { MOVES, movesOf } from '../game/bossMoves';
import { dungeonAt } from '../game/dungeon';
import { IdleCalls } from './idleCalls';

/** Creatures can have a combat class without wearing its armour. */
export function hitMaterial(target?: Pick<Entity, 'kind' | 'mob' | 'cls'>): Blow['material'] {
  if (!target) return;
  if (target.mob || target.kind === 'mob') {
    return target.mob?.id === 'skeleton' || target.mob?.look?.bones ? 'bone' : undefined;
  }
  if (!target.cls || target.kind === 'door' || target.kind === 'engine') return;
  const armour = CLASSES[target.cls]?.armor;
  if (armour === 'plate' || armour === 'chain' || armour === 'leather') return armour;
}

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
/** monsters near the hero, heard now and then out of a fight */
const idle = new IdleCalls();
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

/** Only an ability's own damage gets its special sound. */
function spellCue(school: string, ab?: AbilityDef) {
  if (ab?.school !== school) return school;
  if (ab.id === 'lightning') return 'thunderclap';
  if (ab.falloff) return ab.id;
  if (ab.id === 'frost_lance' || ab.id === 'oblivion') return ab.id;
  return school;
}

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
  const distance = Math.hypot(a.x - b.x, a.z - b.z);
  if (ab?.id === 'frost_lance') return frostLanceFlight(distance);
  if (ab?.id === 'ice_shard') return boltFlight(distance);
  return Math.max(0.12, distance / (arrow ? 60 : 38));
}

/** Monster abilities and boss moves with a sound of their own, played instead of their school's. */
export const MONSTER_SOUNDS: Record<string, MonsterSound> = {
  slam: 'slam',
  frost_breath: 'breath', rime_breath: 'breath',
  venom: 'spit',
  grave_cleave: 'cleave', ash_slam: 'cleave', cinder_quake: 'slam', ash_stride: 'rush',
  strangle: 'roots', strangling_roots: 'roots', root_wave: 'roots', thorn_snare: 'roots',
  coal_throw: 'coals',
  death_knell: 'knell',
  dread_gaze: 'gaze', seer_prophecy: 'gaze',
  rush: 'rush',
  mist_ward: 'ward', grove_ward: 'ward', grove_shelter: 'ward', dark_mend: 'ward',
};

/** The sound an ability makes of its own, or null if it sounds like its school. */
export function monsterSound(ab: string | undefined): MonsterSound | null {
  return (ab && Object.hasOwn(MONSTER_SOUNDS, ab) && MONSTER_SOUNDS[ab]) || null;
}

/** The boss moves: a cast a player must step out of, heard as a tone rising to the blow. */
export const WINDUPS: ReadonlySet<string> = new Set(Object.keys(MOVES).flatMap(movesOf).map((m) => m.ab));

/** each boss's wind-up tone, by caster, until its cast ends */
const windups = new Map<number, Charge>();

export function playEvents(w: World, events: GameEvent[], contacts?: MeleeContacts) {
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

  // Only ordinary attacks between other combatants. Priority, distance and pan stay
  // independent of this choice. Keep warnings and uncertain targets on the main bus.
  const bystander = (e?: Entity) => e && e !== p && e.kind !== 'companion' && !e.boss && e.rank !== 'boss';
  const fight = (pl: Place, src?: Entity, target?: Entity) => {
    if (bystander(src) && bystander(target)) pl.combat = 'background';
    return pl;
  };

  /** a melee swing waiting to hear whether it landed */
  const swings = new Map<number, { target: number; blow: Blow; ranged: boolean; own?: MonsterSound | null }>();
  /** what each attacker just did, so a miss or block knows if it was an arrow or a spell */
  const last = new Map<number, { ab?: AbilityDef; ranged: boolean }>();
  /** one sound per attacker and outcome per frame: a sweeping blow on six enemies is one blow */
  const heard = new Set<string>();
  let heardHearth = false, heardHorn = false;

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
          if (pl) sfx.bow(fight(pl, a, w.get(ev.target)));
        }
        // a monster's own blow (a spider's bite) is heard when it lands, in place of the hit
        const own = a.kind === 'mob' ? monsterSound(ev.style) : null;
        swings.set(ev.id, { target: ev.target, ranged, own, blow: { weapon: a.weapon.kind, style: !!ev.style } });
        break;
      }
      case 'dmg': {
        const src = w.get(ev.src), tgt = w.get(ev.id);
        const involved = ev.src === p.id || ev.id === p.id;
        const swing = swings.get(ev.src);
        if (swing) swings.delete(ev.src);
        const prior = last.get(ev.src);
        const ab = swing ? undefined : prior?.ab;
        // The collapse is heard once at the caster, even on an empty cast.
        if (ab?.falloff && ev.result === 'hit' && ev.school === ab.school) break;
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
        // a monster ability with its own sound has made it already, or makes it now for a bite
        const own = swing ? swing.own : ab && ev.src !== p.id ? monsterSound(ab.id) : null;
        if (ev.result === 'hit' && ev.amount > 0 && ev.crit && ev.src === p.id && ev.id !== p.id) {
          pl.combat = 'critical';
        } else if (!own && !ab?.falloff) fight(pl, src, tgt);
        if (ev.result === 'hit' && own) {
          if (swing) sfx.monster(own, pl);
        } else if (ev.result === 'hit') {
          if (spell) sfx.impact(spellCue(ev.school, ab), ev.crit, pl);
          else if (arrow) sfx.arrowHit(ev.crit, pl);
          else if (src?.kind === 'engine') sfx.ram(pl);
          else if (tgt?.kind === 'door') sfx.door(blow, pl);
          else {
            if (ev.school === 'melee' && ev.amount > 0) blow.material = hitMaterial(tgt);
            const lead = contacts?.onContact(ev, () => sfx.contact(blow, pl));
            if (lead === undefined) sfx.hit(blow, pl);
            else sfx.meleeWindup(blow, pl, lead);
          }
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
        if (ab.falloff || (ev.id !== p.id && WINDUPS.has(ab.id))) {
          const e = w.get(ev.id), pl = place(e, e === p || !!e && (e.target === p.id || e.dungeon !== undefined && e.dungeon === p.dungeon));
          windups.get(ev.id)?.stop();
          windups.delete(ev.id);
          const warn = ab.id === 'hoarfrost' ? sfx.iceCreak : sfx.windup;
          const tone = pl && e?.cast ? warn(e.cast.end - e.cast.start, pl) : null;
          if (tone) windups.set(ev.id, tone);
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
        const tone = windups.get(ev.id);
        if (tone) {
          tone.stop();
          windups.delete(ev.id);
        }
        if (!ev.ok) {
          if (mine && ab.kind === 'shot') sfx.bowSlack();
          else if (mine && ab.kind === 'spell') sfx.fizzle();
          else if (ev.by === p.id) {
            // the hero broke it: a dry crack at the caster, not the fizzle of a cast that failed
            const pl = place(w.get(ev.id), true);
            if (pl) sfx.castBreak(pl);
          } else if (tone) {
            const pl = place(w.get(ev.id), true);
            if (pl) sfx.fizzle(pl);
          }
          break;
        }
        const e = w.get(ev.id);
        last.set(ev.id, { ab, ranged: ab.kind === 'shot' });
        const pl = place(e, mine || !!tone || e?.target === p.id);
        if (!pl) break;
        const own = mine ? null : monsterSound(ab.id);
        if (!own && !tone && ab.target === 'enemy' && !WINDUPS.has(ab.id)) fight(pl, e, w.get(e?.target));
        if (own) sfx.monster(own, pl);
        else if (ab.kind === 'shot') sfx.bow(pl, (ab.cast ?? 0) >= 2.5);
        else if (ab.heal) sfx.heal(healSize(ab), pl);
        else sfx.release(spellCue(ab.school, ab), shape(ab), pl);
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
        const own = ev.id === p.id ? null : monsterSound(ab.id);
        if (own) sfx.monster(own, pl);
        else if (ab.song) {
          // struck up, not stopped: by now the singer's song is this one
          if (e?.song === ab.id && e.realm !== -1) sfx.song(e.realm as SongVoice, pl);
        } else if (ab.effects?.some((f) => f.type === 'silence' || f.type === 'forget')) sfx.discord(pl);
        else if (ab.heal) sfx.heal(healSize(ab), pl);
        else if (ab.school === 'ranged' && ab.target === 'enemy' && ab.bonus !== undefined) sfx.bow(fight(pl, e, w.get(ev.target)));
        else if (SPELL.has(ab.school) && (ab.power || ab.target === 'enemy' || ab.target === 'pbaoe')) {
          if (ab.target === 'enemy') fight(pl, e, w.get(ev.target));
          sfx.release(spellCue(ab.school, ab), shape(ab), pl);
        } else if (ab.school === 'melee' && ab.bonus !== undefined) { /* a weapon blow: its hit or miss carries the sound */ }
        else sfx.buff(buffKind(ab), pl);
        break;
      }
      case 'breath':
        if (ev.id === p.id && ev.amount > 0) sfx.catchBreath();
        break;
      case 'heal': {
        if (ev.amount <= 0) break;
        const mine = ev.src === p.id, onMe = ev.id === p.id;
        if (!mine && !onMe) break;
        if (ev.tick) sfx.healTick(place(w.get(ev.id), true) ?? {});
        // someone else's heal lands on the hero; the hero's own heals sound as they are cast
        else if (onMe && !mine) sfx.heal('small');
        break;
      }
      case 'song': {
        if (!ev.reinforced || heardHorn) break;
        const singer = w.get(ev.id);
        if (singer && singer.realm === p.realm && Math.hypot(singer.x - p.x, singer.z - p.z) <= SONG_RADIUS) {
          const pl = place(singer, true);
          if (pl) { sfx.battleHorn(pl); heardHorn = true; }
        }
        break;
      }
      case 'buff':
        if (!heardHearth && ev.ab === 'song_of_the_hearth' && ev.name === HEARTH.name) {
          // A single accent even when one area attack trips several friendly wards.
          const ally = w.get(ev.id);
          const pl = ally?.realm === p.realm && place(ally, ev.id === p.id);
          if (pl) { sfx.hearth(pl); heardHearth = true; }
        } else if (ev.id === p.id && ev.name === 'Stealth') sfx.buff('stealth');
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
      case 'crownTaken':
        // the winner's fanfare, for everyone: the war is won
        sfx.capture(ev.realm, ev.from, p.realm, 0);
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
  // a monster near, out of a fight, now and then: below any fight's voice
  for (const line of idle.update(w)) {
    const e = w.get(line.id);
    if (e) said.push({ line, d: Math.hypot(e.x - p.x, e.z - p.z) });
  }
  // the voices, no more than two at once: the hero's and a boss's first, then the nearest
  for (const { line, d } of gate.pick(said, now)) {
    const e = w.get(line.id)!;
    const dx = e.x - p.x, dz = e.z - p.z;
    const pan = d > 1 ? ((dx * right.x + dz * right.z) / d) * Math.min(1, d / 8) * 0.7 : 0;
    if (line.prio < 0) {
      // an idle call: quieter than a fight's, and the halls ring with it underground
      const far = Math.max(0, d - 45);
      const pl: Place = { vol: 0.85 * voiceLevel(d, line.reach), pan, wet: dungeonAt(p.x, p.z) ? 0.7 : Math.min(0.6, 0.2 + d / 200), delay: far / 343, lp: far > 0 ? Math.max(900, 6000 - far * 40) : undefined, minor: true };
      if (line.noise) sfx.idle(line.noise, pl); else sfx.speak(utterance(line.voice, line.utter), pl);
      continue;
    }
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
    if (pl) sfx.absorbed(fight(pl, w.get(id), w.get(s.target)));
  }
  const found = loot.due(now);
  if (found !== null) sfx.item(found);
  // the hero's cast ended without an event (death, a new zone): don't leave it humming
  if (charging && !p.cast) { charging.stop(); charging = null; }
  // nor a boss's wind-up (it died, or the hero left)
  for (const [id, tone] of windups) {
    if (w.get(id)?.cast) continue;
    tone.stop();
    windups.delete(id);
  }
}
