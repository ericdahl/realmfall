import { describe, expect, it } from 'vitest';
import { World } from '../src/game/world';
import { FAR, breachHeard, farMix, fightLoudness, fightsOf, type Fight } from '../src/ui/distantBattle';

// the hero at the origin, looking along +x (yaw 0): +z is to the right, as `setListener` has it
const at = (x: number, z: number, count: number, siege = false): Fight => ({ x, z, count, siege });
const hear = (...fights: Fight[]) => farMix(fights, 0, 0, 0);

describe('a battle heard from afar', () => {
  it('is silent with no fight in earshot', () => {
    expect(hear().vol).toBe(0);
    expect(hear(at(FAR.reach + 1, 0, 40, true)).vol).toBe(0);
    expect(hear(at(0, -FAR.reach - 50, 20)).vol).toBe(0);
  });

  it('is louder for a bigger fight, and a siege the loudest', () => {
    const skirmish = hear(at(200, 0, 3)).vol, fight = hear(at(200, 0, 10)).vol, battle = hear(at(200, 0, 20)).vol, siege = hear(at(200, 0, 20, true)).vol;
    expect(skirmish).toBeGreaterThan(0);
    expect(fight).toBeGreaterThan(skirmish * 1.3);
    expect(battle).toBeGreaterThan(fight);
    expect(siege).toBeGreaterThan(battle);
    // a murmur to a roar: how much steel and drum there is
    expect(hear(at(200, 0, 3)).roar).toBeLessThan(0.3);
    expect(hear(at(200, 0, 20, true)).roar).toBe(1);
  });

  it('is quieter and more muffled the farther off, out to its reach', () => {
    let last = Infinity, lastLp = Infinity;
    for (const d of [70, 120, 200, 300, 450, 550]) {
      const m = hear(at(d, 0, 16));
      expect(m.vol, `${d} m`).toBeLessThan(last);
      expect(m.lp, `${d} m`).toBeLessThan(lastLp);
      last = m.vol; lastLp = m.lp;
    }
    expect(last).toBeGreaterThan(0);
    expect(hear(at(600, 0, 16)).vol).toBe(0);
    expect(hear(at(80, 0, 40, true)).vol).toBeLessThanOrEqual(FAR.loudest);
  });

  it('comes from the side it lies on, and turns with the camera', () => {
    expect(hear(at(0, 200, 10)).pan).toBeGreaterThan(0.5);
    expect(hear(at(0, -200, 10)).pan).toBeLessThan(-0.5);
    expect(Math.abs(hear(at(200, 0, 10)).pan)).toBeLessThan(0.05);
    // turned to face it, it is ahead; turned the other way, it is on the other side
    expect(Math.abs(farMix([at(0, 200, 10)], 0, 0, Math.PI / 2).pan)).toBeLessThan(0.05);
    expect(farMix([at(0, 200, 10)], 0, 0, Math.PI).pan).toBeLessThan(-0.5);
    // two fights: the louder one pulls it its way
    expect(hear(at(0, 150, 20), at(0, -400, 5)).pan).toBeGreaterThan(0.3);
  });

  it('fades out as the fight comes within the close sounds, so nothing is heard twice', () => {
    expect(hear(at(FAR.hear - 1, 0, 20)).vol).toBe(0);
    expect(hear(at(FAR.hear + FAR.handover / 2, 0, 20)).vol).toBeGreaterThan(0);
    expect(hear(at(FAR.hear + FAR.handover / 2, 0, 20)).vol).toBeLessThan(hear(at(FAR.hear + FAR.handover + 5, 0, 20)).vol);
    // a fight on top of the hero, with another far off: only the far one is in the bed
    expect(hear(at(5, 0, 20), at(300, 0, 10)).vol).toBeCloseTo(hear(at(300, 0, 10)).vol, 6);
    expect(fightLoudness(at(0, 0, 0), 100)).toBe(0);
  });

  it('carries a gate breaking a long way, late and dull', () => {
    expect(breachHeard(FAR.reach + 1, 0)).toBeNull();
    const near = breachHeard(150, 0.2)!, far = breachHeard(500, -1)!;
    expect(far.vol).toBeLessThan(near.vol);
    expect(far.vol).toBeGreaterThan(0);
    expect(far.delay).toBeCloseTo(500 / 343, 5);
    expect(far.lp).toBeLessThan(near.lp);
    expect(far.pan).toBeGreaterThanOrEqual(-0.85);
  });

  it('hears the war the simulation is fighting', () => {
    const w = new World(7, { headless: true });
    let heard = 0, sieges = 0;
    for (let s = 0; s < 900; s += 15) {
      w.run(15);
      const fights = fightsOf(w);
      for (const f of fights) expect(f.count).toBeGreaterThan(0);
      sieges += fights.filter((f) => f.siege).length;
      // from beside the first fight's keep or battle, 250 m off, it is heard
      if (fights.length) {
        const f = fights[0];
        if (farMix(fights, f.x + 250, f.z, 0).vol > 0) heard++;
      }
    }
    expect(heard).toBeGreaterThan(0);
    expect(sieges).toBeGreaterThan(0);
  }, 300000);
});
