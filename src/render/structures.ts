import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SITES, KEEP_HALF, townWell, type Site } from '../game/geo';
import { hash2 } from '../game/rng';
import type { World } from '../game/world';
import { clothMaterial, ownerColor } from './heraldry';
import { TENT_AT } from '../game/keepWorks';
import { ashlarMaterial } from './masonry';
import { DONJON, DONJON_RIDGE, KEEP_CORNERS, TOWER_H, TOWER_R, keepRoofs, keepStonework } from './keeps';
import { reedMaterial } from './thatch';
import { mat, C } from './palette';
import { FIRE, REALM_LIGHT, flame, glowing, newLit, type Lit } from './nightLights';
import { basinWaterMaterial, centrepiece, houseYard, stall, well, type Yard } from './furniture';
import { buildBeacons } from './beacons';
import { buildWayside, planWayside } from './wayside';
import { ARCH, buildGates } from './gates';
import { gable, pitched } from './shapes';
import { surfaceMaterial, tint } from './surfaces';

export { ownerColor };

/** Every gatehouse banner shares one plane, and every flag another. */
const BANNER_GEO = new THREE.PlaneGeometry(2.2, 5);
const FLAG_GEO = new THREE.PlaneGeometry(3.4, 2);

const merge = (gs: THREE.BufferGeometry[], keepUV = false) => {
  const ng = gs.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (!keepUV) n.deleteAttribute('uv');
    return n;
  });
  return mergeGeometries(ng, false)!;
};

function place(g: THREE.BufferGeometry, x: number, y: number, z: number, rotY = 0) {
  g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

/** How the gate looks as it is battered: sound, then cracked, split and buckled at 75%, 50% and 25% of its health. */
export const GATE_STAGES = ['sound', 'cracked', 'split', 'buckled'] as const;
export type GateStage = (typeof GATE_STAGES)[number] | 'shattered';

/** Which of `GATE_STAGES` a gate shows at `health`, a fraction of its whole. */
export const gateStage = (health: number) => (health < 0.25 ? 3 : health < 0.5 ? 2 : health < 0.75 ? 1 : 0);

/**
 * The gate's timbers in one pose. Facing out of the keep is +x, and the gate stands from y = -3.5
 * to 3.5 about its middle. Each pose is one mesh, shared by every gate. `shattered` is what is
 * left once the gate is broken: splintered stubs at the hinges and its planks on the ground.
 */
export function gateTimbers(stage: GateStage) {
  const parts: THREE.BufferGeometry[] = [];
  const board = (depth: number, height: number, width: number, hex: string) => {
    const g = new THREE.BoxGeometry(depth, height, width);
    const color = new THREE.Color(hex);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g);
    return g;
  };
  const grain = ['#977247', '#84613c', '#a17a4c', '#8e673e'];
  // a crack: a dark seam standing just proud of a plank's face, a little off the plumb
  const crack = (z: number, y: number, long: number, lean: number) =>
    board(0.06, long, 0.09, '#24170d').rotateX(lean).translate(0.5, y, z);
  if (stage === 'shattered') {
    for (const side of [-1, 1]) {
      // the outer plank of each leaf still hangs from its hinges, broken off short and jagged
      const z = side * 3.22;
      board(0.74, 2.6, 0.88, grain[3]).translate(0.12, -2.2, z);
      board(0.74, 1.3, 0.5, grain[1]).translate(0.12, -0.25, z - side * 0.18);
      board(0.74, 1.6, 0.88, grain[2]).translate(0.12, 2.7, z);
      board(0.7, 0.9, 0.38, grain[0]).rotateX(side * 0.5).translate(0.12, 1.55, z + side * 0.1);
      board(0.22, 0.36, 0.9, '#af8450').translate(0.61, -2.35, z - side * 0.1);
    }
    // the rest lies where it fell, out over the threshold and back into the gateway
    const fallen: [number, number, number, number, number, number][] = [
      // x, z, length, turn, tilt, colour
      [1.6, -1.6, 6.2, 0.18, 0.05, 0], [2.6, 0.4, 5.4, -0.35, 0.12, 1], [0.9, 1.9, 4.1, 0.6, -0.04, 2],
      [3.6, -2.4, 3.2, 1.1, 0.2, 3], [-1.4, -0.6, 4.6, -0.2, 0.08, 1], [-0.6, 2.6, 2.6, -0.9, 0, 0], [4.4, 1.8, 2.2, 0.4, 0.3, 2],
    ];
    fallen.forEach(([x, z, len, turn, tilt, c], i) =>
      board(len, 0.3, 0.86, grain[c]).rotateX(tilt).rotateY(turn).translate(x, -3.3 + 0.15 * (i % 3), z));
    // a length of the crossbrace, and splinters
    board(3.2, 0.25, 0.55, '#c0935a').rotateY(1.3).rotateZ(0.12).translate(2.1, -3.05, -0.4);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39, r = 1.2 + (i % 4) * 0.9;
      board(0.9 + (i % 3) * 0.4, 0.12, 0.18, grain[i % 4]).rotateY(a).translate(1.4 + Math.cos(a) * r, -3.42, Math.sin(a) * r);
    }
    return merge(parts);
  }
  const at = GATE_STAGES.indexOf(stage);
  for (const side of [-1, 1]) {
    const start = parts.length;
    const broken = stage === 'buckled' && side === 1;
    // Carry the lining behind its leaf as it buckles.
    board(0.45, 5.1, 3.7, '#483220').translate(-0.32, -0.95, side * 1.85);
    for (let i = 0; i < 4; i++) {
      // split, a plank by the middle has gone; buckled, two have
      if (side === -1 && ((at >= 2 && i === 1) || (at >= 3 && i === 2))) {
        // what is left of it: a stump at the foot
        board(0.74, 1.4, 0.88, grain[i]).translate(0.12, -2.8, side * (i + 0.5) * 0.92);
        continue;
      }
      const height = broken ? [5.15, 6.05, 5.65, 6.75][i] : 7;
      const g = board(0.74, height, 0.88, grain[i]);
      // cracked, the plank by the far hinge has started from its pegs and stands askew
      if (at >= 1 && side === 1 && i === 3 && !broken) g.rotateX(0.07).translate(0.08, 0, 0);
      g.translate(0.12, (height - 7) / 2, side * (i + 0.5) * 0.92);
    }
    if (at >= 1 && !broken) {
      crack(side * 0.46, 1.2, 3.1, side * 0.06);
      crack(side * 2.3, -0.6, 2.4, -side * 0.1);
      if (at >= 2) crack(side * 3.22, 1.8, 2.2, side * 0.12);
    }
    // One half of the outer crossbrace tears loose and hangs from its far end.
    const loose = side === 1 && at >= 2;
    board(0.25, 0.55, loose ? 2.95 : 3.6, '#c0935a')
      .rotateX(loose ? -0.47 : 0).translate(0.64, loose ? 0.08 : 0.86, side * (loose ? 2.15 : 1.85));
    // and at the last, the bar along the foot of the other leaf sags from its broken end
    const sag = stage === 'buckled' && side === -1;
    board(0.22, 0.36, 3.45, '#af8450').rotateX(sag ? 0.22 : 0).translate(0.61, sag ? -2.75 : -2.35, side * 1.85);
    if (broken) {
      // Tilt the leaf back into the keep about its foot, leaving a jagged skyline.
      for (const g of parts.slice(start)) g.translate(0, 3.5, 0).rotateZ(0.42).translate(0, -3.5, 0);
    }
  }
  return merge(parts);
}

