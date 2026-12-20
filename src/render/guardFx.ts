import * as THREE from 'three';
import { fallbackGuard, type Rig } from './models';

/**
 * A block or a parry involving the player. Misses, evades, resists and ordinary hits share
 * the melee school with these, so the result is what decides it. Other people's fights stay quiet.
 */
export function guardKind(result: string, playerId: number | undefined, id: number, src: number): 'block' | 'parry' | null {
  if (playerId == null || (id !== playerId && src !== playerId)) return null;
  return result === 'block' || result === 'parry' ? result : null;
}

export interface GuardAnchor {
  rig: Rig;
  pos: THREE.Vector3;
}

const DUR = 0.15;
const POOL = 6;
const FLECKS = 4;

/** Warm flecks, gold through amber. One colour per fleck, shared by every burst. */
const FLECK_RGB: readonly (readonly [number, number, number])[] = [
  [1, 0.78, 0.36],
  [1, 0.52, 0.14],
  [1, 0.9, 0.58],
  [0.98, 0.4, 0.12],
];
const FAN = [-1.05, -0.36, 0.34, 1.02];
const CROSS = [0.72, -0.72];

const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _side = new THREE.Vector3();
const _lift = new THREE.Vector3();
const _n = new THREE.Vector3();
const _long = new THREE.Vector3();
const _wide = new THREE.Vector3();
const _stroke = new THREE.Vector3();
const _center = new THREE.Vector3();
const _cam = new THREE.Vector3();

function sample(view: GuardAnchor, kind: 'block' | 'parry', pos: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3) {
  if (view.rig.guard?.(kind, pos, dir, side)) return;
  fallbackGuard(view.rig.root, kind, pos, dir, side);
}

function unit(n: number) {
  let h = Math.imul(n | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function sheet(diamonds: number) {
  const verts = diamonds * 4;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(verts * 4), 4).setUsage(THREE.DynamicDrawUsage));
  const idx = new Uint16Array(diamonds * 6);
  for (let i = 0; i < diamonds; i++) {
    const v = i * 4, o = i * 6;
    idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2;
    idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3;
  }
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.setDrawRange(0, 0);
  return geo;
}

/** A camera-facing diamond. `len` and `width` are half-extents. */
function writeDiamond(posArr: Float32Array, colArr: Float32Array, i: number, c: THREE.Vector3, long: THREE.Vector3, wide: THREE.Vector3, len: number, width: number, r: number, g: number, b: number, a: number) {
  const p = i * 12, q = i * 16;
  const put = (k: number, x: number, y: number, z: number) => {
    posArr[p + k] = x; posArr[p + k + 1] = y; posArr[p + k + 2] = z;
    const cq = q + (k / 3) * 4;
    colArr[cq] = r; colArr[cq + 1] = g; colArr[cq + 2] = b; colArr[cq + 3] = a;
  };
  put(0, c.x + long.x * len, c.y + long.y * len, c.z + long.z * len);
  put(3, c.x + wide.x * width, c.y + wide.y * width, c.z + wide.z * width);
  put(6, c.x - long.x * len, c.y - long.y * len, c.z - long.z * len);
  put(9, c.x - wide.x * width, c.y - wide.y * width, c.z - wide.z * width);
}

/** Long axis follows `travel` as seen from the camera, so a thin quad never turns edge-on. */
function faceCamera(center: THREE.Vector3, travel: THREE.Vector3, cam: THREE.Vector3, long: THREE.Vector3, wide: THREE.Vector3) {
  _n.subVectors(cam, center);
  const len = _n.length();
  if (len < 1e-5) _n.set(0, 0, 1);
  else _n.multiplyScalar(1 / len);
  long.copy(travel).addScaledVector(_n, -travel.dot(_n));
  if (long.lengthSq() < 1e-6) {
    long.set(0, 1, 0).addScaledVector(_n, -_n.y);
    if (long.lengthSq() < 1e-6) long.set(1, 0, 0);
  }
  long.normalize();
  wide.crossVectors(_n, long).normalize();
}

interface Slot {
  kind: 'block' | 'parry';
  id: number;
  src: number;
  /** Seconds since the contact. Negative means the slot is free. */
  t: number;
  salt: number;
  ready: boolean;
  /** World-space fan directions, captured when the block lands. */
  fan: THREE.Vector3[];
}

