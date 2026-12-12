import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { KEEP_HALF, KEEP_WINCH } from '../game/geo';
import { Kit, barrel, crate, handcart, haycock, sack, stores, woodpile } from './furniture';
import { lay, layRound } from './masonry';
import { box, lathe, sweep } from './shapes';

/**
 * A keep's stonework, built about the middle of its yard: +x runs out through the gate, +z along
 * the front wall, and y rises from the foot of the walls (half a metre under the turf). The sim
 * knows a keep as four wall lines with a gap, a circle at each corner and beside the gate, and the
 * donjon's box; everything here stands on those and leaves the gate passage and the yard clear.
 */

const H = KEEP_HALF;
/** The wall-walk, the gate's half-width as the sim has it, and how high each part stands. */
export const WALL_H = 9, WALL_T = 2.2, GATE_HALF = 3.6, GATEHOUSE_H = 14, TOWER_H = 12.4, DONJON_H = 16;
/** A corner tower's radius at its foot and at its head: the candle-lit slits sit on this face. */
export const TOWER_R = { foot: 3.75, head: 3.5 };
export const DONJON = { x: -17, w: 8, d: 14 };
/** The turf of the yard, above the foot of the walls. */
export const YARD_Y = 0.5;

type Place = (g: THREE.BufferGeometry) => THREE.BufferGeometry;
const placer = (x: number, z: number, turn: number): Place => (g) => g.rotateY(turn).translate(x, 0, z);
/** The turn that sets a run's outer face (+z as built) looking along each side of the keep. */
const OUT = { front: Math.PI / 2, back: -Math.PI / 2, left: 0, right: Math.PI };

/** A shape of one cross-section (`[z, y]` corners) run `len` along x, about its middle. */
export function prismX(profile: [number, number][], len: number) {
  const sh = new THREE.Shape();
  profile.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
  sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-len / 2, 0, 0);
}

/** A roof hipped at both ends: `w` by `d` at the eaves, its ridge `ridge` long and `h` up, running along z. */
export function hipped(w: number, d: number, h: number, ridge: number) {
  const a = [-w / 2, 0, -d / 2], b = [w / 2, 0, -d / 2], c = [w / 2, 0, d / 2], e = [-w / 2, 0, d / 2], r0 = [0, h, -ridge / 2], r1 = [0, h, ridge / 2];
  const tris = [[b, c, r1], [b, r1, r0], [e, a, r0], [e, r0, r1], [a, b, r0], [c, e, r1], [a, c, b], [a, e, c]];
  return solid(tris, new THREE.Vector3(0, h * 0.3, 0));
}

/** Triangles of a closed, convex shape, each turned to face away from a point inside it. */
function solid(tris: number[][][], inside: THREE.Vector3) {
  const pos: number[] = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  for (const [a, b, c] of tris) {
    A.fromArray(a); B.fromArray(b); C.fromArray(c);
    N.subVectors(B, A).cross(C.clone().sub(A));
    const out = N.dot(A.clone().sub(inside)) >= 0;
    pos.push(...a, ...(out ? b : c), ...(out ? c : b));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.computeVertexNormals();
  return g;
}

/** Lays stone into a kit: masonry gets its courses, and each keep starts its blocks somewhere else. */
class Mason {
  constructor(readonly kit: Kit, private shift: number) {}

  private laid(g: THREE.BufferGeometry) {
    const a = g.attributes.lay;
    for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) + this.shift);
    this.kit.add('masonry', g);
  }

  /** Coursed masonry with flat faces, standing from `foot` with its head at `top`. */
  ashlar(g: THREE.BufferGeometry, top: number, foot = 0) { this.laid(lay(g, foot, top)); }
  /** Coursed masonry round a drum that stands on (`cx`, `cz`). */
  drum(g: THREE.BufferGeometry, cx: number, cz: number, top: number, foot = 0) { this.laid(layRound(g, cx, cz, foot, top)); }
  /** Dressed stone: sills, copings, corbels, string courses. */
  dressed(g: THREE.BufferGeometry) { this.kit.add('stone', g); }
  /** The dark of an opening. */
  dark(g: THREE.BufferGeometry) { this.kit.add('iron', g); }

  /**
   * A crenellated parapet `len` long, carried out over a wall face on corbels. As built its face
   * line is z = 0 and the wall is behind it; `y` is the walk it guards.
   */
  battlement(len: number, y: number, at: Place, corbels = true) {
    if (corbels) {
      const n = Math.max(2, Math.round(len / 0.85));
      for (let i = 0; i < n; i++) {
        const x = -len / 2 + 0.3 + (len - 0.6) * i / (n - 1);
        this.dressed(at(prismX([[0, y - 1.0], [0, y - 0.3], [0.5, y - 0.3], [0.5, y - 0.56]], 0.34).translate(x, 0, 0)));
      }
    }
    this.ashlar(at(box(len, 0.95, 0.42, 0, y + 0.475, 0.34)), y + 1.9);
    const n = Math.max(1, Math.round((len - 1.25) / 2.3) + 1);
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 0 : -len / 2 + 0.625 + (len - 1.25) * i / (n - 1);
      this.ashlar(at(box(1.25, 0.95, 0.42, x, y + 1.425, 0.34)), y + 1.9);
      this.dressed(at(box(1.37, 0.12, 0.54, x, y + 1.96, 0.34)));
    }
  }

  /** An arrow loop: a tall slot with a cross-arm, over a sill. As built it looks out along +z from z = 0. */
  loop(at: Place, x: number, y: number, tall = 1.5) {
    this.dark(at(box(0.14, tall, 0.08, x, y, 0.01)));
    this.dark(at(box(0.56, 0.14, 0.08, x, y + tall * 0.2, 0.01)));
    this.dressed(at(box(0.52, 0.1, 0.16, x, y - tall / 2 - 0.1, 0.04)));
  }
}