export interface KeepView {
  roofs: THREE.Mesh[];
  /** the healer's tent in the yard, up while a hero has paid for it; cloth of the realm's colour */
  tent: THREE.Group;
  tentMat: THREE.MeshLambertMaterial;
  banners: THREE.Mesh[];
  door: THREE.Mesh;
  doorStages: THREE.BufferGeometry[];
  rubble: THREE.Mesh;
  roofMat: THREE.MeshLambertMaterial;
  owner: number;
}

/**
 * A ridge tent of canvas in the realm's colour over two poles, its front (toward +z, the yard) open
 * with the flaps tied back. Built about its middle, on the ground.
 */
function healerTent(cloth: THREE.Material) {
  const g = new THREE.Group();
  const half = 1.5, tall = 2.3, long = 3.2;
  const slant = Math.hypot(half, tall), lean = Math.atan2(half, tall);
  const canvas = new THREE.MeshLambertMaterial({ color: '#e9dfc8', side: THREE.DoubleSide });
  const pole = new THREE.MeshLambertMaterial({ color: '#6b4a2c' });
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.05, slant, long), side < 0 ? cloth : canvas);
    slab.position.set(side * half / 2, tall / 2, 0);
    slab.rotation.z = side * lean;
    slab.castShadow = true;
    g.add(slab);
  }
  // the back, closed
  const back = new THREE.Shape([new THREE.Vector2(-half, 0), new THREE.Vector2(half, 0), new THREE.Vector2(0, tall)]);
  const wall = new THREE.Mesh(new THREE.ShapeGeometry(back), canvas);
  wall.position.z = -long / 2;
  g.add(wall);
  // the front flaps, tied back to either side
  for (const side of [-1, 1]) {
    const flap = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(side * 0.9, 0), new THREE.Vector2(0, tall * 0.95)]);
    const m = new THREE.Mesh(new THREE.ShapeGeometry(flap), cloth);
    m.position.set(side * half, 0, long / 2);
    m.rotation.y = side * 0.5;
    g.add(m);
  }
  for (const z of [-long / 2, long / 2]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, tall + 0.3, 5), pole);
    p.position.set(0, (tall + 0.3) / 2, z);
    g.add(p);
  }
  const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, long + 0.2, 5).rotateX(Math.PI / 2), pole);
  ridge.position.y = tall;
  g.add(ridge);
  return g;
}

