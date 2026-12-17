import * as THREE from 'three';
import { dungeonAt, openLine, roomAt, type DungeonDef } from '../game/dungeon';
import { lookOf } from './spellFx';

// Short, shadowless local lights. A strike lights the scene once, even when its forks redraw.
const FADE = 0.34, NEAR = 32, REACH = 7;
interface Source {
  at: THREE.Vector3;
  tint: string;
  player: boolean;
  flight: boolean;
  strength: number;
  age: number | null;
  brightness: number;
  score: number;
}

// Bring the flash just clear of the target's chest so it lights the face and clothes.
function contact(at: THREE.Vector3, from: THREE.Vector3) {
  at.lerp(from, Math.min(0.4, 0.9 / Math.max(0.01, from.distanceTo(at))));
  at.y += 0.45;
}

// Stop short of nearby floors separated by solid rock. Open doorways still let light through.
function reach(d: DungeonDef, at: THREE.Vector3) {
  let radius = REACH;
  for (const r of d.rects) {
    const x = THREE.MathUtils.clamp(at.x, r.x0, r.x1), z = THREE.MathUtils.clamp(at.z, r.z0, r.z1);
    const dist = Math.hypot(x - at.x, z - at.z);
    if (dist > 0 && dist < radius && !openLine(d, at.x, at.z, x, z)) radius = dist;
  }
  return Math.max(0.1, radius);
}

export class SpellLights {
  readonly lights: THREE.PointLight[];
  private sources = new Set<Source>();
  private chosen: Source[] = [];
  private ranked: Source[] = [];
  private last?: THREE.Vector3;
  private dungeon?: DungeonDef;
  private room = -1;

  constructor(reduced = false) {
    // Never toggle visibility per shot. Three compiles a different shader for each light count.
    this.lights = Array.from({ length: reduced ? 0 : 2 }, () => new THREE.PointLight(0xffffff, 0, REACH, 2));
  }

  /** The visual effect supplies its actual head position and fraction of flight. */
  bolt(school: string, player: boolean, hit: boolean, start: THREE.Vector3) {
    if (!this.lights.length) return;
    const s: Source = { at: new THREE.Vector3(), tint: lookOf(school).glow, player, flight: true, strength: 0, age: null, brightness: 0, score: 0 };
    this.sources.add(s);
    return (pos: THREE.Vector3, progress: number) => {
      if (!s.flight) return;
      s.at.copy(pos);
      s.age = null;
      s.flight = progress < 1;
      if (!s.flight && hit) contact(s.at, start);
      s.strength = hit ? (s.flight ? 0.58 : 1) : 0.58 * (1 - THREE.MathUtils.smoothstep(progress, 0.6, 1));
    };
  }

  impact(pos: THREE.Vector3, school: string, player: boolean, start?: THREE.Vector3) {
    if (!this.lights.length) return;
    const at = pos.clone();
    if (start) contact(at, start);
    this.sources.add({ at, tint: school === 'lightning' ? '#92baff' : lookOf(school).glow,
      player, flight: false, strength: 1, age: null, brightness: 0, score: 0 });
  }

  update(dt: number, focus: THREE.Vector3, dark: number, low: boolean, covered: (x: number, z: number) => boolean) {
    if (!this.lights.length) return;
    const d = dungeonAt(focus.x, focus.z);
    const room = d ? roomAt(d, focus.x, focus.z) : -1;
    // Discard the old scene's tails on travel, including a teleport inside one dungeon.
    if (this.last && (this.dungeon !== d || this.room !== room || this.last.distanceToSquared(focus) > NEAR * NEAR)) {
      this.sources.clear();
    }
    (this.last ??= new THREE.Vector3()).copy(focus);
    this.dungeon = d;
    this.room = room;
    if (!this.sources.size && !this.chosen.length) return;
    this.ranked.length = 0;
    for (const s of this.sources) {
      // A flight is refreshed by its effect every frame. A dropped effect must not leave a lamp.
      s.age = s.age === null ? 0 : s.age + dt;
      if (s.age >= FADE || !s.strength) { this.sources.delete(s); continue; }
      const distance = s.at.distanceTo(focus);
      const fade = (1 - s.age / FADE) ** 2;
      if (distance >= NEAR || (d && (covered(s.at.x, s.at.z) || !openLine(d, focus.x, focus.z, s.at.x, s.at.z)))) continue;
      s.brightness = s.strength * fade * (1 - THREE.MathUtils.smoothstep(distance, 22, NEAR));
      s.score = (s.player ? 2 : 1) * (s.flight ? 1 : 1.5) * s.brightness * (1 - distance / NEAR);
      if (this.chosen.includes(s)) s.score *= 1.25;
      this.ranked.push(s);
    }
    this.ranked.sort((a, b) => b.score - a.score);
    this.chosen.length = 0;
    for (const light of this.lights) light.intensity = 0;
    for (const s of this.ranked) {
      if (this.chosen.some(other => other.at.distanceToSquared(s.at) < 2.5 ** 2)) continue;
      const light = this.lights[this.chosen.length];
      light.position.copy(s.at);
      light.color.set(s.tint);
      light.distance = d ? reach(d, s.at) : REACH;
      light.intensity = (d ? 26 : 10 + 16 * dark) * s.brightness;
      this.chosen.push(s);
      if (low || this.chosen.length === this.lights.length) break;
    }
  }
}
