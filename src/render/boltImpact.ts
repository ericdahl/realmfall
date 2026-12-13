import * as THREE from 'three';
import { Motes, rnd, type SpellFx } from './spellFx';

/** Fire Bolt and Frost Lance leave a short-lived effect at the surface they struck.
 * Everything below is in local metres and seconds since contact, independent of frame rate. */
export function boltImpact(kind: 'fire' | 'cold', at: THREE.Vector3, dir: THREE.Vector3, seed: number, cheap: boolean): SpellFx {
  const fire = kind === 'fire', count = cheap ? 0 : fire ? 12 : 6;
  const dur = cheap ? 0.12 : fire ? 0.68 : 0.58;
  const obj = new THREE.Group();
  obj.position.copy(at).addScaledVector(dir, -0.42);
  const motes = new Motes(2 + count * (fire ? 2 : 1));
  obj.add(motes.points);
  const hot = new THREE.Color(fire ? '#fff0a2' : '#edffff');
  const glow = new THREE.Color(fire ? '#ff6910' : '#50bdff');
  const coal = new THREE.Color('#ae1f04'), tint = new THREE.Color();
  const chips = !fire && count ? new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), count,
  ) : null;
  if (chips) {
    // Light and dark facets stay distinct as the slivers tumble.
    const normals = chips.geometry.attributes.normal, colours = [];
    for (let i = 0; i < normals.count; i++) {
      const light = 0.6 + 0.38 * normals.getX(i) + 0.25 * normals.getY(i);
      colours.push(light * 0.8, light, 1);
    }
    chips.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    chips.material.vertexColors = true;
    chips.frustumCulled = false;
    obj.add(chips);
  }
  const part = new THREE.Object3D();
  const pieces = Array.from({ length: count }, (_, i) => {
    const a = (i + rnd(i, seed) * 0.65) * Math.PI * 2 / count;
    const speed = fire ? 0.7 + rnd(i, seed + 1) * 0.8 : 2.2 + rnd(i, seed + 1) * 1.6;
    return {
      x: Math.cos(a) * speed, z: Math.sin(a) * speed,
      up: fire ? 0.65 + rnd(i, seed + 2) * 1.7 : 1 + rnd(i, seed + 2) * 2.2,
      life: dur * (0.62 + 0.38 * rnd(i, seed + 3)), spin: 6 + rnd(i, seed + 4) * 9,
    };
  });
  function update(k: number) {
    const t = k * dur, flash = Math.max(0, 1 - t / 0.11);
    motes.put(0, 0, 0, 0, 2.2 - flash * 0.5, glow, 0.66 * flash ** 2, 0.75);
    motes.put(1, 0, 0, 0, 0.82 * flash, hot, flash);
    for (let i = 0; i < count; i++) {
      const p = pieces[i], u = Math.min(1, t / p.life);
      if (chips) {
        const size = (1 - u ** 4) * (0.065 + 0.02 * (i % 3));
        part.position.set(p.x * t, p.up * t - 6.5 * t * t, p.z * t).addScaledVector(dir, -1.3 * t);
        part.rotation.set(i + t * p.spin, i * 2 - t * 8, t * p.spin);
        part.scale.set(size, size * 2.7, size * 0.72);
        part.updateMatrix();
        chips.setMatrixAt(i, part.matrix);
        const glint = Math.cos(part.rotation.x) ** 10;
        motes.put(2 + i, part.position.x, part.position.y, part.position.z, 0.48, hot, glint * (1 - u) * Math.min(1, t / 0.08));
      } else {
        // Fast outward spray gives way to buoyancy. A dim point behind each coal traces its drift.
        const spread = 1 - Math.exp(-7 * t), y = p.up * t + 0.55 * t * t - 0.22 * spread;
        const x = p.x * spread + 0.18 * t * Math.sin(i + p.spin * t), z = p.z * spread;
        const size = 0.29 * (1 - u * 0.62);
        const lit = Math.min(1, t / 0.06);
        tint.copy(hot).lerp(glow, Math.min(1, u * 3)).lerp(coal, u ** 2);
        motes.put(2 + i, x, y, z, size, tint, lit * (1 - u ** 3), 0.42);
        motes.put(2 + count + i, x * 0.94, y - 0.08, z * 0.94, size * 1.6, glow, 0.38 * lit * (1 - u));
      }
    }
    if (chips) {
      chips.instanceMatrix.needsUpdate = true;
      chips.material.opacity = 1 - k ** 3;
    }
    motes.flush();
  }
  // Flights finish after this frame's update loop has already visited the other effects.
  update(0);
  return {
    obj, dur, update,
    dispose() {
      motes.dispose();
      if (chips) { chips.dispose(); chips.geometry.dispose(); chips.material.dispose(); }
    },
  };
}
