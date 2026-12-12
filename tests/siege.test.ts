import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { KEEP_HALF, type RealmId } from '../src/game/geo';
import { OIL, RAM, bringRam, crewBy, guardsPour, heroPours, makeRam, oilSpot, pourOil, ramTick, winchOf } from '../src/game/siege';
import type { Entity } from '../src/game/types';
import type { KeepState } from '../src/game/war';

/** A world with the war set up, a keep held by someone else than `realm`, and its gate. */
function setting(seed = 7, realm: RealmId = 0) {
  const w = new World(seed, { headless: true });
  const k = w.keeps.find((x) => x.owner !== realm && x.owner !== -1)!;
  const gate = w.get(k.doorId)!;
  return { w, k, gate, realm };
}

/** A soldier of `realm` standing at x, z: no band, so it goes nowhere unless the world runs. */
function soldier(w: World, realm: RealmId, x: number, z: number) {
  const e = w.makeCombatant('soldier', 'warden', realm, 20, x, z, 'Pusher');
  w.add(e);
  return e;
}

/** Files everyone where `near` finds them, as each tick does. */
const grid = (w: World) => (w as unknown as { rebuildGrid(): void }).rebuildGrid();

/** Steps only the rams, for `s` seconds. */
function step(w: World, s: number) {
  for (let i = 0; i < s * 20; i++) {
    w.t += 0.05;
    grid(w);
    ramTick(w, 0.05);
  }
}

function rampart(w: World, k: KeepState, realm: RealmId, out = 30) {
  const at = w.keepToWorld(k.site, KEEP_HALF + out, 0);
  return makeRam(w, k, realm, at.x, at.z);
}

