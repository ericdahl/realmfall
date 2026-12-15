/** Procedural low-poly models for every creature and person, with simple keyframe-free animation. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attachCompanyBadge } from './companyBadge';
import { ramRig, wagonRig } from './engines';
import { mat, C, shade } from './palette';
import type { Entity } from '../game/types';
import { REALM_DEFS } from '../game/geo';
import { CLASSES, type WeaponKind } from '../game/data';
import { loadout } from '../game/stats';
import type { GearLook } from '../game/items';
import { heroScale, raceBody, raceHeight, shapeBlocks } from './race';

const gcache = new Map<string, THREE.BufferGeometry>();
function box(w: number, h: number, d: number, oy = 0, ox = 0, oz = 0) {
  const k = `b${w},${h},${d},${oy},${ox},${oz}`;
  let g = gcache.get(k);
  if (!g) gcache.set(k, (g = new THREE.BoxGeometry(w, h, d).translate(ox, oy, oz)));
  return g;
}
function cyl(rt: number, rb: number, h: number, seg = 6, oy = 0) {
  const k = `c${rt},${rb},${h},${seg},${oy}`;
  let g = gcache.get(k);
  if (!g) gcache.set(k, (g = new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, oy, 0)));
  return g;
}
function ico(r: number, detail = 0) {
  const k = `i${r},${detail}`;
  let g = gcache.get(k);
  if (!g) gcache.set(k, (g = new THREE.IcosahedronGeometry(r, detail)));
  return g;
}
function cone(r: number, h: number, seg = 6, oy = 0) {
  const k = `k${r},${h},${seg},${oy}`;
  let g = gcache.get(k);
  if (!g) gcache.set(k, (g = new THREE.ConeGeometry(r, h, seg).translate(0, oy, 0)));
  return g;
}

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

export interface Rig {
  root: THREE.Group; // positioned and rotated in the world
  body: THREE.Group; // tilts for death
  legs: THREE.Object3D[];
  arms: THREE.Object3D[]; // [right, left]
  glow?: THREE.Mesh;
  /** what gathers in the hand while casting: an orb, Fire Bolt's coal, Frost Lance's growing shard */
  glowStyle?: GlowStyle;
  /** how long the current cast takes, for the shard to grow over */
  castDur?: number;
  height: number;
  kind: 'humanoid' | 'quadruped' | 'spider' | 'sprite' | 'treant' | 'none';
  phase: number;
  contactTime?: number; // seconds into the selected melee clip
  swingT: number; // time since swing started (s), large = idle
  castT: number;
  casting: string | null;
  dieT: number;
  updatePose?: (dt: number, moved: number, dead: boolean, swingT: number) => void;
  /** Shows the player's worn gear on the body (`src/render/gear.ts`); only the player's own rig has it. */
  dress?: (look: GearLook) => void;
  /** Recolours this hero's swing arcs: an Artifact weapon's take its colour. */
  arcTint?: (tint: string) => string;
  bow?: boolean;
  orbit?: THREE.Object3D;
  cape?: THREE.Object3D;
  /**
   * Where a block or a parry flashes. `pos` is the contact, `dir` points out from the shield
   * or along the blade, and `side` is a perpendicular. Tracks the pose when the rig has one.
   */
  guard?: (kind: 'block' | 'parry', pos: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3) => boolean;
}

