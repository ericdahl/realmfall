import * as THREE from 'three';
import { BATTLE_GRID, battleFade, type BattleMarker } from '../game/battles';
import { hash2 } from '../game/rng';
import { hazeAt } from './haze';

/** The camera distance where ordinary actors enter the scene. */
export const ACTOR_RANGE = 200;
export const REPORT_LIMIT = 4;
const PATCHES = { small: 1, medium: 2, large: 3 };
const FAR = 600;
const smooth = THREE.MathUtils.smoothstep;

/** Fade across the uncertainty of one map cell. Never consult the actors to
 * decide if the report is true, even when it is stale or the fight has moved. */
export function battleLight(m: BattleMarker, now: number, distance: number, height: number, fog: THREE.Fog) {
  const approach = smooth(distance, ACTOR_RANGE, ACTOR_RANGE + BATTLE_GRID * Math.SQRT2);
  const reach = 1 - smooth(distance, 430, FAR);
  const clear = 1 - hazeAt(distance, height, fog.near, fog.far);
  return battleFade(m, now) * approach * reach * clear * clear;
}

/** Firelight and short, broken arcs hanging in the air over a reported cell.
 * No moving head or endpoints that would suggest a shot or a target. */
export class BattleLights {
  private readonly pulse = new THREE.InstancedBufferAttribute(new Float32Array(REPORT_LIMIT * PATCHES.large * 4), 4);
  private readonly matrix = new THREE.Matrix4();
  readonly mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 pulse;
      varying vec4 light;
      varying vec2 p;
      void main() {
        light = pulse;
        p = position.xy * 2.;
        vec4 v = viewMatrix * instanceMatrix[3];
        v.xy += p * vec2(17., 13.);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying vec4 light;
      varying vec2 p;
      void main() {
        // Soft light below, with a brief curving filament above the treetops.
        vec2 q = p + vec2(0., 0.39);
        float glow = exp(-4.5 * dot(q,q)) + 1.3 * exp(-28. * dot(q,q));
        float bow = p.y - light.w + p.x * (1.6 * p.x + light.z);
        float scatter = sin(p.x * 29. + light.z * 7.) + sin(p.x * 71. + light.w * 19.);
        float broken = smoothstep(-0.8, 1.8, scatter);
        float filament = exp(-abs(bow) * 38.) * (0.11 + broken * 1.3);
        float sparks = exp(-abs(bow + 0.085) * 68.) * smoothstep(0.85, 1.6, scatter);
        float arc = (filament + sparks) * (1. - smoothstep(0.19, 0.68, abs(p.x)));
        float edge = 1. - smoothstep(0.75, 1., length(p));
        vec3 colour = vec3(1., 0.56, 0.24) * glow * (0.18 + light.y * 0.48)
                    + vec3(1., 0.91, 0.72) * arc * light.y * 1.7;
        gl_FragColor = vec4(colour, light.x * edge);
      }`,
  }), REPORT_LIMIT * PATCHES.large);

  constructor() {
    this.mesh.name = 'distant battle light';
    this.mesh.geometry.setAttribute('pulse', this.pulse);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(markers: readonly BattleMarker[], now: number, camera: THREE.Vector3, fog: THREE.Fog,
    ground: (x: number, z: number) => number, night: number, still: boolean) {
    const mesh = this.mesh;
    mesh.count = 0;
    mesh.visible = false;
    if (!markers.length) return;
    const distance = (m: BattleMarker) => Math.hypot(camera.x - m.x, camera.z - m.z);
    const nearby = markers.filter(m => distance(m) > ACTOR_RANGE && distance(m) < FAR && battleFade(m, now) > 0);
    nearby.sort((a, b) => distance(a) - distance(b) || a.x - b.x || a.z - b.z);
    for (const m of nearby.slice(0, REPORT_LIMIT)) {
      const h = Math.max(0, ground(m.x, m.z));
      const strength = battleLight(m, now, distance(m), h, fog) * (1 - night * 0.32);
      if (strength <= 0) continue;
      const phase = hash2(m.x, m.z, 901);
      for (let i = 0; i < PATCHES[m.size]; i++) {
        const seed = hash2(m.x, m.z, 902 + i);
        const angle = (phase + i / 3) * Math.PI * 2;
        const x = m.x + Math.cos(angle) * 13, z = m.z + Math.sin(angle) * 13;
        // Each patch has its own rhythm, independent of real combat and post times.
        const t = (now + seed * 5) % (3.7 + 2.3 * seed);
        const flash = still ? 0 : smooth(t, 0, 0.26) * (1 - smooth(t, 0.26, 1.35));
        const tilt = (i % 2 ? -1 : 1) * (0.35 + seed * 0.65);
        this.pulse.setXYZW(mesh.count, strength, flash, tilt, 0.10 + 0.21 * i + 0.12 * flash);
        mesh.setMatrixAt(mesh.count++, this.matrix.makeTranslation(x, h + 8 + seed * 4, z));
      }
    }
    if (mesh.count > 0) {
      this.pulse.needsUpdate = true;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = true;
    }
  }
}