/** A stretch of curtain wall `len` long on the line through (`x`, `z`), its outer face turned by `turn`. */
function curtain(m: Mason, len: number, x: number, z: number, turn: number) {
  const at = placer(x, z, turn), face = WALL_T / 2;
  m.ashlar(at(box(len, WALL_H, WALL_T, 0, WALL_H / 2, 0)), WALL_H);
  // the batter: the foot of the wall thickened and sloped, to turn a ram and to carry the weight
  m.ashlar(at(prismX([[face, 0], [face + 0.8, 0], [face, 2.4]], len)), WALL_H);
  const bays = Math.max(1, Math.round(len / 7));
  for (let i = 1; i < bays; i++) {
    // a buttress, splayed at the foot and weathered back into the wall at its head
    m.ashlar(at(prismX([[face, 0], [face + 1.4, 0], [face + 0.85, 2.4], [face + 0.85, 6.0], [face, 7.3]], 1.3).translate(-len / 2 + len * i / bays, 0, 0)), WALL_H);
  }
  const front = placer(x + Math.sin(turn) * face, z + Math.cos(turn) * face, turn);
  for (let i = 0; i < bays; i++) m.loop(front, -len / 2 + len * (i + 0.5) / bays, 4.9);
  m.dressed(at(box(len, 0.26, WALL_T + 0.2, 0, 7.72, 0)));
  // the walk: flags laid across the wall-head and out over the corbels
  m.dressed(at(box(len, 0.3, WALL_T + 0.55, 0, WALL_H - 0.15, 0.275)));
  m.battlement(len, WALL_H, front);
}

/** A corner tower on (`cx`, `cz`): a splayed foot, a tapering drum, and a corbelled, crenellated head. */
function tower(m: Mason, cx: number, cz: number) {
  const sides = 16, head = TOWER_H + 0.25;
  const here = (g: THREE.BufferGeometry) => g.translate(cx, 0, cz);
  m.drum(here(new THREE.CylinderGeometry(TOWER_R.foot, TOWER_R.foot + 0.95, 2.6, sides, 1, true).translate(0, 1.3, 0)), cx, cz, TOWER_H);
  m.drum(here(new THREE.CylinderGeometry(TOWER_R.head, TOWER_R.foot, TOWER_H, sides, 1, true).translate(0, TOWER_H / 2, 0)), cx, cz, TOWER_H - 0.9);
  m.dressed(here(new THREE.CylinderGeometry(3.71, 3.71, 0.26, sides).translate(0, 7.3, 0)));
  for (let i = 0; i < sides; i++) {
    m.dressed(here(box(0.36, 0.75, 0.8, 0, TOWER_H - 0.5, TOWER_R.head + 0.28).rotateY((i + 0.5) / sides * Math.PI * 2)));
  }
  m.dressed(here(new THREE.CylinderGeometry(4.2, 4.2, 0.3, sides).translate(0, head - 0.15, 0)));
  m.drum(here(lathe([[4.15, head], [4.15, head + 0.9], [3.75, head + 0.9], [3.75, head]], sides)), cx, cz, head + 1.8);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) / 8 * Math.PI * 2;
    m.ashlar(here(box(1.5, 0.9, 0.4, 0, head + 1.35, 3.95).rotateY(a)), head + 1.8);
    m.dressed(here(box(1.62, 0.12, 0.52, 0, head + 1.86, 3.95).rotateY(a)));
  }
}