function hashId(id: number, salt: number) {
  let h = Math.imul(id ^ 0x9e3779b9, 2654435761) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function nameKey(name: string) {
  let h = 0;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export interface Look {
  body: string;
  trim: string;
  cape?: string;
  weapon: 'sword' | 'axe' | 'dagger' | 'bow' | 'staff' | 'mace' | 'none';
  /** what is really held, when the drawn weapon only stands in for it (a staff for a spear) */
  grip?: WeaponKind;
  shield: boolean;
  helm: 'none' | 'helm' | 'hood' | 'hat' | 'crown';
  skin: string;
  hair: string;
  bones?: boolean;
  bare?: boolean;
  /** extra costume pieces from the hero model (a monster's mask, mantle, quiver...) */
  wear?: readonly string[];
}

/** The weapon the block-built rig draws for each kind a person can hold. */
const DRAWN: Partial<Record<WeaponKind, Look['weapon']>> = {
  sword: 'sword', axe: 'axe', dagger: 'dagger', bow: 'bow', staff: 'staff', mace: 'mace',
  spear: 'staff', halberd: 'staff', greatsword: 'sword', greataxe: 'axe',
};

export function lookOf(e: Entity): Look {
  const rb = raceBody(e);
  const skins = rb.skin ?? C.skin, hairs = rb.hair ?? C.hair;
  // A hero's face follows the name, so it is the same every time you play and matches the creation preview.
  const key = e.kind === 'player' ? nameKey(e.name) : e.id;
  const skin = skins[Math.floor(hashId(key, 1) * skins.length)];
  const hair = hairs[Math.floor(hashId(key, 2) * hairs.length)];
  if (e.mob) {
    const l = e.mob.look!;
    return {
      body: l.body, trim: l.trim, weapon: (l.weapon as Look['weapon']) ?? 'none', shield: !!l.shield, helm: l.helm === 'hood' ? 'hood' : l.helm ? 'helm' : 'none', wear: l.wear,
      skin: l.bones ? '#d9d2bc' : e.mob.id === 'troll' || l.bare ? e.mob.color : skin, hair, bones: l.bones, bare: e.mob.id === 'troll' || l.bare,
    };
  }
  const realm = e.realm === -1 ? null : REALM_DEFS[e.realm];
  const trim = e.look?.trim ?? realm?.color ?? '#9fb2c8';
  const cls = e.cls ?? 'warden';
  const armor = CLASSES[cls].armor;
  let body = armor === 'plate' ? '#9aa0a8' : armor === 'chain' ? '#80868d' : armor === 'leather' ? C.leather : realm ? shade(realm.dark, 1.2) : '#3d4a5a';
  if (e.look?.body) body = e.look.body;
  const arch = CLASSES[cls].arch;
  // Eldwyn's casters and healers go hooded; everyone else's casters wear the pointed hat
  let helm: Look['helm'] = arch === 'caster' ? (cls === 'mistweaver' ? 'hood' : 'hat') : arch === 'archer' || arch === 'stealther' || cls === 'druid' || cls === 'bard' ? 'hood' : e.kind === 'guard' || e.kind === 'soldier' ? (arch === 'tank' ? 'helm' : 'none') : 'none';
  if (e.kind === 'lord') helm = 'crown';
  if (e.kind === 'npc') helm = 'none';
  if (e.look?.helm) helm = e.look.helm === 'hood' ? 'hood' : 'helm';
  // the player holds what they equipped; everyone else their class's own kit
  const lo = loadout(cls, e.kind === 'player' ? e.weapon?.kind : undefined);
  const weapon: Look['weapon'] = e.kind === 'npc' ? 'none' : DRAWN[lo.kind] ?? 'none';
  return {
    body, trim, cape: realm && (arch === 'tank' || arch === 'healer' || e.kind === 'lord') ? realm.color : undefined,
    weapon, grip: e.kind === 'npc' ? undefined : lo.kind, shield: lo.shield && e.kind !== 'npc', helm, skin, hair,
  };
}

/** Town service gear, fitted in the humanoid bind pose before race shaping. */
export function dressTownNpc(e: Entity, body: THREE.Group, chest?: THREE.Object3D) {
  if (e.kind !== 'npc' || e.realm === -1 || (e.role !== 'captain' && e.role !== 'taskmaster')) return;
  const gear = new THREE.Group();
  gear.name = e.role === 'captain' ? 'DispatchSash' : 'ContractLedger';
  const realm = REALM_DEFS[e.realm];
  const leather = mat(['#75452d', '#655638', '#67505a'][realm.id]);
  const brass = mat('#ceaa60');
  if (e.role === 'captain') {
    // Loop over the shoulder and down across both faces of the cuirass.
    const ribbon = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
    const pos = ribbon.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const side = pos.getZ(i), edge = pos.getY(i);
      pos.setXYZ(i, pos.getX(i) * .245, 1.265 + side * .245 + edge * .135, side * .268);
    }
    ribbon.computeVertexNormals();
    gear.add(mesh(ribbon, mat(realm.color)));
    const tube = mesh(cyl(.078, .078, .36, 12), leather, .13, .99, -.235);
    tube.rotation.x = -.65;
    gear.add(tube);
    for (const end of [-1, 1]) {
      const ring = mesh(cyl(.084, .084, .038, 12), brass);
      ring.rotation.copy(tube.rotation);
      ring.position.copy(tube.position);
      ring.translateY(end * .15);
      gear.add(ring);
    }
  } else {
    // The sculpted Huskarl wears a deep mail coat below the belt.
    const coatDepth = chest && e.cls === 'huskarl' ? .11 : 0;
    const book = new THREE.Group();
    book.position.set(.212 + coatDepth, 1.14, .06);
    book.rotation.x = -.14;
    gear.add(book);
    book.add(mesh(box(.064, .33, .32), mat('#b89b73')));
    for (const face of [-1, 1]) {
      book.add(mesh(box(.018, .36, .35), mat('#ead7af'), face * .041));
    }
    book.add(mesh(box(.022, .36, .045), leather, .058, 0, -.055));
    book.add(mesh(box(.025, .045, .055), brass, .071, .012, -.055));
    for (const [z, angle] of [[-.17, -.12], [-.215, -.25]]) {
      const tally = mesh(box(.037, .27, .036), mat('#b37d43'), .13 + coatDepth, 1.035, z);
      tally.rotation.x = angle;
      gear.add(tally);
    }
  }
  bake(gear);
  body.add(gear);
  // Preserve the model-space fit as the sculpted chest takes ownership.
  if (chest) chest.attach(gear);
}

/** Sweep rings along a circular arc, then turn the lip back inside to form the bell. */
function warHorn() {
  const cached = gcache.get('warHorn');
  if (cached) return cached;
  const ivory = '#e9dcb8', gold = '#ceaa60', bronze = '#926635', throat = '#281812';
  // Angle along the bend, tube radius and finish of the strip leading to this ring.
  const profile: [number, number, string][] = [
    [-.30, .012, throat], [-.30, .029, gold], [-.27, .032, gold], [-.19, .032, bronze],
    [-.17, .029, gold], [.02, .035, ivory], [.20, .041, ivory],
    [.21, .044, gold], [.28, .046, bronze], [.29, .044, gold],
    [.48, .050, ivory], [.67, .057, ivory], [.86, .065, ivory],
    [.87, .069, gold], [.94, .072, bronze], [.95, .069, gold],
    [1.12, .078, ivory], [1.28, .091, ivory],
    [1.29, .096, bronze], [1.35, .102, gold], [1.38, .100, gold],
    [1.38, .087, gold], [1.35, .084, bronze], [1.27, .078, '#684025'],
    [1.12, .064, '#43291c'], [.95, .053, throat],
  ];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const sides = 16, bend = .22;
  // Share vertices along a finish, splitting at colour boundaries only.
  function ring(i: number, finish: string) {
    const [a, radius] = profile[i], color = new THREE.Color(finish);
    const start = positions.length / 3;
    for (let j = 0; j < sides; j++) {
      const t = j * 2 * Math.PI / sides, r = bend + radius * Math.cos(t);
      positions.push(Math.cos(a) * r - bend, Math.sin(a) * r, radius * Math.sin(t));
      colors.push(color.r, color.g, color.b);
    }
    return start;
  }
  const mouth = ring(0, throat);
  let last = mouth;
  for (let i = 1; i < profile.length; i++) {
    const finish = profile[i][2];
    if (profile[i - 1][2] !== finish) last = ring(i - 1, finish);
    const next = ring(i, finish);
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      indices.push(last + j, next + j, next + k, last + j, next + k, last + k);
    }
    last = next;
  }
  // Close the mouthpiece and the recessed throat, leaving the bell open.
  for (let i = 1; i < sides - 1; i++) {
    indices.push(mouth, mouth + i, mouth + i + 1, last, last + i + 1, last + i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.userData.shared = true;
  gcache.set('warHorn', geo);
  return geo;
}

/** One shared, vertex-coloured mesh per instrument, in the belt attachment's local frame. */
function stringInstrument(kind: 'harp' | 'lute') {
  const cached = gcache.get(kind);
  if (cached) return cached;
  const parts = new THREE.Group();
  if (kind === 'harp') lapHarp(parts);
  else lute(parts);
  bake(parts);
  const geo = (parts.children[0] as THREE.Mesh).geometry;
  geo.userData.shared = true;
  gcache.set(kind, geo);
  return geo;
}

function lapHarp(parts: THREE.Group) {
  const walnut = mat('#804523'), maple = mat('#c68e52'), brass = mat('#d5ad61');
  const z = -.02, width = .26;
  // Both rails and the string anchors use the same centre lines.
  const arm = (x: number) => .241 - .056 * x / width - .019 * Math.sin(2 * Math.PI * x / width);
  const board = (x: number) => -.185 + (arm(width) + .185) * x / width;
  function beam(points: THREE.Vector2[], depth: number, material: THREE.Material) {
    const shape = new THREE.Shape(points);
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelSegments: 1, bevelSize: .004, bevelThickness: .004 });
    parts.add(mesh(geo, material, 0, 0, z - depth / 2));
  }
  const xs = Array.from({ length: 13 }, (_, i) => width * i / 12);
  beam([...xs.map(x => new THREE.Vector2(x, arm(x) + .021)),
    ...xs.reverse().map(x => new THREE.Vector2(x, arm(x) - .021))], .044, walnut);
  const normal = new THREE.Vector2(board(0) - board(width), width).normalize();
  const edge = (x: number, offset: number) => new THREE.Vector2(x, board(x)).addScaledVector(normal, offset);
  beam([edge(0, .034), edge(width, .017), edge(width, -.017), edge(0, -.034)], .064, maple);
  parts.add(mesh(cyl(.015, .023, arm(0) - board(0), 8), walnut, 0, (arm(0) + board(0)) / 2, z));
  for (const y of [board(0), board(0) + .055, arm(0) - .033, arm(0)]) {
    const r = y < 0 ? .026 : .022;
    parts.add(mesh(cyl(r, r, .016, 8), brass, 0, y, z));
  }
  for (let i = 0; i < 6; i++) {
    const x = .04 + i * .033, top = arm(x), bottom = board(x);
    parts.add(mesh(cyl(.003, .003, top - bottom, 5), brass, x, (top + bottom) / 2, z));
    const pin = mesh(cyl(.007, .007, .058), brass, x, top, z);
    pin.rotation.x = Math.PI / 2;
    parts.add(pin);
  }
}