/** Builds keeps, houses, gate portals and town furniture. Returns handles for things that change. */
export function buildStructures(w: World) {
  const group = new THREE.Group();
  group.name = 'structures';
  const stone: THREE.BufferGeometry[] = [];
  const masonry: THREE.BufferGeometry[] = [];
  const darkStone: THREE.BufferGeometry[] = [];
  const wood: THREE.BufferGeometry[] = [];
  const plaster: THREE.BufferGeometry[] = [];
  const roofsRed: THREE.BufferGeometry[] = [];
  const reeds: THREE.BufferGeometry[] = [];
  const thatch: THREE.BufferGeometry[] = [];
  const darkWood: THREE.BufferGeometry[] = [];
  const shingle: THREE.BufferGeometry[] = [];
  const plank: THREE.BufferGeometry[] = [];
  const awning: THREE.BufferGeometry[] = [];
  const keepViews: KeepView[] = [];
  const doorStages = GATE_STAGES.map(gateTimbers);
  const shattered = gateTimbers('shattered');
  const doorMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
  const iron: THREE.BufferGeometry[] = [];
  const lit = newLit();
  // furniture is set down into the same lists the buildings are made from
  const yard: Yard = { bins: { masonry, stone, darkStone, wood, darkWood, plank, awning, iron, thatch, roofsRed, shingle }, lit, water: [] };
  // a fire in an iron bowl on a stone foot: by a gate, it shows the way in after dark
  const brazier = (x: number, z: number, color = FIRE) => {
    const y = w.geo.height(x, z);
    darkStone.push(place(new THREE.CylinderGeometry(0.34, 0.5, 1.15, 7), x, y + 0.57, z));
    iron.push(place(new THREE.CylinderGeometry(0.68, 0.36, 0.42, 8), x, y + 1.36, z));
    lit.glow.push(glowing(place(new THREE.CylinderGeometry(0.58, 0.58, 0.07, 8), x, y + 1.6, z), '#ff5a1c', '#2b2623', 1.6));
    lit.glow.push(...flame(x, y + 1.6, z, 1.25, color));
    lit.halos.push({ x, y: y + 2.2, z, color, size: 5.5 });
    lit.pools.push({ x, y, z, color, radius: 10 });
    lit.sources.push({ x, y: y + 2.4, z, color, power: 34 });
  };
  const geo = w.geo;
  const H = KEEP_HALF;

  for (const k of w.keeps) {
    const s = k.site;
    const y0 = geo.height(s.x, s.z) - 0.5;
    const P = (u: number, v: number) => w.keepToWorld(s, u, v);
    const wallH = 9;
    // walls, towers, gatehouse, donjon and yard: everything that never changes hands
    keepStonework(k.index).setDown(yard, s.x, y0, s.z, s.facing);
    // Recessed vault and individually jointed arch stones on its outer face.
    const arch = (inner: number, outer: number, from: number, to: number, depth: number, u: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(inner * Math.cos(from), inner * Math.sin(from));
      shape.lineTo(outer * Math.cos(from), outer * Math.sin(from));
      shape.lineTo(outer * Math.cos(to), outer * Math.sin(to));
      shape.lineTo(inner * Math.cos(to), inner * Math.sin(to));
      shape.closePath();
      const block = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
      const at = P(u, 0);
      return place(block, at.x, y0 + 5.45, at.z, Math.PI / 2 - s.facing);
    };
    for (let i = 0; i < 11; i++) {
      const start = i * Math.PI / 11, end = (i + 1) * Math.PI / 11;
      darkStone.push(arch(3.45, 4.3, start, end, 1.45, H + .84));
      stone.push(arch(3.58, i === 5 ? 4.72 : 4.45, start + .009, end - .009, .28, H + 2.3));
    }
    for (const side of [-1, 1]) {
      const at = P(H + 1.55, side * 4.0);
      darkStone.push(place(new THREE.BoxGeometry(1.6, 5.45, 1.08), at.x, y0 + 2.725, at.z, -s.facing));
      for (let course = 0; course < 5; course++) {
        const face = P(H + 2.44, side * 4.0);
        stone.push(place(new THREE.BoxGeometry(.32, 1.04, .88), face.x, y0 + (course + .5) * 1.09, face.z, -s.facing));
      }
    }
    // the roofs are slated in the colour of whoever holds the keep, and change with it
    const roofMat = surfaceMaterial('slate', ownerColor(k.owner));
    const bannerMat = clothMaterial(k.owner, 'banner');
    const flagMat = clothMaterial(k.owner, 'flag');
    const banners: THREE.Mesh[] = [];
    const roof = new THREE.Mesh(keepRoofs().rotateY(-s.facing).translate(s.x, y0, s.z), roofMat);
    roof.castShadow = true;
    group.add(roof);
    const roofs = [roof];
    // banners on the gatehouse and donjon
    for (const [u, v, hh] of [[H + 2.66, -4.8, wallH + 2.5], [H + 2.66, 4.8, wallH + 2.5], [-12.9, 0, 13]] as [number, number, number][]) {
      const bp = P(u, v);
      const ban = new THREE.Mesh(BANNER_GEO, bannerMat);
      ban.position.set(bp.x, y0 + hh - 1.5, bp.z);
      ban.rotation.y = -s.facing + Math.PI / 2;
      ban.userData.cloth = 'banner';
      ban.userData.keep = k.index;
      ban.userData.owner = k.owner;
      banners.push(ban);
      group.add(ban);
    }
    // flag on a pole above the donjon
    const fp = P(DONJON.x, 0);
    wood.push(place(new THREE.CylinderGeometry(0.12, 0.12, 7.4, 5), fp.x, y0 + DONJON_RIDGE + 3.5, fp.z));
    const flag = new THREE.Mesh(FLAG_GEO, flagMat);
    flag.position.set(fp.x + Math.cos(s.facing + Math.PI / 2) * 1.7, y0 + 26.3, fp.z + Math.sin(s.facing + Math.PI / 2) * 1.7);
    flag.rotation.y = -s.facing;
    flag.userData.wave = true;
    flag.userData.cloth = 'flag';
    flag.userData.keep = k.index;
    flag.userData.owner = k.owner;
    banners.push(flag);
    group.add(flag);
    // after dark: fires either side of the gate, and candlelight in the tower slits and the donjon
    for (const side of [-1, 1]) { const b = P(H + 4.6, side * 6.1); brazier(b.x, b.z); }
    const candle = '#ffb55c';
    const slit = (wide: number, tall: number, x: number, y: number, z: number, rot: number, size: number) => {
      darkStone.push(place(new THREE.BoxGeometry(wide + 0.2, tall + 0.16, 0.2), x, y, z, rot));
      lit.glow.push(glowing(place(new THREE.BoxGeometry(wide, tall, 0.3), x, y, z, rot), candle, '#1c1814', 2.0));
      lit.halos.push({ x, y, z, color: candle, size });
    };
    KEEP_CORNERS.forEach(([cu, cv], ti) => {
      const c = P(cu, cv);
      for (let j = 0; j < 4; j++) {
        if (hash2(k.index * 4 + ti, j, 311) < 0.3) continue;
        const a = j * Math.PI / 2 + Math.PI / 4 + ti;
        const up = j % 2 ? 8.6 : 5.4;
        const r = TOWER_R.foot - (TOWER_R.foot - TOWER_R.head) * up / TOWER_H;
        slit(0.3, 1.25, c.x + r * Math.sin(a), y0 + up, c.z + r * Math.cos(a), a, 1.7);
      }
    });
    [[-4.2, 8.5], [0, 8.5], [4.2, 8.5], [-2.1, 12.4], [2.1, 12.4]].forEach(([v, up], wi) => {
      if (hash2(k.index, wi, 312) < 0.25) return;
      const wp = P(-12.95, v);
      slit(0.75, 1.5, wp.x, y0 + up, wp.z, Math.PI / 2 - s.facing, 2.2);
    });
    // the door and its rubble
    const dp = P(H, 0);
    const door = new THREE.Mesh(doorStages[0], doorMaterial);
    door.position.set(dp.x, y0 + 3.5, dp.z);
    door.rotation.y = -s.facing;
    door.castShadow = true;
    group.add(door);
    // what is left of the gate once it is broken: stubs at the hinges, planks on the ground
    const rubble = new THREE.Mesh(shattered, doorMaterial);
    rubble.position.copy(door.position);
    rubble.rotation.y = -s.facing;
    rubble.castShadow = true;
    rubble.visible = false;
    group.add(rubble);
    // the healer's tent, pitched only once a hero pays for it
    const tentMat = new THREE.MeshLambertMaterial({ color: ownerColor(k.owner), side: THREE.DoubleSide });
    const tent = healerTent(tentMat);
    const tp = P(TENT_AT.u, TENT_AT.v);
    tent.position.set(tp.x, y0 + 0.5, tp.z);
    tent.rotation.y = -s.facing;
    tent.visible = false;
    group.add(tent);
    keepViews.push({ roofs, banners, door, doorStages, rubble, roofMat, owner: k.owner, tent, tentMat });
  }

  // Houses, styled per realm.
  w.houses.forEach((h, hi) => {
    const y0 = geo.height(h.x, h.z) - 0.3;
    if (h.realm === 0) {
      // each house has its own wash on the walls and its own batch of tiles on the roof
      const wash = LIMEWASH[Math.floor(hash2(hi, 3, 320) * LIMEWASH.length)], clay = CLAY[Math.floor(hash2(hi, 4, 320) * CLAY.length)];
      plaster.push(place(tint(new THREE.BoxGeometry(h.w, 4.2, h.d), wash), h.x, y0 + 2.1, h.z, -h.rot));
      wood.push(place(new THREE.BoxGeometry(h.w + 0.2, 0.4, h.d + 0.2), h.x, y0 + 4.3, h.z, -h.rot));
      roofsRed.push(place(tint(pitched(h.w + 1.2, h.d + 0.8, 3.2), clay), h.x, y0 + 4.4, h.z, -h.rot));
      // a line of capping tiles along the ridge
      roofsRed.push(place(tint(new THREE.CylinderGeometry(0.2, 0.2, h.d + 0.9, 6, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), clay), h.x, y0 + 7.72, h.z, -h.rot));
      // the chimney: a stone stack with a capstone (`hearthVents` in life.ts puts the smoke over it)
      const cx = h.x + Math.cos(h.rot) * (h.w / 2 - 1), cz = h.z + Math.sin(h.rot) * (h.w / 2 - 1);
      darkStone.push(place(new THREE.BoxGeometry(0.8, 1.8, 0.8), cx, y0 + 6.2, cz, -h.rot));
      stone.push(place(new THREE.BoxGeometry(1.0, 0.16, 1.0), cx, y0 + 7.18, cz, -h.rot));
      valmoranFacade(h, hi, y0, { plaster, wood, darkWood }, lit, wash);
    } else if (h.realm === 1) {
      eldwynRoundhouse(h, hi, y0, { plaster, thatch, reeds, wood, darkWood, darkStone }, lit);
    } else {
      hrothLonghouse(h, hi, y0, { darkWood, wood, shingle, plank, darkStone, stone }, lit);
    }
    houseYard(h, hi, (x, z) => geo.height(x, z), yard);
  });

  // A street lamp, in the fashion of its realm; `toward` is the way its light leans.
  const lamp = (x: number, z: number, realm: number, toward: number) => {
    const y = geo.height(x, z);
    const light = REALM_LIGHT[realm];
    let top = y + 2.85, lx = x, lz = z;
    if (realm === 0) {
      // Valmora: a glazed iron lantern on a post
      darkWood.push(place(new THREE.CylinderGeometry(0.1, 0.13, 2.6, 5), x, y + 1.3, z));
      iron.push(place(new THREE.BoxGeometry(0.5, 0.07, 0.5), x, y + 2.62, z));
      for (const cx of [-1, 1]) for (const cz of [-1, 1]) iron.push(place(new THREE.BoxGeometry(0.045, 0.5, 0.045), x + cx * 0.19, y + 2.9, z + cz * 0.19));
      iron.push(place(new THREE.ConeGeometry(0.4, 0.3, 4).rotateY(Math.PI / 4), x, y + 3.3, z));
      lit.glow.push(glowing(place(new THREE.BoxGeometry(0.34, 0.5, 0.34), x, y + 2.9, z), light, '#b9b29a'));
      top = y + 2.9;
    } else if (realm === 1) {
      // Eldwyn: a seed of light hung from a bent bough
      const cs = Math.cos(toward), sn = Math.sin(toward);
      const bough = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.12, 1.6, 0), new THREE.Vector3(0.05, 3.0, 0), new THREE.Vector3(0.5, 3.45, 0), new THREE.Vector3(0.9, 3.2, 0)]);
      darkWood.push(place(new THREE.TubeGeometry(bough, 10, 0.09, 5, false), x, y, z, -toward));
      lx = x + cs * 0.9; lz = z + sn * 0.9;
      darkWood.push(place(new THREE.CylinderGeometry(0.015, 0.015, 0.3, 3), lx, y + 3.05, lz));
      wood.push(place(new THREE.ConeGeometry(0.2, 0.2, 6), lx, y + 2.93, lz));
      lit.glow.push(glowing(place(new THREE.IcosahedronGeometry(0.2, 1).scale(1, 1.3, 1), lx, y + 2.66, lz), light, '#c2c99c', 1.45));
      top = y + 2.62;
    } else {
      // Hroth: a basket of fire on a pole
      darkWood.push(place(new THREE.CylinderGeometry(0.1, 0.14, 2.9, 5), x, y + 1.45, z));
      iron.push(place(new THREE.CylinderGeometry(0.3, 0.15, 0.4, 6), x, y + 3.05, z));
      lit.glow.push(glowing(place(new THREE.CylinderGeometry(0.25, 0.25, 0.05, 6), x, y + 3.27, z), '#ff5a1c', '#2b2623', 1.6));
      lit.glow.push(...flame(x, y + 3.27, z, 0.75, light));
      top = y + 3.6;
    }
    lit.halos.push({ x: lx, y: top, z: lz, color: light, size: realm === 2 ? 4.2 : 3.4 });
    lit.pools.push({ x: lx, y, z: lz, color: light, radius: 8.5 });
    lit.sources.push({ x: lx, y: top + 0.2, z: lz, color: light, power: 20 });
  };

  // Towns and gates.
  for (const s of SITES) {
    const y0 = geo.height(s.x, s.z);
    if (s.kind === 'town') {
      // the heart of the square, facing the road in, and the well off to one side
      centrepiece(s.realm as number).setDown(yard, s.x, y0, s.z, s.facing);
      const wp = townWell(s);
      well(s.realm as number).setDown(yard, wp.x, geo.height(wp.x, wp.z), wp.z, wp.turn + Math.PI / 2);
      // stalls
      for (let i = 0; i < 3; i++) {
        const a = s.facing + Math.PI + (i - 1) * 0.6;
        const x = s.x + Math.cos(a) * 11, z = s.z + Math.sin(a) * 11;
        // its front to the middle of the square
        stall(s.realm as number, i).setDown(yard, x, y0, z, a + Math.PI / 2);
      }
      // lamp posts along the road out, and round the square
      for (let i = 1; i <= 4; i++) {
        const x = s.x + Math.cos(s.facing) * (18 + i * 10) + Math.cos(s.facing + Math.PI / 2) * 5;
        const z = s.z + Math.sin(s.facing) * (18 + i * 10) + Math.sin(s.facing + Math.PI / 2) * 5;
        lamp(x, z, s.realm as number, s.facing - Math.PI / 2);
      }
      for (const turn of [-2.25, -1.2, 1.2, 2.25]) {
        const a = s.facing + turn;
        lamp(s.x + Math.cos(a) * 17, s.z + Math.sin(a) * 17, s.realm as number, a + Math.PI);
      }
    }
    if (s.kind === 'gate') {
      // fires either side of the way through; the stones and the arch are built in gates.ts
      for (const sv of [-1, 1]) {
        const u = -ARCH.back + 3.4, v = sv * (ARCH.half + 2.2);
        brazier(s.x + Math.cos(s.facing) * u - Math.sin(s.facing) * v, s.z + Math.sin(s.facing) * u + Math.cos(s.facing) * v, REALM_LIGHT[s.realm as number]);
      }
    }
  }
  const gates = buildGates(geo, lit);
  group.add(gates.group);
  // the roadside: lanterns of each realm's own make lean in over the road, and the rest is built where it was planned
  const wayside = planWayside(geo);
  for (const s of wayside) if (s.kind === 'lantern') lamp(s.x, s.z, s.realm, Math.atan2(-s.dx * s.side, s.dz * s.side));
  group.add(buildWayside(geo, wayside));
  // the watchposts burn by the same clock the gates turn by
  const beacons = buildBeacons(geo, gates.time);
  group.add(beacons.group);

  const add = (gs: THREE.BufferGeometry[], m: THREE.Material, keepUV = false) => {
    if (!gs.length) return;
    // a surface that takes each piece's own colour needs every piece to have one
    if ((m as THREE.MeshLambertMaterial).vertexColors) for (const g of gs) if (!g.attributes.color) tint(g, '#ffffff');
    const mesh = new THREE.Mesh(merge(gs, keepUV), m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  add(masonry, ashlarMaterial());
  add(stone, surfaceMaterial('stone'));
  add(darkStone, surfaceMaterial('stone', '#c2beb8'));
  add(wood, surfaceMaterial('weathered', C.wood));
  add(plaster, surfaceMaterial('plaster', '#ffffff', true));
  add(roofsRed, surfaceMaterial('tiles', '#ffffff', true));
  add(thatch, surfaceMaterial('straw'));
  add(reeds, reedMaterial(), true);
  add(darkWood, surfaceMaterial('weathered', '#4a3626'));
  add(shingle, surfaceMaterial('shingles', '#ffffff', true));
  add(plank, surfaceMaterial('planks', '#ffffff', true));
  add(awning, surfaceMaterial('weathered', '#ffffff', true));
  add(iron, mat('#2b2927'));
  if (yard.water.length) {
    const basins = new THREE.Mesh(merge(yard.water), basinWaterMaterial());
    basins.name = 'basin water';
    group.add(basins);
  }

  return { group, keepViews, gateTime: gates.time, beaconFires: beacons.fires, lit };
}

/**
 * The face of a Valmoran house: a door with a dark surround under a projecting lintel, shuttered
 * windows, corner posts and a mid rail, and plaster gables with a king post. The front (local +z)
 * faces the town square. Three variants, so the square isn't one house repeated.
 */
function valmoranFacade(h: { x: number; z: number; w: number; d: number; rot: number }, i: number, y0: number, b: { plaster: THREE.BufferGeometry[]; wood: THREE.BufferGeometry[]; darkWood: THREE.BufferGeometry[] }, lit: Lit, wash: string) {
  const light = REALM_LIGHT[0];
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  const world = (x: number, z: number) => ({ x: h.x + x * cs - z * sn, z: h.z + x * sn + z * cs });
  let panes = 0;
  const at = (g: THREE.BufferGeometry, x: number, y: number, z: number) => b.darkWood.push(place(g.translate(x, y, z), h.x, y0, h.z, -h.rot));
  const wd = (g: THREE.BufferGeometry, x: number, y: number, z: number) => b.wood.push(place(g.translate(x, y, z), h.x, y0, h.z, -h.rot));
  const pl = (g: THREE.BufferGeometry, x: number, y: number, z: number) => b.plaster.push(place(tint(g, wash).translate(x, y, z), h.x, y0, h.z, -h.rot));
  const fz = h.d / 2, hw = h.w / 2;
  const variant = i % 3;
  // corner posts and a mid rail all round
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) at(new THREE.BoxGeometry(0.34, 4.2, 0.34), sx * (hw - 0.1), 2.1, sz * (fz - 0.1));
  for (const sz of [-1, 1]) at(new THREE.BoxGeometry(h.w + 0.06, 0.22, 0.12), 0, 2.85, sz * (fz + 0.04));
  for (const sx of [-1, 1]) at(new THREE.BoxGeometry(0.12, 0.22, h.d + 0.06), sx * (hw + 0.04), 2.85, 0);
  // the door: surround, leaf, step and a lintel that stands proud of the wall
  const dx = variant === 1 ? -Math.min(1.2, hw - 1.6) : 0;
  for (const sx of [-1, 1]) at(new THREE.BoxGeometry(0.2, 2.5, 0.18), dx + sx * 0.75, 1.25, fz + 0.06);
  at(new THREE.BoxGeometry(1.9, 0.28, 0.5), dx, 2.62, fz + 0.2);
  wd(new THREE.BoxGeometry(1.3, 2.3, 0.1), dx, 1.15, fz + 0.04);
  at(new THREE.BoxGeometry(0.08, 0.08, 0.06), dx + 0.42, 1.15, fz + 0.12);
  wd(new THREE.BoxGeometry(1.8, 0.22, 0.6), dx, 0.11, fz + 0.3);
  // a shuttered window: dark pane, a sill, a shutter either side
  const window = (x: number, y: number, z: number, along: 'x' | 'z', out: number) => {
    const g = (w: number, hh: number, dd: number) => (along === 'x' ? new THREE.BoxGeometry(w, hh, dd) : new THREE.BoxGeometry(dd, hh, w));
    const P = (u: number, o: number) => (along === 'x' ? [x + u, z + o * out] : [x + o * out, z + u]);
    let [px, pz] = P(0, 0.03);
    // most windows have a candle behind them after dark, and a lattice across the glass
    if (hash2(i, panes++, 313) < 0.72) {
      lit.glow.push(glowing(place(g(0.9, 1.0, 0.06).translate(px, y, pz), h.x, y0, h.z, -h.rot), light, '#2a2019', 1.9, 0.25));
      [px, pz] = P(0, 0.065); at(g(0.05, 1.0, 0.03), px, y, pz); at(g(0.9, 0.05, 0.03), px, y, pz);
      const [hx, hz] = P(0, 0.3), [gx, gz] = P(0, 1.9);
      const halo = world(hx, hz), ground = world(gx, gz);
      lit.halos.push({ x: halo.x, y: y0 + y, z: halo.z, color: light, size: 2.0 });
      if (y < 3) lit.pools.push({ x: ground.x, y: y0 + 0.3, z: ground.z, color: light, radius: 3.4 });
    } else at(g(0.9, 1.0, 0.06), px, y, pz);
    [px, pz] = P(0, 0.12); wd(g(1.1, 0.12, 0.25), px, y - 0.56, pz);
    for (const s of [-1, 1]) { [px, pz] = P(s * 0.7, 0.07); wd(g(0.46, 1.06, 0.07), px, y, pz); }
  };
  // windows on the front, kept clear of the door and the corners
  const spots = variant === 1 ? [dx + 2.4] : [-1, 1].map((s) => s * Math.max(2.2, hw - 1.4));
  for (const x of spots) if (Math.abs(x) + 1.0 < hw - 0.3 && Math.abs(x - dx) > 2.0) window(x, 1.9, fz, 'x', 1);
  if (variant === 1) {
    // a flower box under the window
    const x = spots[0];
    if (Math.abs(x) + 1.0 < hw - 0.3) { wd(new THREE.BoxGeometry(1.0, 0.3, 0.32), x, 1.15, fz + 0.2); pl(new THREE.BoxGeometry(0.9, 0.12, 0.2), x, 1.35, fz + 0.2); }
  }
  // one window on each side wall
  for (const s of [-1, 1]) window(s * hw, 1.9, (variant === 2 ? -1 : 1) * Math.min(1.2, fz - 1.6), 'z', s);
  // plaster gable ends under the eaves, a king post up the front one, and a little window over the door
  for (const sz of [-1, 1]) {
    const g = gable(h.w - 0.1, 0.1, 3.0);
    pl(g, 0, 4.45, sz * (fz - 0.02));
  }
  at(new THREE.BoxGeometry(h.w - 0.4, 0.2, 0.1), 0, 4.6, fz + 0.06);
  if (variant === 2) window(0, 5.35, fz, 'x', 1);
  else at(new THREE.BoxGeometry(0.22, 2.6, 0.1), 0, 5.75, fz + 0.06);
  // what spills from the front of the house lights whoever stands at the door
  const door = world(dx, fz + 1.6);
  lit.sources.push({ x: door.x, y: y0 + 2.3, z: door.z, color: light, power: 8 });
}

