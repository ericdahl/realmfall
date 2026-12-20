import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import hunterUrl from '../assets/hunter.glb?url';
import clericUrl from '../assets/cleric.glb?url';
import yeomanUrl from '../assets/yeoman.glb?url';
import huskarlUrl from '../assets/huskarl.glb?url';
import wizardUrl from '../assets/wizard.glb?url';
import druidUrl from '../assets/druid.glb?url';
import cutthroatUrl from '../assets/cutthroat.glb?url';
import thornguardUrl from '../assets/thornguard.glb?url';
import rangerUrl from '../assets/ranger.glb?url';
import runecarverUrl from '../assets/runecarver.glb?url';
import nightwolfUrl from '../assets/nightwolf.glb?url';
import seerUrl from '../assets/seer.glb?url';
import shadeUrl from '../assets/shade.glb?url';
import minstrelUrl from '../assets/minstrel.glb?url';
import bardUrl from '../assets/bard.glb?url';
import skaldUrl from '../assets/skald.glb?url';
import heroUrl from '../assets/hero.glb?url';
import mistweaverUrl from '../assets/mistweaver.glb?url';
import wardenUrl from '../assets/keep-warden.glb?url';
import { berserkIntensity, CLASSES, RUN_SPEED, type WeaponKind } from '../game/data';
import type { Entity } from '../game/types';
import { attachCompanyBadge } from './companyBadge';
import { attachGuard, dressSinger, dressTownNpc, lookOf, weaponNode, type Look, type Rig } from './models';
import { bowDraw } from './bow';
import { shade } from './palette';
import { heroScale, raceBody, raceHeight, shapeHero } from './race';
import { berserkLean, fromZero } from './anim';
import { contactTime } from './contact';
import { ModelCache } from './cache';
import { artifactArc, dressForGear, tickGear } from './gear';
import { REALM_DEFS } from '../game/geo';
import type { GearLook } from '../game/items';

/** Bones the legs layer animates; every other bone belongs to the upper body. */
const LOWER = /^(Hips|Thigh_|Shin_|Foot_)/;
/** Meshes the realm weapon tickets add to the models, named after the weapon. */
const REALM_GEAR_OF: Partial<Record<WeaponKind, string>> = { spear: 'Spear', halberd: 'Halberd', greatsword: 'Greatsword', greataxe: 'Greataxe' };
export const REALM_GEAR = ['Spear', 'Halberd', 'Greatsword', 'Greataxe'] as const;
/** Stand-ins for a realm weapon on a model without its mesh, nearest first. */
const KIN: Partial<Record<WeaponKind, string[]>> = { spear: ['Staff', 'Sword'], halberd: ['Staff', 'Axe', 'Sword'], greatsword: ['Sword', 'Axe'], greataxe: ['Axe', 'Sword'] };
const GEAR_WEAPONS = ['Sword', 'Axe', 'Mace', 'Staff', 'Dagger', 'Bow'];

/** Gear meshes in the shared GLB, shown or hidden per hero. */
/** Monsters that are people too, drawn with the hero model in their own costume (MobDef.look.wear). */
export const FOLK: ReadonlySet<string> = new Set(['brigand', 'brigand_archer', 'brigand_shieldman', 'brigand_chief', 'cultist', 'grave_caller', 'bone_piper', 'fallen', 'oathbreaker', 'mist_sentinel', 'mist_archer', 'mist_seer',
  'wrecker', 'wreck_lookout', 'drowned_legionary', 'ash_priest', 'cinder_acolyte']);
export const GEAR = ['Robe', 'Hair', 'Beard', 'Helm', 'Crown', 'Hood', 'Hat', 'Cape', 'Sword', 'Dagger', 'Axe', 'Mace', 'Staff', 'Bow', 'Shield',
  'Mask', 'Mantle', 'Quiver', 'Tatters', 'Pauldrons', 'Lantern'] as const;
/** Every mesh shown or hidden per hero: the shared gear, and realm weapons on the models that have them. */
const TOGGLED: readonly string[] = [...GEAR, ...REALM_GEAR];