function lute(parts: THREE.Group) {
  const walnut = mat('#754022'), spruce = mat('#e0b97d'), ebony = mat('#422518'), brass = mat('#c79a59');
  // Revolve half a bowl behind the face. Mirror the very same outline for the spruce top.
  const profile = [
    [0, -.31], [.061, -.298], [.107, -.266], [.137, -.22], [.148, -.166],
    [.142, -.113], [.125, -.065], [.093, -.017], [.058, .028], [.03, .072], [0, .076],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const bowl = new THREE.LatheGeometry(profile, 12, 1.5 * Math.PI, Math.PI);
  parts.add(mesh(bowl.scale(1, 1, .91), walnut, 0, 0, -.055));
  const top = new THREE.Shape([...profile, ...profile.slice(1, -1).reverse().map(p => new THREE.Vector2(-p.x, p.y))]);
  const hole = new THREE.Path();
  hole.absarc(0, -.096, .039, 0, Math.PI * 2);
  top.holes.push(hole);
  const face = new THREE.ExtrudeGeometry(top, { depth: .012, bevelEnabled: false, curveSegments: 10 });
  parts.add(mesh(face, spruce, 0, 0, -.067));
  const inset = mesh(cyl(.046, .046, .005, 20), mat('#231512'), 0, -.096, -.052);
  inset.rotation.x = Math.PI / 2;
  parts.add(inset, mesh(new THREE.TorusGeometry(.045, .005, 5, 20), walnut, 0, -.096, -.067));

  const neck = mesh(cyl(.027, .046, .31, 4), ebony, 0, .184, -.043);
  neck.rotation.y = Math.PI / 4;
  parts.add(neck);
  const boxAngle = .86;
  const head = mesh(box(.045, .108, .036), walnut, 0, .368, -.012);
  head.rotation.x = boxAngle;
  parts.add(head);
  for (const t of [-.033, 0, .033]) {
    const peg = mesh(cyl(.009, .009, .083), brass, 0, .368 + t * Math.cos(boxAngle), -.012 + t * Math.sin(boxAngle));
    peg.rotation.z = Math.PI / 2;
    parts.add(peg);
  }
  parts.add(mesh(box(.126, .018, .02), ebony, 0, -.202, -.075),
    mesh(box(.046, .012, .023), brass, 0, .329, -.068));
  for (const x of [-.012, 0, .012]) parts.add(mesh(cyl(.002, .002, .531, 4), mat('#f3d899'), x, .0635, -.078));
}

/**
 * A singer's instrument, slung at the hip where a hand can reach it: a lute for the Minstrel,
 * a lap harp for the Bard, a war horn for the Skald. Fitted in the bind pose like the town gear.
 */
export function dressSinger(e: Entity, body: THREE.Group, chest?: THREE.Object3D) {
  if (e.kind === 'npc' || !e.cls || CLASSES[e.cls].arch !== 'singer') return;
  const gear = new THREE.Group();
  const strap = mat('#4a3526');
  const at = new THREE.Group();
  // On the fitted costumes the shoulder strap is painted on. Wrap its end
  // around the back of the belt so the instrument clears the swinging arm.
  gear.add(at);
  if (e.cls === 'minstrel') {
    gear.name = 'Lute';
    if (chest) {
      at.position.set(-.222, 1, -.205);
      at.rotation.set(.25, .28, .16);
    } else {
      at.position.set(-.22, .98, -.09);
      at.rotation.set(0, 1.48, .18);
    }
    at.add(mesh(stringInstrument('lute'), vcMat));
  } else if (e.cls === 'bard') {
    gear.name = 'Harp';
    if (chest) {
      at.position.set(-.355, .903, -.128);
      at.rotation.set(.19, .78, .17, 'YXZ');
    } else {
      at.position.set(-.21, .91, .11);
      at.rotation.y = 1.52;
    }
    at.add(mesh(stringInstrument('harp'), vcMat));
  } else {
    gear.name = 'WarHorn';
    if (chest) {
      at.position.set(-.19, .93, -.245);
      at.rotation.set(.05, .35, -.38);
    } else {
      // On the block rig the arm swings along the side. Hang the horn behind the belt.
      at.position.set(-.224, .965, -.135);
      at.rotation.set(.04, -.1, -.25);
    }
    at.scale.setScalar(.85);
    at.add(mesh(warHorn(), vcMat));
  }
  if (chest) {
    const loop = mesh(box(.045, .055, .19), strap, -.135, e.cls === 'bard' ? 1.135 : 1.075, -.16);
    loop.rotation.y = .7;
    gear.add(loop);
  } else {
    // Cross the back of the block torso, clear of the swinging arms.
    const band = mesh(box(.03, .72, .035), strap, -.18, 1.285, -.015);
    band.rotation.x = .46;
    gear.add(band);
  }
  bake(gear);
  body.add(gear);
  if (chest) chest.attach(gear);
}

function humanoid(e: Entity, partySlot?: number): Rig {
  const L = lookOf(e);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bodyM = mat(L.body), trimM = mat(L.trim), skinM = mat(L.skin), hairM = mat(L.hair), dark = mat(shade(L.body, 0.6));
  const legs: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0, 0.95, side * 0.13);
    hip.add(mesh(box(0.22, 0.95, 0.22, -0.47), L.bare ? skinM : L.bones ? skinM : dark));
    hip.add(mesh(box(0.3, 0.14, 0.24, -0.9, 0.05), mat('#3a2a1e')));
    body.add(hip);
    legs.push(hip);
  }
  const torso = mesh(box(0.34, 0.66, 0.54, 1.3), L.bare ? skinM : bodyM);
  body.add(torso);
  if (!L.bare && !L.bones) {
    body.add(mesh(box(0.05, 0.62, 0.36, 1.18, 0.18), trimM)); // tabard
    body.add(mesh(box(0.36, 0.1, 0.56, 0.98), mat('#3b2b1d'))); // belt
  }
  if (L.bones) for (let i = 0; i < 3; i++) body.add(mesh(box(0.36, 0.05, 0.5, 1.15 + i * 0.13), mat('#d9d2bc')));
  // head
  const head = new THREE.Group();
  head.position.set(0, 1.63, 0);
  head.add(mesh(box(0.3, 0.32, 0.28, 0.17), skinM));
  if (!L.bones) {
    head.add(mesh(box(0.03, 0.05, 0.05, 0.2, 0.15, -0.07), mat('#1c140e')));
    head.add(mesh(box(0.03, 0.05, 0.05, 0.2, 0.15, 0.07), mat('#1c140e')));
    head.add(mesh(box(0.05, 0.08, 0.05, 0.13, 0.16), mat(shade(L.skin, 0.8))));
  }
  else {
    head.add(mesh(box(0.04, 0.06, 0.06, 0.22, 0.15, -0.07), mat('#1a1a1a')));
    head.add(mesh(box(0.04, 0.06, 0.06, 0.22, 0.15, 0.07), mat('#1a1a1a')));
  }
  if (L.helm === 'helm') {
    head.add(mesh(box(0.36, 0.26, 0.34, 0.28), mat(C.metal)));
    head.add(mesh(box(0.05, 0.05, 0.3, 0.2, 0.17), mat('#222')));
  } else if (L.helm === 'hood') {
    head.add(mesh(box(0.36, 0.38, 0.34, 0.22, -0.03), mat(shade(L.trim, 0.55))));
  } else if (L.helm === 'hat') {
    head.add(mesh(cyl(0.32, 0.32, 0.04, 8, 0.36), mat(shade(L.trim, 0.5))));
    const tip = mesh(cone(0.18, 0.55, 8, 0.65), mat(shade(L.trim, 0.5)));
    tip.rotation.z = 0.15;
    head.add(tip);
  } else if (L.helm === 'crown') {
    head.add(mesh(box(0.36, 0.26, 0.34, 0.28), mat(C.metal)));
    head.add(mesh(cyl(0.21, 0.21, 0.1, 8, 0.45), mat('#d4af37')));
  } else if (!L.bones && !L.bare) {
    head.add(mesh(box(0.33, 0.12, 0.31, 0.35, -0.02), hairM));
    head.add(mesh(box(0.08, 0.26, 0.31, 0.22, -0.14), hairM));
  }
  body.add(head);
  // arms
  const arms: THREE.Object3D[] = [];
  for (const side of [1, -1]) {
    const sh = new THREE.Group();
    sh.position.set(0, 1.58, side * 0.36);
    sh.add(mesh(box(0.17, 0.66, 0.17, -0.31), L.bare || L.bones ? skinM : bodyM));
    sh.add(mesh(box(0.15, 0.13, 0.15, -0.68), L.bare ? skinM : mat(shade(L.body, 0.7))));
    if (!L.bare) sh.add(mesh(box(0.24, 0.16, 0.24, -0.02), side === 1 ? trimM : bodyM));
    body.add(sh);
    arms.push(sh);
  }
  const [right, left] = arms;
  const hand = new THREE.Group();
  hand.name = 'Hand_R';
  hand.position.set(0, -0.7, 0);
  right.add(hand);
  let held: THREE.Object3D | undefined;
  if (L.weapon === 'sword') {
    const w = new THREE.Group();
    w.add(mesh(box(0.05, 0.92, 0.1, 0.62), mat('#d5dae0')));
    w.add(mesh(box(0.08, 0.06, 0.34, 0.15), mat('#8a6a2a')));
    w.add(mesh(box(0.06, 0.2, 0.06, 0.02), mat('#3a2a1e')));
    w.rotation.z = -1.2;
    hand.add(w);
    held = w;
  } else if (L.weapon === 'dagger') {
    const w = new THREE.Group();
    w.add(mesh(box(0.04, 0.42, 0.08, 0.34), mat('#d5dae0')));
    w.add(mesh(box(0.06, 0.04, 0.18, 0.12), mat('#3a2a1e')));
    w.rotation.z = -1.2;
    hand.add(w);
    held = w;
  } else if (L.weapon === 'axe') {
    const w = new THREE.Group();
    w.add(mesh(box(0.06, 0.82, 0.06, 0.38), mat('#4a3626')));
    w.add(mesh(box(0.04, 0.26, 0.24, 0.7, 0, 0.12), mat('#c9cdd2')));
    w.rotation.z = -1.2;
    hand.add(w);
    held = w;
  } else if (L.weapon === 'mace') {
    const w = new THREE.Group();
    w.add(mesh(box(0.06, 0.7, 0.06, 0.32), mat('#4a3626')));
    w.add(mesh(ico(0.13), mat(C.darkMetal), 0, 0.72, 0));
    w.rotation.z = -1.2;
    hand.add(w);
    held = w;
  } else if (L.weapon === 'staff') {
    const w = new THREE.Group();
    w.add(mesh(cyl(0.035, 0.045, 1.8, 5, 0.2), mat('#5a3d22')));
    const gem = mesh(ico(0.1), mat(L.trim, { emissive: shade(L.trim, 0.8) }), 0, 1.15, 0);
    w.add(gem);
    hand.add(w);
    held = w;
  } else if (L.weapon === 'bow') {
    const w = new THREE.Group();
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 4, 10, Math.PI * 0.9), mat('#6b4a2f'));
    arc.rotation.z = Math.PI / 2 + Math.PI * 0.05;
    arc.castShadow = true;
    w.add(arc);
    w.rotation.y = Math.PI / 2;
    w.position.set(0.1, 0, 0);
    const lh = new THREE.Group();
    lh.position.set(0, -0.7, 0);
    lh.add(w);
    left.add(lh);
    held = w;
  }
  const node = weaponNode(L.weapon);
  if (held && node) held.name = node;
  if (L.shield) {
    const s = new THREE.Group();
    s.name = 'Shield';
    s.add(mesh(box(0.08, 0.62, 0.5), mat(L.trim)));
    s.add(mesh(box(0.1, 0.2, 0.2), mat('#d4af37')));
    s.position.set(0.12, -0.42, -0.06);
    left.add(s);
  }
  let cape: THREE.Object3D | undefined;
  if (L.cape) {
    const cp = new THREE.Group();
    cp.position.set(-0.18, 1.58, 0);
    cp.add(mesh(box(0.04, 1.15, 0.6, -0.56), mat(shade(L.cape, 0.8))));
    body.add(cp);
    cape = cp;
  }
  dressTownNpc(e, body);
  dressSinger(e, body);
  attachCompanyBadge(partySlot, body);
  shapeBlocks(e, { body, legs, head, arms }, L.skin, L.helm !== 'none', mat);
  const rb = raceBody(e);
  const scale = heroScale(e, rb);
  root.scale.setScalar(scale * rb.size);
  return {
    root, body, legs, arms, height: 2.05 * scale * raceHeight(rb), kind: 'humanoid', phase: hashId(e.id, 3) * 6,
    swingT: 9, castT: 0, casting: null, dieT: -1, bow: L.weapon === 'bow', cape,
    guard: attachGuard(root, weaponNode(L.weapon), L.shield),
  };
}