/**
 * An Eldwyn roundhouse: living timber bent round a family hearth. A stone plinth; timber ribs that
 * rise from it and curve in under the eave; woven wattle bands between them over daub; a thick,
 * uneven eave under two courses of thatch and a smoke vent; a recessed entrance framed by bent
 * posts, facing the square (local +z). Seeded per house: a porch on some, and the size of the eave.
 */
function eldwynRoundhouse(h: { x: number; z: number; w: number; d: number; rot: number }, i: number, y0: number, b: Record<'plaster' | 'thatch' | 'reeds' | 'wood' | 'darkWood' | 'darkStone', THREE.BufferGeometry[]>, lit: Lit) {
  const light = REALM_LIGHT[1], hearth = '#e9c06a';
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  const world = (x: number, z: number) => ({ x: h.x + x * cs - z * sn, z: h.z + x * sn + z * cs });
  const rad = Math.min(h.w, h.d) * 0.55;
  const at = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => list.push(place(g.translate(x, y, z), h.x, y0, h.z, -h.rot));
  let seed = (i * 7919 + 13) >>> 0;
  const rand = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const eave = rad + 1.3 + rand() * 0.5;
  const porch = i % 3 === 0;
  // plinth and daub wall
  at(b.darkStone, new THREE.CylinderGeometry(rad + 0.3, rad + 0.45, 0.55, 14), 0, 0.27, 0);
  at(b.plaster, tint(new THREE.CylinderGeometry(rad, rad, 3.4, 14), DAUB[Math.floor(hash2(i, 5, 320) * DAUB.length)]), 0, 2.2, 0);
  // ribs: bent timbers from the plinth up the wall and in under the eave, the doorway left clear
  const ribs = 10;
  for (let k = 0; k < ribs; k++) {
    const a = (k / ribs) * Math.PI * 2 + Math.PI / ribs;
    if (Math.abs(Math.atan2(Math.sin(a - Math.PI / 2), Math.cos(a - Math.PI / 2))) < 0.42) continue; // the doorway, toward +z
    const ca = Math.cos(a), sa = Math.sin(a), r0 = rad + 0.08;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(ca * (r0 + 0.12), 0.5, sa * (r0 + 0.12)), new THREE.Vector3(ca * (r0 + 0.05), 3.4, sa * (r0 + 0.05)), new THREE.Vector3(ca * (r0 - 0.6), 4.05, sa * (r0 - 0.6)));
    at(b.darkWood, new THREE.TubeGeometry(curve, 6, 0.13, 5, false));
  }
  // wattle: woven bands round the wall, between the ribs
  for (const [y, t] of [[1.25, 0.07], [1.85, 0.06], [2.45, 0.07], [3.05, 0.06]] as const) {
    // the ring's gap turned to the doorway, at +z
    const g = new THREE.TorusGeometry(rad + 0.06, t, 4, 28, Math.PI * 2 - 0.9).rotateX(Math.PI / 2).rotateY(-(Math.PI / 2 + 0.45));
    at(b.wood, g, 0, y, 0);
  }
  // the eave: a thick, uneven skirt of thatch, then two courses climbing to the vent
  const course = (g: THREE.BufferGeometry, radius: number, y: number) => {
    const uv = g.attributes.uv;
    // Whole tiles meet at the cone seam, with about a metre of reed bundles per tile.
    const repeats = Math.round(2 * Math.PI * radius);
    const normals = g.attributes.normal;
    for (let k = 0; k < uv.count; k++) {
      // The underside shows cut ends. Keep the long fibres on the sloping faces.
      if (Math.abs(normals.getY(k)) > 0.98) uv.setXY(k, 0.5, 0);
      else uv.setX(k, uv.getX(k) * repeats);
    }
    at(b.reeds, g, 0, y, 0);
  };
  const segments = 128;
  const skirt = new THREE.CylinderGeometry(eave, eave + 0.25, 0.7, segments, 1, false);
  const sp = skirt.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < sp.count; k++) {
    const x = sp.getX(k), z = sp.getZ(k), a = Math.atan2(z, x);
    const f = 1 + Math.sin(a * 5 + i) * 0.03 + Math.sin(a * 11 + i * 2) * 0.02;
    sp.setX(k, x * f); sp.setZ(k, z * f);
    if (sp.getY(k) < 0) {
      // The side and cap duplicate rim vertices. Give both the same cut length.
      const bundle = (Math.round(a * segments / (2 * Math.PI)) + segments) % segments;
      sp.setY(k, sp.getY(k) - Math.abs(Math.sin(a * 7 + i)) * 0.18 - hash2(bundle, i, 146) * 0.22);
    }
  }
  course(skirt, eave, 3.75);
  course(new THREE.ConeGeometry(eave - 0.1, 2.3, 16, 1, true), eave, 5.15);
  course(new THREE.ConeGeometry(eave * 0.62, 2.4, 14), eave * 0.62, 6.55);
  // smoke vent at the top
  at(b.darkWood, new THREE.CylinderGeometry(0.28, 0.34, 0.6, 7), 0, 7.75, 0);
  at(b.thatch, new THREE.ConeGeometry(0.52, 0.45, 7), 0, 8.2, 0);
  // the doorway: a dark recess framed by two bent posts and an arched lintel
  at(b.darkWood, new THREE.BoxGeometry(1.3, 2.25, 0.5), 0, 1.65, rad - 0.12);
  for (const s of [-1, 1]) at(b.darkWood, new THREE.CylinderGeometry(0.13, 0.16, 2.6, 6), s * 0.8, 1.85, rad + 0.12);
  at(b.darkWood, new THREE.TorusGeometry(0.8, 0.13, 5, 10, Math.PI), 0, 3.05, rad + 0.12);
  at(b.wood, new THREE.BoxGeometry(1.7, 0.18, 0.7), 0, 0.6, rad + 0.35);
  // the hearth shows through the doorway after dark, and through a small window either side of it
  if (hash2(i, 1, 314) < 0.85) {
    lit.glow.push(glowing(place(new THREE.BoxGeometry(1.15, 2.05, 0.06).translate(0, 1.62, rad + 0.16), h.x, y0, h.z, -h.rot), hearth, '#17120e', 1.0, 0.9));
    const halo = world(0, rad + 0.5), ground = world(0, rad + 2.4);
    lit.halos.push({ x: halo.x, y: y0 + 1.5, z: halo.z, color: light, size: 2.8 });
    lit.pools.push({ x: ground.x, y: y0 + 0.3, z: ground.z, color: light, radius: 4.6 });
    lit.sources.push({ x: ground.x, y: y0 + 2.2, z: ground.z, color: light, power: 11 });
  }
  for (const s of [-1, 1]) {
    const a = Math.PI / 2 + s * 0.9425, ca = Math.cos(a), sa = Math.sin(a);
    at(b.darkWood, new THREE.BoxGeometry(0.66, 0.54, 0.12).rotateY(Math.PI / 2 - a), ca * (rad + 0.02), 2.15, sa * (rad + 0.02));
    const pane = new THREE.BoxGeometry(0.5, 0.38, 0.12).rotateY(Math.PI / 2 - a).translate(ca * (rad + 0.06), 2.15, sa * (rad + 0.06));
    if (hash2(i, s, 315) < 0.7) {
      lit.glow.push(glowing(place(pane, h.x, y0, h.z, -h.rot), light, '#201a14', 1.9));
      const halo = world(ca * (rad + 0.3), sa * (rad + 0.3));
      lit.halos.push({ x: halo.x, y: y0 + 2.15, z: halo.z, color: light, size: 1.7 });
    } else at(b.darkWood, pane);
  }
  if (porch) {
    // a small thatched porch on two posts
    for (const s of [-1, 1]) at(b.darkWood, new THREE.CylinderGeometry(0.1, 0.12, 2.9, 6), s * 1.0, 1.95, rad + 1.25);
    const g = gable(2.6, 1.7, 0.9);
    at(b.thatch, g, 0, 3.35, rad + 0.75);
  }
}

