import * as THREE from 'three';
import { type Geo, WATER_Y, WORLD_R } from '../game/geo';
import type { Floater } from './waterside';

const SLOTS = 6, LIFETIME = 2.4, LEAP = 0.5, RANGE = 60;

export function riseAt(k: number) {
  const age = Math.min(1, Math.max(0, k));
  const leap = age * LIFETIME / LEAP;
  return {
    ringRadius: [1.6 * Math.sqrt(age), 1.6 * Math.sqrt(Math.max(0, (age - 0.06) / 0.94))],
    ringAlpha: (1 - age) ** 1.5,
    fishY: leap <= 1 ? 1.4 * leap * (1 - leap) : -0.12,
    fishPitch: Math.atan(2 - 4 * Math.min(1, leap)),
    splash: leap >= 1,
  };
}

export function deepWater(geo: Geo, x: number, z: number) {
  return x*x + z*z < WORLD_R*WORLD_R && geo.height(x, z) < WATER_Y - 0.8 && !geo.onDeck(x, z);
}

export class Fish {
  readonly group = new THREE.Group();
  private slots = Array.from({ length: SLOTS }, () => ({ age: LIFETIME, x: 0, z: 0, yaw: 0, leaps: false }));
  private next = 2 + 4 * Math.random();
  private pose = new THREE.Object3D();
  private opacity = new THREE.Color();
  private rings = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 p; varying float fade;
      void main() { p = uv * 2.0 - 1.0; fade = instanceColor.r;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec2 p; varying float fade;
      void main() { float d = abs(length(p) - 0.96);
        float width = max(0.025, fwidth(d));
        float line = 1.0 - smoothstep(0.0, width, d);
        gl_FragColor = vec4(0.78, 0.85, 0.9, line * fade * 0.42); }`,
  }), SLOTS * 2);
  private bodies = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1).scale(.125, .046, .029),
    new THREE.MeshStandardMaterial({ color: '#a3b9a0', roughness: .38, flatShading: true }), SLOTS);

  constructor(private spray: (x: number, z: number) => void, private shallows: Floater[]) {
    this.rings.setColorAt(0, this.opacity);
    this.rings.renderOrder = 1;
    this.bodies.frustumCulled = this.rings.frustumCulled = false;
    this.bodies.count = this.rings.count = 0;
    this.group.visible = false;
    this.group.add(this.rings, this.bodies);
  }

  rise(x: number, z: number, withFish: boolean) {
    const slot = this.slots.find(s => s.age >= LIFETIME);
    if (!slot) return;
    Object.assign(slot, { age: 0, x, z, leaps: withFish, yaw: Math.random() * 2 * Math.PI });
    this.spray(x, z);
  }

  update(dt: number, camX: number, camZ: number, geo: Geo, raining: boolean) {
    this.next -= dt;
    if (this.next <= 0) {
      this.next = 2 + 4 * Math.random();
      if (!raining && this.slots.some(s => s.age >= LIFETIME)) {
        for (let i = 0; i < 8; i++) {
          const radius = RANGE * Math.sqrt(Math.random()), angle = Math.random() * 2 * Math.PI;
          const x = camX + radius * Math.cos(angle), z = camZ + radius * Math.sin(angle);
          if (!deepWater(geo, x, z) || this.shallows.some(f => Math.hypot(f.x-x, f.z-z) <= f.r + .3)) continue;
          this.rise(x, z, Math.random() < .25);
          break;
        }
      }
    }
    this.rings.count = this.bodies.count = 0;
    const pose = this.pose;
    for (const s of this.slots) {
      if (s.age >= LIFETIME) continue;
      if (raining || Math.hypot(s.x-camX, s.z-camZ) > RANGE) { s.age = LIFETIME; continue; }
      const prev = s.age;
      s.age += dt;
      if (s.age >= LIFETIME) continue;
      const phase = riseAt(s.age/LIFETIME);
      const travel = .55 * Math.min(1,s.age/LEAP);
      const x = s.x + Math.cos(s.yaw)*travel, z = s.z - Math.sin(s.yaw)*travel;
      if (s.leaps && prev < LEAP && phase.splash) this.spray(x,z);
      if (s.leaps && s.age < LEAP) {
        pose.position.set(x,WATER_Y+phase.fishY,z);
        pose.rotation.set(0,s.yaw,phase.fishPitch,'YXZ');
        pose.scale.setScalar(1);
        pose.updateMatrix();
        this.bodies.setMatrixAt(this.bodies.count++,pose.matrix);
      }
      pose.position.set(s.x,WATER_Y+.02,s.z);
      pose.rotation.set(0,0,0);
      for (const radius of phase.ringRadius) {
        if (radius === 0) continue;
        pose.scale.set(radius,1,radius);
        pose.updateMatrix();
        this.rings.setColorAt(this.rings.count,this.opacity.setRGB(phase.ringAlpha,0,0));
        this.rings.setMatrixAt(this.rings.count++,pose.matrix);
      }
    }
    this.group.visible = this.rings.visible = this.rings.count > 0;
    this.bodies.visible = this.bodies.count > 0;
    this.bodies.instanceMatrix.needsUpdate = this.bodies.visible;
    this.rings.instanceMatrix.needsUpdate = this.rings.instanceColor!.needsUpdate = this.rings.visible;
  }
}
