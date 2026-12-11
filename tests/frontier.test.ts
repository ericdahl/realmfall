import { describe, expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { BAND_KINDS, KEEP_CLEAR, RIVAL_RP, STRAGGLERS, strength, turnout, type BandKind, type Warband } from '../src/game/war';
import { KEEPS, KEEP_HALF, siteById } from '../src/game/geo';
import type { Entity } from '../src/game/types';

/** A world with no monsters and no groups of its own: the test sends out every group there is. */
function quiet(seed = 3) {
  const w = new World(seed, { headless: true, populate: false });
  Object.assign(w.war as unknown as { nextBand: number[]; nextRoam: number[] }, { nextBand: [1e9, 1e9, 1e9], nextRoam: [1e9, 1e9, 1e9] });
  return w;
}

/** Somewhere out in the frontier, far from every keep. */
function openGround(from = 0) {
  for (let a = from; a < from + Math.PI * 2; a += 0.05) {
    const p = { x: Math.cos(a) * 220, z: Math.sin(a) * 220 };
    if (KEEPS.every((k) => dist(k, p) > 150)) return p;
  }
  throw new Error('no open ground');
}

const members = (w: World, b: Warband) => b.members.map((id) => w.get(id)!).filter((e) => e && !e.dead);

/** Sends out a group and stands it, in a loose knot, at (x, z). */
function place(w: World, realm: 0 | 1 | 2, kind: BandKind, x: number, z: number, size?: number) {
  const b = w.war.spawnBand(realm, kind, size);
  b.members.forEach((id, i) => { const e = w.get(id)!; e.x = x + (i % 3) * 2; e.z = z + Math.floor(i / 3) * 2; });
  return b;
}

/** Distance from a point to the segment a–b. */
function toSegment(p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

describe('judging the odds', () => {
  it('counts health, level and toughness, not heads', () => {
    const w = quiet();
    const b = place(w, 0, 'warband', 0, 300, 6);
    const es = members(w, b);
    const full = strength(es);
    expect(full).toBeGreaterThan(0);
    expect(full).toBeLessThanOrEqual(es.length * 1.01);
    es[0].hp = es[0].maxHp / 2;
    expect(strength(es)).toBeLessThan(full);
    es[1].dead = true;
    expect(strength(es)).toBeLessThan(full - 1 + 1e-9);
    const elite = members(w, place(w, 0, 'elite', 0, 320));
    expect(strength(elite) / elite.length).toBeGreaterThan(full / es.length);
  });

  it('kinds take different risks: a horde fights anything, an elite group up to one and a half times itself', () => {
    expect(BAND_KINDS.horde.odds).toBe(Infinity);
    expect(BAND_KINDS.elite.odds).toBe(1.5);
    expect(BAND_KINDS.warband.odds).toBeGreaterThan(BAND_KINDS.elite.odds);
    // hordes break early, elite groups late, and someone alone never
    expect(BAND_KINDS.horde.breaks).toBeLessThan(BAND_KINDS.warband.breaks);
    expect(BAND_KINDS.warband.breaks).toBeLessThan(BAND_KINDS.elite.breaks);
    expect(BAND_KINDS.lone.breaks).toBe(1);
  });

  it('an elite group facing much bigger odds avoids the fight and heads away; a warband marching on a keep stands off', () => {
    const w = quiet();
    const at = openGround();
    const elite = place(w, 0, 'elite', at.x, at.z);
    const crowd = [place(w, 1, 'warband', at.x + 45, at.z, 9), place(w, 1, 'warband', at.x + 48, at.z + 6, 9)];
    for (const b of crowd) for (const e of members(w, b)) e.speed = 0;
    expect(strength(crowd.flatMap((b) => members(w, b)))).toBeGreaterThan(1.5 * strength(members(w, elite)));
    const lead = members(w, elite)[0];
    const before = dist(lead, crowd[0].members.map((id) => w.get(id)!)[0]);
    w.run(6);
    expect(elite.prey).toBeUndefined();
    expect(elite.goal).toBeDefined();
    // the goal it now has leads away from them
    expect(dist(elite.goal!, w.get(crowd[0].members[0])!)).toBeGreaterThan(before);

    const w2 = quiet(4);
    const at2 = openGround(1);
    const band = place(w2, 0, 'warband', at2.x, at2.z, 6);
    band.mode = 'march';
    const horde = place(w2, 1, 'horde', at2.x + 50, at2.z, 20);
    for (const e of members(w2, horde)) e.speed = 0;
    w2.run(2);
    expect(band.waitUntil).toBeGreaterThan(w2.t);
    const l2 = members(w2, band)[0];
    const x = l2.x, z = l2.z;
    w2.run(2);
    expect(Math.hypot(l2.x - x, l2.z - z)).toBeLessThan(0.5);
  });
});

describe('morale and retreat', () => {
  it('a group that has lost its share and is still outnumbered falls back to its nearest friendly keep or gate, then regroups', () => {
    const w = quiet(5);
    const at = openGround(2);
    const band = place(w, 0, 'warband', at.x, at.z, 8);
    const horde = place(w, 1, 'horde', at.x + 18, at.z, 16);
    for (const e of members(w, horde)) e.speed = 0;
    // four of the eight are lost
    for (const e of members(w, band).slice(4)) w.remove(e);
    w.run(2);
    expect(band.retreat).toBeDefined();
    // it makes for the nearest place its realm holds
    const r = band.retreat!;
    const lead = members(w, band)[0];
    const places = [siteById('gate0'), ...w.keeps.filter((k) => k.owner === 0).map((k) => w.keepToWorld(k.site, KEEP_HALF + 10, 0))];
    const nearest = Math.min(...places.map((p) => dist(lead, p)));
    expect(dist(lead, r)).toBeCloseTo(nearest, 0);
    // those not cut off stop fighting and run for it
    const running = members(w, band).filter((e) => w.war.fleeing(e));
    expect(running.length).toBeGreaterThan(0);
    const far0 = running.map((e) => dist(e, r));
    w.run(8);
    running.filter((e) => !e.dead).forEach((e) => expect(dist(e, r)).toBeLessThan(far0[running.indexOf(e)]));
    expect(w.war.bandReport(band)?.order).toMatch(/^Falling back to /);
    // once there and rested, what is left goes out again at its new full strength
    for (let s = 0; s < 240 && band.retreat; s++) w.run(1);
    if (w.war.bands.includes(band)) {
      expect(band.retreat).toBeUndefined();
      expect(band.size0).toBe(members(w, band).length);
    }
  });

  it('does not break for losses alone, or when it still has the better of the fight', () => {
    const w = quiet(6);
    const at = openGround(3);
    const band = place(w, 2, 'warband', at.x, at.z, 8);
    for (const e of members(w, band).slice(4)) w.remove(e);
    w.run(2);
    expect(band.retreat).toBeUndefined();
    const lone = w.makeCombatant('soldier', 'warden', 0, 16, at.x + 10, at.z, 'Straggler');
    w.add(lone);
    w.run(2);
    expect(band.retreat).toBeUndefined();
  });

  it('a horde breaks sooner than an elite group', () => {
    const lostBeforeBreaking = (kind: BandKind) => {
      const w = quiet(7);
      const at = openGround(4);
      const b = place(w, 0, kind, at.x, at.z);
      const foes = place(w, 1, 'horde', at.x + 16, at.z, 20);
      for (const e of members(w, foes)) e.speed = 0;
      const n = b.members.length;
      for (let lost = 1; lost < n; lost++) {
        w.remove(members(w, b).at(-1)!);
        w.run(1);
        if (b.retreat) return lost / n;
      }
      return 1;
    };
    expect(lostBeforeBreaking('horde')).toBeLessThan(lostBeforeBreaking('elite'));
  });
});

describe('roaming, intercepting and joining up', () => {
  it('interceptors go to the road between a besieged keep and its owner\'s gate', () => {
    const w = quiet(8);
    const k = w.keeps.find((kk) => kk.owner === 1)!;
    const raider = w.makeCombatant('soldier', 'warden', 0, 20, k.site.x, k.site.z, 'Raider');
    w.add(raider);
    const at = openGround(5);
    const elite = place(w, 0, 'elite', at.x, at.z);
    for (let s = 0; s < 3; s++) { w.war.underAttack(k.index, raider); w.run(1); }
    expect(elite.intercept).toBe(k.index);
    const gate = siteById('gate1');
    expect(toSegment(elite.goal!, gate, k.site)).toBeLessThan(2);
    for (const kk of KEEPS) expect(dist(kk, elite.goal!)).toBeGreaterThan(90);
    expect(dist(elite.goal!, k.site)).toBeGreaterThanOrEqual(KEEP_CLEAR);
    expect(w.war.bandReport(elite)?.order).toBe(`Watching the road to ${k.site.name}`);
    // it heads there and waits
    const lead = members(w, elite)[0];
    const d0 = dist(lead, elite.goal!);
    for (let s = 0; s < 20; s++) { w.war.underAttack(k.index, raider); w.run(1); }
    expect(dist(lead, elite.goal!)).toBeLessThan(d0);
    expect(elite.intercept).toBe(k.index);
    // when the siege is over it goes back to roaming
    w.run(25);
    expect(elite.intercept).toBeUndefined();
  });

  it('roaming groups head for where the fighting is', () => {
    const w = quiet(9);
    const at = openGround(6);
    // a fight its realm is in, some way off
    const fightAt = { x: at.x * 0.5, z: at.z * 0.5 };
    const sides = [place(w, 2, 'warband', fightAt.x, fightAt.z, 6), place(w, 0, 'warband', fightAt.x + 4, fightAt.z, 6)];
    // a fight that goes on for as long as the test
    for (const b of sides) for (const e of members(w, b)) e.maxHp = e.hp = 1e7;
    w.run(2);
    const spots = w.war.hotSpots(2, at);
    expect(spots.some((p) => dist(p, fightAt) < 20)).toBe(true);
    let toward = 0;
    for (let i = 0; i < 12; i++) {
      const pair = place(w, 2, 'pair', at.x, at.z);
      // it set off from its gate: choose again from here
      pair.holdUntil = 0;
      w.run(1);
      if (pair.goal && dist(pair.goal, fightAt) < 25) toward++;
      for (const e of members(w, pair)) w.remove(e);
      w.run(1);
    }
    expect(toward).toBeGreaterThanOrEqual(4);
  });

  it('stragglers join a nearby group of their realm going the same way, and a horde takes in any it passes', () => {
    const w = quiet(10);
    const at = openGround(7);
    const big = place(w, 0, 'warband', at.x, at.z, 7);
    const few = place(w, 0, 'warband', at.x + 20, at.z, 2);
    few.objective = big.objective;
    const elsewhere = place(w, 0, 'warband', at.x - 25, at.z, 2);
    elsewhere.objective = (big.objective + 1) % w.keeps.length;
    w.run(1.5);
    expect(w.war.bands).not.toContain(few);
    expect(big.members.length).toBe(9);
    expect(members(w, big).every((e) => e.warband === big.id)).toBe(true);
    expect(big.size0).toBe(9);
    // going somewhere else, it stays on its own
    expect(w.war.bands).toContain(elsewhere);
    expect(elsewhere.members.length).toBeLessThanOrEqual(STRAGGLERS);

    const horde = place(w, 0, 'horde', elsewhere.members.map((id) => w.get(id)!)[0].x + 10, at.z, 14);
    horde.objective = (elsewhere.objective + 1) % w.keeps.length;
    w.run(1.5);
    expect(w.war.bands).not.toContain(elsewhere);
    expect(horde.members.length).toBe(16);
  });
});

describe('rivals', () => {
  it('a realm\'s elite company keeps its name and members after it is wiped out, and wiping it out pays', () => {
    const w = quiet(12);
    w.spawnPlayer(World.newChar('Hunter', 0, 'warden', 12));
    const p = w.player!;
    const at = openGround(8);
    const first = place(w, 2, 'elite', at.x, at.z);
    const company = first.company!;
    const roster = members(w, first).map((e) => `${e.name}/${e.cls}/${e.level}`);
    p.x = at.x + 20; p.z = at.z;
    const rp = w.char!.rp;
    const killer = w.makeCombatant('soldier', 'warden', 0, 20, at.x, at.z, 'Avenger');
    w.add(killer);
    for (const e of members(w, first)) w.kill(e, killer);
    expect(w.war.rivals[2]!.defeats).toBe(1);
    expect(w.logs.some((l) => l.text.includes(`The ${company} of Hroth have been wiped out!`))).toBe(true);
    expect(w.char!.rp - rp).toBeGreaterThanOrEqual(RIVAL_RP);
    w.run(1);
    const again = w.war.spawnBand(2, 'elite');
    expect(again.company).toBe(company);
    expect(members(w, again).map((e) => `${e.name}/${e.cls}/${e.level}`)).toEqual(roster);
    expect(members(w, again).map((e) => e.title)).toEqual([`Captain of the ${company}`, ...members(w, again).slice(1).map(() => company)]);
    // other realms' companies are their own
    const other = w.war.spawnBand(1, 'elite');
    expect(other.company).not.toBe(company);
  });

  it('when it kills the hero the realm hears of it, and it comes looking for them again', () => {
    const w = quiet(13);
    w.spawnPlayer(World.newChar('Quarry', 0, 'warden', 12));
    const p = w.player!;
    const at = openGround(9);
    const elite = place(w, 1, 'elite', at.x, at.z);
    place(w, 0, 'warband', -400, -400, 6);
    p.x = at.x + 10; p.z = at.z;
    w.kill(p, members(w, elite)[0]);
    expect(w.war.rivals[1]!.hunts).toBe(p.id);
    expect(w.logs.some((l) => l.text.startsWith('[Realm]') && l.text.includes(`The ${elite.company} got Quarry`))).toBe(true);
    // back on the frontier somewhere else, the company makes for them
    p.dead = false; p.hp = p.maxHp;
    const elsewhere = openGround(9 + Math.PI);
    p.x = elsewhere.x; p.z = elsewhere.z;
    elite.holdUntil = 0;
    w.run(2);
    expect(dist(elite.goal!, p)).toBeLessThan(45);
  });
});

describe('the war\'s rhythm', () => {
  it('evenings bring out hordes; nights bring out stealthers and pairs', () => {
    expect(turnout(0.5, 'horde')).toBe(1);
    expect(turnout(0.8, 'horde')).toBeGreaterThan(1.5);
    expect(turnout(0.95, 'lone')).toBeGreaterThan(1.5);
    expect(turnout(0.1, 'pair')).toBeGreaterThan(1.5);
    expect(turnout(0.1, 'horde')).toBeLessThan(1);
  });

  it('the simulation keeps the same clock as the sky', () => {
    const w = quiet();
    const start = w.dayFrac();
    expect(start).toBeCloseTo(0.32);
    w.run(6 * 60);
    expect(w.dayFrac()).toBeCloseTo(0.57);
  });
});

// keep the type import used
export type { Entity };
