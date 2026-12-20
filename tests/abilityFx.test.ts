import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ABILITIES } from '../src/game/data';
import { BASH, DASH, SHOUT, SMOKE, TAUNT_RED, abilityLook, focusEngraving, abilityTint, bashFx, dashFx, shoutFx, smokeFx, styleArc, sweepFx } from '../src/render/abilityFx';
import { PLAIN_ARC } from '../src/render/impact';
import type { SpellFx } from '../src/render/spellFx';

const KS = [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1];
function shown(fx: SpellFx) {
  const out: THREE.Vector3[] = [];
  fx.obj.traverse((o) => {
    if (!(o instanceof THREE.Points)) return;
    const pos = o.geometry.attributes.position, sg = o.geometry.attributes.sg;
    for (let i = 0; i < pos.count; i++) if (sg.getX(i) > 0) out.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
  });
  return out;
}

describe('ability flourishes', () => {
  it('picks a flourish by what the ability does', () => {
    const look = (id: string) => abilityLook(ABILITIES[id]);
    expect(look('shield_bash')).toBe('bash');
    expect(look('slam')).toBe('bash');
    expect(look('taunt')).toBe('shout');
    expect(look('war_cry')).toBe('shout');
    expect(look('howl')).toBe('shout');
    expect(look('rally')).toBe('shout');
    expect(look('sweeping_blow')).toBe('sweep');
    expect(look('whirling_axe')).toBe('sweep');
    expect(look('shadowstep')).toBe('dash');
    expect(look('pounce')).toBe('dash');
    expect(look('vanish')).toBe('vanish');
    expect(look('second_wind')).toBe('surge');
    expect(look('purge')).toBe('surge');
    // these have art from their own events: a bolt, twinkles, a burst on the ground, a tinted arc
    for (const id of ['fire_bolt', 'holy_stun', 'blessing', 'frost_nova', 'arcane_shield', 'renew', 'slash']) expect(look(id), id).toBeNull();
    expect(look('hoarfrost')).toBeNull(); // Only the spell burst should play.
    expect(abilityLook(undefined)).toBeNull();
  });

  it('leaves no instant ability with nothing drawn', () => {
    // what the simulation's other events already draw for an instant ability
    const drawnElsewhere = (id: string) => {
      const ab = ABILITIES[id];
      if (ab.song) return true; // a song has its own event
      if (ab.target === 'pbaoe' || ab.target === 'enemyAoe' || ab.target === 'pbaoeAlly') return true; // a burst on the ground
      if (ab.target === 'enemy' && ab.school !== 'melee') return true; // a bolt or an arrow
      if (ab.heal) return true;
      // an effect that settles on someone with twinkles
      return !!ab.effects?.some((f) => ['buff', 'absorb', 'hot', 'freedom', 'thorns', 'imbue', 'mez', 'cure'].includes(f.type));
    };
    const bare = Object.values(ABILITIES).filter((ab) => ab.kind === 'instant' && !abilityLook(ab) && !drawnElsewhere(ab.id)).map((ab) => ab.id);
    expect(bare).toEqual([]);
  });

  it('tints by what the ability does', () => {
    expect(abilityTint(ABILITIES.taunt)).toBe(TAUNT_RED);
    expect(abilityTint(ABILITIES.shield_bash)).toBe('#ffe08a');
    expect(abilityTint(ABILITIES.raging_power)).toBe('#8fb8ff');
    expect(abilityTint(ABILITIES.ignore_pain)).toBe('#7dff9a');
    expect(abilityTint(ABILITIES.dread)).not.toBe(abilityTint(ABILITIES.sweeping_blow));
  });

  it('cuts a style a wider arc in the colour of what it leaves', () => {
    expect(styleArc(undefined)).toEqual({ tint: PLAIN_ARC, wide: 1 });
    expect(styleArc(ABILITIES.fire_bolt)).toEqual({ tint: PLAIN_ARC, wide: 1 });
    const stun = styleArc(ABILITIES.shield_slam), bleed = styleArc(ABILITIES.gash), slow = styleArc(ABILITIES.hamstring), plain = styleArc(ABILITIES.slash);
    expect(new Set([stun.tint, bleed.tint, slow.tint, plain.tint, PLAIN_ARC]).size).toBe(5);
    for (const a of [stun, bleed, slow, plain]) expect(a.wide).toBeGreaterThan(1);
    for (const ab of Object.values(ABILITIES)) if (ab.kind === 'style') expect(styleArc(ab).wide, ab.id).toBeGreaterThan(1);
  });

  it('keeps each flourish where it belongs', () => {
    const at = new THREE.Vector3(4, 2, -3);
    const bash = bashFx('#ffe08a', () => at, 3);
    for (const k of KS) { bash.update(k); for (const p of shown(bash)) expect(p.distanceTo(at)).toBeLessThan(BASH.reach + 0.6); }
    expect(shown(bash).length).toBe(BASH.sparks + 1);

    const shout = shoutFx(TAUNT_RED, () => at, () => 0);
    const rings = shout.obj.children as THREE.Mesh[];
    expect(rings.length).toBe(SHOUT.rings);
    shout.update(0.5);
    for (const r of rings) {
      // thrown forward along the facing, never behind the mouth
      expect(r.position.x).toBeGreaterThan(at.x);
      expect(r.position.x - at.x).toBeLessThanOrEqual(SHOUT.reach + 1e-6);
      expect(r.position.z).toBeCloseTo(at.z, 5);
      expect(r.scale.x).toBeLessThanOrEqual(SHOUT.wide + 1e-6);
    }
    // the first ring leads the last
    expect(rings[0].position.x).toBeGreaterThan(rings[SHOUT.rings - 1].position.x);

    const from = new THREE.Vector3(0, 0, 0), to = new THREE.Vector3(10, 0, 0);
    const dash = dashFx('#9a5cff', from, () => to, 1.8, 5, true);
    dash.update(0.1);
    const early = shown(dash);
    expect(early.length).toBe(DASH.motes);
    for (const p of early) { expect(p.x).toBeGreaterThan(-0.5); expect(p.x).toBeLessThan(10.5); expect(Math.abs(p.z)).toBeLessThan(0.3); }
    dash.update(0.6);
    // it fades from where it began
    expect(Math.min(...shown(dash).map((p) => p.x))).toBeGreaterThan(Math.min(...early.map((p) => p.x)) + 1);
    dash.update(1);
    expect(shown(dash)).toEqual([]);

    const sweep = sweepFx('#f6ead0', () => at, 1.8, 5);
    sweep.update(1);
    expect((sweep.obj as THREE.Mesh).scale.x).toBeCloseTo(5, 5);
    expect(sweep.obj.position.y).toBeCloseTo(2 + 1.8 * 0.55, 5);

    const smoke = smokeFx(at, 1.8, 2);
    for (const k of KS) { smoke.update(k); for (const p of shown(smoke)) expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThanOrEqual(SMOKE.wide + 1e-6); }
    for (const fx of [bash, shout, dash, sweep, smoke]) fx.dispose();
  });
});

it('lays a broken Focus engraving on slopes, clipping non-walkable dungeon floor', () => {
  const mesh = focusEngraving(0, 0, (x, z) => x < -1 ? null : 0.3 * x + 0.1 * z);
  const pos = mesh.geometry.getAttribute('position');
  expect(pos.count).toBeGreaterThan(200);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    expect(x).toBeGreaterThanOrEqual(-1);
    expect(pos.getY(i)).toBeCloseTo(0.3 * x + 0.1 * z + 0.11);
    expect(Math.hypot(x, z)).toBeGreaterThan(1.8);
    expect(Math.hypot(x, z)).toBeLessThan(3.05);
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});
