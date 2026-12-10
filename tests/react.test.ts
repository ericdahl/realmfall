import { describe, expect, it } from 'vitest';
import { FLINCH, KNOCK, THROW, flinchMag, jolt, pose, type Hit, type Pose } from '../src/render/react';

const out = (): Pose => ({ px: 0, pz: 0, rx: 0, rz: 0, ry: 0 });
/** A body at the origin facing +x (towards whoever hits it from x = 3). */
const struck = (kind: Hit['kind'], mag = 0.1) => {
  const list: Hit[] = [];
  jolt(list, kind, 10, 3, 0, 0, 0, mag);
  return list;
};

describe('hit reactions', () => {
  it('a flinch recoils away from the blow and settles', () => {
    const list = struck('flinch', 0.12);
    const peak = pose(list, 10 + FLINCH.out, 0, false, false, out());
    expect(peak.px, 'slides back, away from the striker').toBeLessThan(0);
    expect(peak.rz, 'the top of the body goes back').toBeGreaterThan(0.1);
    const later = pose(list, 10 + FLINCH.out + FLINCH.back + 0.01, 0, false, false, out());
    expect(Math.abs(later.px) + Math.abs(later.rz) + Math.abs(later.rx)).toBeLessThan(1e-9);
  });

  it('turns with the body: struck from its side, it leans sideways', () => {
    const list: Hit[] = [];
    jolt(list, 'flinch', 10, 0, 3, 0, 0, 0.12); // from +z, so the push is towards -z
    const p = pose(list, 10 + FLINCH.out, 0, false, false, out());
    expect(Math.abs(p.rz)).toBeLessThan(1e-9);
    expect(p.rx).toBeLessThan(-0.1);
    expect(p.pz).toBeLessThan(0);
  });

  it('a crit and a heavy hit flinch harder than a scratch', () => {
    expect(flinchMag(1, 1000, false)).toBeCloseTo(FLINCH.min, 2);
    expect(flinchMag(200, 1000, false)).toBeGreaterThan(flinchMag(10, 1000, false));
    expect(flinchMag(10, 1000, true)).toBeGreaterThan(flinchMag(10, 1000, false));
    expect(flinchMag(5000, 1000, false)).toBe(FLINCH.max);
  });

  it('a bash or a charge shoves the body back a step, and it comes back', () => {
    const list = struck('knock');
    const p = pose(list, 10 + KNOCK.out + KNOCK.hold / 2, 0, false, false, out());
    expect(p.px).toBeCloseTo(-KNOCK.dist, 2);
    const back = pose(list, 10 + KNOCK.out + KNOCK.hold + KNOCK.back + 0.01, 0, false, false, out());
    expect(Math.abs(back.px)).toBeLessThan(1e-9);
  });

  it('a parry twists the body; a block braces it', () => {
    expect(Math.abs(pose(struck('parry'), 10.07, 0, false, false, out()).ry)).toBeGreaterThan(0.2);
    expect(pose(struck('block'), 10.05, 0, false, false, out()).rz).toBeGreaterThan(0.03);
  });

  it('a stunned body sways for as long as the stun lasts', () => {
    const sway = [0, 0.4, 0.8, 1.2].map((t) => pose([], 10 + t, 0, true, false, out()).rz);
    expect(new Set(sway.map((v) => v.toFixed(3))).size).toBeGreaterThan(2);
    expect(pose([], 10, 0, false, false, out()).rz).toBe(0);
  });

  it('a heavy killing blow throws the body back, and it stays there; a dead body does not flinch', () => {
    const list = struck('throw');
    jolt(list, 'flinch', 10, 3, 0, 0, 0, 0.15);
    const p = pose(list, 10 + THROW.dur + 0.5, 0, false, true, out());
    expect(p.px).toBeCloseTo(-THROW.dist, 2);
    expect(p.rz).toBe(0);
  });

  it('forgets old blows', () => {
    const list = struck('flinch');
    pose(list, 13, 0, false, false, out());
    expect(list).toHaveLength(0);
  });
});
