/**
 * The player's gear, shown on their body. No new meshes: each costume material the hero wears is
 * cloned once and given a small shader patch, and the patch works out which slot a point of the
 * body belongs to from the bones that move it (the head's from the helm, the arms' from the
 * gloves...). So changing one piece changes only that part of the body, and changing gear only
 * sets uniforms; nothing is rebuilt.
 *
 * - Tier 0 (levels 1–5) is plain and a little dulled; tier 1 the costume as sculpted; tier 2 adds a
 *   band of trim in the realm's colour (the brow, the collar and belt, the cuffs, the knees, the boot
 *   tops); tier 3 richer: plate and chain go brighter and smoother, leather and cloth a deeper dye.
 * - A Superior piece catches a thin edge of light in the Superior colour; an Artifact pulses slowly
 *   and faintly in the Artifact colour.
 * - An Artifact weapon glows along its head or blade, and the hero's swing arc takes its colour.
 */
import * as THREE from 'three';
import { RARITY_HEX, type GearLook, type Slot } from '../game/items';
import { closedGloves, maskHands } from './race';

/** The armour slots in the order the shader's arrays hold them. */
export const ARMOUR: readonly Slot[] = ['helm', 'chest', 'legs', 'hands', 'feet'];
const HELM = 0, CHEST = 1, LEGS = 2, HANDS = 3, FEET = 4;

/** Which armour slot dresses the part of the body a bone moves. */
export function slotOfBone(name: string): number {
  if (/^(Head|Neck)/.test(name)) return HELM;
  if (/^(UpperArm|Forearm|Hand|Finger|Thumb)/.test(name)) return HANDS;
  if (/^(Thigh|Shin|Knee)/.test(name)) return LEGS;
  if (/^(Foot|Toe)/.test(name)) return FEET;
  return CHEST;
}

/** Per slot: how dulled (tier 0), how rich (tier 3), how much realm trim (tier 2+), Superior edge, Artifact pulse. */
export interface SlotFinish { dull: number; rich: number; trim: number; edge: number; pulse: number }

/** Only an Artifact changes a weapon's finish. Armour also uses level bands and Superior edges. */
export function sameFinish(slot: Slot, current: GearLook, candidate: GearLook) {
  const a = current[slot], b = candidate[slot];
  const first = finishOf(a.tier, a.rarity), second = finishOf(b.tier, b.rarity);
  return first.pulse === second.pulse && (slot === 'weapon' || (a.tier === b.tier && first.edge === second.edge));
}

export function finishOf(tier: number, rarity: number): SlotFinish {
  return {
    dull: tier <= 0 ? 1 : 0,
    rich: tier >= 3 ? 1 : 0,
    trim: tier >= 2 ? 1 : 0,
    edge: rarity === 2 ? 1 : 0,
    pulse: rarity >= 3 ? 1 : 0,
  };
}

const SUPERIOR = new THREE.Color(RARITY_HEX[2]);
const ARTIFACT = new THREE.Color(RARITY_HEX[3]);

/** The swing arc of an Artifact weapon: a touch of the Artifact colour over the arc it would cut. */
export function artifactArc(tint: string): string {
  return '#' + new THREE.Color(tint).lerp(ARTIFACT, 0.35).getHexString();
}

/** Materials on the hero model that are never gear: skin and eyes. */
const BARE = new Set(['Skin', 'EyeWhite', 'Iris', 'Hair', 'String']);
/** What on a weapon glows for an Artifact: its metal, gem or finial, not its haft. */
const BLADE = /steel|iron|blade|metal|finial|gem|quartz|gold|plate/i;

/** One clock for every pulse, so all Artifacts breathe together. */
const clock = { value: 0 };
export function tickGear(seconds: number) { clock.value = seconds; }

interface GearUniforms {
  gearA: { value: THREE.Vector4[] };
  gearP: { value: number[] };
  gearBand: { value: number[] };
  gearZone: { value: number[] };
  gearRealm: { value: THREE.Color };
  gearMetal: { value: number };
  gearSuperior: { value: THREE.Color };
  gearArtifact: { value: THREE.Color };
  gearClock: { value: number };
  gearWeapon: { value: number };
  gearRigidBand: { value: number };
}

const VERTEX_PARS = /* glsl */`
uniform vec4 gearA[5];
uniform float gearP[5];
uniform float gearBand[5];
uniform float gearRigidBand;
#ifdef GEAR_HANDS
attribute float raceMask;
varying float vBareHands;
#endif
#ifdef USE_SKINNING
uniform float gearZone[GEAR_BONES];
#endif
varying vec4 vGearA;
varying float vGearP;
varying float vGearBand;
varying float vGearMask;
`;