function quadruped(e: Entity): Rig {
  const d = e.mob!;
  const v = d.variant ?? 'wolf';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const m1 = mat(d.color), m2 = mat(d.color2), dark = mat(shade(d.color, 0.6));
  const bear = v === 'bear', boar = v === 'boar', rat = v === 'rat';
  const len = bear ? 1.5 : boar ? 1.2 : rat ? 0.9 : 1.3;
  const hgt = bear ? 0.75 : boar ? 0.6 : rat ? 0.35 : 0.5;
  const legH = bear ? 0.6 : boar ? 0.42 : rat ? 0.22 : 0.62;
  const by = legH + hgt / 2;
  body.add(mesh(box(len, hgt, hgt * (bear ? 1.15 : 0.95), by), m1));
  if (!rat) body.add(mesh(box(len * 0.5, hgt * 0.4, hgt * 0.85, by - hgt * 0.35, len * 0.1), m2));
  const head = new THREE.Group();
  head.position.set(len / 2 + 0.1, by + hgt * 0.25, 0);
  head.add(mesh(box(0.42, hgt * 0.8, hgt * 0.75), m1));
  head.add(mesh(box(0.3, hgt * 0.4, hgt * 0.4, -hgt * 0.15, 0.3), boar ? m2 : dark));
  if (!boar && !bear) for (const sz of [-1, 1]) head.add(mesh(cone(0.07, 0.2, 4, hgt * 0.5), m1, -0.05, 0, sz * hgt * 0.22));
  if (bear) for (const sz of [-1, 1]) head.add(mesh(ico(0.09), m1, -0.05, hgt * 0.42, sz * hgt * 0.3));
  if (boar) for (const sz of [-1, 1]) head.add(mesh(cone(0.04, 0.22, 4), mat('#f0ead6'), 0.35, -0.02, sz * 0.12));
  for (const sz of [-1, 1]) head.add(mesh(box(0.05, 0.05, 0.05, hgt * 0.15, 0.2, sz * hgt * 0.22), mat('#ffcc33', { emissive: '#663300' })));
  body.add(head);
  const legs: THREE.Object3D[] = [];
  for (const sx of [1, -1]) for (const sz of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set((sx * len) / 2.6, legH, (sz * hgt) / 3);
    hip.add(mesh(box(0.13 * (bear ? 1.6 : 1), legH, 0.13 * (bear ? 1.6 : 1), -legH / 2), sx > 0 ? m1 : dark));
    body.add(hip);
    legs.push(hip);
  }
  if (!bear && !boar) {
    const tail = mesh(box(rat ? 0.7 : 0.5, 0.1, 0.1, 0, -0.25), rat ? mat('#c9a0a0') : m1);
    tail.position.set(-len / 2, by + 0.1, 0);
    tail.rotation.z = rat ? 0.1 : -0.5;
    body.add(tail);
  }
  root.scale.setScalar(e.scale);
  return { root, body, legs, arms: [head], height: (by + hgt) * e.scale + 0.3, kind: 'quadruped', phase: hashId(e.id, 3) * 6, swingT: 9, castT: 0, casting: null, dieT: -1 };
}

