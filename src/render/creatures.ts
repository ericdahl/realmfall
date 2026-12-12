import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import wolfUrl from '../assets/timber-wolf.glb?url';
import boarUrl from '../assets/wild-boar.glb?url';
import bearUrl from '../assets/moss-bear.glb?url';
import ratUrl from '../assets/river-rat.glb?url';
import spiderUrl from '../assets/cave-spider.glb?url';
import crawlerUrl from '../assets/ice-crawler.glb?url';
import crabUrl from '../assets/shore-crab.glb?url';
import wispUrl from '../assets/will-o-wisp.glb?url';
import faeUrl from '../assets/bog-sprite.glb?url';
import wraithUrl from '../assets/ice-wraith.glb?url';
import harpyUrl from '../assets/storm-harpy.glb?url';
import rotheartUrl from '../assets/rotheart.glb?url';
import treantUrl from '../assets/treant.glb?url';
import wardenUrl from '../assets/grove-warden.glb?url';
import trollUrl from '../assets/frost-troll.glb?url';
import ogreUrl from '../assets/hill-ogre.glb?url';
import giantUrl from '../assets/frost-giant.glb?url';
import jotunUrl from '../assets/rime-jotun.glb?url';
import ghoulUrl from '../assets/ghoul.glb?url';
import skeletonUrl from '../assets/skeleton.glb?url';
import wightUrl from '../assets/barrow-wight.glb?url';
import type { MobDef } from '../game/data';
import type { Entity } from '../game/types';
import type { Rig } from './models';
import { fromZero } from './anim';
import { ModelCache } from './cache';

/**
 * Creatures with a sculpted model, by MobDef variant. Each GLB comes from a script in `art/`
 * and has Idle, Stride, Bite and Fall clips. `tints` dyes a material with one of the
 * creature's colours (the vertex colours carry the pattern), times a brightness that
 * suits that model's paint. `stride` is the ground speed, in metres a second at scale 1,
 * at which the Stride clip plays at normal speed. `glow` makes a tinted material shine in its own
 * colour by that much, and `fade` makes it see-through, for creatures of light and mist.
 */