const VERTEX = /* glsl */`
#ifdef GEAR_HANDS
  vBareHands = raceMask;
#endif
#ifdef GEAR_WEAPON
  vGearA = vec4(0.0); vGearP = 0.0; vGearBand = 0.0; vGearMask = 1.0;
#elif defined(USE_SKINNING)
  {
    vGearA = vec4(0.0); vGearP = 0.0; vGearBand = 0.0; vGearMask = 1.0;
    float gy = (bindMatrix * vec4(position, 1.0)).y;
    for (int k = 0; k < 4; k++) {
      float w = skinWeight[k];
      int s = int(gearZone[int(skinIndex[k])] + 0.5);
      vGearA += w * gearA[s];
      vGearP += w * gearP[s];
      vGearBand += w * (1.0 - smoothstep(0.022, 0.03, abs(gy - gearBand[s])));
    }
  }
#elif defined(GEAR_CAPE)
  // a cape or mantle hung from the back: part of the chest piece, without a band of trim
  vGearA = gearA[1]; vGearP = gearP[1]; vGearBand = 0.0; vGearMask = 1.0;
#else
  // headgear held by the head bone: the cap above the brow is the helm, the face below it is not
  vGearA = gearA[0]; vGearP = gearP[0];
  vGearBand = 1.0 - smoothstep(0.014, 0.02, abs(position.y - gearRigidBand));
  vGearMask = smoothstep(gearRigidBand - 0.02, gearRigidBand, position.y);
#endif
`;

const FRAGMENT_PARS = /* glsl */`
uniform vec3 gearRealm;
uniform float gearMetal;
uniform vec3 gearSuperior;
uniform vec3 gearArtifact;
uniform float gearClock;
uniform float gearWeapon;
#ifdef GEAR_HANDS
varying float vBareHands;
#endif
varying vec4 vGearA;
varying float vGearP;
varying float vGearBand;
varying float vGearMask;
`;

const COLOUR = /* glsl */`
#ifndef GEAR_WEAPON
  {
    vec3 c = diffuseColor.rgb;
    float m = vGearMask;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Keep the painted details visible on plain gear while leaving the first upgrade richer.
    vec3 plain = mix(c, vec3(l), 0.4) * 0.88;
    // Fitted hair and hands share gear materials. Retain their original shading.
    #ifdef GEAR_HAIR
      plain = mix(c, vec3(l), 0.65) * 0.7;
    #elif defined(GEAR_HANDS)
      plain = mix(plain, mix(c, vec3(l), 0.65) * 0.7, vBareHands);
    #endif
    c = mix(c, plain, vGearA.x * m);
    // tier 3: brighter metal, or a deeper dye
    vec3 rich = gearMetal > 0.5 ? c * 1.18 : pow(c, vec3(1.3)) * 1.05;
    c = mix(c, rich, vGearA.y * m);
    // tier 2 and up: a band of the realm's colour
    c = mix(c, gearRealm * (0.55 + 0.6 * l), clamp(vGearA.z * vGearBand, 0.0, 1.0) * 0.85);
    diffuseColor.rgb = c;
  }
#endif
`;

const FINISH = /* glsl */`
#ifndef GEAR_WEAPON
  {
    float r = vGearA.y * vGearMask * gearMetal;
    metalnessFactor = mix(metalnessFactor, max(metalnessFactor, 0.35), r);
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.6, r);
  }
#endif
`;

const GLOW = /* glsl */`
  {
    float beat = 0.5 + 0.5 * sin(gearClock * 2.0);
#ifdef GEAR_WEAPON
    totalEmissiveRadiance += gearArtifact * gearWeapon * (0.12 + 0.22 * beat);
#else
    float rim = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 4.0);
    totalEmissiveRadiance += gearSuperior * rim * 0.22 * vGearA.w * vGearMask;
    totalEmissiveRadiance += gearArtifact * vGearP * vGearMask * (0.006 + 0.016 * beat + rim * 0.14 * beat);
#endif
  }
`;

function patch(m: THREE.MeshStandardMaterial, u: GearUniforms, defines: Record<string, string | number>) {
  m.defines = { ...(m.defines ?? {}), GEAR: '', ...defines };
  m.customProgramCacheKey = () => `gear:${JSON.stringify(defines)}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${VERTEX}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${FINISH}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${GLOW}`);
  };
  m.userData.gear = u;
  m.needsUpdate = true;
}

/** Sets the uniforms for a look. */
function apply(u: GearUniforms, look: GearLook) {
  ARMOUR.forEach((s, i) => {
    const f = finishOf(look[s].tier, look[s].rarity);
    u.gearA.value[i].set(f.dull, f.rich, f.trim, f.edge);
    u.gearP.value[i] = f.pulse;
  });
  u.gearWeapon.value = look.weapon.rarity >= 3 ? 1 : 0;
}