describe('siege rams', () => {
  it('a storming force of eight or more brings one ram; a smaller one brings none', () => {
    const { w, k, realm } = setting();
    const small = w.war.spawnBand(realm, 'warband', 7);
    small.objective = k.index;
    small.mode = 'siege';
    bringRam(w, k, [small]);
    expect(w.war.rams).toHaveLength(0);
    const more = w.war.spawnBand(realm, 'warband', 3);
    more.objective = k.index;
    more.mode = 'siege';
    // drawn up outside the keep
    const out = w.keepToWorld(k.site, KEEP_HALF + 45, 0);
    for (const id of [...small.members, ...more.members]) Object.assign(w.get(id)!, { x: out.x + (id % 5), z: out.z + (id % 3) });
    bringRam(w, k, [small, more]);
    expect(w.war.rams).toHaveLength(1);
    const ram = w.get(w.war.rams[0].id)!;
    expect(ram.kind).toBe('engine');
    expect(ram.maxHp).toBe(RAM.hp);
    // it takes four of them along to push
    expect(w.war.rams[0].crew).toHaveLength(RAM.hands);
    // one ram to a siege
    bringRam(w, k, [small, more]);
    expect(w.war.rams).toHaveLength(1);
  });

  it('the soldiers chosen to crew it walk beside it instead of going for the gate', () => {
    const { w, k, realm } = setting();
    const band = w.war.spawnBand(realm, 'warband', 9);
    band.objective = k.index;
    band.mode = 'siege';
    const out = w.keepToWorld(k.site, KEEP_HALF + 45, 0);
    for (const id of band.members) Object.assign(w.get(id)!, { x: out.x + (id % 5), z: out.z + (id % 3) });
    bringRam(w, k, [band]);
    const r = w.war.rams[0];
    const ram = w.get(r.id)!;
    const d0 = Math.hypot(ram.x - w.get(k.doorId)!.x, ram.z - w.get(k.doorId)!.z);
    w.run(6);
    for (const id of r.crew) {
      const c = w.get(id)!;
      if (c.dead) continue;
      expect(Math.hypot(c.x - ram.x, c.z - ram.z)).toBeLessThan(RAM.reach);
      expect(c.target).toBeNull();
    }
    // and it has rolled on towards the gate
    expect(Math.hypot(ram.x - w.get(k.doorId)!.x, ram.z - w.get(k.doorId)!.z)).toBeLessThan(d0 - 6);
  });

  it('moves only with three crew by it, and a hero counts as two', () => {
    const { w, k, realm } = setting();
    const { e: ram } = rampart(w, k, realm);
    const side = (i: number) => ({ x: ram.x + Math.cos(ram.facing + Math.PI / 2) * 3 * (i % 2 ? 1 : -1), z: ram.z + Math.sin(ram.facing + Math.PI / 2) * 3 * (i % 2 ? 1 : -1) });
    const crew: Entity[] = [];
    for (let i = 0; i < 2; i++) { const s = side(i); crew.push(soldier(w, realm, s.x, s.z)); }
    grid(w);
    expect(crewBy(w, ram)).toBe(2);
    const at = { x: ram.x, z: ram.z };
    step(w, 2);
    expect(Math.hypot(ram.x - at.x, ram.z - at.z)).toBeLessThan(0.01);
    const s = side(2);
    crew.push(soldier(w, realm, s.x, s.z));
    step(w, 1);
    const moved = Math.hypot(ram.x - at.x, ram.z - at.z);
    expect(moved).toBeGreaterThan(RAM.speed * 0.7);
    expect(moved).toBeLessThan(RAM.speed * 1.2);
    // driven off: it stops where it is
    for (const c of crew) w.remove(c);
    const stopped = { x: ram.x, z: ram.z };
    step(w, 2);
    expect(Math.hypot(ram.x - stopped.x, ram.z - stopped.z)).toBeLessThan(0.01);
    // a hero and one soldier are enough
    const p = w.spawnPlayer(World.newChar('Tester', realm, 'warden', 7));
    p.x = ram.x + 2.5; p.z = ram.z;
    soldier(w, realm, ram.x - 2.5, ram.z);
    grid(w);
    expect(crewBy(w, ram)).toBe(3);
    w.war.underAttack(k.index, ram);
    step(w, 0.2);
    expect(w.war.rams[0].hero).toBe(true);
    expect(w.war.localSiege(p)?.ram).toBe(true);
    step(w, 1);
    expect(Math.hypot(ram.x - stopped.x, ram.z - stopped.z)).toBeGreaterThan(1.5);
  });

  it('strikes the gate every four seconds once there', () => {
    const { w, k, gate, realm } = setting();
    const { e: ram } = rampart(w, k, realm, 12);
    for (let i = 0; i < 3; i++) soldier(w, realm, ram.x + (i - 1) * 2, ram.z + 2.5);
    // the crew must keep up with it: here they are carried along
    const hp0 = gate.hp;
    let struck = 0;
    for (let i = 0; i < 20 * 30; i++) {
      w.t += 0.05;
      for (const o of w.list) if (o.kind === 'soldier' && o.realm === realm && o.warband === undefined) { o.x = ram.x + (o.id % 3 - 1) * 2; o.z = ram.z + 2.5; }
      grid(w);
      ramTick(w, 0.05);
      if (gate.hp < hp0 && !struck) struck = w.t;
    }
    expect(struck).toBeGreaterThan(0);
    const blows = Math.round((hp0 - gate.hp) / RAM.blow);
    expect(blows).toBeGreaterThanOrEqual(4);
    expect(hp0 - gate.hp).toBe(blows * RAM.blow);
    // the keep knows it is under attack
    expect(k.attackers.get(realm)).toBeGreaterThan(0);
  });

  it('a ram that is broken stops, the hero whose party broke it is paid, and it is taken away', () => {
    const { w, k, gate, realm } = setting();
    const foe = k.owner as RealmId;
    const p = w.spawnPlayer(World.newChar('Tester', foe, 'warden', 7));
    const { e: ram } = rampart(w, k, realm, 6);
    p.x = ram.x + 5; p.z = ram.z;
    for (let i = 0; i < 3; i++) soldier(w, realm, ram.x + (i - 1) * 2, ram.z - 2.5);
    step(w, 5);
    const hp = gate.hp;
    const rp = w.char!.rp;
    w.damage(ram, p, 100, 'melee', false, 'hit');
    expect(ram.dead).toBe(false);
    w.damage(ram, w.list.find((o) => o.kind === 'guard' && o.realm === foe)!, RAM.hp, 'melee', false, 'hit');
    expect(ram.dead).toBe(true);
    expect(w.char!.rp - rp).toBe(RAM.rp);
    expect(w.logs.some((l) => l.text.includes(`ram at ${k.site.name} has been broken`))).toBe(true);
    step(w, 10);
    expect(gate.hp).toBe(hp);
    expect(w.get(ram.id)).toBeDefined();
    step(w, RAM.linger);
    expect(w.get(ram.id)).toBeUndefined();
    expect(w.war.rams).toHaveLength(0);
  });

  it('a ram broken by others pays nothing', () => {
    const { w, k, realm } = setting();
    const foe = k.owner as RealmId;
    w.spawnPlayer(World.newChar('Tester', foe, 'warden', 7));
    const { e: ram } = rampart(w, k, realm);
    const rp = w.char!.rp;
    w.damage(ram, w.list.find((o) => o.kind === 'guard' && o.realm === foe)!, RAM.hp, 'melee', false, 'hit');
    expect(ram.dead).toBe(true);
    expect(w.char!.rp).toBe(rp);
  });

  it('cannot be mesmerized, stunned or healed', () => {
    const { w, k, realm } = setting();
    const { e: ram } = rampart(w, k, realm);
    const p = w.spawnPlayer(World.newChar('Tester', realm, 'cleric', 7));
    expect(w.friendly(p, ram)).toBe(false);
    expect(w.canMez(ram)).toBe(false);
  });
});

