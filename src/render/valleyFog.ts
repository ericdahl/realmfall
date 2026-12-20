import * as THREE from 'three';
import type { Geo } from '../game/geo';
import { hash2 } from '../game/rng';

/** Distant banks, separate from the simulation's morning visibility and
 * from any local ground mist. Each cell is fixed to the world, even on a jump. */
export class ValleyFog {
  private readonly material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { strength: { value: 0 }, time: { value: 0 }, reach: { value: 0 } },
    vertexShader: `
      uniform float reach;
      varying vec2 vUv;
      varying float seed, fade;
      void main() {
        vUv = uv;
        vec4 centre = instanceMatrix[3];
        float d = distance(cameraPosition.xz, centre.xz);
        fade = instanceMatrix[1][1] * smoothstep(45., 105., d) * (1. - smoothstep(reach - 64., reach, d));
        seed = centre.x * 0.17 + centre.z * 0.11;
        vec4 p = viewMatrix * centre;
        p.xy += position.xy * vec2(160., 21.);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float seed, fade;
      uniform float strength, time;
      void main() {
        vec2 p = vUv * 2. - 1.;
        float roll = sin(p.x * 5. + time * 0.12 + seed);
        p.y += 0.14 * roll + 0.05 * sin(p.x * 14. + seed);
        float veil = 1. - smoothstep(0., 1., dot(p,p));
        gl_FragColor = vec4(0.79, 0.78, 0.84, veil * fade * strength * (0.31 + roll * 0.06));
      }`,
  });
  readonly mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(), this.material, 81);
  private cellX = NaN;
  private cellZ = NaN;
  private readonly matrix = new THREE.Matrix4();

  constructor() {
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  update(geo: Geo, camera: THREE.Vector3, strength: number, time: number, low: boolean) {
    const m = this.mesh;
    m.visible = false;
    if (!strength) return;
    const step = 64, radius = low ? 3 : 4;
    const reach = step * radius;
    const nearestX = Math.round(camera.x / step), nearestZ = Math.round(camera.z / step);
    this.material.uniforms.strength.value = strength;
    this.material.uniforms.time.value = time;
    // The distance fade ends inside the tile. Only resample ground after a cell crossing.
    if (nearestX === this.cellX && nearestZ === this.cellZ && this.material.uniforms.reach.value === reach) {
      m.visible = m.count > 0;
      return;
    }
    this.material.uniforms.reach.value = reach;
    this.cellX = nearestX;
    this.cellZ = nearestZ;
    m.count = 0;
    for (let i = nearestX - radius; i <= nearestX + radius; i++) {
      for (let j = nearestZ - radius; j <= nearestZ + radius; j++) {
        const x = step * (i + 0.38 * (hash2(i, j, geo.seed) - 0.5));
        const z = step * (j + 0.38 * (hash2(j, i, geo.seed + 1) - 0.5));
        const h = Math.max(0, geo.height(x, z));
        const fade = 1 - THREE.MathUtils.smoothstep(h, 9, 23);
        if (fade <= 0) continue;
        m.setMatrixAt(m.count++, this.matrix.makeScale(1, fade, 1).setPosition(x, h + 2, z));
      }
    }
    m.instanceMatrix.needsUpdate = true;
    m.visible = m.count > 0;
  }
}
