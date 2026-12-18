import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ABILITIES } from '../src/game/data';
import { BOLT, BURST, GATHER, Motes, PILLAR, SCHOOL_LOOKS, TWINKLE, arrowFx, boltFx, burstFx, burstMotes, collapseFx, splintersFx, discGeometry, distortionFx, gatherFx, lookOf, pillarFx, twinkleFx, type SpellFx } from '../src/render/spellFx';

const MAGIC = ['fire', 'cold', 'energy', 'holy', 'nature', 'void', 'light'];
const KS = [0, 0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 1];

/** The motes of an effect that are being drawn: [x, y, z, size]. */
function shown(fx: SpellFx) {
  const out: number[][] = [];
  fx.obj.traverse((o) => {
    if (!(o instanceof THREE.Points)) return;
    const pos = o.geometry.attributes.position, sg = o.geometry.attributes.sg;
    for (let i = 0; i < pos.count; i++) if (sg.getX(i) > 0) out.push([pos.getX(i), pos.getY(i), pos.getZ(i), sg.getX(i)]);
  });
  return out;
}

describe('spell effects', () => {
  it('has a look for every school a spell can have, and no two magics look alike', () => {
    for (const ab of Object.values(ABILITIES)) expect(SCHOOL_LOOKS[ab.school], ab.school).toBeDefined();
    const pairs = MAGIC.map((s) => `${lookOf(s).bolt}/${lookOf(s).burst}`);
    expect(new Set(pairs).size).toBe(MAGIC.length);
    expect(new Set(MAGIC.map((s) => lookOf(s).glow)).size).toBe(MAGIC.length);
    expect(lookOf('something new')).toBe(SCHOOL_LOOKS.energy);
  });

  it('flies a bolt along its line and bursts where it lands', () => {
    const start = new THREE.Vector3(0, 1.2, 0), end = new THREE.Vector3(18, 1, 6);
    const line = new THREE.Line3(start, end), near = new THREE.Vector3();
    for (const school of [...MAGIC, 'melee']) for (const hit of [true, false]) {
      const fx = boltFx(school, start, () => end, hit, 3);
      const core = fx.obj.children.find((c) => c instanceof THREE.Mesh)!;
      for (const k of KS) {
        fx.update(k);
        for (const [x, y, z] of shown(fx)) {
          line.closestPointToPoint(new THREE.Vector3(x, y, z), true, near);
          expect(near.distanceTo(new THREE.Vector3(x, y, z)), `${school} at ${k}`).toBeLessThan(BOLT.burst + 1.6);
        }
      }
      fx.update(0.2);
      expect(core.visible).toBe(true);
      expect(core.position.distanceTo(start)).toBeGreaterThan(1);
      fx.update(0.99);
      expect(core.visible).toBe(false);
      fx.dispose();
    }
    expect(boltFx('fire', start, () => end).dur).toBeCloseTo(start.distanceTo(end) / BOLT.speed + BOLT.linger, 5);
  });

  it('lays an area burst on the ground it is cast on and keeps it within its ring', () => {
    const ground = (x: number, z: number) => 5 + x * 0.3 - z * 0.2;
    const g = discGeometry(10, -4, 6, ground), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      expect(Math.hypot(p.getX(i) - 10, p.getZ(i) + 4)).toBeLessThanOrEqual(6.001);
      expect(p.getY(i)).toBeCloseTo(ground(p.getX(i), p.getZ(i)) + 0.08, 4);
    }
    for (const school of [...MAGIC, 'melee']) {
      const r = 5, fx = burstFx(school, 10, -4, r, ground, 11);
      let most = 0;
      for (const k of KS) {
        fx.update(k);
        const dots = shown(fx);
        most = Math.max(most, dots.length);
        for (const [x, y, z] of dots) {
          const out = Math.hypot(x - 10, z + 4);
          expect(out, `${school} at ${k}`).toBeLessThan(r * BURST.wide * 1.15);
          expect(y - ground(x, z), `${school} at ${k}`).toBeGreaterThan(-2.6);
          expect(y - ground(x, z), `${school} at ${k}`).toBeLessThan(BURST.high + 2.6);
        }
      }
      expect(most, school).toBeGreaterThan(8);
      fx.update(1);
      // all that is left at the end is spent
      expect(shown(fx).length).toBeLessThanOrEqual(1);
      fx.dispose();
    }
    expect(burstMotes(1)).toBe(24);
    expect(burstMotes(30)).toBe(60);
    expect(burstMotes(8, true)).toBe(12);
  });

  it('is the same effect for the same seed', () => {
    const ground = () => 0;
    const a = burstFx('fire', 0, 0, 4, ground, 7), b = burstFx('fire', 0, 0, 4, ground, 7), c = burstFx('fire', 0, 0, 4, ground, 8);
    a.update(0.4); b.update(0.4); c.update(0.4);
    expect(shown(a)).toEqual(shown(b));
    expect(shown(a)).not.toEqual(shown(c));
  });

  it('keeps twinkles round the one blessed and the pillar over the hero', () => {
    const feet = new THREE.Vector3(3, 2, 1);
    const tw = twinkleFx('#9fd0ff', () => feet, 1.8, 2);
    for (const k of KS) {
      tw.update(k);
      for (const [x, y, z] of shown(tw)) {
        expect(Math.hypot(x - 3, z - 1)).toBeLessThanOrEqual(TWINKLE.wide + 1e-6);
        expect(y).toBeGreaterThanOrEqual(2);
        expect(y).toBeLessThan(2 + 1.8 + 1.5);
      }
    }
    const pl = pillarFx('#ffe58a', () => feet, 2);
    for (const k of KS) {
      pl.update(k);
      for (const [x, y, z, size] of shown(pl)) {
        if (size > 2) continue; // the flash at the chest
        expect(Math.hypot(x - 3, z - 1)).toBeLessThan(PILLAR.wide + 0.5);
        expect(y).toBeLessThan(2 + PILLAR.high);
      }
    }
    tw.dispose(); pl.dispose();
  });

  it('draws motes in to the casting hand, and nothing when there is no hand', () => {
    const hand = new THREE.Vector3(1, 1.5, 0);
    let held: THREE.Vector3 | null = hand;
    const fx = gatherFx('#c99bff', () => held, 2.5, 4);
    fx.update(0.5);
    const dots = shown(fx);
    expect(dots.length).toBeGreaterThan(GATHER.motes / 2);
    for (const [x, y, z] of dots) expect(new THREE.Vector3(x, y, z).distanceTo(hand)).toBeLessThan(GATHER.from * 1.3);
    held = null;
    fx.update(0.6);
    expect(shown(fx)).toEqual([]);
    fx.dispose();
  });

  it('looses an arrow that points the way it flies', () => {
    const start = new THREE.Vector3(0, 1.4, 0), end = new THREE.Vector3(0, 1.2, 30);
    const fx = arrowFx(start, () => end);
    fx.update(0.5);
    const shaft = fx.obj.children.find((c) => c instanceof THREE.Mesh)!;
    expect(shaft.position.z).toBeCloseTo(15, 3);
    expect(shaft.position.y).toBeGreaterThan(1.3);
    expect(shaft.getWorldDirection(new THREE.Vector3()).z).toBeGreaterThan(0.99);
    fx.dispose();
  });

  it('frees what it made when it is done', () => {
    const made = [boltFx('cold', new THREE.Vector3(), () => new THREE.Vector3(5, 0, 0)), burstFx('holy', 0, 0, 3, () => 0), twinkleFx('#fff', () => new THREE.Vector3(), 2), pillarFx('#fff', () => new THREE.Vector3())];
    for (const fx of made) {
      let freed = 0, own = 0;
      fx.obj.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!g || g.userData.shared) return;
        own++;
        g.addEventListener('dispose', () => freed++);
      });
      fx.dispose();
      expect(freed).toBe(own);
      expect(own).toBeGreaterThan(0);
    }
    expect(new Motes(3).n).toBe(3);
  });
});

