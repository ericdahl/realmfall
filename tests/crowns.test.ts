import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import { CROWN, crownRibbon } from '../src/game/crowns';
import { siteById } from '../src/game/geo';
import type { Entity, Team } from '../src/game/types';
import { World } from '../src/game/world';
import { chronRows, creditText } from '../src/game/chronicle';

/** A world whose keeps all belong to realms 1 and 2, nobody marching, and a hero of `realm`. */
function bare(realm: 0 | 1 | 2 = 1, seed = 7) {
  const w = new World(seed, { headless: true });
  const ch = World.newChar('Sigrun', realm, classFor(realm, 'tank'), seed);
  ch.level = 20;
  w.spawnPlayer(ch);
  w.war.restore(Object.fromEntries(w.keeps.map((k, i): [string, Team] => [k.site.id, k.owner === 0 ? (1 + (i % 2)) as Team : k.owner === -1 ? 2 : k.owner])));
  expect(w.war.owned()[0]).toBe(0);
  return { w, ch };
}

const warden = (w: World, realm: number) => w.get(w.war.crowns.crowns[realm].wardenId)!;
const gateWardens = (w: World, realm: number) => w.war.crowns.crowns[realm].gateIds.map((id) => w.get(id)!);
/** an enemy of realm 0 who can hit the Crownwarden */
function attacker(w: World, realm: 1 | 2 = 1): Entity {
  const c = w.makeCombatant('soldier', classFor(realm, 'tank'), realm, 25, 0, 0, 'Raider');
  w.add(c);
  return c;
}
/** Seconds pass, a second at a time, as the war counts them. */
function seconds(w: World, n: number) {
  for (let i = 0; i < n; i++) { w.t += 1; w.war.crowns.update(w.war.owned()); }
}