/** Where a tower's roof springs from, behind its parapet. */
const TOWER_EAVE = TOWER_H + 0.6;

/** The gatehouse: two flanking towers and a chamber over the passage, crenellated, with machicolations over the arch. */
function gatehouse(m: Mason) {
  const out = H + WALL_T, back = H - WALL_T, wide = 6.6, top = GATEHOUSE_H;
  for (const sv of [-1, 1]) {
    m.ashlar(box(WALL_T * 2, top, wide - 3.1, H, top / 2, sv * (wide + 3.1) / 2), top - 0.9);
    // a batter at the foot, kept clear of the jambs of the arch
    m.ashlar(placer(out, sv * 5.55, OUT.front)(prismX([[0, 0], [0.7, 0], [0, 2.2]], 2.1)), top - 0.9);
    m.ashlar(placer(H, sv * wide, sv > 0 ? OUT.left : OUT.right)(prismX([[0, 0], [0.7, 0], [0, 2.2]], WALL_T * 2)), top - 0.9);
  }
  // the chamber over the gate, where the door is worked from
  m.ashlar(box(WALL_T * 2, top - 8.5, 6.2, H, (top + 8.5) / 2, 0), top - 0.9);
  m.loop(placer(out, 0, OUT.front), 0, 12.0, 1.3);
  for (const sv of [-1, 1]) m.loop(placer(H, sv * wide, sv > 0 ? OUT.left : OUT.right), 0, 9.6, 1.3);
  // one fighting platform over all three, its parapet carried out on corbels all round
  m.dressed(box(WALL_T * 2 + 1.1, 0.3, wide * 2 + 1.1, H, top - 0.15, 0));
  m.battlement(wide * 2 + 1.1, top, placer(out, 0, OUT.front));
  m.battlement(wide * 2 + 1.1, top, placer(back, 0, OUT.back));
  for (const sv of [-1, 1]) m.battlement(WALL_T * 2, top, placer(H, sv * wide, sv > 0 ? OUT.left : OUT.right));
}

const TURRET = { r: 1.3, foot: DONJON_H - 2.6, head: DONJON_H + 2.6 };

/** The donjon at the back of the yard: dressed masonry, clasping buttresses, a parapet all round and a turret at each corner. */
function donjon(m: Mason) {
  const { x, w, d } = DONJON, top = DONJON_H, front = x + w / 2;
  m.ashlar(box(w, top, d, x, top / 2, 0), top - 0.9);
  const skirt: [number, number][] = [[0, 0], [0.45, 0], [0, 1.9]];
  // the foot is battered all round, but for the doorway
  for (const sv of [-1, 1]) m.ashlar(placer(front, sv * 4.3, OUT.front)(prismX(skirt, d / 2 - 1.6)), top);
  m.ashlar(placer(x - w / 2, 0, OUT.back)(prismX(skirt, d)), top);
  for (const sv of [-1, 1]) m.ashlar(placer(x, sv * d / 2, sv > 0 ? OUT.left : OUT.right)(prismX(skirt, w)), top);
  m.dressed(box(w + 0.16, 0.26, d + 0.16, x, 5.7, 0));
  // the way in: two steps up to a door set back between dressed jambs
  m.dressed(box(1.0, 0.2, 2.8, front + 0.5, YARD_Y + 0.1, 0));
  m.dressed(box(0.5, 0.2, 2.4, front + 0.25, YARD_Y + 0.3, 0));
  for (const sv of [-1, 1]) m.dressed(box(0.3, 2.7, 0.36, front + 0.1, YARD_Y + 1.75, sv * 0.95));
  m.dressed(box(0.36, 0.42, 2.6, front + 0.12, YARD_Y + 3.3, 0));
  m.kit.add('darkWood', box(0.1, 2.7, 1.56, front + 0.05, YARD_Y + 1.75, 0));
  for (const up of [0.9, 2.1]) m.dark(box(0.06, 0.1, 1.5, front + 0.11, YARD_Y + 0.4 + up, 0));
  m.dark(new THREE.TorusGeometry(0.11, 0.025, 4, 8).rotateY(Math.PI / 2).translate(front + 0.13, YARD_Y + 1.6, 0.45));
  // the head: flags, and a parapet on corbels on every side
  m.dressed(box(w + 1.1, 0.3, d + 1.1, x, top - 0.15, 0));
  m.battlement(d + 1.1, top, placer(front, 0, OUT.front));
  m.battlement(d + 1.1, top, placer(x - w / 2, 0, OUT.back));
  for (const sv of [-1, 1]) m.battlement(w, top, placer(x, sv * d / 2, sv > 0 ? OUT.left : OUT.right));
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    const cx = x + su * w / 2, cz = sv * d / 2;
    // a clasping buttress up the corner, and a turret corbelled out from it above
    m.ashlar(box(1.4, TURRET.foot + 0.6, 1.4, cx, (TURRET.foot + 0.6) / 2, cz), TURRET.foot);
    m.dressed(new THREE.CylinderGeometry(TURRET.r, 0.4, 1.6, 12).translate(cx, TURRET.foot - 0.8, cz));
    m.drum(new THREE.CylinderGeometry(TURRET.r, TURRET.r, TURRET.head - TURRET.foot, 12, 1, true).translate(cx, (TURRET.head + TURRET.foot) / 2, cz), cx, cz, TURRET.head);
    m.dressed(new THREE.CylinderGeometry(TURRET.r + 0.14, TURRET.r + 0.14, 0.2, 12).translate(cx, TURRET.head, cz));
    const look = Math.atan2(su, sv);
    m.loop((g) => g.translate(0, 0, TURRET.r - 0.04).rotateY(look).translate(cx, 0, cz), 0, DONJON_H + 1.2, 1.1);
  }
}

