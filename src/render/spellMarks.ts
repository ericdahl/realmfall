import * as THREE from 'three';
import { ABILITIES } from '../game/data';
import { dungeonAt, openLine } from '../game/dungeon';
import { WATER_Y } from '../game/geo';
import { inIsles } from '../game/isles';
import type { GameEvent } from '../game/types';
import { BIG_SPELLS, STAIN_NOISE } from './bigSpells';
import { lookOf } from './spellFx';

const LIMIT = 16, REACH = 38, RADIUS = 1.65, CELLS = 6, SIDE = CELLS + 1, VERTS = SIDE * SIDE;
const schools = ['fire', 'cold', 'holy', 'void'];
type Shot = Extract<GameEvent, { type: 'projectile' }>;
type Point = Pick<THREE.Vector3, 'x' | 'y' | 'z'>;

export function markKind(shot: Shot) {
  if (!shot.hit || !shot.ab || BIG_SPELLS.has(shot.ab)) return -1;
  const ab = ABILITIES[shot.ab];
  if (ab?.target !== 'enemy' || !ab.power) return -1;
  return schools.indexOf(shot.school === 'light' ? 'holy' : shot.school);
}

// One mesh for the whole pool. The GPU ages each patch without streaming vertex data every frame.
function batch() {
  const geometry = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(LIMIT * VERTS * 3), 3);
  const style = new THREE.BufferAttribute(new Float32Array(LIMIT * VERTS * 4), 4);
  const uv = new THREE.BufferAttribute(new Float32Array(LIMIT * VERTS * 2), 2);
  const indices: number[] = [];
  for (let slot = 0; slot < LIMIT; slot++) {
    for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
      const k = slot * VERTS + j * SIDE + i;
      uv.setXY(k, i / CELLS * 2 - 1, j / CELLS * 2 - 1);
      if (i < CELLS && j < CELLS) indices.push(k, k + SIDE, k + 1, k + 1, k + SIDE, k + SIDE + 1);
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', pos);
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('style', style);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    uniforms: { now: { value: 0 }, tint: { value: schools.map(s => new THREE.Color(lookOf(s).mark)) } },
    vertexShader: `
      attribute vec4 style;
      uniform float now;
      varying float age, seed, kind;
      varying vec2 local;
      void main() {
        local = uv;
        kind = style.x;
        seed = style.y;
        age = (now - style.z) / max(.001, style.w);
        gl_Position = style.w <= 0. || age >= 1. ? vec4(2., 2., 2., 1.)
          : projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 tint[4];
      varying float age, seed, kind;
      varying vec2 local;
      ${STAIN_NOISE}
      void main() {
        float a = atan(local.y, local.x) / 6.2831853 + .5;
        float rag = ragged(a, 13.) * .6 + ragged(a, 33.) * .4;
        float n = patchy(local * 7.) * .6 + patchy(local * 17.) * .4;
        float d = length(local);
        float edge = .60 + .34 * rag;
        float alpha = 1. - smoothstep(edge - .17, edge, d);
        vec3 colour;
        if (kind < .5) {
          // Scattered embers cool to charcoal.
          colour = mix(tint[0], vec3(1., .19, .018), smoothstep(.45, .82, n) * pow(1. - age, 4.));
          alpha *= .85 * smoothstep(.13, .56, n);
        } else if (kind < 1.5) {
          // Rime breaks up into slivers from the edges.
          float split = abs(sin(a * 37.699 + n * 3.));
          colour = mix(vec3(.13, .44, .68), tint[1], n);
          alpha *= (.35 + .5 * split) * smoothstep(.07, .48, n - age * d * .54);
        } else if (kind < 2.5) {
          // Tapering rays with gaps, never a closed warning circle.
          float ray = abs(sin((a + seed) * 25.133)) * d;
          float dust = smoothstep(.66, .83, patchy(local * 25.));
          colour = mix(vec3(.95, .46, .08), tint[2], n);
          alpha *= max(1. - smoothstep(.03, .11, ray), dust * .48) * smoothstep(.04, .36, n - age * .34);
        } else {
          float ripple = abs(d - (.66 + .10 * rag) * (1. - age));
          colour = mix(tint[3], vec3(.32, .08, .54), .55 * smoothstep(.03, .12, ripple));
          alpha = (1. - smoothstep(.08, .19, ripple)) * (.46 + .52 * n)
            * smoothstep(.09, .42, rag + n * .25 - age * .21);
        }
        gl_FragColor = vec4(colour, alpha * (1. - smoothstep(.24, 1., age)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1; // below hazard warnings and targeting rings
  return { mesh, pos, style };
}

interface Mark { kind: number; x: number; z: number; until: number; seed: number }

export class SpellMarks {
  readonly group = new THREE.Group();
  private pool?: ReturnType<typeof batch>;
  private slots: Mark[] = [];
  private patch = new Float32Array(VERTS);
  private clock = 0;
  private low = false;
  private area?: string;
  private generation = 0;
  private camera = new THREE.Vector3();

  constructor(private ground: (x: number, z: number) => number) {}

  get count() { return this.slots.filter(m => m.until > this.clock).length; }

  update(dt: number, focus: Point, camera: THREE.Vector3, low: boolean) {
    const area = dungeonAt(focus.x, focus.z)?.id ?? (inIsles(focus.x, focus.z) ? 'isles' : 'mainland');
    if (this.area !== undefined && this.area !== area) this.dispose();
    this.area = area;
    this.low = low;
    this.camera.copy(camera);
    this.clock += dt;
    if (this.pool) {
      this.pool.mesh.material.uniforms.now.value = this.clock;
      this.pool.mesh.visible = this.slots.some(m => m.until > this.clock);
    }
  }

  /** Capture the visit at launch but sample the target's feet only on visual contact. */
  onHit(shot: Shot, feet?: Point) {
    const kind = markKind(shot);
    if (!feet || kind < 0) return;
    const visit = this.generation;
    return () => {
      if (visit === this.generation) this.place(kind, feet);
    };
  }

  private place(kind: number, { x, y, z }: Point) {
    if (Math.hypot(this.camera.x - x, this.camera.z - z) > REACH) return;
    const dungeon = dungeonAt(x, z);
    const centre = this.ground(x, z);
    if (Math.abs(centre - y) > .85) return;
    // Reject a whole patch at a cliff, a ledge, water or a wall. Test both axes on every cell.
    const step = 2 * RADIUS / CELLS;
    for (let j = 0; j <= CELLS; j++) for (let i = 0; i <= CELLS; i++) {
      const px = x + i * step - RADIUS, pz = z + j * step - RADIUS;
      const h = this.ground(px, pz), k = j * SIDE + i;
      if (!Number.isFinite(h) || (!dungeon && h < WATER_Y + .12)) return;
      if (dungeon && !openLine(dungeon, x, z, px, pz)) return;
      if ((i && Math.abs(this.patch[k - 1] - h) > step * .65) ||
          (j && Math.abs(this.patch[k - SIDE] - h) > step * .65)) return;
      this.patch[k] = h;
    }

    let slot = this.slots.findIndex(m => m.until > this.clock && m.kind === kind && Math.hypot(m.x - x, m.z - z) < 1.3);
    const seed = slot >= 0 ? this.slots[slot].seed : Math.random() * 50;
    if (slot < 0) slot = this.slots.findIndex(m => m.until <= this.clock);
    if (slot < 0) slot = this.slots.length;
    if (slot === LIMIT) {
      slot = 0;
      for (let i = 1; i < LIMIT; i++) if (this.slots[i].until < this.slots[slot].until) slot = i;
    }
    const life = this.low ? 1.5 : 3.2;
    this.slots[slot] = { kind, x, z, until: this.clock + life, seed };
    if (!this.pool) {
      this.pool = batch();
      this.group.add(this.pool.mesh);
    }
    const { mesh, pos, style } = this.pool;
    for (let k = 0; k < VERTS; k++) {
      const v = slot * VERTS + k;
      pos.setXYZ(v, x + (k % SIDE) * step - RADIUS, this.patch[k] + .035, z + Math.floor(k / SIDE) * step - RADIUS);
      style.setXYZW(v, kind, seed, this.clock, life);
    }
    mesh.geometry.setDrawRange(0, this.slots.length * CELLS * CELLS * 6);
    pos.needsUpdate = style.needsUpdate = true;
    mesh.material.uniforms.now.value = this.clock;
    mesh.visible = true;
  }

  dispose() {
    this.generation++;
    this.slots.length = 0;
    if (!this.pool) return;
    const { mesh } = this.pool;
    this.group.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
    this.pool = undefined;
  }
}
