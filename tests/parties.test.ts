import { describe, expect, it } from 'vitest';
import { conColor } from '../src/game/data';
import { FRONTIER_R, roadDist, siteById, roadPoint } from '../src/game/geo';
import { PARTY, leaderOf, partyLine, teamOf, type AdvParty } from '../src/game/parties';
import type { Entity } from '../src/game/types';
import { ADVENTURER_RETURN, World, dist } from '../src/game/world';
import { awakeBoss } from '../src/game/worldBoss';

const advs = (w: World) => w.list.filter((e) => e.kind === 'adventurer');

/** Realm 0's trio (levels 11 to 16) on seed 7, every monster within 120 m of it gone. */
function trio(index = 1) {
  const w = new World(7, { headless: true });
  const p = w.parties[index];
  const team = teamOf(w, p);
  const lead = leaderOf(w, p, team)!;
  quiet(w, lead);
  return { w, p, team, lead };
}

function quiet(w: World, at: { x: number; z: number }, r = 120) {
  for (const e of w.list.slice()) if (e.kind === 'mob' && Math.hypot(e.x - at.x, e.z - at.z) < r) w.remove(e);
}

/** A spot this far beyond the leader, away from the frontier (where adventurers never hunt). */
function out(lead: Entity, d: number) {
  const r = Math.hypot(lead.x, lead.z);
  return { x: lead.x + (lead.x / r) * d, z: lead.z + (lead.z / r) * d };
}

/** A monster of the kind that lives round here, of this level, here. */
function monster(w: World, level: number, x: number, z: number) {
  const def = w.list.find((e) => e.kind === 'mob' && e.mob && !e.named && !e.rank && !e.mob.rises && Math.hypot(e.x - x, e.z - z) < 400)!.mob!;
  return w.add(w.makeMob(def, level, x, z));
}

const towardTown = (p: AdvParty, team: Entity[]) => {
  const town = siteById(`town${p.realm}`);
  return team.reduce((s, m) => s + Math.hypot(m.x - town.x, m.z - town.z), 0) / team.length;
};