/** What a garrison keeps to hand, set against the inside of the walls where nobody fights. */
function yard(k: Kit, index: number) {
  const inner = H - WALL_T / 2, seed = index * 31 + 5;
  // a timber stair up to the wall-walk, along the inside of the left wall
  const rise = WALL_H - YARD_Y, steps = 17, going = 0.72, z = inner - 0.7, x0 = 7;
  for (let i = 0; i < steps; i++) {
    k.add('plank', box(going + 0.08, 0.13, 1.3, x0 - (i + 0.5) * going, YARD_Y + (i + 1) * rise / steps, z), i % 3 ? '#f2e6cf' : '#dccdb2');
  }
  const run = steps * going, slope = Math.atan2(rise, run), length = Math.hypot(rise, run);
  const sloped = (g: THREE.BufferGeometry, up: number, dz: number) => g.rotateZ(-slope).translate(x0 - run / 2, YARD_Y + rise / 2 + up, z + dz);
  for (const dz of [-0.62, 0.62]) k.add('plank', sloped(box(length + 0.4, 0.34, 0.14), -0.2, dz), '#cdbda2');
  // a handrail on the open side
  k.add('plank', sloped(box(length, 0.1, 0.1), 1.0, -0.62), '#dccdb2');
  for (let i = 0; i <= 6; i++) {
    const t = i / 6, px = x0 - run * t;
    k.add('plank', box(0.1, 1.1, 0.1, px, YARD_Y + rise * t + 0.5, z - 0.62), '#cdbda2');
  }
  for (let i = 1; i <= 3; i++) {
    const px = x0 - run * i / 3.4, h = rise * (i / 3.4) - 0.3;
    for (const dz of [-0.62, 0.62]) k.add('plank', box(0.2, h, 0.2, px, YARD_Y + h / 2, z + dz), '#bfae94');
    k.add('plank', box(0.14, 0.16, 1.3, px, YARD_Y + h * 0.55, z), '#bfae94');
  }
  k.add('plank', box(1.5, 0.13, 1.4, x0 - run - 0.7, WALL_H + 0.02, z), '#f2e6cf');
  // a lean-to against the right wall, with the stores under it
  const lz = -inner, deep = 3.4, from = -9, to = 0.5, eave = 2.95, ridge = 3.95;
  for (const px of [from + 0.3, (from + to) / 2, to - 0.3]) k.add('wood', box(0.2, eave - 0.1, 0.2, px, YARD_Y + (eave - 0.1) / 2, lz + deep));
  k.add('wood', box(to - from, 0.18, 0.18, (from + to) / 2, YARD_Y + eave - 0.1, lz + deep));
  const pitch = Math.atan2(ridge - eave, deep);
  for (let i = 0; i < 7; i++) {
    const px = from + (to - from) * (i + 0.5) / 7;
    k.add('wood', box(0.1, 0.12, Math.hypot(deep + 0.3, ridge - eave)).rotateX(pitch).translate(px, YARD_Y + (ridge + eave) / 2 - 0.06, lz + (deep + 0.3) / 2));
  }
  for (let i = 0; i < 5; i++) {
    // boards laid down the slope, each lapping the one below
    const t = (i + 0.5) / 5;
    k.add('plank', box(to - from + 0.5, 0.06, (deep + 0.6) / 5 + 0.12).rotateX(pitch).translate((from + to) / 2, YARD_Y + ridge - (ridge - eave) * t * 1.1 + 0.08, lz + 0.1 + (deep + 0.4) * t), i % 2 ? '#c9b89e' : '#ddccb2');
  }
  k.put(stores(seed), from + 1.6, YARD_Y, lz + 1.5, 0.2);
  k.put(haycock(seed + 1), from + 4.6, YARD_Y, lz + 1.7);
  k.put(barrel(seed + 2), to - 1.2, YARD_Y, lz + 1.0);
  k.put(barrel(seed + 3), to - 2.1, YARD_Y, lz + 1.3);
  k.put(sack(seed + 4), to - 3.2, YARD_Y, lz + 1.1, 0.7);
  k.put(crate(seed + 5), to - 4.2, YARD_Y, lz + 1.2, 0.3);
  // firewood and a cart by the stair, and two straw butts to shoot at
  k.put(woodpile(seed + 6), x0 + 2.6, YARD_Y, inner - 0.9, 0);
  k.put(handcart(seed + 7), x0 + 6.4, YARD_Y, inner - 2.2, 2.4);
  k.put(barrel(seed + 8), H - 3.2, YARD_Y, -9.5);
  k.put(crate(seed + 9), H - 3.0, YARD_Y, 9.4, 0.5);
  for (const bz of [-13.6, -10.9]) k.put(butt(), -11.4, YARD_Y, bz, 0);
  winch(k);
}