function spider(e: Entity): Rig {
  const d = e.mob!;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const m1 = mat(d.color), m2 = mat(d.color2);
  body.add(mesh(ico(0.55, 1), m1, -0.5, 0.75, 0));
  body.add(mesh(ico(0.18), m2, -0.5, 1.15, 0));
  body.add(mesh(ico(0.32), m1, 0.15, 0.6, 0));
  for (const sz of [-1, 1]) body.add(mesh(ico(0.06), mat('#ff3333', { emissive: '#aa0000' }), 0.42, 0.68, sz * 0.1));
  const legs: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) for (const sz of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0.2 - i * 0.18, 0.62, sz * 0.2);
    const upper = mesh(box(0.06, 0.06, 0.7, 0, 0, sz * 0.35), m1);
    upper.rotation.x = sz * -0.55;
    hip.add(upper);
    const lower = mesh(box(0.05, 0.7, 0.05, -0.35), m1, 0, 0.32, sz * 0.62);
    hip.add(lower);
    hip.rotation.y = (i - 1.5) * 0.35 * sz;
    body.add(hip);
    legs.push(hip);
  }
  root.scale.setScalar(e.scale);
  return { root, body, legs, arms: [], height: 1.4 * e.scale, kind: 'spider', phase: hashId(e.id, 3) * 6, swingT: 9, castT: 0, casting: null, dieT: -1 };
}

