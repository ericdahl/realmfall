import { describe, it, expect } from 'vitest';
import { World } from '../src/game/world';
import { Rng } from '../src/game/rng';
import { driftWar, driftSeed } from '../src/game/warDrift';
import type { Team } from '../src/game/types';

const START: Record<string, Team> = { keep00: 0, keep01: 0, keep10: 1, keep11: 1, keep20: 2, keep21: 2, keepC: -1 };

describe('the war kept between visits', () => {
  it('restores a snapshot onto a fresh world, garrisons and all', () => {
    const a = new World(7, { headless: true });
    const taken = a.keeps.find((k) => k.site.id === 'keep00')!;
    const crown = a.keeps.find((k) => k.site.id === 'keepC')!;
    a.war.lordSlain(a.get(taken.lordId)!, a.list.find((e) => e.kind === 'guard' && e.realm === 2)!);
    a.war.lordSlain(a.get(crown.lordId)!, a.list.find((e) => e.kind === 'guard' && e.realm === 1)!);
    const saved = a.war.snapshot();
    expect(saved.keep00).toBe(2);
    expect(saved.keepC).toBe(1);

    const b = new World(7, { headless: true });
    b.war.restore(saved);
    expect(b.war.snapshot()).toEqual(saved);
    for (const k of b.keeps) {
      expect(b.get(k.lordId)!.realm).toBe(k.owner);
      expect(b.get(k.doorId)!.realm).toBe(k.owner);
      for (const g of k.guardIds) expect(b.get(g)!.realm).toBe(k.owner);
    }
    // the vault stair follows Highcrown
    expect(b.highcrownOwner).toBe(1);
    expect(b.vaultAccessMessage()).toContain('Eldwyn');
  });

  it('ignores keeps and owners it does not know', () => {
    const w = new World(7, { headless: true });
    const before = w.war.snapshot();
    w.war.restore({ keepX: 1, keep00: 7 as Team });
    expect(w.war.snapshot()).toEqual(before);
  });

  it('drifts one keep for every twenty minutes away, at most twelve, the same way every time', () => {
    const at = (min: number, seed = 1) => driftWar(START, min, new Rng(driftSeed(7, seed)));
    expect(at(0).flips).toEqual([]);
    expect(at(19.9).flips).toEqual([]);
    expect(at(65).flips).toHaveLength(3);
    expect(at(60 * 24 * 30).flips).toHaveLength(12);
    expect(at(65)).toEqual(at(65));
    // each flip takes a keep from whoever held it, and the result is what the flips say
    const { owners, flips } = at(60 * 5);
    const walk = { ...START };
    for (const f of flips) {
      expect(walk[f.keep]).toBe(f.from);
      expect(f.to).not.toBe(f.from);
      walk[f.keep] = f.to;
    }
    expect(owners).toEqual(walk);
    // the input is left alone
    expect(START.keep00).toBe(0);
  });

  it('favours the realm that holds least', () => {
    // Valmora holds nothing, Eldwyn one, Hroth the rest
    const lopsided: Record<string, Team> = { keep00: 2, keep01: 2, keep10: 1, keep11: 2, keep20: 2, keep21: 2, keepC: 2 };
    const takers = [0, 0, 0];
    for (let s = 0; s < 600; s++) takers[driftWar(lopsided, 20, new Rng(driftSeed(7, s * 1000))).flips[0].to as number]++;
    expect(takers[0]).toBeGreaterThan(takers[1]);
    expect(takers[1]).toBeGreaterThan(takers[2]);
    // a realm takes the keep nearest its own gate first: Valmora its own lost keeps
    const first = driftWar(lopsided, 20, new Rng(3));
    if (first.flips[0].to === 0) expect(first.flips[0].keep.startsWith('keep0')).toBe(true);
  });

  it('runs on from a restored war', () => {
    const w = new World(7, { headless: true });
    const { owners } = driftWar(w.war.snapshot(), 60 * 4, new Rng(driftSeed(7, 123)));
    w.war.restore(owners);
    expect(() => w.run(300)).not.toThrow();
  }, 60000);
});