/**
 * The boiling-oil winch just inside the gate (`KEEP_WINCH`; `src/game/siege.ts` works it), its rope up to
 * the cauldron on the gatehouse that tips over the ground before the gate.
 */
function winch(k: Kit) {
  const x0 = KEEP_WINCH.u, z0 = KEEP_WINCH.v, y0 = YARD_Y, rope = '#b59a6a';
  for (const dz of [-0.7, 0.7]) {
    k.add('wood', box(0.2, 1.35, 0.2, x0, y0 + 0.68, z0 + dz));
    k.add('darkWood', box(1.3, 0.16, 0.22, x0, y0 + 0.08, z0 + dz));
    for (const dx of [-0.45, 0.45]) k.add('wood', box(0.1, 0.9, 0.1).rotateZ(dx > 0 ? 0.5 : -0.5).translate(x0 + dx * 0.7, y0 + 0.45, z0 + dz));
  }
  k.add('darkWood', new THREE.CylinderGeometry(0.26, 0.26, 1.3, 10).rotateX(Math.PI / 2).translate(x0, y0 + 1.1, z0));
  k.add('awning', new THREE.CylinderGeometry(0.31, 0.31, 0.7, 10).rotateX(Math.PI / 2).translate(x0, y0 + 1.1, z0), rope);
  for (const sz of [-1, 1]) {
    k.add('iron', box(0.06, 0.06, 0.3, x0, y0 + 1.1, z0 + sz * 0.85));
    k.add('iron', box(0.06, 0.5, 0.06, x0, y0 + 0.88, z0 + sz * 0.98));
  }
  // the rope up the back of the gatehouse to its platform
  const top = GATEHOUSE_H, back = H - WALL_T;
  k.add('awning', sweep([new THREE.Vector3(x0, y0 + 1.4, z0), new THREE.Vector3(back - 0.2, top + 0.9, 6.2)], 0.045, 4), rope);
  // the cauldron, on a timber gallows at the front of the platform, leaning out over the gate
  const cx = H + WALL_T - 0.9;
  for (const sz of [-1, 1]) k.add('darkWood', box(0.18, 1.9, 0.18, cx, top + 0.95, sz * 1.0));
  k.add('darkWood', box(0.2, 0.2, 2.3, cx, top + 1.85, 0));
  k.add('darkWood', box(0.16, 0.16, 6.2, back + 0.3, top + 0.95, 3.1));
  k.add('iron', lathe([[0, 0], [0.42, 0.04], [0.6, 0.3], [0.62, 0.72], [0.55, 0.72], [0.53, 0.34], [0.38, 0.1], [0, 0.08]], 12).rotateZ(-0.3).translate(cx + 0.1, top + 0.55, 0));
  k.add('iron', box(0.05, 0.6, 0.05, cx, top + 1.5, 0));
}

