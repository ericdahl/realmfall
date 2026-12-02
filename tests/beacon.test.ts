import { describe, expect, it } from 'vitest';
import { alongGateRoad, gateRoad, watchpost } from '../src/game/beacon';
import { classFor } from '../src/game/data';
import { REALMS } from '../src/game/geo';
import { World } from '../src/game/world';
import { migrateChar } from '../src/ui/save';

describe('the Captain’s warning', () => {
  for (const realm of REALMS) {
    it(`calls visible reserves and pays once in realm ${realm}`, () => {
      const w = new World(7, { headless: true, populate: false });
      const ch = World.newChar('Recruit', realm, classFor(realm, 'healer'));
      const p = w.spawnPlayer(ch);
      const purse = ch.copper;
      w.beacon.accept('tank');
      w.beacon.accept('tank');
      expect(ch.party).toHaveLength(1);
      expect(ch.copper).toBe(purse);
      expect(w.beacon.prompt()).toBe('');
      Object.assign(p, watchpost(realm));
      w.gatherParty(true);
      expect(w.beacon.prompt()).toMatch(/warning/);
      w.beacon.interact();
      const road = gateRoad(realm);
      const gap = (x: number, z: number) => {
        let best = 1e9;
        for (let i = 0; i < road.length - 1; i++) {
          const a = road[i], b = road[i + 1];
          const dx = b.x - a.x, dz = b.z - a.z;
          const len2 = dx * dx + dz * dz;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
          best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
        }
        return best;
      };
      for (const e of w.list.filter(e => e.name === 'Signal runner' || e.name.endsWith(' scout'))) {
        expect(gap(e.x, e.z)).toBeLessThan(8);
      }
      const runner = w.list.find(e => e.name === 'Signal runner')!;
      for (let i = 0; i < 17; i++) {
        p.target = runner.id;
        w.useAbility(p, 'mend', runner.id);
        w.run(1);
      }
      expect(w.beacon.prompt()).toMatch(/Light/);
      w.beacon.interact();
      const rp = ch.rp;
      w.beacon.interact();
      expect(ch.rp).toBe(rp);
      expect(ch.beacon).toBe('lit');
      const restored = new World(7, { headless: true, populate: false });
      restored.spawnPlayer(structuredClone(w.dump()));
      expect(restored.beacon.invitesRecruit()).toBe(false);
      expect(restored.beacon.tracker()).toBe('');
      for (const e of w.list.filter(e => e.name.endsWith(' reserve'))) expect(gap(e.x, e.z)).toBeLessThan(8);
      expect(w.list.filter(e => e.name.endsWith(' reserve'))).toHaveLength(3);
      w.run(46);
      expect(w.list.some(e => e.name.endsWith(' reserve'))).toBe(false);
    });
  }

  it('retries after losing the runner and restores the warning on load', () => {
    const w = new World(4, { populate: false });
    const ch = World.newChar('Recruit', 0, 'warden');
    ch.version = 5;
    migrateChar(ch);
    expect(ch.beacon).toBe('available');
    const p = w.spawnPlayer(ch);
    w.beacon.accept(null);
    Object.assign(p, watchpost(0));
    w.beacon.interact();
    w.kill(w.list.find(e => e.name === 'Signal runner')!, w.list.find(e => e.name.endsWith(' scout'))!);
    w.run(1);
    expect(w.beacon.prompt()).toMatch(/warning/);
    w.beacon.interact();
    const next = new World(4, { populate: false });
    next.spawnPlayer(structuredClone(w.dump()));
    expect(next.beacon.prompt()).toMatch(/warning/);
    expect(next.char!.rp).toBe(0);
  });

  it('pays nothing for the scouts, so failing and retrying cannot be farmed', () => {
    const w = new World(7, { headless: true, populate: false });
    const ch = World.newChar('Recruit', 0, 'warden');
    const p = w.spawnPlayer(ch);
    w.beacon.accept(null);
    for (let i = 0; i < 3; i++) {
      Object.assign(p, watchpost(0));
      w.beacon.interact();
      for (const s of w.list.filter(e => e.name.endsWith(' scout') && !e.dead)) {
        s.dmgBy.set(p.id, s.maxHp);
        w.kill(s, p);
      }
      p.x += 60;
      w.run(1.1);
    }
    expect([ch.rp, ch.xp, ch.copper, ch.kills]).toEqual([0, 0, 150, 0]);
  });

  it('stands beside the gate road, and the distance falls as you walk toward it', () => {
    for (const realm of REALMS) {
      const post = watchpost(realm);
      const road = gateRoad(realm);
      let best = 1e9;
      for (let i = 0; i < road.length - 1; i++) {
        const a = road[i], b = road[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const len2 = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((post.x - a.x) * dx + (post.z - a.z) * dz) / len2));
        best = Math.min(best, Math.hypot(post.x - (a.x + dx * t), post.z - (a.z + dz * t)));
      }
      expect(best).toBeGreaterThan(3);
      expect(best).toBeLessThan(7);
      let prev = Math.hypot(road[0].x - post.x, road[0].z - post.z);
      for (let m = 2; m < 95; m += 2) {
        const p = alongGateRoad(realm, m);
        const d = Math.hypot(p.x - post.x, p.z - post.z);
        expect(d).toBeLessThan(prev);
        prev = d;
      }
      const at = alongGateRoad(realm, 95);
      expect(Math.hypot(post.x - at.x, post.z - at.z)).toBeCloseTo(4.2, 1);
    }
  });

  it('keeps monster camps away from every watchpost', () => {
    for (const seed of [1, 7, 42]) {
      const w = new World(seed, { headless: true });
      for (const realm of REALMS) {
        const near = w.list.filter(e => e.kind === 'mob' && Math.hypot(e.x - watchpost(realm).x, e.z - watchpost(realm).z) < 45);
        expect(near.map(e => e.name)).toEqual([]);
      }
    }
  });
});