describe('the three crowns', () => {
  it('posts a Crownwarden behind each gate, who cannot be hurt while the realm holds a keep', () => {
    const w = new World(7, { headless: true });
    for (const realm of [0, 1, 2]) {
      const cw = warden(w, realm);
      expect(cw.name).toContain('Crownwarden');
      expect(cw.invulnerable).toBe(true);
      const g = siteById(`gate${realm}`);
      expect(Math.hypot(cw.x - g.x, cw.z - g.z)).toBeCloseTo(CROWN.behind, 1);
      expect(gateWardens(w, realm)).toHaveLength(4);
      for (const gw of gateWardens(w, realm)) expect(gw.level).toBe(30);
    }
    const cw = warden(w, 0), hp = cw.hp;
    w.damage(cw, attacker(w), 500, 'melee', false, 'hit');
    expect(cw.hp).toBe(hp);
  });

  it('exposes the crown of a realm that has held no keep for three minutes, once', () => {
    const { w } = bare();
    const told = () => w.logs.filter((l) => l.text === 'Valmora holds no keeps. Its crown can be taken!').length;
    seconds(w, 179);
    expect(w.war.crowns.crowns[0].exposed).toBe(false);
    expect(told()).toBe(0);
    w.events.length = 0;
    seconds(w, 2);
    expect(w.war.crowns.crowns[0].exposed).toBe(true);
    expect(w.events.filter((e) => e.type === 'crownExposed')).toEqual([{ type: 'crownExposed', realm: 0 }]);
    seconds(w, 60);
    expect(told()).toBe(1);
    // beatable now, and the Gate Wardens with it
    const cw = warden(w, 0);
    expect(cw.invulnerable).toBe(false);
    expect(cw.level).toBe(CROWN.exposedLevel);
    const hp = cw.hp;
    w.damage(cw, attacker(w), 500, 'melee', false, 'hit');
    expect(cw.hp).toBeLessThan(hp);
    for (const gw of gateWardens(w, 0)) expect(gw.level).toBe(22);
    // the other realms' crowns are safe
    expect(w.war.crowns.crowns[1].exposed).toBe(false);
    expect(warden(w, 1).invulnerable).toBe(true);
  });

  it('is safe again once the realm takes a keep back', () => {
    const { w } = bare();
    seconds(w, 181);
    expect(w.war.crowns.crowns[0].exposed).toBe(true);
    w.war.restore({ keep00: 0 });
    seconds(w, 1);
    expect(w.war.crowns.crowns[0].exposed).toBe(false);
    expect(warden(w, 0).invulnerable).toBe(true);
    for (const gw of gateWardens(w, 0)) expect(gw.level).toBe(30);
    expect(w.logs.some((l) => l.text === 'Valmora holds a keep again. Its crown is safe.')).toBe(true);
  });

  it('sends the enemy realms\' next keep-bound bands for an exposed crown, and calls them off when it is safe', () => {
    const { w } = bare();
    seconds(w, 181);
    const b = w.war.spawnBand(1, 'warband', 6);
    expect(b.crown).toBe(0);
    // one band at a time from each realm
    expect(w.war.spawnBand(1, 'warband', 6).crown).toBeUndefined();
    expect(w.war.spawnBand(2, 'horde', 8).crown).toBe(0);
    // a roaming group goes its own way
    expect(w.war.spawnBand(1, 'pair').crown).toBeUndefined();
    w.war.restore({ keep00: 0 });
    w.war.everySecond();
    expect(b.crown).toBeUndefined();
  });

  it('ends the campaign when the exposed Crownwarden falls, and starts a fresh war', () => {
    const { w, ch } = bare(1);
    // a little history, and bands out
    w.war.history.push({ t: 1, keep: 0, from: 0, to: 1 }, { t: 2, keep: 1, from: 0, to: 2 }, { t: 3, keep: 6, from: -1, to: 1 });
    seconds(w, 181);
    w.war.spawnBand(1, 'warband', 6);
    w.war.spawnBand(2, 'warband', 6);
    expect(w.war.bands.length).toBeGreaterThan(0);
    // the hero is there when it falls
    const cw = warden(w, 0);
    Object.assign(w.player!, { x: cw.x + 5, z: cw.z });
    const rp = ch.rp;
    const raider = attacker(w, 1);
    w.events.length = 0;
    w.damage(cw, raider, cw.hp + 10, 'melee', false, 'hit');
    expect(cw.dead).toBe(true);
    for (const k of w.keeps) expect(k.owner).toBe(k.site.realm);
    for (const k of w.keeps) expect(w.get(k.lordId)!.realm).toBe(k.site.realm);
    expect(w.war.history).toEqual([]);
    expect(w.war.bands).toEqual([]);
    expect(w.list.filter((e) => e.kind === 'soldier' && e !== raider)).toEqual([]);
    expect(w.war.crowns.campaign).toBe(1);
    expect(w.war.crowns.crowns.every((c) => !c.exposed)).toBe(true);
    expect(warden(w, 0)).not.toBe(cw);
    expect(warden(w, 0).invulnerable).toBe(true);
    // what happened, and the hero's reward
    expect(w.events.filter((e) => e.type === 'crownTaken')).toEqual([{ type: 'crownTaken', realm: 1, from: 0 }]);
    const s = w.war.crowns.last!;
    expect(s).toMatchObject({ campaign: 0, winner: 1, fallen: 0, taken: [0, 2, 1], rewarded: true });
    expect(ch.rp).toBeGreaterThanOrEqual(rp + CROWN.rp);
    expect(ch.campaignRibbons).toContain(crownRibbon(0));
    expect(w.logs.some((l) => l.text.startsWith('Realmfall: Eldwyn takes the crown of Valmora'))).toBe(true);
  });

  it('writes the crown\'s fall into the chronicle, the hero\'s part beside it, and the next campaign above it', () => {
    const { w, ch } = bare(1);
    seconds(w, 181);
    const cw = warden(w, 0);
    Object.assign(w.player!, { x: cw.x + 5, z: cw.z });
    cw.dmgBy.set(w.player!.id, 40);
    w.damage(cw, attacker(w, 1), cw.hp + 10, 'melee', false, 'hit');
    expect(w.war.crowns.campaign).toBe(1);
    const crown = w.chronicle.shared.find((e) => e.kind === 'crown')!;
    expect(crown).toMatchObject({ key: 'crown:0', campaign: 0, realm: 1, from: 0 });
    expect(creditText(w.chronicle.heroes[ch.id].find((e) => e.key === 'crown:0')!)).toBe('You fought the Crownwarden. You were there when the crown fell.');
    // the war begins again: what comes next is the next campaign's
    w.t += 30;
    const k = w.keeps.find((kk) => kk.owner === 0)!;
    w.war.lordSlain(w.get(k.lordId)!, attacker(w, 2));
    const rows = chronRows(w.chronicle, ch.id, 'all');
    expect(rows[0].e).toMatchObject({ kind: 'capture', campaign: 1, realm: 2 });
    expect(rows.find((r) => r.e.key === 'crown:0')!.credit).not.toBe('');
  });

  it('credits no part in a crown another realm took, nor in one the hero was far from and never struck', () => {
    for (const [realm, near, struck] of [[2, true, true], [1, false, false]] as const) {
      const { w, ch } = bare(realm);
      seconds(w, 181);
      const cw = warden(w, 0);
      Object.assign(w.player!, { x: cw.x + (near ? 5 : 400), z: cw.z });
      if (struck) cw.dmgBy.set(w.player!.id, 10);
      w.damage(cw, attacker(w, 1), cw.hp + 10, 'melee', false, 'hit');
      expect(w.chronicle.shared.some((e) => e.kind === 'crown')).toBe(true);
      expect(w.chronicle.heroes[ch.id]).toBeUndefined();
    }
  });

  it('gives the crown to the realm that did the Crownwarden most harm, and rewards a hero far off nothing', () => {
    const { w, ch } = bare(1);
    seconds(w, 181);
    const cw = warden(w, 0);
    // the hero is far away
    Object.assign(w.player!, { x: cw.x + 400, z: cw.z });
    w.damage(cw, attacker(w, 2), Math.round(cw.maxHp * 0.6), 'melee', false, 'hit');
    w.damage(cw, attacker(w, 1), cw.hp + 10, 'melee', false, 'hit');
    expect(w.war.crowns.last).toMatchObject({ winner: 2, fallen: 0, rewarded: false });
    expect(ch.campaignRibbons).not.toContain(crownRibbon(0));
  });

  it('a Crownwarden killed while the crown is safe ends nothing', () => {
    const w = new World(7, { headless: true });
    const cw = warden(w, 0);
    w.kill(cw, attacker(w));
    expect(w.war.crowns.campaign).toBe(0);
    expect(w.war.crowns.last).toBeUndefined();
  });

  it('marches a crown band through the gate to the Crownwarden', () => {
    const { w } = bare();
    seconds(w, 181);
    const b = w.war.spawnBand(1, 'warband', 6);
    expect(b.crown).toBe(0);
    const cw = warden(w, 0);
    // (the way there, not the fight: the Gate Wardens, Valmora's people and every other band stand aside)
    for (const gw of gateWardens(w, 0)) w.remove(gw);
    let reached = false;
    for (let i = 0; i < 20 * 240 && !reached; i++) {
      w.tick(0.05);
      for (const e of w.list.filter((o) => o !== cw && !b.members.includes(o.id) && o.kind !== 'npc' && o.kind !== 'door' && o.kind !== 'lord' && o.kind !== 'player'
        && (o.realm === 0 || o.kind === 'soldier'))) w.remove(e);
      reached = b.members.some((id) => { const e = w.get(id); return e && !e.dead && Math.hypot(e.x - cw.x, e.z - cw.z) < 12; });
    }
    expect(reached).toBe(true);
    expect(b.mode).toBe('siege');
  }, 60_000);
});