function sprite(e: Entity): Rig {
  const d = e.mob!;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const core = new THREE.Mesh(ico(0.35, 1), new THREE.MeshBasicMaterial({ color: d.color }));
  body.add(core);
  const halo = new THREE.Mesh(ico(0.6, 1), new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.25, depthWrite: false }));
  body.add(halo);
  const orbit = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(ico(0.08), new THREE.MeshBasicMaterial({ color: d.color2 }));
    const a = (i / 3) * Math.PI * 2;
    m.position.set(Math.cos(a) * 0.75, Math.sin(a * 2) * 0.2, Math.sin(a) * 0.75);
    orbit.add(m);
  }
  body.add(orbit);
  root.scale.setScalar(e.scale);
  return { root, body, legs: [], arms: [], height: 1.0 * e.scale, kind: 'sprite', phase: hashId(e.id, 3) * 6, swingT: 9, castT: 0, casting: null, dieT: -1, orbit };
}

function treant(e: Entity): Rig {
  const d = e.mob!;
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bark = mat(d.color), leaf = mat(d.color2), leaf2 = mat(shade(d.color2, 1.25));
  const legs: THREE.Object3D[] = [];
  for (const sz of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0, 0.9, sz * 0.25);
    hip.add(mesh(cyl(0.14, 0.22, 0.95, 5, -0.45), bark));
    body.add(hip);
    legs.push(hip);
  }
  body.add(mesh(cyl(0.32, 0.4, 1.4, 6, 1.55), bark));
  body.add(mesh(ico(0.75), leaf, 0, 2.55, 0));
  body.add(mesh(ico(0.5), leaf2, 0.2, 2.9, 0.35));
  body.add(mesh(ico(0.45), leaf, -0.2, 2.75, -0.4));
  for (const sz of [-1, 1]) body.add(mesh(box(0.06, 0.06, 0.06, 2.0, 0.33, sz * 0.12), mat('#e6ff66', { emissive: '#668800' })));
  const arms: THREE.Object3D[] = [];
  for (const sz of [1, -1]) {
    const sh = new THREE.Group();
    sh.position.set(0, 2.0, sz * 0.42);
    sh.add(mesh(cyl(0.07, 0.12, 1.0, 5, -0.5), bark));
    sh.add(mesh(ico(0.22), leaf, 0, -1.0, 0));
    body.add(sh);
    arms.push(sh);
  }
  root.scale.setScalar(e.scale);
  return { root, body, legs, arms, height: 3.3 * e.scale, kind: 'treant', phase: hashId(e.id, 3) * 6, swingT: 9, castT: 0, casting: null, dieT: -1 };
}

export function buildRig(e: Entity, partySlot?: number): Rig {
  const r = buildRigRaw(e, partySlot);
  bake(r.root);
  return r;
}

function buildRigRaw(e: Entity, partySlot?: number): Rig {
  if (e.kind === 'engine') return e.engine === 'wagon' ? wagonRig(e) : ramRig(e);
  if (e.kind === 'door') {
    const root = new THREE.Group();
    return { root, body: new THREE.Group(), legs: [], arms: [], height: 7.5, kind: 'none', phase: 0, swingT: 9, castT: 0, casting: null, dieT: -1 };
  }
  if (e.mob) {
    switch (e.mob.shape) {
      case 'quadruped': return quadruped(e);
      case 'spider': return spider(e);
      case 'sprite': return sprite(e);
      case 'treant': return treant(e);
    }
  }
  return humanoid(e, partySlot);
}