/**
 * Block sparks and parry glints. Two meshes, one material and fixed buffers, reused for every
 * contact, so a fight adds neither allocations nor draw calls beyond those two.
 */
export class GuardFx {
  readonly flecks: THREE.Mesh;
  readonly strokes: THREE.Mesh;
  private readonly fleckPos: Float32Array;
  private readonly fleckCol: Float32Array;
  private readonly strokePos: Float32Array;
  private readonly strokeCol: Float32Array;
  private readonly slots: Slot[];

  constructor(scene: THREE.Scene) {
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, depthTest: true,
      toneMapped: false, fog: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    const fleckGeo = sheet(POOL * FLECKS);
    const strokeGeo = sheet(POOL * 2);
    this.fleckPos = fleckGeo.attributes.position.array as Float32Array;
    this.fleckCol = fleckGeo.attributes.color.array as Float32Array;
    this.strokePos = strokeGeo.attributes.position.array as Float32Array;
    this.strokeCol = strokeGeo.attributes.color.array as Float32Array;
    this.flecks = new THREE.Mesh(fleckGeo, mat);
    this.strokes = new THREE.Mesh(strokeGeo, mat);
    this.flecks.name = 'GuardFlecks';
    this.strokes.name = 'GuardStrokes';
    this.flecks.frustumCulled = this.strokes.frustumCulled = false;
    this.flecks.renderOrder = this.strokes.renderOrder = 2;
    this.flecks.visible = this.strokes.visible = false;
    scene.add(this.flecks, this.strokes);
    this.slots = Array.from({ length: POOL }, () => ({
      kind: 'block' as const, id: 0, src: 0, t: -1, salt: 0, ready: false,
      fan: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    }));
  }

  get active() {
    let n = 0;
    for (const s of this.slots) if (s.t >= 0) n++;
    return n;
  }

  spawn(kind: 'block' | 'parry', id: number, src: number, salt: number) {
    let slot = this.slots[0];
    for (const s of this.slots) {
      if (s.t < 0) { slot = s; break; }
      if (s.t > slot.t) slot = s;
    }
    slot.kind = kind;
    slot.id = id;
    slot.src = src;
    slot.t = 0;
    slot.salt = salt;
    slot.ready = false;
  }

  update(dt: number, anchor: (id: number) => GuardAnchor | null, camera: THREE.Camera) {
    let fleckN = 0, strokeN = 0;
    _cam.copy(camera.position);
    for (const s of this.slots) {
      if (s.t < 0) continue;
      s.t += dt;
      if (s.t >= DUR) { s.t = -1; continue; }
      const view = anchor(s.id);
      if (!view || !view.rig.root.visible) continue;
      const k = s.t / DUR;
      const fade = Math.pow(1 - k, 0.75);
      const maxY = view.pos.y + view.rig.height * 0.92;
      if (s.kind === 'block') {
        if (!s.ready) this.fanOut(s, view, anchor(s.src));
        sample(view, 'block', _pos, _dir, _side);
        _pos.addScaledVector(_dir, 0.08);
        for (let i = 0; i < FLECKS; i++) {
          const travel = 0.12 + k * 0.58;
          _center.copy(_pos).addScaledVector(s.fan[i], travel);
          if (_center.y > maxY) _center.y = maxY;
          this.liftTowardCamera(_center);
          faceCamera(_center, s.fan[i], _cam, _long, _wide);
          const [r, g, b] = FLECK_RGB[i];
          writeDiamond(this.fleckPos, this.fleckCol, fleckN, _center, _long, _wide, 0.1 + k * 0.08, 0.05 * (1 - k * 0.3), r, g, b, fade);
          fleckN++;
        }
      } else {
        sample(view, 'parry', _pos, _dir, _side);
        if (_pos.y > maxY) _pos.y = maxY;
        this.liftTowardCamera(_pos);
        // The cross is symmetrical about the blade and lies flat to the camera, so both strokes read.
        faceCamera(_pos, _dir, _cam, _long, _wide);
        const grow = 0.72 + 0.28 * Math.min(1, k / 0.28);
        for (const ang of CROSS) {
          _stroke.copy(_long).multiplyScalar(Math.cos(ang)).addScaledVector(_wide, Math.sin(ang));
          _side.copy(_wide).multiplyScalar(Math.cos(ang)).addScaledVector(_long, -Math.sin(ang));
          writeDiamond(this.strokePos, this.strokeCol, strokeN, _pos, _stroke, _side, 0.28 * grow, 0.028 * (1 - k * 0.35), 0.93, 0.96, 1, fade);
          strokeN++;
        }
      }
    }
    this.flush(this.flecks, fleckN);
    this.flush(this.strokes, strokeN);
  }

