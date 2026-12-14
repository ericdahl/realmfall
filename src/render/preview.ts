/**
 * The turning hero on the creation screen: the same model, dyes, gear and race shaping the game
 * draws, in a small scene of its own. Drag to turn it; it slowly turns by itself otherwise.
 */
import * as THREE from 'three';
import { RACES, type ClassId, type RaceId, type RaceSize } from '../game/data';
import type { RealmId } from '../game/geo';
import type { Entity } from '../game/types';
import { buildHero, heroAssets, heroModel, type HeroModel } from './hero';
import { gearLook, type GearLook } from '../game/items';
import { animate, buildRig, type Rig } from './models';

export interface PreviewPick { realm: RealmId; cls: ClassId; race: RaceId; name: string }

/** Just enough of an entity for the rig builders, standing still at the origin. */
function standIn(p: PreviewPick): Entity {
  return { id: 1, kind: 'player', name: p.name, realm: p.realm, cls: p.cls, race: p.race, scale: 1, x: 0, z: 0, y: 0, facing: 0, dead: false } as Entity;
}

/**
 * How much farther back the camera stands from a small hero, past the distance that frames it:
 * framed to its own height a thistlekin would fill the card as a human does, and look no shorter.
 */
export const SMALL_STEP_BACK = 1.12;

export class HeroPreview {
  readonly canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private pick: PreviewPick | null = null;
  private e: Entity | null = null;
  rig: Rig | null = null;
  /** which model the rig was built from: null while it loads, 'blocks' only if its download failed */
  private built: HeroModel | 'blocks' | null = null;
  /** the gear shown: a new hero's starter kit unless `dress` says otherwise */
  private worn: GearLook = gearLook({});
  private turn = 0.6;
  /** how far the camera stands from the hero */
  distance = 0;
  private dragging: number | null = null;
  private idleT = 0;
  private raf = 0;
  private last = 0;

  constructor() {
    this.canvas.className = 'preview-view';
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.shadowMap.enabled = true;
    } catch (err) {
      console.warn('No hero preview:', err);
    }
    this.scene.add(new THREE.HemisphereLight('#d6e4ff', '#5a4a38', 1.4));
    const key = new THREE.DirectionalLight('#fff1d8', 2.4);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = key.shadow.camera.bottom = -2;
    key.shadow.camera.right = key.shadow.camera.top = 2;
    // without these the hero shadows itself in stripes across the face and clothes (shadow acne)
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);
    // a weak, neutral light from just above the camera reaches under brows, hair and caps, so the
    // eyes read at card size; it casts no shadow and is too faint to flatten the key's modelling
    const fill = new THREE.DirectionalLight('#fff8f0', 0.45);
    fill.position.set(0, 1.4, 5);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight('#9fc4ff', 1.2);
    rim.position.set(-4, 3, -3);
    this.scene.add(rim);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48), new THREE.MeshStandardMaterial({ color: '#2a2418', transparent: true, opacity: 0.75, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.frame(1.85);

    this.canvas.addEventListener('pointerdown', (ev) => { this.dragging = ev.clientX; this.canvas.setPointerCapture(ev.pointerId); });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (this.dragging === null) return;
      this.turn += (ev.clientX - this.dragging) * 0.012;
      this.dragging = ev.clientX;
      this.idleT = 0;
    });
    const release = () => { this.dragging = null; };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
  }

  /** Shows a hero for this choice. Until its model has loaded the stand is empty. */
  show(p: PreviewPick) {
    const same = this.pick && this.pick.realm === p.realm && this.pick.cls === p.cls && this.pick.race === p.race && this.pick.name === p.name;
    this.pick = { ...p };
    if (!same) this.rebuild();
    this.start();
  }

  private rebuild() {
    if (!this.pick) return;
    const e = standIn(this.pick);
    const model = heroModel(e);
    const asset = heroAssets.get(model);
    if (this.rig) this.scene.remove(this.rig.root);
    this.e = e;
    this.rig = null;
    this.built = null;
    if (asset === undefined) {
      // build it once it arrives, if the stand is still waiting for that model
      heroAssets.request(model).catch(() => {}).finally(() => {
        if (this.pick && !this.rig && heroModel(standIn(this.pick)) === model) this.rebuild();
      });
      return;
    }
    // blocks only if the model could not be downloaded at all
    // a new hero wears the plain starter kit, as they will in the world
    this.rig = asset ? buildHero(e, asset, undefined, this.worn) : buildRig(e);
    this.built = asset ? model : 'blocks';
    this.scene.add(this.rig.root);
    this.frame(this.rig.height, RACES[this.pick.race]?.size);
  }

  /** Shows this gear on the hero, as the world shows it on the player. */
  dress(look: GearLook) {
    this.worn = look;
    this.rig?.dress?.(look);
  }

  /**
   * Frames a figure this tall, so a troll and a thistlekin both fit, and stands back a little from
   * a small one so that it looks small. Aimed by the figure's own height either way.
   */
  private frame(h: number, size: RaceSize = 'medium') {
    const fit = h * 1.25 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / 2 + 0.6;
    const dist = fit * (size === 'small' ? SMALL_STEP_BACK : 1);
    this.distance = dist;
    this.camera.position.set(0, h * 0.62, dist);
    this.camera.lookAt(0, h * 0.48, 0);
  }

  /** The model this preview is drawing, for tests: a hero model's name, or 'blocks'. */
  get drawn() { return this.built; }

  private start() {
    if (this.raf || !this.renderer) return;
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = 0;
      if (!this.canvas.isConnected) return;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      this.render(dt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  render(dt: number) {
    const r = this.renderer;
    if (!r) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.round(w * r.getPixelRatio()) || this.canvas.height !== Math.round(h * r.getPixelRatio())) {
      r.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.idleT += dt;
    if (this.dragging === null && this.idleT > 2) this.turn += dt * 0.35;
    if (this.rig && this.e) {
      // models face +x; turn them to face the camera (+z) first
      this.rig.root.rotation.y = -Math.PI / 2 + this.turn;
      animate(this.rig, this.e, dt, 0, performance.now() / 1000);
    }
    r.render(this.scene, this.camera);
  }
}