it.each(['mana_collapse', 'hoarfrost'])('draws the %s warning at both gameplay radii for the actual cast time', id => {
  const spell = ABILITIES[id];
  const fx = collapseFx(0, 0, spell.radius!, spell.falloff!.core, 1.75, (x, z) => x + z, id === 'hoarfrost');
  const disc = fx.obj as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const pos = disc.geometry.attributes.position;
  let radius = 0;
  for (let i = 0; i < pos.count; i++) {
    radius = Math.max(radius, Math.hypot(pos.getX(i), pos.getZ(i)));
    expect(pos.getY(i)).toBeCloseTo(pos.getX(i) + pos.getZ(i) + 0.08);
  }
  expect(radius).toBeCloseTo(spell.radius!);
  expect(disc.material.uniforms.inner.value * radius).toBeCloseTo(spell.falloff!.core);
  expect(fx.dur).toBe(1.75);
  fx.update(0.75);
  expect(disc.material.uniforms.k.value).toBe(0.75);
  fx.dispose();
});

it.each([true, false])('throws a single burst up from sloping ground (reduced=%s)', cheap => {
  const fx = splintersFx(0, 0, 6, x => x / 2, 7, cheap);
  const mesh = fx.obj as THREE.InstancedMesh;
  const m = new THREE.Matrix4();
  expect(mesh.count).toBe(cheap ? 12 : 42);
  for (const k of [0, 0.5]) {
    fx.update(k);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      const { x, y, z } = new THREE.Vector3().setFromMatrixPosition(m);
      expect(Math.hypot(x, z)).toBeLessThan(6);
      if (k === 0) expect(y).toBeCloseTo(x / 2);
      else expect(y).toBeGreaterThan(x / 2);
    }
  }
  fx.dispose();
});

describe('Mistweaver impact', () => {
  it('contracts around the original impact point and keeps the flash brief', () => {
    const centre = new THREE.Vector3(4, 2, -9);
    const ripple = distortionFx('mark', centre, new THREE.Quaternion(), 0.5, false);
    const flash = distortionFx('collapse', centre, new THREE.Quaternion(), 0.5, false);
    centre.x = 20;
    expect(ripple.obj.position.x).toBe(4);
    ripple.update(0.1);
    const outer = shown(ripple)[1][0];
    ripple.update(0.8);
    expect(shown(ripple)[1][0]).toBeLessThan(outer / 2);
    flash.update(0.1);
    expect(shown(flash)[0].slice(0, 3)).toEqual([0, 0, 0]);
    expect(flash.dur).toBeLessThan(0.4);
    ripple.dispose();
    flash.dispose();
  });

  it.each(['mark', 'collapse'] as const)('holds the %s still with reduced motion', kind => {
    const fx = distortionFx(kind, new THREE.Vector3(), new THREE.Quaternion(), 1, true);
    fx.update(0.1);
    const start = shown(fx);
    fx.update(0.8);
    expect(shown(fx)).toEqual(start);
    fx.dispose();
  });
});