interface CreatureDef {
  url: string;
  tints: Record<string, [keyof Pick<MobDef, 'color' | 'color2'>, number]>;
  stride: number;
  glow?: Record<string, number>;
  fade?: Record<string, number>;
}
export const CREATURES: Record<string, CreatureDef> = {
  wolf: { url: wolfUrl, tints: { GuardHair: ['color', 2.8], Underfur: ['color2', 1.45] }, stride: 1.65 },
  boar: { url: boarUrl, tints: { Coat: ['color', 2.6], Bristle: ['color2', 3.3] }, stride: 1.3 },
  rat: { url: ratUrl, tints: { Coat: ['color', 3.2], Belly: ['color2', 1.7] }, stride: 2.4 },
  spider: { url: spiderUrl, tints: { Coat: ['color', 2.6], Pattern: ['color2', 1.9] }, stride: 2 },
  ice_crawler: { url: crawlerUrl, tints: { Coat: ['color', 1.15], Pattern: ['color2', 1.5] }, stride: 2 },
  crab: { url: crabUrl, tints: { Coat: ['color', 2.4], Pattern: ['color2', 1.2] }, stride: 1.6 },
  wisp: { url: wispUrl, tints: { Flame: ['color2', 1.2], Core: ['color', 1] }, glow: { Flame: 1.3, Core: 3 }, fade: { Flame: 0.45 }, stride: 1.5 },
  fae: { url: faeUrl, tints: { Skin: ['color', 1], Wing: ['color', 1.2] }, glow: { Skin: 0.55, Wing: 0.9 }, fade: { Wing: 0.4 }, stride: 1.5 },
  wraith: { url: wraithUrl, tints: { Robe: ['color', 0.85], Rag: ['color2', 1], Eyes: ['color2', 1] }, glow: { Robe: 0.25, Rag: 0.4, Eyes: 4 }, fade: { Robe: 0.72, Rag: 0.6 }, stride: 1.4 },
  harpy: { url: harpyUrl, tints: { Feather: ['color', 2.8], Pale: ['color2', 1] }, stride: 1.8 },
  rotheart: { url: rotheartUrl, tints: { Bark: ['color', 3], Leaf: ['color2', 2.1] }, stride: 1.2 },
  treant: { url: treantUrl, tints: { Bark: ['color', 2.6], Leaf: ['color2', 1.9], Eyes: ['color2', 1] }, glow: { Eyes: 3 }, stride: 1.2 },
  grove_warden: { url: wardenUrl, tints: { Bark: ['color', 3.4], Leaf: ['color2', 1.4], Eyes: ['color2', 1], Ward: ['color2', 1] }, glow: { Eyes: 3, Ward: 1.5 }, stride: 1.2 },
  troll: { url: trollUrl, tints: { Skin: ['color', 1.9], Cloth: ['color2', 2.2] }, stride: 1.3 },
  ogre: { url: ogreUrl, tints: { Skin: ['color', 1.9], Cloth: ['color2', 2.4] }, stride: 1.3 },
  giant: { url: giantUrl, tints: { Skin: ['color', 1.8], Cloth: ['color2', 1.3] }, stride: 1.2 },
  rime_jotun: { url: jotunUrl, tints: { Skin: ['color2', 2.2], Cloth: ['color2', 1.3], Ice: ['color', 1.5] }, glow: { Ice: 0.45 }, stride: 1.2 },
  ghoul: { url: ghoulUrl, tints: { Skin: ['color', 1.9], Cloth: ['color2', 2.6] }, stride: 1.6 },
  skeleton: { url: skeletonUrl, tints: { Bone: ['color', 1.05], Rag: ['color2', 2.4], Eyes: ['color', 1] }, glow: { Eyes: 2.5 }, stride: 1.5 },
  wight: { url: wightUrl, tints: { Bone: ['color', 1.05], Rag: ['color2', 2.2], Eyes: ['color2', 2] }, glow: { Eyes: 3 }, stride: 1.4 },
  bear: { url: bearUrl, tints: { Coat: ['color', 3.6], Moss: ['color2', 1.7] }, stride: 1.5 },
};

async function loadCreature(variant: string) {
  const { scene, animations } = await new GLTFLoader().loadAsync(CREATURES[variant].url);
  fromZero(animations);
  function clip(name: string) {
    const result = THREE.AnimationClip.findByName(animations, name);
    if (!result) throw new Error(`Missing ${variant} animation: ${name}`);
    return result;
  }
  const height = new THREE.Box3().setFromObject(scene).max.y;
  return { variant, scene, height, howl: variant === 'wolf' ? clip('Howl') : undefined, idle: clip('Idle'), stride: clip('Stride'), bite: clip('Bite'), fall: clip('Fall') };
}
export type CreatureAsset = Awaited<ReturnType<typeof loadCreature>>;

/** Every creature model, loaded once, by variant. */
export const creatureAssets = new ModelCache(loadCreature, 'creature model');

// Cache dyed materials by coat so packs share geometry and materials but pose independently.
const coats = new Map<string, THREE.MeshStandardMaterial>();
function tint(material: THREE.MeshStandardMaterial, color: string, brightness: number, glow = 0, fade = 1) {
  const key = `${material.uuid}${color}`;
  let dyed = coats.get(key);
  if (!dyed) {
    dyed = material.clone();
    dyed.color.set(color).multiplyScalar(brightness);
    if (glow) dyed.emissive.set(color).multiplyScalar(glow);
    if (fade < 1) {
      dyed.transparent = true;
      dyed.opacity = fade;
      dyed.depthWrite = false;
    }
    coats.set(key, dyed);
  }
  return dyed;
}