  /** Fan four flecks off the shield, outward and toward whoever struck it. */
  private fanOut(s: Slot, view: GuardAnchor, attacker: GuardAnchor | null) {
    sample(view, 'block', _pos, _dir, _side);
    if (attacker) {
      _n.subVectors(attacker.pos, _pos);
      _n.y *= 0.2;
      if (_n.lengthSq() > 0.04) {
        _n.normalize();
        _dir.addScaledVector(_n, 0.9).normalize();
        _side.crossVectors(_lift.set(0, 1, 0), _dir);
        if (_side.lengthSq() < 1e-5) _side.set(1, 0, 0);
        else _side.normalize();
      }
    }
    _lift.crossVectors(_dir, _side).normalize();
    for (let i = 0; i < FLECKS; i++) {
      const ang = FAN[i] + (unit(s.salt + i * 17) - 0.5) * 0.16;
      const spread = Math.sin(ang);
      s.fan[i].copy(_dir).multiplyScalar(Math.cos(ang * 0.55))
        .addScaledVector(_side, spread)
        .addScaledVector(_lift, 0.1 + Math.abs(spread) * 0.22)
        .normalize();
    }
    s.ready = true;
  }

  private liftTowardCamera(center: THREE.Vector3) {
    _n.subVectors(_cam, center);
    const len = _n.length();
    if (len > 1e-4) center.addScaledVector(_n, 0.1 / len);
  }

  private flush(mesh: THREE.Mesh, diamonds: number) {
    const geo = mesh.geometry;
    geo.setDrawRange(0, diamonds * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    mesh.visible = diamonds > 0;
  }
}

/** A short, open-backed guard. Two silver rails trace a curved shield in front
 * of the Warden. Its outline stays legible from behind and with motion reduced. */
function guardShape() {
  const vertices: number[] = [], colors: number[] = [];
  function point(t: number, h: number, alpha: number) {
    const angle = t * 1.38;
    vertices.push(0.83 * Math.cos(angle), h, 0.83 * Math.sin(angle));
    colors.push(0.46 + alpha * 0.34, 0.83 + alpha * 0.16, 1, alpha);
  }
  function band(t: number, u: number, a: number, b: number, c: number, d: number, low: number, high = low) {
    point(t, a, low); point(u, b, low); point(t, c, high);
    point(t, c, high); point(u, b, low); point(u, d, high);
  }
  const base = (t: number) => 0.43 + 0.42 * Math.abs(t);
  const top = (t: number) => 1.57 - 0.31 * t * t;
  for (let i = -24; i < 24; i++) {
    const t = i / 24, u = (i + 1) / 24;
    const a = base(t), b = base(u), c = top(t), d = top(u);
    band(t, u, a, b, a + 0.026, b + 0.026, 0.95);
    band(t, u, a + 0.026, b + 0.026, c, d, 0.04, 0.3);
    band(t, u, c, d, c + 0.035, d + 0.035, 1);
    band(t, u, c - 0.065, d - 0.065, c - 0.055, d - 0.055, 0.8);
    if (i === -24 || i === 23) band(t, u, a, b, c, d, 0.87);
  }
  for (const t of [-0.8, -0.4, 0, 0.4, 0.8]) {
    const h = top(t) - 0.16;
    for (const side of [-1, 1]) band(t, t + side * 0.05, h - 0.1, h, h + 0.08, h, 0.94);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  g.userData.shared = true;
  return g;
}

const stance = guardShape();
const silver = new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false, side: THREE.DoubleSide });

export function guardStance() {
  return new THREE.Mesh(stance, silver);
}
