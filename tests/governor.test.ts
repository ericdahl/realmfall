import { describe, expect, it } from 'vitest';
import { FLOOR, Governor } from '../src/render/governor';

const feed = (g: Governor, ms: number, frames: number) => {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (g.frame(ms)) changes++;
  return changes;
};

describe('the resolution governor', () => {
  it('leaves a quick machine at full sharpness', () => {
    const g = new Governor();
    expect(feed(g, 16.7, 2000)).toBe(0);
    expect(g.scale).toBe(1);
  });

  it('does not take one hitch for a slow machine', () => {
    const g = new Governor();
    for (let i = 0; i < 50; i++) {
      feed(g, 16.7, 30);
      feed(g, 900, 1);
      feed(g, 60, 1);
    }
    expect(g.scale).toBe(1);
  });

  it('cuts quickly when frames crawl, and stops at the floor', () => {
    const g = new Governor();
    feed(g, 1100, 3);
    expect(g.scale).toBe(0.5);
    feed(g, 400, 3);
    expect(g.scale).toBe(FLOOR);
    expect(feed(g, 300, 100)).toBe(0);
    expect(g.scale).toBe(FLOOR);
  });

  it('cuts a little when frames are only a little slow', () => {
    const g = new Governor();
    feed(g, 50, 8);
    expect(g.scale).toBeLessThan(1);
    expect(g.scale).toBeGreaterThan(0.7);
  });

  it('holds steady in between, and sharpens again when there is time to spare', () => {
    const g = new Governor();
    feed(g, 1100, 3);
    expect(feed(g, 33, 2000)).toBe(0);
    expect(g.scale).toBe(0.5);
    feed(g, 16.7, 2000);
    expect(g.scale).toBe(1);
  });

  it('ignores a frame with no time in it', () => {
    const g = new Governor();
    expect(g.frame(0)).toBe(false);
    expect(g.frame(NaN)).toBe(false);
    expect(g.scale).toBe(1);
  });
});