const SCHOOL_COLOR: Record<string, string> = { fire: '#ff8a2a', cold: '#8fd6ff', energy: '#c99bff', holy: '#ffe58a', nature: '#8fe36a', void: '#9a5cff', light: '#fff6d0', ranged: '#e8d9b0', melee: '#ffffff', arrow: '#e8d9b0' };
export function schoolColor(s: string) {
  return SCHOOL_COLOR[s] ?? '#ffffff';
}

/** Advances a rig's animation. `moved` is metres moved this frame. */
export function animate(r: Rig, e: Entity, dt: number, moved: number, now: number) {
  if (r.updatePose) {
    r.updatePose(dt, moved, e.dead, r.swingT);
    r.swingT += dt;
    if (r.casting) r.castT += dt;
    if (r.glow) {
      r.glow.visible = !!r.casting && !r.bow && !e.dead;
      if (r.glow.visible) glowPose(r, now);
    }
    return;
  }
  if (r.kind === 'none') return;
  if (e.dead) {
    if (r.dieT < 0) r.dieT = 0;
    r.dieT += dt;
    const t = Math.min(1, r.dieT / 0.6);
    if (r.kind === 'sprite') {
      r.body.scale.setScalar(Math.max(0.01, 1 - t));
      return;
    }
    r.body.rotation.x = (-Math.PI / 2) * t * (r.kind === 'humanoid' || r.kind === 'treant' ? 1 : 0.95);
    r.body.position.y = -0.1 * t;
    if (r.glow) r.glow.visible = false;
    return;
  }
  if (r.dieT >= 0) {
    r.dieT = -1;
    r.body.rotation.x = 0;
    r.body.position.y = 0;
    r.body.scale.setScalar(1);
  }
  r.phase += moved * (r.kind === 'quadruped' ? 2.6 : r.kind === 'spider' ? 4 : 2.1) / Math.max(0.5, e.scale);
  const walking = moved > 0.001;
  const sw = walking ? Math.sin(r.phase) : 0;
  r.swingT += dt;
  if (r.kind === 'sprite') {
    r.body.position.y = Math.sin(now * 2 + r.phase) * 0.15;
    if (r.orbit) r.orbit.rotation.y += dt * 2.4;
    return;
  }
  if (r.kind === 'quadruped') {
    r.legs.forEach((l, i) => (l.rotation.z = sw * 0.6 * (i % 2 === 0 ? 1 : -1) * (i < 2 ? 1 : -1)));
    const head = r.arms[0];
    if (head) {
      const bite = r.swingT < 0.35 ? Math.sin((r.swingT / 0.35) * Math.PI) : 0;
      head.rotation.z = -bite * 0.5;
      head.position.x = (head.userData.x0 ??= head.position.x) + bite * 0.15;
    }
    r.body.position.y = walking ? Math.abs(Math.sin(r.phase)) * 0.05 : 0;
    return;
  }
  if (r.kind === 'spider') {
    r.legs.forEach((l, i) => (l.rotation.z = Math.sin(r.phase + i * 1.3) * (walking ? 0.35 : 0.05)));
    r.body.position.y = r.swingT < 0.3 ? Math.sin((r.swingT / 0.3) * Math.PI) * 0.15 : 0;
    return;
  }
  // humanoid and treant
  r.legs[0].rotation.z = sw * 0.65;
  r.legs[1].rotation.z = -sw * 0.65;
  r.body.position.y = walking ? Math.abs(Math.cos(r.phase)) * 0.06 : 0;
  const [right, left] = r.arms;
  let ra = -sw * 0.55, la = sw * 0.55;
  let rx = 0, lx = 0;
  if (r.casting) {
    r.castT += dt;
    if (r.bow) {
      la = 1.5;
      ra = 1.45;
      rx = -0.3;
      lx = 0.1;
    } else {
      const wob = Math.sin(r.castT * 9) * 0.12;
      ra = 1.1 + wob;
      la = 1.1 - wob;
      rx = 0.35;
      lx = -0.35;
    }
  } else if (r.swingT < 0.45) {
    const t = r.swingT / 0.45;
    if (r.bow) {
      la = 1.5;
      ra = 1.4 * (1 - t);
    } else {
      // wind up, then strike down
      ra = t < 0.35 ? 0.6 + (t / 0.35) * 2.1 : 2.7 - ((t - 0.35) / 0.65) * 2.4;
      rx = t < 0.35 ? 0 : -0.3;
    }
  }
  if (right) { right.rotation.z = ra; right.rotation.x = rx; }
  if (left) { left.rotation.z = la; left.rotation.x = lx; }
  if (r.cape) r.cape.rotation.z = -0.1 - (walking ? 0.25 + Math.sin(r.phase * 2) * 0.05 : 0);
  if (r.casting) r.castT += dt;
  if (r.glow) {
    r.glow.visible = !!r.casting && !r.bow;
    if (r.glow.visible) glowPose(r, now);
  }
}

/** The hand effect's pulse: an orb breathes, a coal flickers tight and hot, a shard grows over the cast. */
function glowPose(r: Rig, now: number) {
  const g = r.glow!;
  if (r.glowStyle === 'coal') g.scale.setScalar(0.85 + Math.sin(now * 31) * 0.06 + Math.sin(now * 17) * 0.05);
  else if (r.glowStyle === 'shard') {
    const k = Math.min(1, r.castT / Math.max(0.3, r.castDur ?? 2));
    g.scale.setScalar(0.25 + 0.75 * k);
    g.rotation.x = now * 2.5;
  } else g.scale.setScalar(0.8 + Math.sin(now * 12) * 0.2);
}