describe('adventurer parties', () => {
  it('sets a pair and a trio of each realm’s adventurers out together, adding no one and changing no level', () => {
    const w = new World(7, { headless: true });
    expect(advs(w)).toHaveLength(27);
    expect(w.parties.map((p) => [p.realm, p.names.length])).toEqual([[0, 2], [0, 3], [1, 2], [1, 3], [2, 2], [2, 3]]);
    // each realm's nine at the levels they always had, lowest first
    for (const r of [0, 1, 2]) {
      const nine = advs(w).filter((e) => e.realm === r);
      nine.forEach((e, i) => expect(e.level - (1 + Math.floor((i / 9) * 18))).toBeGreaterThanOrEqual(0));
      nine.forEach((e, i) => expect(e.level - (1 + Math.floor((i / 9) * 18))).toBeLessThanOrEqual(1));
    }
    for (const p of w.parties) {
      const team = teamOf(w, p), lead = leaderOf(w, p, team)!;
      expect(lead.level).toBe(Math.max(...team.map((m) => m.level)));
      for (const m of team) {
        expect(m.realm).toBe(p.realm);
        expect(dist(m, lead)).toBeLessThan(5);
      }
    }
    // the same seed sets out the same parties
    expect(new World(7, { headless: true }).parties.map((p) => p.names)).toEqual(w.parties.map((p) => p.names));
  });

  it('walks together: the others keep at the leader’s side while it goes', () => {
    const w = new World(7, { headless: true });
    let near = 0, n = 0;
    for (let s = 0; s < 90; s++) {
      w.run(1);
      for (const p of w.parties) {
        const team = teamOf(w, p);
        if (team.length < 2 || p.camp || p.retreat || team.some((m) => m.target != null || w.t - m.lastCombat < 8)) continue;
        const lead = leaderOf(w, p, team)!;
        for (const m of team) if (m !== lead) { n++; if (dist(m, lead) < PARTY.wait) near++; }
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(near / n).toBeGreaterThan(0.9);
  });

  it('the leader picks a fight it is not too strong for, and all of them join it', () => {
    const { w, team, lead } = trio();
    const at = out(lead, 30);
    const m = monster(w, lead.level - 1, at.x, at.z);
    for (let i = 0; i < 600 && !m.dead; i++) w.tick(0.05);
    expect(m.dead, 'it falls').toBe(true);
    for (const o of team) expect(m.dmgBy.has(o.id), `${o.name} helped`).toBe(true);
    // one far too weak for the leader is left alone
    const { w: w2, lead: lead2 } = trio();
    const at2 = out(lead2, 20);
    const grey = monster(w2, lead2.level - 8, at2.x, at2.z);
    expect(conColor(lead2.level, grey.level)).toBe('grey');
    for (let i = 0; i < 200; i++) {
      w2.tick(0.05);
      expect(lead2.ai.huntId).not.toBe(grey.id);
    }
  });

  it('after a fight it stops to mend at a quiet spot by the road, then goes on', () => {
    const { w, p, team, lead } = trio();
    // the party just off a road, out of the frontier
    let q: { x: number; z: number; d: number } | null = null;
    for (let dx = -800; dx <= 800; dx += 40) {
      for (let dz = -800; dz <= 800; dz += 40) {
        const r = roadPoint(lead.x + dx, lead.z + dz, 25);
        if (r && Math.hypot(r.x, r.z) > FRONTIER_R + 60 && (!q || Math.hypot(dx, dz) < q.d)) q = { x: r.x, z: r.z, d: Math.hypot(dx, dz) };
      }
    }
    team.forEach((o, i) => Object.assign(o, { x: q!.x + 12 + i, z: q!.z + 12 }));
    quiet(w, q!, 80);
    const m = monster(w, lead.level - 1, lead.x + 4, lead.z);
    w.engage(lead, m);
    for (let i = 0; i < 600 && !m.dead; i++) w.tick(0.05);
    expect(m.dead).toBe(true);
    for (const o of team) o.hp = o.maxHp * 0.6;
    w.run(2.5);
    expect(p.camp, 'it stops').toBeDefined();
    expect(roadDist(p.camp!.x, p.camp!.z)).toBeLessThan(0.5);
    w.run(3);
    for (const o of team) {
      expect(Math.hypot(o.x - p.camp!.x, o.z - p.camp!.z)).toBeLessThan(5);
      expect(o.ai.mode).toBe('rest');
    }
    w.run(15);
    expect(p.camp, 'mended, it goes on').toBeUndefined();
    for (const o of team) {
      expect(o.hp).toBeGreaterThan(o.maxHp * PARTY.mendedHp);
      expect(o.ai.mode).not.toBe('rest');
    }
  });

  it('falls back toward town together when one of it is in a bad way, and the leader calls it', () => {
    const { w, p, team, lead } = trio();
    const m = monster(w, lead.level + 3, lead.x + 3, lead.z);
    w.engage(lead, m);
    for (const o of team) w.engage(o, m);
    w.run(1.5);
    const before = towardTown(p, team);
    team[0].hp = team[0].maxHp * 0.2;
    w.run(1.1);
    expect(p.retreat, 'it falls back').toBeDefined();
    expect(w.events.some((ev) => ev.type === 'shout' && ev.id === lead.id)).toBe(true);
    w.tick(0.05);
    for (const o of team) {
      expect(o.target).toBeNull();
      expect(o.attacking).toBe(false);
    }
    w.run(6);
    expect(towardTown(p, team)).toBeLessThan(before - 25);
  });

  it('a fallen leader’s place goes to the strongest left, and they come back from town and rejoin', () => {
    const { w, p, team, lead } = trio();
    const name = lead.name;
    const rest = team.filter((o) => o !== lead);
    w.kill(lead, lead);
    w.run(1);
    const next = leaderOf(w, p)!;
    expect(next).toBe(rest.reduce((a, b) => (b.level > a.level ? b : a)));
    expect(partyLine(w, next)).toBe(' · Leads a party');
    w.run(ADVENTURER_RETURN + 20);
    const back = advs(w).find((e) => e.name === name && !e.dead)!;
    expect(back.party).toBe(p.id);
    // the one who leads now keeps the lead
    expect(leaderOf(w, p)).toBe(next);
    expect(partyLine(w, back)).toBe(` · ${next.name}’s party`);
    let d = dist(back, leaderOf(w, p)!);
    for (let i = 0; i < 240 && d > PARTY.wait; i++) {
      w.run(1);
      d = dist(back, leaderOf(w, p)!);
    }
    expect(d).toBeLessThanOrEqual(PARTY.wait);
  });

  it('one left on its own goes about alone, and the party is together again when another comes back', () => {
    const { w, p, team } = trio();
    const [a, b, c] = team;
    w.kill(a, a);
    w.kill(b, b);
    w.run(1);
    expect(teamOf(w, p)).toEqual([c]);
    expect(partyLine(w, c)).toBe('');
    expect(p.camp ?? p.retreat).toBeUndefined();
    w.run(ADVENTURER_RETURN + 20);
    expect(teamOf(w, p).length).toBeGreaterThanOrEqual(2);
    expect(partyLine(w, c)).not.toBe('');
  });

  it('one cut off from its leader leaves the party in the end, and a pair that loses one is no party', () => {
    const { w, p, team, lead } = trio(0);
    const other = team.find((o) => o !== lead)!;
    // the way to the leader is shut to it: it goes nowhere
    const move = w.moveToward.bind(w);
    w.moveToward = (e: Entity, ...a: [number, number, number, number?, number?]) => (e === other ? 99 : move(e, ...a));
    Object.assign(other, { x: lead.x + 80, z: lead.z });
    w.run(PARTY.stuck - 2);
    expect(other.party).toBe(p.id);
    w.run(6);
    expect(other.party).toBeUndefined();
    expect(lead.party).toBeUndefined();
    expect(p.names).toEqual([]);
  });

  it('when the world boss calls, each goes their own way: those it doesn’t call don’t tag along', () => {
    const { w, p, team } = trio();
    w.worldBoss[0].next = w.t + 1;
    w.run(2.1);
    const b = awakeBoss(w, 0)!;
    expect(b).toBeTruthy();
    const lair = w.worldBoss[0].lair;
    team.forEach((o, i) => Object.assign(o, { x: lair.x + 150 + i * 3, z: lair.z }));
    const low = team.find((o) => o.level < 14)!;
    for (let s = 0; s < 15; s++) {
      w.run(1);
      expect(p.camp ?? p.retreat).toBeUndefined();
      // the one too low for it goes about its own business, not after the boss
      expect(low.ai.huntId).not.toBe(b.id);
      expect(low.target).not.toBe(b.id);
    }
    for (const o of team.filter((x) => x.level >= 14)) expect(o.ai.huntId).toBe(b.id);
  });

  it('adds no one: over five minutes every adventurer is up, down or on the way back, and no more', () => {
    const w = new World(11, { headless: true });
    for (let m = 0; m < 5; m++) {
      w.run(60);
      const back = (w as unknown as { returning: unknown[] }).returning.length;
      expect(advs(w).length + back).toBe(27);
    }
  });

  it('the same seed plays out the same', () => {
    const a = new World(7, { headless: true }), b = new World(7, { headless: true });
    a.run(60);
    b.run(60);
    const at = (w: World) => advs(w).map((e) => `${e.name} ${e.x.toFixed(3)} ${e.z.toFixed(3)} ${e.party}`);
    expect(at(b)).toEqual(at(a));
  });
});
