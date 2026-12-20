/**
 * Screenshot mode: the HUD, the panels, nameplates and the target ring go, and the camera can be
 * framed (orbit, zoom, a small shift of the view and the field of view) while the hero stands
 * still. The world keeps running: the mode gives way at once to a blow, a foe coming on, a boss's
 * danger, death or travel, and puts back the camera and exactly the panels that were open.
 */
import { dungeonAt } from '../game/dungeon';
import { inside } from '../game/hazards';
import type { World } from '../game/world';
import type { Entity } from '../game/types';
import type { Controls } from './controls';

/** The keys the mode can be put on, from the menu. */
export const PHOTO_KEYS = ['KeyP', 'F9', 'F8', 'Backquote'] as const;
export type PhotoKey = typeof PHOTO_KEYS[number];
export const photoKeyName = (k: PhotoKey) => (k === 'KeyP' ? 'P' : k === 'Backquote' ? '`' : k);

/** How far an enemy who has picked one of the party can be and still end the picture. */
const THREAT_REACH = 40;
/** How near an awake boss in a fight is too near. */
const BOSS_REACH = 60;
/** The field of view the camera may take, in degrees. */
export const FOV = { min: 25, max: 80, step: 5 };

/** The keys that frame the shot; every other key does nothing while the mode is on, but Escape and the mode's own. */
const FRAMING = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Is anything about to hurt the party: a marked blow, a boss in a fight close by, a foe coming for one of them? */
export function danger(w: World): string | null {
  const p = w.player;
  if (!p) return null;
  for (const h of w.hazards) if (inside(h.shape, p, 4)) return 'The ground is marked for a blow.';
  const party = w.partyIds();
  let why: string | null = null;
  w.near(p.x, p.z, BOSS_REACH, (o: Entity) => {
    if (why || o.dead || !w.hostile(p, o)) return;
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (o.rank === 'boss' && w.t - o.lastCombat < 5) why = `${o.name} is fighting close by.`;
    else if (d <= THREAT_REACH && o.target != null && party.has(o.target)) why = 'Something is coming for you.';
  });
  return why;
}

/** Why the view can't be cleared now, or null. */
export function photoRefusal(w: World): string | null {
  const p = w.player;
  if (!p) return 'There is no one to photograph.';
  if (p.dead) return 'Not while you are dead.';
  if (w.t - p.lastCombat < 8) return 'Not in the middle of a fight.';
  const d = danger(w);
  return d ? `Not now: ${d.charAt(0).toLowerCase()}${d.slice(1)}` : null;
}

interface Before { yaw: number; pitch: number; distance: number; follow: boolean; fov: number }

export class PhotoMode {
  active = false;
  private before: Before | null = null;
  private hint: HTMLElement | null = null;
  private hintTimer = 0;
  /** the camera when the hint went up: once the player frames the shot, the hint goes */
  private framedFrom: { yaw: number; pitch: number; distance: number } | null = null;
  /** what the hero was when the picture began, to notice a blow, a fall or travel */
  private watch = { lastHurt: 0, x: 0, z: 0, dungeon: '' as string | null };

  constructor(
    private w: World,
    private controls: Controls,
    private camera: { fov: number; updateProjectionMatrix(): void },
    private setClean: (clean: boolean) => void,
    private say: (text: string, error?: boolean) => void,
    private key: () => PhotoKey,
  ) {}

  /** Into the mode, or why not. */
  enter(): string | null {
    if (this.active) return null;
    const why = photoRefusal(this.w);
    if (why) return why;
    const p = this.w.player!;
    this.before = { ...this.controls.view(), fov: this.camera.fov };
    this.watch = { lastHurt: p.lastHurt, x: p.x, z: p.z, dungeon: dungeonAt(p.x, p.z)?.id ?? null };
    this.active = true;
    this.controls.letGo();
    this.controls.photo = { right: 0, fwd: 0, up: 0 };
    this.setClean(true);
    document.body.classList.add('photo');
    this.showHint();
    return null;
  }

  /** Back to play: the camera, the field of view, the HUD and whatever panels were open. `why` is said in the log. */
  exit(why?: string) {
    if (!this.active) return;
    this.active = false;
    this.controls.photo = null;
    if (this.before) {
      this.controls.restoreView(this.before);
      if (this.camera.fov !== this.before.fov) {
        this.camera.fov = this.before.fov;
        this.camera.updateProjectionMatrix();
      }
    }
    this.before = null;
    this.setClean(false);
    document.body.classList.remove('photo');
    this.dropHint();
    if (why) this.say(why);
  }

  toggle() {
    if (this.active) { this.exit(); return; }
    const why = this.enter();
    if (why) this.say(why, true);
  }

  /** A key while the mode is on: true when the mode has dealt with it (or swallows it), false to let it frame the shot. */
  onKey(code: string): boolean {
    if (code === 'Escape' || code === this.key()) { this.exit(); return true; }
    if (code === 'BracketLeft' || code === 'Minus' || code === 'NumpadSubtract') { this.zoomLens(-FOV.step); return true; }
    if (code === 'BracketRight' || code === 'Equal' || code === 'NumpadAdd') { this.zoomLens(FOV.step); return true; }
    if (FRAMING.has(code)) { this.dropHint(); return false; }
    return true;
  }

  /** Widen (+) or narrow (−) the field of view. */
  zoomLens(by: number) {
    const fov = Math.min(FOV.max, Math.max(FOV.min, this.camera.fov + by));
    if (fov === this.camera.fov) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.dropHint();
  }

  /** Each frame: give way to anything that would make a picture a bad idea. */
  update(dt: number) {
    if (this.hint) {
      const v = this.controls.view(), f = this.framedFrom;
      if ((this.hintTimer -= dt) <= 0 || (f && (v.yaw !== f.yaw || v.pitch !== f.pitch || v.distance !== f.distance))) this.dropHint();
    }
    if (!this.active) return;
    const p = this.w.player;
    if (!p) { this.exit(); return; }
    if (p.dead) { this.exit('You have fallen. The view comes back.'); return; }
    if (p.lastHurt > this.watch.lastHurt) { this.exit('You are hurt. The view comes back.'); return; }
    const dg = dungeonAt(p.x, p.z)?.id ?? null;
    if (Math.hypot(p.x - this.watch.x, p.z - this.watch.z) > 30 || dg !== this.watch.dungeon) { this.exit('You travel. The view comes back.'); return; }
    this.watch.x = p.x;
    this.watch.z = p.z;
    const d = danger(this.w);
    if (d) this.exit(`${d} The view comes back.`);
  }

  private showHint() {
    this.dropHint();
    const k = photoKeyName(this.key());
    const el = document.createElement('div');
    el.id = 'photohint';
    el.setAttribute('role', 'status');
    el.innerHTML = `<span><b>Screenshot mode.</b> Drag to turn the camera, wheel to zoom, WASD or the arrows to shift the view, Q and E to lower or raise it, [ and ] for the field of view. <b>Esc</b> or <b>${k}</b> to leave.</span><button aria-label="Hide this hint">×</button>`;
    el.querySelector('button')!.addEventListener('click', () => this.dropHint());
    document.body.appendChild(el);
    this.hint = el;
    this.hintTimer = 6;
    const v = this.controls.view();
    this.framedFrom = { yaw: v.yaw, pitch: v.pitch, distance: v.distance };
  }

  /** The hint goes after a few seconds, at the first framing, or when dismissed: it never stays in the shot. */
  dropHint() {
    this.hint?.remove();
    this.hint = null;
  }
}
