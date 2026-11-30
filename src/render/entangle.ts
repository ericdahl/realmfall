import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// One hooked stem, instanced twice around the feet. Its open centre leaves the target visible.
const curve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.98, 0.02, -0.18), new THREE.Vector3(0.79, 0.16, 0.19),
  new THREE.Vector3(0.47, 0.3, 0.52), new THREE.Vector3(0.09, 0.38, 0.59),
  new THREE.Vector3(-0.2, 0.45, 0.45),
]);
const parts: THREE.BufferGeometry[] = [new THREE.TubeGeometry(curve, 12, 0.06, 5, false)];
for (const t of [0.26, 0.6, 0.95]) {
  const p = curve.getPoint(t);
  parts.push(new THREE.ConeGeometry(0.09, 0.32, 4).rotateZ(-0.5).translate(p.x + 0.05, p.y + 0.1, p.z));
}
const stem = mergeGeometries(parts);
const bark = new THREE.MeshLambertMaterial({ color: '#a3bd58', emissive: '#34331a', flatShading: true });
const bud = new THREE.OctahedronGeometry(0.09).scale(0.7, 1.8, 0.7);
const pollen = new THREE.MeshBasicMaterial({ color: '#e8ce7f' });
const burst = mergeGeometries(Array.from({ length: 6 }, (_, i) => {
  const angle = i * Math.PI / 3;
  return bud.clone().rotateZ(-0.65).translate(0.72, 0.27, 0).rotateY(angle);
}));

export class EntangleVines extends THREE.Group {
  private shoots = new THREE.Mesh(burst, pollen);
  private release = 0;
  constructor(radius: number) {
    super();
    this.scale.setScalar(THREE.MathUtils.clamp(radius * 1.6, 0.85, 2.2));
    this.add(new THREE.Mesh(stem, bark), new THREE.Mesh(stem, bark), this.shoots);
  }

  /** The live effect supplies its age. Once released, the stems spring apart and sink. */
  pose(age: number | undefined, dt: number) {
    this.release = age === undefined ? Math.min(1, this.release + dt / 0.22) : 0;
    const curl = age === undefined ? 1 : THREE.MathUtils.smoothstep(age, 0, 0.28);
    const spread = (1 - curl) * 0.65 + this.release * 0.95;
    for (let i = 0; i < 2; i++) {
      const mesh = this.children[i];
      mesh.rotation.y = i * Math.PI + spread * 0.85;
      mesh.position.x = (i ? -1 : 1) * spread;
      mesh.scale.setScalar(1 - this.release * 0.72);
      mesh.scale.y *= (0.35 + 0.65 * curl) * (1 - this.release);
    }
    this.shoots.visible = age !== undefined && age < 0.24;
    if (this.shoots.visible) this.shoots.scale.setScalar(0.5 + (age ?? 0) * 3.8);
    return this.release < 1;
  }
}