/**
 * A Hroth longhouse, a timber hall built for a fjord winter. A low stone footing; plank walls
 * framed into bays by posts and plates; a steep roof with thick eaves, its gable ends trimmed with
 * carved bargeboards whose tips cross above the ridge; an entry recessed behind a porch at the
 * front gable (local +z, toward the square). Shields hang on some halls, woodpiles stand by others.
 */
function hrothLonghouse(h: { x: number; z: number; w: number; d: number; rot: number }, i: number, y0: number, b: Record<'darkWood' | 'wood' | 'shingle' | 'plank' | 'darkStone' | 'stone', THREE.BufferGeometry[]>, lit: Lit) {
  const light = REALM_LIGHT[2];
  const cs = Math.cos(h.rot), sn = Math.sin(h.rot);
  const world = (x: number, z: number) => ({ x: h.x + x * cs - z * sn, z: h.z + x * sn + z * cs });
  const at = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, x = 0, y = 0, z = 0) => list.push(place(g.translate(x, y, z), h.x, y0, h.z, -h.rot));
  const L = h.d + 3, hw = h.w / 2, hl = L / 2;
  const wallH = 3.0, roofW = h.w + 2.0, roofH = 5.2, roofL = L + 0.9;
  // footing and plank walls
  at(b.darkStone, new THREE.BoxGeometry(h.w + 0.5, 0.6, L + 0.5), 0, 0.3, 0);
  const boards = TARRED[Math.floor(hash2(i, 6, 320) * TARRED.length)], shakes = SHAKES[Math.floor(hash2(i, 7, 320) * SHAKES.length)];
  at(b.plank, tint(new THREE.BoxGeometry(h.w, wallH, L), boards), 0, 0.6 + wallH / 2, 0);
  // the frame: posts marking the bays down the long walls, corner posts, a plate along the top
  const bays = Math.max(3, Math.round(L / 2.4));
  for (let k = 0; k <= bays; k++) {
    const z = -hl + (k / bays) * L;
    for (const s of [-1, 1]) at(b.wood, new THREE.BoxGeometry(0.28, wallH, 0.3), s * (hw + 0.06), 0.6 + wallH / 2, z);
  }
  for (const s of [-1, 1]) at(b.wood, new THREE.BoxGeometry(0.32, 0.3, L + 0.3), s * (hw + 0.08), 0.6 + wallH - 0.1, 0);
  for (const sz of [-1, 1]) for (const s of [-1, 1]) at(b.wood, new THREE.BoxGeometry(0.3, wallH, 0.3), s * (hw - 0.2), 0.6 + wallH / 2, sz * (hl + 0.06));
  // the roof: steep, its eaves thickened by a board along each lower edge
  const base = 0.6 + wallH - 0.15;
  at(b.shingle, tint(gable(roofW, roofL, roofH), shakes), 0, base, 0);
  // the smoke louvre: a little roof of its own, raised on the ridge over the fire
  at(b.darkWood, new THREE.BoxGeometry(0.7, 0.4, 1.5), 0, base + roofH + 0.05, 0);
  at(b.shingle, tint(gable(1.3, 1.9, 0.5), shakes), 0, base + roofH + 0.25, 0);
  // the gable ends are boarded, not shingled
  for (const sz of [-1, 1]) at(b.plank, tint(gable(roofW - 0.5, 0.04, roofH - 0.5), boards), 0, base + 0.1, sz * (roofL / 2 + 0.005));
  const slope = Math.atan2(roofH, roofW / 2), rafter = Math.hypot(roofH, roofW / 2);
  for (const s of [-1, 1]) at(b.darkWood, new THREE.BoxGeometry(0.35, 0.45, roofL + 0.1), s * (roofW / 2 - 0.1), base + 0.1, 0);
  // bargeboards up both slopes at each gable end, crossing into carved tips above the ridge
  for (const sz of [-1, 1]) {
    const z = sz * (roofL / 2 + 0.08);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(rafter + 1.4, 0.4, 0.14).translate((rafter + 1.4) / 2 - 0.2, 0, 0);
      g.rotateZ(s > 0 ? Math.PI - slope : slope);
      at(b.darkWood, g, s * (roofW / 2 + 0.1), base, z);
    }
  }
  // the entry: a framed doorway at the front gable, sheltered by a lean-to porch on two posts
  const fz = hl;
  at(b.darkWood, new THREE.BoxGeometry(1.4, 2.3, 0.2), 0, 0.6 + 1.15, fz + 0.04);
  for (const s of [-1, 1]) at(b.wood, new THREE.BoxGeometry(0.26, 2.6, 0.24), s * 0.83, 0.6 + 1.3, fz + 0.1);
  at(b.wood, new THREE.BoxGeometry(2.0, 0.3, 0.3), 0, 0.6 + 2.6, fz + 0.12);
  for (const s of [-1, 1]) at(b.wood, new THREE.BoxGeometry(0.28, 2.75, 0.28), s * 1.4, 0.6 + 1.37, fz + 1.7);
  at(b.wood, new THREE.BoxGeometry(3.2, 0.26, 0.28), 0, 0.6 + 2.75, fz + 1.7);
  // the lean-to: from the gable wall above the door, down over the posts
  const lean = new THREE.BoxGeometry(3.6, 0.22, 2.3).rotateX(0.28);
  at(b.shingle, tint(lean, shakes), 0, 0.6 + 3.05, fz + 1.05);
  at(b.darkStone, new THREE.BoxGeometry(3.0, 0.3, 2.0), 0, 0.15, fz + 1.0);
  // the long fire inside: it shows at the door, at the wind-eye under each gable and at slits under the eaves
  if (hash2(i, 1, 316) < 0.88) {
    lit.glow.push(glowing(place(new THREE.BoxGeometry(1.2, 2.1, 0.06).translate(0, 0.6 + 1.1, fz + 0.17), h.x, y0, h.z, -h.rot), '#ff7a2e', '#17120e', 1.1, 0.9));
    const halo = world(0, fz + 0.6), ground = world(0, fz + 2.9);
    lit.halos.push({ x: halo.x, y: y0 + 1.7, z: halo.z, color: light, size: 3.0 });
    lit.pools.push({ x: ground.x, y: y0 + 0.3, z: ground.z, color: light, radius: 5 });
    lit.sources.push({ x: ground.x, y: y0 + 2.3, z: ground.z, color: light, power: 13 });
    for (const sz of [-1, 1]) {
      const z = sz * (roofL / 2 + 0.03);
      at(b.wood, new THREE.BoxGeometry(0.74, 0.74, 0.1), 0, base + 2.5, z);
      lit.glow.push(glowing(place(new THREE.BoxGeometry(0.5, 0.5, 0.14).translate(0, base + 2.5, z), h.x, y0, h.z, -h.rot), light, '#201a14', 1.9));
      const eye = world(0, z + sz * 0.3);
      lit.halos.push({ x: eye.x, y: y0 + base + 2.5, z: eye.z, color: light, size: 1.8 });
    }
    for (let k = 0; k < bays; k++) {
      const z = -hl + ((k + 0.5) / bays) * L;
      for (const s of [-1, 1]) {
        if (hash2(i * 2 + (s + 1) / 2, k, 317) < 0.45) continue;
        lit.glow.push(glowing(place(new THREE.BoxGeometry(0.1, 0.26, 0.6).translate(s * (hw + 0.02), 0.6 + 2.35, z), h.x, y0, h.z, -h.rot), light, '#201a14', 1.8));
      }
    }
  }
  if (i % 2 === 0) {
    // round shields hung along one long wall
    for (let k = 0; k < 3; k++) {
      const z = -hl + ((k + 1) / 4) * L;
      at(b.wood, new THREE.CylinderGeometry(0.55, 0.55, 0.08, 12).rotateZ(Math.PI / 2), hw + 0.12, 2.2, z);
      at(b.stone, new THREE.SphereGeometry(0.14, 6, 4).scale(0.6, 1, 1), hw + 0.18, 2.2, z);
    }
  } else {
    // a woodpile against the side wall
    for (let r = 0; r < 3; r++) for (let k = 0; k < 4 - r; k++) at(b.wood, new THREE.CylinderGeometry(0.16, 0.16, 1.6, 6).rotateX(Math.PI / 2), -hw - 0.35, 0.75 + r * 0.28, -1 + k * 0.34 + r * 0.17);
  }
}

/** Washes, clays, daubs, tarred boards and weathered shakes: what one house has that its neighbour hasn't. */
const LIMEWASH = ['#ffffff', '#fbf1dc', '#f6e3c4', '#f3ead9', '#f7e6da', '#ecebe0'];
const CLAY = ['#ffffff', '#f4ddd0', '#e2cbbf', '#ffe8d2', '#eed2bd'];
const DAUB = ['#f0e4c8', '#e6d6b4', '#e9ddc6', '#dccfae'];
const TARRED = ['#ffffff', '#e6dccf', '#cfc4b8', '#f3e4cf'];
const SHAKES = ['#ffffff', '#e8e4dc', '#d6d2cc', '#f2eadf'];

export function siteLabelPos(w: World, s: Site) {
  return { x: s.x, y: w.geo.height(s.x, s.z) + 30, z: s.z };
}