/**
 * Dresses a hero model for gear: clones its costume materials once, patches them, and returns a
 * function that shows a look, plus whether its weapon is an Artifact (for the swing arc).
 * `held` is the weapon mesh in the hero's hand.
 */
export function dressForGear(body: THREE.Object3D, held: string | null, realm: string, metal: boolean) {
  const skinned = (() => {
    let s: THREE.SkinnedMesh | undefined;
    body.traverse((n) => { if (!s && (n as THREE.SkinnedMesh).isSkinnedMesh) s = n as THREE.SkinnedMesh; });
    return s;
  })();
  const bones = skinned?.skeleton.bones ?? [];
  const zone = bones.map((b) => slotOfBone(b.name));
  // where each slot's trim sits on the body, in the skeleton's bind pose
  const at = (name: string) => {
    const i = bones.findIndex((b) => b.name === name || b.name === `${name}_R`);
    if (i < 0 || !skinned) return 0;
    return new THREE.Matrix4().copy(skinned.skeleton.boneInverses[i]).invert().elements[13];
  };
  // the brow, the belt, the knee, the cuff and the top of the boot
  const band = [at('Head') + 0.2, at('Hips') + 0.08, at('Shin'), at('Hand') + 0.07, at('Foot') + 0.15];

  const u: GearUniforms = {
    gearA: { value: ARMOUR.map(() => new THREE.Vector4()) },
    gearP: { value: ARMOUR.map(() => 0) },
    gearBand: { value: band },
    gearZone: { value: zone.length ? zone : [CHEST] },
    gearRealm: { value: new THREE.Color(realm) },
    gearMetal: { value: metal ? 1 : 0 },
    gearSuperior: { value: SUPERIOR },
    gearArtifact: { value: ARTIFACT },
    gearClock: clock,
    gearWeapon: { value: 0 },
    gearRigidBand: { value: 0 },
  };
  const made = new Map<string, THREE.Material>();
  const head = body.getObjectByName('Head');
  const gloved = head?.children.some(child => closedGloves(child.name));
  const dress = (m: THREE.Material, kind: 'body' | 'head' | 'cape' | 'weapon', mesh: THREE.Mesh): THREE.Material => {
    const std = m as THREE.MeshStandardMaterial;
    if (!std.isMeshStandardMaterial || BARE.has(std.name)) return m;
    if (kind === 'weapon' && !BLADE.test(std.name)) return m;
    const hands = kind === 'body' && !gloved && maskHands(mesh as THREE.SkinnedMesh);
    const key = `${kind}|${hands}|${m.uuid}`;
    let out = made.get(key);
    if (!out) {
      const c = std.clone();
      if (kind === 'head') {
        // the brow, two-thirds of the way up the head mesh
        mesh.geometry.computeBoundingBox();
        const bb = mesh.geometry.boundingBox!;
        u.gearRigidBand.value = bb.min.y + (bb.max.y - bb.min.y) * 0.62;
      }
      const defines: Record<string, string | number> = ({ body: { GEAR_BONES: Math.max(1, zone.length) }, head: {}, cape: { GEAR_CAPE: '' }, weapon: { GEAR_WEAPON: '' } } as Record<string, Record<string, string | number>>)[kind];
      if (hands) defines.GEAR_HANDS = '';
      if (mesh.name === 'BraidedHead' || mesh.name === 'BraidedBeard') defines.GEAR_HAIR = '';
      patch(c, u, defines);
      out = c;
      made.set(key, out);
    }
    return out;
  };
  body.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh) return;
    let kind: 'body' | 'head' | 'cape' | 'weapon' | null = null;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) kind = 'body';
    else if (held && (mesh.name === held || mesh.parent?.name === held)) kind = 'weapon';
    else kind = riddenBy(mesh);
    if (!kind || !mesh.visible) return;
    const k = kind;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => dress(m, k, mesh)) : dress(mesh.material, k, mesh);
  });
  return (look: GearLook) => apply(u, look);
}

/** What a rigid mesh is by the bone it rides on: headgear on the head, a cape on the back; weapons and shields in the hands are neither. */
function riddenBy(o: THREE.Object3D): 'head' | 'cape' | null {
  for (let p = o.parent; p; p = p.parent) {
    if (!(p as THREE.Bone).isBone) continue;
    if (/^(Head|Neck)/.test(p.name)) return 'head';
    if (/^(Cape|Chest|Spine)/.test(p.name) && /Cape|Mantle|Tatters|Pauldrons/.test(o.name)) return 'cape';
    return null;
  }
  return null;
}
