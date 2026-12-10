import * as THREE from 'three';
import type { Hazard } from '../game/hazards';

/** Each school's warning colour: the glow a marked patch of ground fills with. */
const TINT: Record<string, [number, number, number]> = {
  fire: [1, 0.42, 0.08], cold: [0.55, 0.82, 1], nature: [0.5, 0.85, 0.22], melee: [0.95, 0.22, 0.12],
  void: [0.62, 0.3, 1], grave: [0.78, 0.66, 0.42], energy: [0.75, 0.9, 1],
};

const vertexShader = `
  varying vec2 local;
  void main() {
    local = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }`;

/**
 * shape 0 a disc, 1 a lane along +x, 2 a wedge along +x. `reach` is the coordinate that runs 0 to 1
 * from where the blow starts to its far edge; the fill creeps along it as the warning runs out.
 */
const fragmentShader = `
  varying vec2 local;
  uniform float shape, size, width, arc, fill, flash, burn, time;
  uniform vec3 tint;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float reach, edge;
    if (shape < .5) {
      reach = length(local) / size;
      edge = 1. - reach;
    } else if (shape < 1.5) {
      reach = local.x / size;
      edge = min(min(reach, 1. - reach) * size, width - abs(local.y)) / width;
    } else {
      reach = length(local) / size;
      float side = (arc - abs(atan(local.y, local.x))) * length(local) / max(size * .25, 1.);
      edge = min(1. - reach, side);
    }
    float rim = 1. - smoothstep(.0, .06, edge);
    float filled = step(reach, fill);
    float pulse = .5 + .5 * sin(time * 9.);
    float a = .16 + .22 * filled + rim * (.55 + .3 * pulse);
    vec3 c = tint * (.7 + .5 * filled + .6 * rim);
    if (burn > 0.) {
      float n = noise(local * 1.3 + vec2(0., time * 1.6)) * noise(local * 3.1 - time);
      a = (.25 + .7 * n) * burn + rim * .4 * burn;
      c = mix(vec3(.5, .08, .02), vec3(1., .75, .25), n);
    }
    a = max(a, flash * .9);
    c = mix(c, vec3(1., .95, .8), flash * .6);
    gl_FragColor = vec4(c, clamp(a, 0., .92));
  }`;

/** The decal's flat shape before it is laid on the ground: rings and lanes with enough vertices to follow it. */
function plan(h: Hazard): THREE.BufferGeometry {
  const s = h.shape;
  const geo = s.kind === 'circle' ? new THREE.RingGeometry(0.001, s.r, 48, Math.ceil(s.r))
    : s.kind === 'line' ? new THREE.PlaneGeometry(s.len, s.half * 2, Math.ceil(s.len), 4).translate(s.len / 2, 0, 0)
    : new THREE.RingGeometry(0.001, s.len, 24, Math.ceil(s.len / 1.5), -s.arc, s.arc * 2);
  return geo.rotateX(-Math.PI / 2);
}

/**
 * Marked ground under a boss's telegraphed blows, one decal per hazard, made and dropped as they come
 * and go. `ground` gives the height to lay it on outdoors; null where the floor is flat (a dungeon).
 */
export class HazardMarks {
  group = new THREE.Group();
  private marks = new Map<number, { mesh: THREE.Mesh; u: Record<string, THREE.IUniform>; key: string }>();

  constructor(private ground: (x: number, z: number) => number | null) {}

  /** Lays the flat decal over the ground under it, so a slope can't swallow part of it. */
  private lay(h: Hazard, geo: THREE.BufferGeometry) {
    const s = h.shape, dir = s.kind === 'circle' ? 0 : s.dir;
    const c = Math.cos(dir), sn = Math.sin(dir);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i), lz = pos.getZ(i);
      const y = this.ground(s.x + lx * c - lz * sn, s.z + lx * sn + lz * c);
      pos.setY(i, y === null ? 0 : y - h.y);
    }
    pos.needsUpdate = true;
    geo.computeBoundingSphere();
    return geo;
  }

  private key(h: Hazard) {
    const s = h.shape;
    return s.kind === 'line' ? `${s.x.toFixed(1)},${s.z.toFixed(1)},${s.dir.toFixed(2)},${s.len.toFixed(1)}` : '';
  }

  private make(h: Hazard) {
    const s = h.shape;
    const u = {
      shape: { value: s.kind === 'circle' ? 0 : s.kind === 'line' ? 1 : 2 },
      size: { value: s.kind === 'circle' ? s.r : s.len },
      width: { value: s.kind === 'line' ? s.half : 1 },
      arc: { value: s.kind === 'cone' ? s.arc : 0 },
      fill: { value: 0 }, flash: { value: 0 }, burn: { value: 0 }, time: { value: 0 },
      tint: { value: new THREE.Color(...(TINT[h.school] ?? TINT.melee)) },
    };
    const mesh = new THREE.Mesh(this.lay(h, plan(h)), new THREE.ShaderMaterial({
      uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    }));
    mesh.renderOrder = 2;
    this.group.add(mesh);
    const m = { mesh, u, key: this.key(h) };
    this.marks.set(h.id, m);
    return m;
  }

  update(hazards: Hazard[], now: number) {
    const live = new Set<number>();
    for (const h of hazards) {
      live.add(h.id);
      const m = this.marks.get(h.id) ?? this.make(h);
      const s = h.shape;
      // a lane that follows its prey is laid again as it swings and stretches
      const key = this.key(h);
      if (key !== m.key) {
        m.mesh.geometry.dispose();
        m.mesh.geometry = this.lay(h, plan(h));
        m.key = key;
        if (s.kind === 'line') m.u.size.value = s.len;
      }
      m.mesh.position.set(s.x, h.y + 0.08, s.z);
      m.mesh.rotation.y = s.kind === 'circle' ? 0 : -s.dir;
      m.u.time.value = now;
      const span = Math.max(0.01, h.until - h.start);
      m.u.fill.value = h.stage === 'warning' ? (now - h.start) / span : 1;
      m.u.flash.value = h.stage === 'struck' ? 1 - (now - h.start) / span : 0;
      m.u.burn.value = h.stage === 'burning' ? Math.min(1, (h.until - now) / 1.5) : 0;
    }
    for (const [id, m] of this.marks) {
      if (live.has(id)) continue;
      m.mesh.geometry.dispose();
      (m.mesh.material as THREE.Material).dispose();
      this.group.remove(m.mesh);
      this.marks.delete(id);
    }
  }
}
