import { describe, expect, it } from 'vitest';
import { World, dist } from '../src/game/world';
import { BAND_KINDS } from '../src/game/war';
import { CLASSES } from '../src/game/data';
import { siteById, type RealmId } from '../src/game/geo';
import { SUPPLY, sendWagon, supplySecond, unloadAt, wagonKeep, wagonPath } from '../src/game/supply';

/** A world with no monsters and no groups but the wagons and their escorts. */
function quiet(seed = 3, populate = false) {
  const w = new World(seed, { headless: true, populate });
  Object.assign(w.war as unknown as { nextBand: number[]; nextRoam: number[] }, { nextBand: [1e9, 1e9, 1e9], nextRoam: [1e9, 1e9, 1e9] });
  return w;
}

describe('supply wagons', () => {
  it('each realm holding a keep sends one at the four-minute mark; a realm holding none sends none', () => {
    const w = quiet();
    for (const k of w.keeps) if (k.owner === 2) k.owner = 0;
    w.run(SUPPLY.every - 2);
    expect(w.war.wagons).toHaveLength(0);
    w.run(3);
    expect(w.war.wagons.map((r) => r.realm).sort()).toEqual([0, 1]);
    for (const r of w.war.wagons) {
      const e = w.get(r.id)!;
      expect(e.engine).toBe('wagon');
      expect(e.maxHp).toBe(SUPPLY.hp);
      // its escort: a tank, a healer and an archer, of 17 to 19
      const b = w.war.bands.find((x) => x.id === r.band)!;
      expect(b.kind).toBe('escort');
      const escort = b.members.map((id) => w.get(id)!);
      expect(escort.map((m) => CLASSES[m.cls!].arch).sort()).toEqual(['archer', 'healer', 'tank']);
      for (const m of escort) expect(m.level).toBeGreaterThanOrEqual(17), expect(m.level).toBeLessThanOrEqual(19);
    }
    // one at a time: no second wagon while the first is out
    w.run(SUPPLY.every);
    for (const realm of [0, 1]) expect(w.war.wagons.filter((r) => r.realm === realm && r.state === 'road').length).toBeLessThanOrEqual(1);
    expect(w.war.wagons.some((r) => r.realm === 2)).toBe(false);
  });

  it('is never drawn at random, never sent roaming, and never counted against the push on the keeps', () => {
    expect(BAND_KINDS.escort.weight).toBe(0);
    expect(BAND_KINDS.escort.aim).toBe('escort');
    expect(BAND_KINDS.escort.breaks).toBe(1);
  });

  it('goes by the road round any keep in the way, and reaches its keep in a quiet world with its escort close by', () => {
    const w = quiet();
    (w.war as unknown as { nextWagon: number[] }).nextWagon = [0, 1e9, 1e9];
    w.run(1.5);
    (w.war as unknown as { nextWagon: number[] }).nextWagon = [1e9, 1e9, 1e9];
    const r = w.war.wagons[0];
    const k = w.keeps[r.keep];
    expect(k.owner).toBe(0);
    // its way ends at the ground before the keep's gate, never inside any keep's walls
    const path = r.path;
    expect(dist(path[path.length - 1], unloadAt(w, k))).toBeLessThan(1);
    for (const p of path) for (const kk of w.keeps) {
      const l = w.worldToKeep(kk.site, p.x, p.z);
      expect(Math.abs(l.u) < 23 && Math.abs(l.v) < 23).toBe(false);
    }
    const wagon = w.get(r.id)!;
    const b = w.war.bands.find((x) => x.id === r.band)!;
    let far = 0, secs = 0;
    while (r.state === 'road' && secs < 400) {
      w.run(1);
      secs++;
      // once the escort has formed up round it
      if (secs > 8 && r.state === 'road') for (const id of b.members) far = Math.max(far, dist(w.get(id)!, wagon));
    }
    expect(r.state).toBe('arrived');
    expect(far).toBeLessThanOrEqual(15);
    expect(k.suppliedUntil).toBeGreaterThan(w.t + SUPPLY.supplied - 3);
    expect(w.get(r.id)).toBeUndefined();
    // the escort holds the gate a minute, then goes home and is stood down
    w.run(SUPPLY.stay - 5);
    expect(w.war.bands.some((x) => x.id === r.band && x.members.length)).toBe(true);
    w.run(SUPPLY.home + 10);
    expect(w.war.bands.some((x) => x.id === r.band)).toBe(false);
    expect(w.war.wagons).toHaveLength(0);
  });

  it('a supplied keep has its guards back every 10 seconds instead of 25', () => {
    const refilled = (supply: boolean) => {
      const w = quiet();
      (w.war as unknown as { nextWagon: number[] }).nextWagon = [1e9, 1e9, 1e9];
      const k = w.keeps.find((x) => x.owner === 1)!;
      if (supply) k.suppliedUntil = w.t + SUPPLY.supplied;
      for (const id of k.guardIds.slice(0, 4)) w.remove(w.get(id)!);
      const before = k.guardIds.filter((id) => w.get(id)).length;
      w.run(21);
      return k.guardIds.filter((id) => !w.get(id)?.dead).length - before;
    };
    expect(refilled(false)).toBe(1);
    expect(refilled(true)).toBe(3);
  });

  it('arriving, it mends a standing gate and thanks a hero of its realm who saw it in', () => {
    const w = quiet(3, true);
    const k = wagonKeep(w, 0)!;
    const p = w.spawnPlayer(World.newChar('Tester', 0, 'warden', 7));
    const r = sendWagon(w, 0, k);
    const e = w.get(r.id)!;
    const at = unloadAt(w, k);
    Object.assign(e, { x: at.x + 4, z: at.z });
    Object.assign(p, { x: at.x + 8, z: at.z });
    r.leg = r.path.length - 1;
    const gate = w.get(k.doorId)!;
    gate.hp = gate.maxHp * 0.5;
    const rp = w.char!.rp;
    supplySecond(w);
    expect(r.state).toBe('arrived');
    expect(k.suppliedUntil).toBe(w.t + SUPPLY.supplied);
    expect(gate.hp).toBeCloseTo(gate.maxHp * (0.5 + SUPPLY.mend));
    expect(w.char!.rp - rp).toBe(SUPPLY.escortRp);
    expect(w.logs.some((l) => l.text === `You saw the wagon safely into ${k.site.name}.`)).toBe(true);
  });

  it('a burned wagon supplies nothing, is announced, and pays the enemy hero whose party hurt it', () => {
    const w = quiet(3, true);
    const k = wagonKeep(w, 0)!;
    const p = w.spawnPlayer(World.newChar('Tester', 1, 'warden', 7));
    const r = sendWagon(w, 0, k);
    const e = w.get(r.id)!;
    Object.assign(p, { x: e.x + 5, z: e.z });
    const rp = w.char!.rp, copper = w.char!.copper;
    w.damage(e, p, 100, 'melee', false, 'hit');
    w.damage(e, w.list.find((o) => o.kind === 'guard' && o.realm === 1)!, SUPPLY.hp, 'melee', false, 'hit');
    expect(e.dead).toBe(true);
    expect(r.state).toBe('burned');
    expect(w.char!.rp - rp).toBe(SUPPLY.burnRp);
    expect(w.char!.copper - copper).toBe(w.char!.level * SUPPLY.copper);
    expect(w.logs.some((l) => /^A Valmoran supply wagon was burned near \w/.test(l.text))).toBe(true);
    w.run(SUPPLY.linger + 2);
    expect(w.get(r.id)).toBeUndefined();
    expect(k.suppliedUntil ?? 0).toBeLessThan(w.t);
  });

  it('a wagon burned by others pays nothing', () => {
    const w = quiet(3, true);
    const k = wagonKeep(w, 0)!;
    w.spawnPlayer(World.newChar('Tester', 1, 'warden', 7));
    const r = sendWagon(w, 0, k);
    const rp = w.char!.rp;
    w.damage(w.get(r.id)!, w.list.find((o) => o.kind === 'guard' && o.realm === 1)!, SUPPLY.hp, 'melee', false, 'hit');
    expect(w.char!.rp).toBe(rp);
  });

  it("is a fight worth taking for the other realms' roaming groups", () => {
    const w = quiet();
    const k = wagonKeep(w, 0)!;
    const r = sendWagon(w, 0, k);
    const e = w.get(r.id)!;
    const spot = (realm: RealmId) => w.war.hotSpots(realm, e).some((s) => dist(s, e) < 1);
    expect(spot(1)).toBe(true);
    expect(spot(2)).toBe(true);
    expect(spot(0)).toBe(false);
  });

  it('a wagon for a keep across the frontier goes round the keeps it passes', () => {
    const w = quiet();
    const far = w.keeps.find((k) => k.site.realm === 1)!;
    const g = siteById('gate0');
    const path = wagonPath(w, { x: g.x, z: g.z }, far);
    expect(dist(path[path.length - 1], unloadAt(w, far))).toBeLessThan(1);
    for (const p of path) for (const kk of w.keeps) {
      const l = w.worldToKeep(kk.site, p.x, p.z);
      expect(Math.abs(l.u) < 23 && Math.abs(l.v) < 23).toBe(false);
    }
  });
});
