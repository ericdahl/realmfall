import { describe, expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { BAND_KINDS, COMPANIES, type BandKind, type Warband } from '../src/game/war';
import { CLASSES } from '../src/game/data';
import { KEEPS } from '../src/game/geo';
import type { Entity } from '../src/game/types';

const role = (e: Entity) => CLASSES[e.cls!].arch;

/** A world with no monsters and no groups of its own: the test sends out every group there is. */
function quiet(seed = 3) {
  const w = new World(seed, { headless: true, populate: false });
  Object.assign(w.war as unknown as { nextBand: number[]; nextRoam: number[] }, { nextBand: [1e9, 1e9, 1e9], nextRoam: [1e9, 1e9, 1e9] });
  return w;
}

/** Somewhere out in the frontier, far from every keep. */
function openGround() {
  for (let a = 0; a < Math.PI * 2; a += 0.05) {
    const p = { x: Math.cos(a) * 220, z: Math.sin(a) * 220 };
    if (KEEPS.every((k) => dist(k, p) > 150)) return p;
  }
  throw new Error('no open ground');
}

const members = (w: World, b: Warband) => b.members.map((id) => w.get(id)!);

/** Sends out a group and stands it, in a loose knot, at (x, z). */
function place(w: World, realm: 0 | 1 | 2, kind: BandKind, x: number, z: number, size?: number) {
  const b = w.war.spawnBand(realm, kind, size);
  members(w, b).forEach((e, i) => { e.x = x + (i % 3) * 2; e.z = z + Math.floor(i / 3) * 2; });
  return b;
}

describe('kinds of group on the frontier', () => {
  it('each kind goes out with its own size, levels and roles', () => {
    const w = quiet();
    for (const t of Object.values(BAND_KINDS)) {
      for (let n = 0; n < 4; n++) {
        const b = w.war.spawnBand(1, t.kind);
        const es = members(w, b);
        expect(es.length).toBeGreaterThanOrEqual(t.size[0]);
        expect(es.length).toBeLessThanOrEqual(t.size[1]);
        for (const e of es) {
          expect(e.level).toBeGreaterThanOrEqual(t.levels[0]);
          expect(e.level).toBeLessThanOrEqual(t.levels[1]);
          expect(e.hpMul).toBe(t.hpMul);
          expect(CLASSES[e.cls!].realm === 1 || ['stealther', 'singer'].includes(role(e))).toBe(true);
        }
        const roles = es.map(role);
        if (t.kind === 'elite') {
          expect([...roles].sort()).toEqual(['archer', 'caster', 'caster', 'healer', 'healer', 'singer', 'stealther', 'tank']);
          expect(COMPANIES[1]).toContain(b.company);
          expect(es.every((e) => e.title === b.company)).toBe(true);
        } else expect(b.company).toBeUndefined();
        if (t.kind === 'pair') {
          expect(roles).toContain('healer');
          expect(['archer', 'caster', 'stealther']).toContain(roles[0]);
        }
        if (t.kind === 'lone') expect(roles).toEqual(['stealther']);
        if (t.kind === 'ambush') expect(roles.every((r) => r === 'stealther' || r === 'archer')).toBe(true);
        if (t.kind === 'warband' || t.kind === 'horde') expect(roles[0]).toBe('tank');
      }
    }
  });

  it('the same seed sends out the same groups, of several kinds, and no more of a kind than its limit', () => {
    const out = () => {
      const w = new World(5, { headless: true, populate: false });
      const seen = new Map<number, Warband>();
      for (let s = 0; s < 400; s++) {
        w.run(1);
        for (const b of w.war.bands) seen.set(b.id, b);
        for (const realm of [0, 1, 2]) for (const t of Object.values(BAND_KINDS)) {
          expect(w.war.bands.filter((b) => b.realm === realm && b.kind === t.kind).length).toBeLessThanOrEqual(t.most);
        }
      }
      return [...seen.values()].map((b) => `${b.realm}:${b.kind}`);
    };
    const a = out();
    expect(out()).toEqual(a);
    expect(new Set(a.map((s) => s.split(':')[1])).size).toBeGreaterThanOrEqual(4);
  }, 60000);

  it('roaming groups keep clear of keeps and never go after one', () => {
    const w = new World(2, { headless: true });
    let roamers = 0;
    for (let s = 0; s < 360; s++) {
      w.run(1);
      for (const b of w.war.bands) {
        if (BAND_KINDS[b.kind].aim === 'keep' || b.follow !== undefined) continue;
        roamers++;
        expect(b.mode).toBe('march');
        expect(b.goal).toBeDefined();
        for (const k of KEEPS) expect(dist(k, b.goal!)).toBeGreaterThan(90);
        expect(w.keeps[b.objective]).toBeDefined();
      }
    }
    expect(roamers).toBeGreaterThan(0);
  }, 60000);

  it('a roaming group falls on someone it can beat and lets a bigger group pass', () => {
    const w = quiet();
    const at = openGround();
    const pair = place(w, 0, 'pair', at.x, at.z);
    const crowd = place(w, 1, 'warband', at.x + 45, at.z, 8);
    for (const e of members(w, crowd)) e.speed = 0;
    w.run(2);
    expect(pair.prey).toBeUndefined();
    expect(members(w, pair).every((e) => e.target === null)).toBe(true);
    // the eight go home; one of them is left alone
    const [straggler, ...rest] = members(w, crowd);
    for (const e of rest) w.remove(e);
    straggler.x = at.x + 40;
    w.run(2);
    expect(pair.prey).toBe(straggler.id);
    expect(members(w, pair).some((e) => e.target === straggler.id)).toBe(true);
  });

  it('a lone stealther only stalks someone on their own', () => {
    const w = quiet();
    const at = openGround();
    const lone = place(w, 2, 'lone', at.x, at.z);
    const two = place(w, 0, 'pair', at.x + 40, at.z);
    for (const e of members(w, two)) e.speed = 0;
    w.run(2);
    expect(lone.prey).toBeUndefined();
    w.remove(members(w, two)[1]);
    w.run(2);
    expect(lone.prey).toBe(two.members[0]);
  });

  it('an elite group puts the healer out of the fight and all goes for the target it calls; a horde spreads its blows', () => {
    const fight = (kind: BandKind) => {
      const w = quiet(11);
      const at = openGround();
      const us = place(w, 0, kind, at.x, at.z);
      const them = place(w, 1, 'warband', at.x + 14, at.z, 6);
      const healer = w.makeCombatant('soldier', 'druid', 1, 18, at.x + 18, at.z + 4, 'Mender');
      w.add(healer);
      const foes = [...members(w, them), healer];
      const fallen: number[] = [];
      let onCall = 0, swinging = 0, spread = 0, asleep = false;
      for (let s = 0; s < 25; s++) {
        w.run(1);
        for (const e of foes) if (e.dead && !fallen.includes(e.id)) fallen.push(e.id);
        if (s < 3 && w.has(healer, 'mez')) asleep = true;
        // the two an elite group sends after a runner are not part of its focus
        const hitters = members(w, us).filter((e) => !e.dead && role(e) !== 'healer' && e.target !== null && !w.war.chasing(e));
        // focus is measured while the enemy stands; once it breaks, runners are cut down where they are caught
        const standing = !w.war.bands.find((b) => b.id === them.id)?.retreat;
        if (standing) {
          swinging += hitters.length;
          onCall += hitters.filter((e) => e.target === us.call).length;
        }
        spread = Math.max(spread, new Set(hitters.map((e) => e.target)).size);
      }
      const fled = foes.filter((e) => !e.dead && w.war.fleeing(e)).length;
      return { us, healer, fallen, fled, foes, onCall, swinging, spread, asleep };
    };
    // the healer is put to sleep at once, or killed among the first
    const elite = fight('elite');
    expect(elite.asleep || elite.fallen.slice(0, 2).includes(elite.healer.id)).toBe(true);
    // the rest fall, or break and run, with two of the group after them
    expect(elite.fallen.length + elite.fled).toBe(elite.foes.length);
    expect(elite.fallen.length).toBeGreaterThanOrEqual(elite.foes.length - 2);
    expect(elite.onCall / elite.swinging).toBeGreaterThan(0.75);

    const horde = fight('horde');
    expect(horde.us.call).toBeUndefined();
    expect(horde.onCall).toBe(0);
    expect(horde.spread).toBeGreaterThan(1);
  });

  it('a lone stealther goes about hidden while it roams', () => {
    const w = quiet();
    const lone = w.war.spawnBand(0, 'lone');
    const e = members(w, lone)[0];
    w.run(10);
    for (let s = 0; s < 30; s++) {
      w.run(1);
      expect(e.stealthed).toBe(true);
    }
    expect(Math.hypot(e.x, e.z)).toBeLessThan(560); // on its way into the frontier
  });
});
