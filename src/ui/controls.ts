/** Keyboard and mouse: MMO-style movement and an orbiting third-person camera. */
import { dungeonAt, floorAt, layout, walkable, los, viewClear, DUNGEON_FLOOR, WALL_H } from '../game/dungeon';
import * as THREE from 'three';
import type { World } from '../game/world';
import { clearDistance, townBlocks, type Blocks } from './sight';

export interface Bindings {
  onClick(x: number, y: number, button: number): void;
  onKey(code: string, e: KeyboardEvent): boolean; // true = handled
}

/** Underground the camera stays close and fairly level, so a dungeon can't be read at a glance. */
export const DUNGEON_CAM = { distance: 17, pitch: 0.95 };
const OPEN_CAM = { distance: 34, pitch: 1.35 };
/** Metres a second the camera backs away again once nothing stands behind the hero. */
const EASE_OUT = 12;
/** Screenshot mode: how far the view may be shifted from the hero, across and up or down, and how fast. */
export const PHOTO_SHIFT = { across: 2.5, down: -1, up: 1.5, speed: 2 };

export class Controls {
  yaw = 0;
  pitch = 0.32;
  distance = 9;
  private keys = new Set<string>();
  private dragL = false;
  private dragR = false;
  private dragMoved = 0;
  autorun = false;
  /** X toggles sprint on and off; Shift sprints while held. */
  sprintOn = false;
  private follow = true;
  /** where the hero stood last frame, to notice a jump */
  private was: { x: number; z: number } | null = null;
  /** the zoom and angle the player had outdoors, while underground */
  private outdoors: { distance: number; pitch: number } | null = null;
  enabled = true;
  /**
   * Screenshot mode: the view shifted from the hero (metres to the camera's right, forward and up).
   * While it is set the hero stands still and the movement keys frame the shot instead.
   */
  photo: { right: number; fwd: number; up: number } | null = null;
  /** what the camera may not look through, gathered once for the world it follows */
  private blocks: (Blocks & { of: World }) | null = null;
  /** how far back the camera stands while something holds it in, and when it was last placed */
  private reach = Infinity;
  private held = false;
  private placedAt = 0;
  private w: World;
  private canvas: HTMLCanvasElement;
  private b: Bindings;