/** The two root lips have the chest as their common parent and move with its slam. */
function heartwoodPose(body: THREE.Group) {
  const left = body.getObjectByName('LeftLip')!, right = body.getObjectByName('RightLip')!;
  const restLeft = left.position.clone(), restRight = right.position.clone();
  const outward = restLeft.clone().sub(restRight).normalize();
  let core: THREE.SkinnedMesh | undefined;
  body.traverse(node => {
    if (node instanceof THREE.SkinnedMesh && node.material.name === 'Heartwood') core = node;
  });
  if (!core) throw new Error('Rotheart is missing its heartwood');
  const mesh = core;
  const calm = tint(mesh.material as THREE.MeshStandardMaterial, '#db803b', 1, .24);
  const hot = tint(mesh.material as THREE.MeshStandardMaterial, '#ffa94b', 1, .72);
  mesh.material = calm;
  let opening = 0;
  return (enraged: boolean, dt: number) => {
    mesh.material = enraged ? hot : calm;
    opening = THREE.MathUtils.damp(opening, enraged ? .085 : 0, 6, dt);
    left.position.copy(restLeft).addScaledVector(outward, opening);
    right.position.copy(restRight).addScaledVector(outward, -opening);
  };
}

export function buildCreature(e: Entity, asset: CreatureAsset): Rig {
  const def = CREATURES[asset.variant];
  const body = clone(asset.scene) as THREE.Group;
  body.traverse(node => {
    if (!(node instanceof THREE.SkinnedMesh)) return;
    node.castShadow = true;
    node.geometry.userData.shared = true;
    const material = node.material as THREE.MeshStandardMaterial;
    const dye = def.tints[material.name];
    if (dye) node.material = tint(material, e.mob![dye[0]], dye[1], def.glow?.[material.name], def.fade?.[material.name]);
  });
  const heartwood = asset.variant === 'rotheart' ? heartwoodPose(body) : undefined;
  const mixer = new THREE.AnimationMixer(body);
  const idle = mixer.clipAction(asset.idle), stride = mixer.clipAction(asset.stride);
  const bite = mixer.clipAction(asset.bite), fall = mixer.clipAction(asset.fall);
  const howl = asset.howl && mixer.clipAction(asset.howl);
  for (const once of howl ? [bite, fall, howl] : [bite, fall]) {
    once.setLoop(THREE.LoopOnce, 1);
    once.clampWhenFinished = true;
  }
  const phase = (e.id * 0.618034) % 1;
  let current = idle;
  idle.play();
  idle.time = phase * idle.getClip().duration;
  const root = new THREE.Group();
  root.add(body);
  root.scale.setScalar(e.scale);

  // A charger paws the ground in place, then holds the crouch at the start of its gore with its
  // head down while it aims, runs flat out, and stands still while winded.
  const crouch = 2 / 24;
  let aiming = false;
  function updatePose(dt: number, moved: number, dead: boolean, swingT: number) {
    const speed = moved / Math.max(dt * e.scale, 0.001);
    const charge = dead ? undefined : e.charge?.stage;
    const next = dead ? fall : howl && (e.cast?.ab === 'greyjaw_call' || e.cast?.ab === 'pack_howl' || e.cast?.ab === 'hunters_mark') ? howl
      : charge === 'windup' ? stride : charge === 'aim' ? bite : charge === 'rush' ? stride : charge === 'winded' ? idle
      : swingT < bite.getClip().duration ? bite : speed > 0.12 ? stride : idle;
    const aim = charge === 'aim';
    if (next !== current || (next === bite && swingT === 0 && !aim) || aim !== aiming) {
      next.reset().play();
      if (next === stride) next.time = phase * stride.getClip().duration;
      if (aim) { next.time = crouch; next.timeScale = 0; } else bite.timeScale = 1;
      if (next !== current) next.crossFadeFrom(current, next === bite ? 0.06 : 0.12, false);
      current = next;
      aiming = aim;
    }
    stride.timeScale = charge === 'windup' ? 0.5 : charge === 'rush' ? 2.7 : THREE.MathUtils.clamp(speed / def.stride, 0.4, 2.7);
    mixer.update(dt);
    heartwood?.(!!e.enraged, dt);
  }

  return { root, body, legs: [], arms: [], height: asset.height * e.scale, kind: 'quadruped',
    phase, swingT: 9, castT: 0, casting: null, dieT: -1, updatePose };
}