const MODELS = {
  hunter: { url: hunterUrl, height: 1.84 },
  cleric: { url: clericUrl, height: 1.82 },
  yeoman: { url: yeomanUrl, height: 1.84 },
  huskarl: { url: huskarlUrl, height: 1.91 },
  wizard: { url: wizardUrl, height: 1.84 },
  druid: { url: druidUrl, height: 1.82 },
  cutthroat: { url: cutthroatUrl, height: 1.82 },
  thornguard: { url: thornguardUrl, height: 1.85 },
  ranger: { url: rangerUrl, height: 1.83 },
  runecarver: { url: runecarverUrl, height: 1.85 },
  nightwolf: { url: nightwolfUrl, height: 1.84 },
  seer: { url: seerUrl, height: 1.82 },
  shade: { url: shadeUrl, height: 1.82 },
  minstrel: { url: minstrelUrl, height: 1.84 },
  bard: { url: bardUrl, height: 1.83 },
  skald: { url: skaldUrl, height: 1.88 },
  shared: { url: heroUrl, height: 2.05 },
  mistweaver: { url: mistweaverUrl, height: 1.83 },
  warden: { url: wardenUrl, height: 1.86 },
};
export type HeroModel = keyof typeof MODELS;

export function heroModel(e: Entity): HeroModel {
  // keep lords wear the shared model, which has their crown
  if (e.kind === 'lord') return 'shared';
  return e.cls && Object.hasOwn(MODELS, e.cls) ? e.cls as HeroModel : 'shared';
}

function split(clip: THREE.AnimationClip, lower: boolean) {
  const tracks = clip.tracks.filter((t) => LOWER.test(t.name.split('.')[0]) === lower);
  return new THREE.AnimationClip(`${clip.name}${lower ? 'Lower' : 'Upper'}`, clip.duration, tracks);
}

async function loadHero(model: HeroModel) {
  const { url, height } = MODELS[model];
  const { scene, animations } = await new GLTFLoader().loadAsync(url);
  fromZero(animations);
  const clip = (name: string) => {
    const c = THREE.AnimationClip.findByName(animations, name);
    if (!c) throw new Error(`Missing hero animation: ${name}`);
    return c;
  };
  const idle = clip('Idle'), run = clip('Run');
  return {
    scene, height,
    guards: new Map(['Halberd', 'Greatsword', 'Greataxe'].map(name => [
      name, THREE.AnimationClip.findByName(animations, name === 'Halberd' ? 'PolearmGuard' : 'HeavyGuard'),
    ])),
    strikes: new Map(Object.entries({ Spear: 'Thrust', Halberd: 'Sweep', Greatsword: 'DiagonalCut', Greataxe: 'OverheadChop' })
      .map(([name, attack]) => [name, THREE.AnimationClip.findByName(animations, attack)])),
    lower: { idle: split(idle, true), run: split(run, true) },
    upper: { idle: split(idle, false), run: split(run, false), swing: clip('Swing'), cast: clip('Cast'), aim: clip('Aim'), shoot: clip('Shoot') },
    die: clip('Die'),
  };
}
export type HeroAsset = Awaited<ReturnType<typeof loadHero>>;

/** Every hero model, loaded once and shared by the game and the creation screen. */
export const heroAssets = new ModelCache(loadHero, 'hero model');
export const HERO_MODELS = Object.keys(MODELS) as HeroModel[];

/**
 * The gear mesh for a held weapon: its own once the model has one (a realm weapon's mesh is named
 * after it, 'Halberd'), else the nearest kin the model has, else the model's own weapon, so a hero
 * is never left empty-handed.
 */
export function weaponGear(L: Look, has: (name: string) => boolean): string | null {
  const own = L.grip && REALM_GEAR_OF[L.grip];
  const drawn = weaponNode(L.weapon);
  for (const name of [own, ...(L.grip ? KIN[L.grip] ?? [] : []), drawn]) if (name && has(name)) return name;
  return GEAR_WEAPONS.find(has) ?? drawn;
}