  constructor(canvas: HTMLCanvasElement, w: World, b: Bindings) {
    this.w = w;
    this.canvas = canvas;
    this.b = b;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 0) this.dragL = true;
      if (e.button === 2) this.dragR = true;
      this.dragMoved = 0;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.dragL = false;
      if (e.button === 2) this.dragR = false;
      if (this.enabled && e.target === canvas && this.dragMoved < 5) this.b.onClick(e.clientX, e.clientY, e.button);
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.dragL && !this.dragR) return;
      this.dragMoved += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (this.dragMoved < 5) return;
      this.yaw += e.movementX * 0.006;
      this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * 0.005, -0.5, this.limits.pitch);
      if (this.dragL) this.follow = false;
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = THREE.MathUtils.clamp(this.distance * (1 + Math.sign(e.deltaY) * 0.12), 2.5, this.limits.distance);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (tag === 'BUTTON' && (e.code === 'Space' || e.code === 'Enter')) return;
      if (!this.enabled) return;
      if (this.b.onKey(e.code, e)) {
        e.preventDefault();
        return;
      }
      if (e.code === 'Space') {
        if (!e.repeat) this.faceTarget();
        e.preventDefault();
        return;
      }
      if (e.code === 'KeyX' && !e.repeat) {
        this.sprintOn = !this.sprintOn;
        e.preventDefault();
        return;
      }
      if (['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyJ', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
        this.keys.add(e.code);
        if (e.code === 'KeyW' || e.code === 'KeyS' || e.code === 'ArrowUp' || e.code === 'ArrowDown') this.autorun = false;
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.dragL = this.dragR = false; });
  }

  /** Space, as /face in DAoC: stop auto-running and turn to the target, camera and all. */
  faceTarget() {
    const p = this.w.player;
    const t = this.w.get(p?.target);
    this.autorun = false;
    if (!p || p.dead || !t || t === p) return;
    p.facing = Math.atan2(t.z - p.z, t.x - p.x);
    this.yaw = p.facing;
    this.follow = true;
  }

  private down(...codes: string[]) {
    return codes.some((c) => this.keys.has(c));
  }

  /** Reads input into world.input and turns the hero. */
  update(dt: number) {
    const w = this.w;
    const p = w.player;
    const inp = w.input;
    inp.mx = inp.mz = 0;
    inp.jump = this.down('KeyJ');
    if (this.sprintOn && p && p.endu <= 0) this.sprintOn = false;
    inp.sprint = this.sprintOn || this.down('ShiftLeft', 'ShiftRight');
    inp.face = null;
    if (!p || p.dead || !this.enabled) return;
    if (this.photo) { this.frame(dt); return; }
    // carried far in a moment (a ferry, a courier, a stair): the camera comes round behind the hero
    if (this.was && Math.hypot(p.x - this.was.x, p.z - this.was.z) > 60) {
      this.yaw = p.facing;
      this.follow = true;
    }
    this.was = { x: p.x, z: p.z };
    let fwd = 0, strafe = 0;
    if (this.down('KeyW', 'ArrowUp') || this.autorun || (this.dragL && this.dragR)) fwd += 1;
    if (this.down('KeyS', 'ArrowDown')) fwd -= 1;
    if (this.down('KeyA')) strafe -= 1;
    if (this.down('KeyD')) strafe += 1;
    const turn = (this.down('KeyE', 'ArrowRight') ? 1 : 0) - (this.down('KeyQ', 'ArrowLeft') ? 1 : 0);
    if (this.dragR) {
      strafe += turn;
      p.facing = this.yaw;
      inp.face = this.yaw;
    } else if (turn) {
      p.facing += turn * 2.6 * dt;
      inp.face = p.facing;
      if (this.follow || !this.dragL) this.yaw += turn * 2.6 * dt;
    }
    if (fwd || strafe) {
      if (!this.dragR && !this.dragL) this.follow = true;
      const f = p.facing;
      let mx = Math.cos(f) * fwd - Math.sin(f) * strafe;
      let mz = Math.sin(f) * fwd + Math.cos(f) * strafe;
      const l = Math.hypot(mx, mz);
      mx /= l;
      mz /= l;
      const sp = fwd < 0 && !strafe ? 0.6 : 1;
      inp.mx = mx * sp;
      inp.mz = mz * sp;
      inp.face = inp.face ?? p.facing;
    }
    // camera eases behind the hero while moving, unless the player is looking around
    if (this.follow && !this.dragL && !this.dragR && (fwd || turn)) {
      let d = p.facing - this.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * Math.min(1, dt * 3);
    }
  }

  /** Screenshot mode: the movement keys shift the view a little, the hero stays where they are. */
  private frame(dt: number) {
    const ph = this.photo!, k = PHOTO_SHIFT.speed * dt;
    ph.right += ((this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0)) * k;
    ph.fwd += ((this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0)) * k;
    ph.up = Math.min(PHOTO_SHIFT.up, Math.max(PHOTO_SHIFT.down, ph.up + ((this.down('KeyE') ? 1 : 0) - (this.down('KeyQ') ? 1 : 0)) * k));
    const l = Math.hypot(ph.right, ph.fwd);
    if (l > PHOTO_SHIFT.across) { ph.right *= PHOTO_SHIFT.across / l; ph.fwd *= PHOTO_SHIFT.across / l; }
  }

  /**
   * The point the camera looks at in screenshot mode: shifted from the hero as asked, but never
   * through a wall, out of a dungeon's halls or into the ground, so it shows nothing the hero
   * could not see from where they stand.
   */
  private shifted(fx: number, fy: number, fz: number) {
    const ph = this.photo!;
    const rx = -Math.sin(this.yaw), rz = Math.cos(this.yaw), ax = Math.cos(this.yaw), az = Math.sin(this.yaw);
    let ox = rx * ph.right + ax * ph.fwd, oz = rz * ph.right + az * ph.fwd;
    const len = Math.hypot(ox, oz);
    const dg = dungeonAt(fx, fz);
    if (len > 1e-3) {
      let k = 1;
      if (dg) {
        for (let i = 0; i < 10 && !(walkable(dg, fx + ox * k, fz + oz * k, 0.4) && los(dg, fx, fz, fx + ox * k, fz + oz * k)); i++) k *= 0.75;
        if (!(walkable(dg, fx + ox * k, fz + oz * k, 0.4) && los(dg, fx, fz, fx + ox * k, fz + oz * k))) k = 0;
      } else {
        if (this.blocks?.of !== this.w) this.blocks = { of: this.w, circles: [...this.w.circles, ...townBlocks()], segments: this.w.segments };
        // (clearDistance looks back along a bearing: point it the opposite way to look along the shift)
        const clear = clearDistance(this.blocks, (bx, bz) => this.w.geo.standY(bx, bz), fx, fy, fz, Math.atan2(-oz, -ox), 0, len);
        k = Math.max(0, Math.min(len, clear - 0.4)) / len;
      }
      ox *= k;
      oz *= k;
    }
    const x = fx + ox, z = fz + oz;
    const floor = dg ? DUNGEON_FLOOR + floorAt(dg, x, z) : this.w.geo.standY(x, z);
    return { x, y: Math.max(fy + ph.up, floor + 0.4), z };
  }

  /** Lets go of every key and drag held, and stops auto-run: nothing carries into or out of screenshot mode. */
  letGo() {
    this.keys.clear();
    this.dragL = this.dragR = false;
    this.autorun = false;
  }

  /** The camera as the player left it, to put back after screenshot mode. */
  view() {
    return { yaw: this.yaw, pitch: this.pitch, distance: this.distance, follow: this.follow };
  }

  restoreView(v: { yaw: number; pitch: number; distance: number; follow: boolean }) {
    this.yaw = v.yaw;
    this.pitch = v.pitch;
    this.distance = v.distance;
    this.follow = v.follow;
    this.keys.clear();
    this.dragL = this.dragR = false;
    this.reach = Infinity;
    this.held = false;
  }

  private get limits() {
    return this.outdoors ? DUNGEON_CAM : OPEN_CAM;
  }

  /** Going underground keeps the camera close; coming back up restores the player's own view. */
  private underground(inside: boolean) {
    if (inside && !this.outdoors) {
      this.outdoors = { distance: this.distance, pitch: this.pitch };
      this.distance = Math.min(this.distance, DUNGEON_CAM.distance);
      this.pitch = Math.min(this.pitch, DUNGEON_CAM.pitch);
    } else if (!inside && this.outdoors) {
      this.distance = this.outdoors.distance;
      this.pitch = this.outdoors.pitch;
      this.outdoors = null;
    }
  }

  /** Places the camera behind the focus point, clear of the ground. */
  place(cam: THREE.PerspectiveCamera, fx: number, fy: number, fz: number) {
    if (this.photo) ({ x: fx, y: fy, z: fz } = this.shifted(fx, fy, fz));
    this.underground(!!dungeonAt(fx, fz));
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let d = this.distance;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < 6; i++) {
      x = fx - Math.cos(this.yaw) * cp * d;
      z = fz - Math.sin(this.yaw) * cp * d;
      y = fy + sp * d;
      const g = this.w.geo.standY(x, z) + 0.6;
      if (y >= g) break;
      if (this.pitch < 0) { y = g; break; }
      d *= 0.8;
    }
    y = Math.max(y, this.w.geo.standY(x, z) + 0.6);
    const dg = dungeonAt(fx, fz);
    // above ground, stay on the hero's side of walls, towers and houses
    if (!dg) {
      if (this.blocks?.of !== this.w) this.blocks = { of: this.w, circles: [...this.w.circles, ...townBlocks()], segments: this.w.segments };
      const clear = clearDistance(this.blocks, (bx, bz) => this.w.geo.standY(bx, bz), fx, fy, fz, this.yaw, this.pitch, d);
      const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - this.placedAt) / 1000));
      this.placedAt = now;
      // in at once and out again over a moment, so the view does not pump along a wall; with
      // nothing in the way the wheel moves the camera as fast as it is turned
      if (clear < d || this.held) this.reach = clear < this.reach ? clear : Math.min(clear, this.reach + dt * EASE_OUT);
      else this.reach = d;
      this.held = this.reach < d - 1e-3;
      if (this.held) {
        d = this.reach;
        x = fx - Math.cos(this.yaw) * cp * d;
        z = fz - Math.sin(this.yaw) * cp * d;
        y = Math.max(fy + sp * d, this.w.geo.standY(x, z) + 0.6);
      }
    } else {
      this.reach = Infinity;
      this.held = false;
    }
    // underground, pull the camera in until it is on our side of the walls, and where a room
    // stands higher than the rock or the floors stand at different heights, until nothing of its
    // walls, lintels, shell or drops is in between
    if (dg) {
      const L = layout(dg), tall = L.tallest > WALL_H || L.elevated;
      const blocked = () => (y < DUNGEON_FLOOR + floorAt(dg, x, z) + WALL_H + 2 && !(walkable(dg, x, z, 0.4) && los(dg, fx, fz, x, z)))
        || (tall && !viewClear(dg, fx, fy, fz, x, y, z));
      for (let i = 0; i < 12 && blocked(); i++) {
        d *= 0.8;
        x = fx - Math.cos(this.yaw) * cp * d;
        z = fz - Math.sin(this.yaw) * cp * d;
        y = Math.max(fy + sp * d, DUNGEON_FLOOR + floorAt(dg, x, z) + 0.6);
      }
    }
    cam.position.set(x, y, z);
    cam.lookAt(fx, fy + 0.2, fz);
  }

  snapBehind() {
    const p = this.w.player;
    if (p) this.yaw = p.facing;
    this.follow = true;
    // (somewhere new: whatever held the camera in is behind us)
    this.reach = Infinity;
    this.held = false;
  }

  get rightDrag() {
    return this.dragR;
  }
  void() {
    return this.canvas;
  }
}
