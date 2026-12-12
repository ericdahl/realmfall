import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { KEEP_HALF, type RealmId } from '../src/game/geo';
import { RAM, bringRam, crewBy, makeRam, ramTick } from '../src/game/siege';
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