/** Which gear a look shows: the weapon, shield, headgear (hair under hats and crowns), cape and a robe for cloth. */
export function gearFor(e: Entity, L: Look, has: (name: string) => boolean = () => true): Set<string> {
  const on = new Set<string>();
  const weapon = L.weapon === 'none' ? null : weaponGear(L, has);
  if (weapon) on.add(weapon);
  if (L.shield) on.add('Shield');
  if (L.cape) on.add('Cape');
  const head = { helm: 'Helm', hood: 'Hood', hat: 'Hat', crown: 'Crown', none: '' }[L.helm];
  if (head) on.add(head);
  if (L.helm === 'none' || L.helm === 'hat' || L.helm === 'crown') on.add('Hair');
  // Some heroes wear a beard. It follows the name, so a hero keeps the same face.
  let h = 0;
  for (const ch of e.name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  if ((h >>> 0) % 100 < 45) on.add('Beard');
  if (e.cls && CLASSES[e.cls].armor === 'cloth') on.add('Robe');
  // monster casters go robed and hooded
  if (e.mob?.caster) { on.add('Robe'); on.add('Hood'); on.delete('Hair'); }
  for (const piece of L.wear ?? []) on.add(piece);
  if (on.has('Mask')) on.delete('Beard');
  return on;
}

/** Shine by armour type: plate gleams, chain less, leather and cloth not at all. */
const FINISH = { plate: [0.3, 0.45], chain: [0.2, 0.6], leather: [0, 0.8], cloth: [0, 0.95] } as const;

function dyes(L: Look): Record<string, string> {
  return {
    Armor: L.body, ArmorDark: shade(L.body, 0.6), Trim: L.trim, Skin: L.skin, Hair: L.hair,
    Hood: shade(L.trim, 0.55), Hat: shade(L.trim, 0.5), Cape: shade(L.cape ?? L.trim, 0.8), Gem: L.trim,
  };
}

/**
 * Builds a hero's rig. With `gear` (the player's own hero, and its preview) the costume shows what
 * is worn: `rig.dress(look)` changes it without a rebuild.
 */
export function buildHero(e: Entity, asset: HeroAsset, partySlot?: number, gear?: GearLook): Rig {
  const L = lookOf(e);
  const body = clone(asset.scene) as THREE.Group;
  const shown = gearFor(e, L, (name) => !!body.getObjectByName(name));
  const held = L.weapon === 'none' ? null : weaponGear(L, (name) => !!body.getObjectByName(name));
  const colours = dyes(L);
  const armor = e.mob ? (L.helm === 'helm' ? 'plate' : 'leather') : e.cls ? CLASSES[e.cls].armor : 'cloth';
  const [metalness, roughness] = FINISH[armor];
  const dyed = new Map<string, THREE.MeshStandardMaterial>();
  body.traverse((node) => {
    if (!(node as THREE.Mesh).isMesh) return;
    const mesh = node as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.geometry.userData.shared = true;
    if (TOGGLED.includes(mesh.name) || TOGGLED.includes(mesh.parent?.name ?? '')) {
      mesh.visible = shown.has(mesh.name) || shown.has(mesh.parent?.name ?? '');
    }
    const recolour = (m: THREE.Material) => {
      const std = m as THREE.MeshStandardMaterial;
      const colour = colours[std.name];
      if (!colour) return std;
      let out = dyed.get(std.name);
      if (!out) {
        out = std.clone();
        out.color.set(colour);
        if (std.name === 'Armor' || std.name === 'ArmorDark') { out.metalness = metalness; out.roughness = roughness; }
        if (std.name === 'Gem') out.emissive.set(colour).multiplyScalar(0.8);
        dyed.set(std.name, out);
      }
      return out;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(recolour) : recolour(mesh.material);
  });

  const dressed = gear ? dressForGear(body, held, REALM_DEFS[e.realm]?.color ?? '#c9a24a', metalness > 0.1) : undefined;

  const draw = bowDraw(body);
  const mixer = new THREE.AnimationMixer(body);
  const act = (c: THREE.AnimationClip, once = false) => {
    const a = mixer.clipAction(c);
    if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    return a;
  };
  const lower = { idle: act(asset.lower.idle), run: act(asset.lower.run) };
  const guard = held && asset.guards.get(held);
  const strike = (held && asset.strikes.get(held)) || asset.upper.swing;
  const upper = {
    idle: act(guard || asset.upper.idle), run: act(guard || asset.upper.run), swing: act(strike, true),
    cast: act(asset.upper.cast), aim: act(asset.upper.aim), shoot: act(asset.upper.shoot, true),
  };
  const die = act(asset.die, true);
  let legs = lower.idle, arms = upper.idle, dying = false;
  legs.play();
  arms.play();
  const fade = (from: THREE.AnimationAction, to: THREE.AnimationAction, t: number, restart = false) => {
    if (from === to && !restart) return to;
    to.reset().play();
    if (from !== to) to.crossFadeFrom(from, t, false);
    return to;
  };

  const root = new THREE.Group();
  root.add(body);
  const race = raceBody(e);
  const chest = body.getObjectByName('Chest');
  dressTownNpc(e, body, chest);
  dressSinger(e, body, chest);
  attachCompanyBadge(partySlot, body, chest);
  const lean = shapeHero(e, body, L.skin);
  const beforeRage = e.cls === 'huskarl' && chest ? chest.quaternion.clone() : undefined;
  let leaning = false;
  const scale = heroScale(e, race);
  root.scale.setScalar(scale * race.size);
  let lastX = e.x, lastZ = e.z, lastSwing = 9;

  const rig: Rig = {
    root, body, legs: [], arms: [], height: asset.height * scale * raceHeight(race), kind: 'humanoid', phase: 0,
    contactTime: contactTime(strike.name),
    swingT: 9, castT: 0, casting: null, dieT: -1, bow: L.weapon === 'bow', cape: undefined,
    guard: attachGuard(root, held, L.shield),
    dress: dressed && ((look) => {
      dressed(look);
      rig.arcTint = look.weapon.rarity >= 3 ? artifactArc : undefined;
    }),
    updatePose(dt, moved, dead, swingT) {
      if (dressed) tickGear(performance.now() / 1000);
      if (leaning) {
        chest!.quaternion.copy(beforeRage!);
        leaning = false;
      }
      lean?.(false);
      // Running backwards plays the stride in reverse.
      const dx = e.x - lastX, dz = e.z - lastZ;
      lastX = e.x; lastZ = e.z;
      const back = dx * Math.cos(e.facing) + dz * Math.sin(e.facing) < -0.001;
      const speed = moved / Math.max(dt, 1e-3) / (scale * raceHeight(race));
      if (dead) {
        if (!dying) {
          dying = true;
          die.reset().play();
          legs.fadeOut(0.1);
          arms.fadeOut(0.1);
        }
        mixer.update(dt);
        lean?.(true);
        draw?.(false);
        return;
      }
      if (dying) {
        dying = false;
        die.stop();
        legs = fade(legs, lower.idle, 0.01, true);
        arms = fade(arms, upper.idle, 0.01, true);
      }
      const running = speed > 0.5;
      legs = fade(legs, running ? lower.run : lower.idle, 0.15);
      const stride = THREE.MathUtils.clamp(speed / RUN_SPEED, 0.5, 1.6) * (back ? -1 : 1);
      lower.run.timeScale = stride;
      if (upper.run !== upper.idle) upper.run.timeScale = stride;

      const swung = swingT < lastSwing;
      lastSwing = swingT;
      let next: THREE.AnimationAction;
      if (rig.casting) next = rig.bow ? upper.aim : upper.cast;
      else if (swingT < (rig.bow ? upper.shoot : upper.swing).getClip().duration) next = rig.bow ? upper.shoot : upper.swing;
      else next = running ? upper.run : upper.idle;
      arms = fade(arms, next, next === upper.swing || next === upper.shoot ? 0.05 : 0.15, swung && (next === upper.swing || next === upper.shoot));
      mixer.update(dt);
      lean?.(true);
      if (beforeRage && chest && next === upper.swing && rig.contactTime && e.effects.some(f => f.stat === 'berserk')) {
        beforeRage.copy(chest.quaternion);
        chest.rotateZ(berserkLean(arms.time, rig.contactTime, strike.duration, berserkIntensity(e)));
        leaning = true;
      }
      draw?.(next === upper.aim);
    },
  };
  if (gear) rig.dress!(gear);
  return rig;
}