/** A straw archery butt on three legs, its rings painted on a cloth face. Shot at from +x. */
function butt() {
  const k = new Kit(), lean = 0.16;
  const tilt = (g: THREE.BufferGeometry) => g.rotateZ(lean).translate(0, 1.15, 0);
  k.add('thatch', tilt(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 12).rotateZ(-Math.PI / 2)));
  k.add('awning', tilt(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 12).rotateZ(-Math.PI / 2).translate(0.13, 0, 0)), '#e6dcc0');
  k.add('awning', tilt(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 12).rotateZ(-Math.PI / 2).translate(0.14, 0, 0)), '#3d5f8a');
  k.add('awning', tilt(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 10).rotateZ(-Math.PI / 2).translate(0.15, 0, 0)), '#b3402f');
  k.add('wood', box(0.07, 1.5, 0.07).rotateX(0.25).translate(-0.05, 0.72, -0.42));
  k.add('wood', box(0.07, 1.5, 0.07).rotateX(-0.25).translate(-0.05, 0.72, 0.42));
  k.add('wood', box(0.07, 1.6, 0.07).rotateZ(-0.5).translate(-0.5, 0.7, 0));
  return k;
}

/** Everything of a keep that never changes hands: walls, towers, gatehouse, donjon and what lies in the yard. */
export function keepStonework(index: number, furnished = true) {
  const k = new Kit(), m = new Mason(k, index * 7.31);
  const half = (H - GATE_HALF) / 2;
  for (const sv of [-1, 1]) curtain(m, H - GATE_HALF, H, sv * (GATE_HALF + half), OUT.front);
  curtain(m, H * 2, -H, 0, OUT.back);
  curtain(m, H * 2, 0, H, OUT.left);
  curtain(m, H * 2, 0, -H, OUT.right);
  for (const [cx, cz] of KEEP_CORNERS) tower(m, cx, cz);
  gatehouse(m);
  donjon(m);
  if (furnished) yard(k, index);
  // a finial on every roof
  for (const [x, y, z] of [...KEEP_CORNERS.map(([cx, cz]) => [cx, TOWER_EAVE + TOWER_ROOF_H, cz]), ...turrets().map(([cx, cz]) => [cx, TURRET.head + 0.1 + TURRET_ROOF_H, cz])]) {
    k.add('iron', new THREE.SphereGeometry(0.16, 6, 4).translate(x, y + 0.05, z));
    k.add('iron', new THREE.ConeGeometry(0.05, 0.7, 4).translate(x, y + 0.5, z));
  }
  return k;
}

export const KEEP_CORNERS: [number, number][] = [[H, -H], [H, H], [-H, H], [-H, -H]];
const turrets = (): [number, number][] => [-1, 1].flatMap((su) => [-1, 1].map((sv): [number, number] => [DONJON.x + su * DONJON.w / 2, sv * DONJON.d / 2]));
const TOWER_ROOF_H = 6.4, TURRET_ROOF_H = 3.0;
/** Where the donjon's roof peaks: its flagstaff stands here. */
export const DONJON_RIDGE = DONJON_H + 4.6;

/**
 * Every roof of a keep as one shape, to be slated in the colour of whoever holds it: a flared cone
 * on each corner tower and turret, and a hipped roof on the donjon.
 */
export function keepRoofs() {
  const cone = (r: number, h: number, sides: number) => lathe([[0, 0], [r, 0], [r * 0.9, h * 0.08], [r * 0.62, h * 0.36], [r * 0.32, h * 0.68], [r * 0.1, h * 0.93], [0, h]], sides).toNonIndexed();
  const parts = [
    ...KEEP_CORNERS.map(([cx, cz]) => cone(3.6, TOWER_ROOF_H, 16).translate(cx, TOWER_EAVE, cz)),
    ...turrets().map(([cx, cz]) => cone(1.62, TURRET_ROOF_H, 12).translate(cx, TURRET.head + 0.1, cz)),
    hipped(DONJON.w - 0.5, DONJON.d - 0.5, DONJON_RIDGE - DONJON_H, DONJON.d - DONJON.w + 0.6).translate(DONJON.x, DONJON_H + 0.02, 0),
  ];
  for (const p of parts) p.deleteAttribute('uv');
  return mergeGeometries(parts, false)!;
}
