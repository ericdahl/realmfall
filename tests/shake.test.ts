import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings } from '../src/ui/save';
import { SHAKE_MAX, SHAKE_ROLL, Shake, falloff } from '../src/render/shake';

const run = (s: Shake, secs: number, dt = 1 / 60) => {
  const out = [];
  for (let t = 0; t < secs; t += dt) out.push(s.update(dt));
  return out;
};

describe('camera shake', () => {
  it('never passes a level of 1, however much is added', () => {
    const s = new Shake();
    for (let i = 0; i < 10; i++) s.add(0.5);
    expect(s.level).toBe(1);
    s.add(-1);
    expect(s.level).toBe(1);
  });

  it('is still at rest, and settles within a second of a full shake', () => {
    const s = new Shake();
    expect(run(s, 0.5).every((o) => o.x === 0 && o.y === 0 && o.roll === 0)).toBe(true);
    s.add(1);
    const frames = run(s, 1);
    expect(frames.some((o) => Math.abs(o.x) > 0.01)).toBe(true);
    expect(frames[frames.length - 1]).toEqual({ x: 0, y: 0, roll: 0 });
    expect(s.level).toBe(0);
  });

  it('never pushes past its maximums: a hand’s width and about a degree', () => {
    const s = new Shake();
    for (let k = 0; k < 20; k++) {
      s.add(1);
      for (const o of run(s, 0.3, 1 / 97)) {
        expect(Math.abs(o.x)).toBeLessThanOrEqual(SHAKE_MAX);
        expect(Math.abs(o.y)).toBeLessThanOrEqual(SHAKE_MAX);
        expect(Math.abs(o.roll)).toBeLessThanOrEqual(SHAKE_ROLL);
      }
    }
    // even both at once stay inside the 0.35 m the camera keeps from walls
    expect(Math.hypot(SHAKE_MAX, SHAKE_MAX)).toBeLessThan(0.35);
  });

  it('gives the same offsets for the same calls', () => {
    const a = new Shake(), b = new Shake();
    a.add(0.35); b.add(0.35);
    const ra = run(a, 0.2), rb = run(b, 0.2);
    a.add(0.5); b.add(0.5);
    expect([...ra, ...run(a, 0.4)]).toEqual([...rb, ...run(b, 0.4)]);
  });

  it('a small knock shows far less than a big one', () => {
    const peak = (t: number) => { const s = new Shake(); s.add(t); return Math.max(...run(s, 0.3).map((o) => Math.abs(o.x))); };
    expect(peak(0.12)).toBeLessThan(peak(0.5) / 5);
  });

  it('falls off with distance to nothing at its reach', () => {
    expect(falloff(0.5, 0, 12)).toBe(0.5);
    expect(falloff(0.5, 6, 12)).toBe(0.25);
    expect(falloff(0.5, 12, 12)).toBe(0);
    expect(falloff(0.6, 90, 60)).toBe(0);
  });

  describe('the Menu setting', () => {
    const stub = (reduce: boolean) => {
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduced-motion') }));
    };
    afterEach(() => vi.unstubAllGlobals());

    it('is on by default, and off for someone who asks for reduced motion', () => {
      stub(false);
      expect(loadSettings().shake).toBe(true);
      stub(true);
      expect(loadSettings().shake).toBe(false);
    });

    it('is remembered once turned off, or back on', () => {
      stub(false);
      saveSettings({ ...loadSettings(), shake: false });
      expect(loadSettings().shake).toBe(false);
      stub(true);
      saveSettings({ ...loadSettings(), shake: true });
      expect(loadSettings().shake).toBe(true);
    });
  });
});