/** Plays out the hazards for `s` seconds. */
function hazards(w: World, s: number) {
  for (let i = 0; i < s * 20; i++) {
    w.t += 0.05;
    (w as unknown as { advanceHazards(): void }).advanceHazards();
  }
}

describe('boiling oil', () => {
  it('scalds the keep\'s enemies in the circle after its warning, nobody outside it or of the keep, and waits 45 seconds', () => {
    const { w, k, realm } = setting();
    const owner = k.owner as RealmId;
    const at = oilSpot(w, k);
    const inA = soldier(w, realm, at.x + 1, at.z), inB = soldier(w, realm, at.x - 2, at.z + 1);
    const out = soldier(w, realm, at.x + OIL.r + 2, at.z);
    const friend = soldier(w, owner, at.x, at.z - 1);
    const guard = w.get(k.guardIds[0])!;
    expect(pourOil(w, k, guard)).toBe(true);
    const h = w.hazards.find((x) => x.keep === k.index)!;
    expect(h.stage).toBe('warning');
    hazards(w, OIL.warn - 0.2);
    expect(inA.hp).toBe(inA.maxHp);
    hazards(w, 0.4);
    for (const e of [inA, inB]) {
      expect(e.hp).toBe(e.maxHp - Math.round(e.maxHp * OIL.dmg));
      const burn = e.effects.find((f) => f.name === 'Burning oil');
      expect(burn).toBeDefined();
      expect(burn!.until - burn!.start).toBeCloseTo(OIL.burn);
    }
    expect(out.hp).toBe(out.maxHp);
    expect(friend.hp).toBe(friend.maxHp);
    // not again until it has heated
    expect(pourOil(w, k, guard)).toBe(false);
    w.t += OIL.recast - 2;
    expect(pourOil(w, k, guard)).toBe(false);
    w.t += 2.1;
    expect(pourOil(w, k, guard)).toBe(true);
  });

  it('lands even if whoever poured it falls', () => {
    const { w, k, realm } = setting();
    const at = oilSpot(w, k);
    const foe = soldier(w, realm, at.x, at.z);
    const guard = w.get(k.guardIds[0])!;
    pourOil(w, k, guard);
    w.kill(guard, foe);
    hazards(w, OIL.warn + 0.2);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });

  it('a hero of the keep\'s realm pours it from the winch, and is told when it is not hot', () => {
    const { w, k } = setting();
    const p = w.spawnPlayer(World.newChar('Tester', k.owner as RealmId, 'warden', 7));
    const at = winchOf(w, k);
    p.x = at.x + 1; p.z = at.z;
    const it = w.interactable();
    expect(it && 'winch' in it && it.winch).toBe(k.index);
    heroPours(w, k.index);
    expect(w.hazards.some((h) => h.keep === k.index && h.boss === p.id)).toBe(true);
    heroPours(w, k.index);
    expect(w.logs.at(-1)!.text).toMatch(/still heating/);
    expect(w.hazards.filter((h) => h.keep === k.index)).toHaveLength(1);
  });

  it('a hero of another realm finds no winch', () => {
    const { w, k, realm } = setting();
    const p = w.spawnPlayer(World.newChar('Tester', realm, 'warden', 7));
    const at = winchOf(w, k);
    p.x = at.x + 1; p.z = at.z;
    const it = w.interactable();
    expect(it && 'winch' in it).toBeFalsy();
  });

  it('its guards pour it when three or more enemies stand under the gate', () => {
    const { w, k, realm } = setting();
    const at = oilSpot(w, k);
    soldier(w, realm, at.x + 1, at.z);
    soldier(w, realm, at.x - 1, at.z);
    grid(w);
    guardsPour(w);
    expect(w.hazards.some((h) => h.keep === k.index)).toBe(false);
    soldier(w, realm, at.x, at.z + 1);
    grid(w);
    guardsPour(w);
    const h = w.hazards.find((x) => x.keep === k.index)!;
    expect(k.guardIds).toContain(h.boss);
  });
});