export type GlowStyle = 'orb' | 'coal' | 'shard';
const GLOW_GEO: Record<GlowStyle, () => THREE.BufferGeometry> = {
  orb: () => ico(0.14, 1),
  coal: () => ico(0.12, 1),
  // three facets, pointing out ahead of the hand
  shard: () => new THREE.ConeGeometry(0.075, 0.6, 3).rotateZ(-Math.PI / 2),
};

export function attachGlow(r: Rig, color: string, style: GlowStyle = 'orb', castDur = 2) {
  if (r.kind !== 'humanoid') return;
  if (r.glow && r.glowStyle !== style) {
    r.body.remove(r.glow);
    r.glow.geometry.dispose();
    (r.glow.material as THREE.Material).dispose();
    r.glow = undefined;
  }
  if (!r.glow) {
    r.glow = new THREE.Mesh(GLOW_GEO[style](), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: style === 'coal' ? 1 : 0.9 }));
    r.glow.position.set(0.55, 1.55, 0);
    r.body.add(r.glow);
    r.glowStyle = style;
  }
  r.glow.rotation.set(0, 0, 0);
  r.castDur = castDur;
  (r.glow.material as THREE.MeshBasicMaterial).color.set(color);
}

const vcMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/**
 * Merges the plain-coloured meshes under each group into one vertex-coloured mesh,
 * so a person costs a handful of draw calls instead of thirty.
 */
export function bake(root: THREE.Object3D) {
  const groups: THREE.Object3D[] = [];
  root.traverse((o) => { if (!(o as THREE.Mesh).isMesh) groups.push(o); });
  for (const g of groups) {
    const meshes = g.children.filter((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return false;
      const mm = m.material as THREE.MeshLambertMaterial;
      return mm.type === 'MeshLambertMaterial' && !(mm.emissive && mm.emissive.getHex() !== 0) && m.children.length === 0;
    }) as THREE.Mesh[];
    if (meshes.length < 2) continue;
    const parts: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      m.updateMatrix();
      const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      geo.deleteAttribute('uv');
      const c = (m.material as THREE.MeshLambertMaterial).color;
      const n = geo.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      parts.push(geo);
      g.remove(m);
    }
    const merged = mergeGeometries(parts, false);
    if (!merged) continue;
    const out = new THREE.Mesh(merged, vcMat);
    out.castShadow = true;
    g.add(out);
  }
}

/** The gear node a weapon kind is parented to, in both the sculpted models and the block rig. */
export function weaponNode(kind: Look['weapon']): string | null {
  switch (kind) {
    case 'sword': return 'Sword';
    case 'axe': return 'Axe';
    case 'dagger': return 'Dagger';
    case 'bow': return 'Bow';
    case 'staff': return 'Staff';
    case 'mace': return 'Mace';
    default: return null;
  }
}

const _gA = new THREE.Vector3();
const _gC = new THREE.Vector3();
const _gUp = new THREE.Vector3(0, 1, 0);

function firstMesh(obj: THREE.Object3D): THREE.Mesh | null {
  const own = obj as THREE.Mesh;
  if (own.isMesh && own.visible) return own;
  let found: THREE.Mesh | null = null;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh && m.visible) found = m;
  });
  return found;
}

function meshCentre(obj: THREE.Object3D, out: THREE.Vector3): boolean {
  const mesh = firstMesh(obj);
  if (!mesh) return false;
  const geo = mesh.geometry;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const box = geo.boundingBox;
  if (!box) return false;
  box.getCenter(_gC);
  mesh.localToWorld(out.copy(_gC));
  return true;
}

/** An upper-body point when a rig has no shield or weapon to follow. */
export function fallbackGuard(root: THREE.Object3D, kind: 'block' | 'parry', pos: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3) {
  root.updateMatrixWorld(true);
  const block = kind === 'block';
  root.localToWorld(pos.set(block ? 0.2 : 0.5, 1.18, block ? -0.36 : 0.28));
  root.localToWorld(_gA.set(block ? 0.02 : 0.12, 1.12, block ? -0.02 : 0.06));
  dir.subVectors(pos, _gA);
  if (dir.lengthSq() < 1e-5) dir.set(1, 0, 0);
  else dir.normalize();
  side.crossVectors(_gUp, dir);
  if (side.lengthSq() < 1e-5) side.set(0, 0, 1);
  else side.normalize();
}

/**
 * Contact point for a block (the shield) or a parry (the weapon). The sculpted gear and the
 * block-built gear share node names, and both move with the arm, so the flash follows the pose.
 */
export function attachGuard(root: THREE.Object3D, weapon: string | null, shield: boolean): NonNullable<Rig['guard']> {
  return (kind, pos, dir, side) => {
    root.updateMatrixWorld(true);
    if (kind === 'block' && shield) {
      const obj = root.getObjectByName('Shield');
      if (obj?.visible && meshCentre(obj, pos)) {
        const chest = root.getObjectByName('Chest');
        if (chest) chest.getWorldPosition(_gA);
        else root.localToWorld(_gA.set(0, 1.2, 0));
        dir.subVectors(pos, _gA);
        dir.y *= 0.4;
        if (dir.lengthSq() < 1e-5) dir.set(0, 0, 1);
        else dir.normalize();
        pos.addScaledVector(dir, 0.07);
        side.crossVectors(_gUp, dir);
        if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
        else side.normalize();
        return true;
      }
    }
    if (kind === 'parry' && weapon) {
      const obj = root.getObjectByName(weapon);
      if (obj?.visible && meshCentre(obj, pos)) {
        const parent = obj.parent;
        if (parent) parent.getWorldPosition(_gA);
        else root.getWorldPosition(_gA);
        dir.subVectors(pos, _gA);
        if (dir.lengthSq() < 1e-5) dir.set(1, 0.2, 0);
        else dir.normalize();
        pos.addScaledVector(dir, 0.06);
        side.crossVectors(dir, _gUp);
        if (side.lengthSq() < 1e-5) side.set(0, 0, 1);
        else side.normalize();
        return true;
      }
    }
    fallbackGuard(root, kind, pos, dir, side);
    return true;
  };
}
