import { describe, expect, it } from 'vitest';
import { KEEP_HALF, TOWN_ARRIVE, siteById } from '../src/game/geo';
import { World } from '../src/game/world';
import { clearDistance, townBlocks } from '../src/ui/sight';

/** The camera as a new hero has it: nine metres back and a little above. */
const D = 9, PITCH = 0.32, HEAD = 1.7;

describe('what the camera may not look through', () => {
  const w = new World(7, { headless: true, populate: false });
  const blocks = { circles: [...w.circles, ...townBlocks()], segments: w.segments };
  const ground = (x: number, z: number) => w.geo.standY(x, z);
  const clear = (x: number, z: number, yaw: number, pitch = PITCH, d = D) => clearDistance(blocks, ground, x, ground(x, z) + HEAD, z, yaw, pitch, d);

  it('leaves a new hero the whole view in every realm', () => {
    for (const realm of [0, 1, 2] as const) {
      const c = World.newChar('Tester', realm, realm === 1 ? 'wizard' : 'warden', 7);
      const town = siteById(`town${realm}`);
      expect(Math.hypot(c.x - town.x, c.z - town.z)).toBeCloseTo(TOWN_ARRIVE, 5);
      // the hero faces away from the middle of the square, and the camera stands behind them
      const yaw = Math.atan2(c.z - town.z, c.x - town.x);
      expect(clear(c.x, c.z, yaw), `realm ${realm}`).toBe(D);
    }
  });

  it("stays on the hero's side of the moot stones, and looks over the long fire", () => {
    const eldwyn = siteById('town1'), hroth = siteById('town2'), valmora = siteById('town0');
    const at = (t: { x: number; z: number; facing: number }, out: number) => ({ x: t.x + Math.cos(t.facing) * out, z: t.z + Math.sin(t.facing) * out });
    // where heroes used to start, 8 m out: the camera stood inside the tall stone
    const e = at(eldwyn, 8), run = clear(e.x, e.z, eldwyn.facing) * Math.cos(PITCH);
    // (it now stops short of that stone, over the lesser ones of the ring)
    expect(run).toBeLessThan(8 - 1);
    expect(run).toBeGreaterThan(8 - 3.6);
    const h = at(hroth, 8);
    expect(clear(h.x, h.z, hroth.facing)).toBe(D);
    // with the fountain between, the column blocks a level camera and a high one sees over it
    const v = at(valmora, 5);
    expect(clear(v.x, v.z, valmora.facing, 0.1)).toBeLessThan(5);
    expect(clear(v.x, v.z, valmora.facing, 0.9)).toBe(D);
  });

  it('does not go through a keep wall or a house, but looks over a house from high up', () => {
    const keep = siteById('keepC');
    // outside the back wall, back to it: the camera would be in the yard
    const out = w.keepToWorld(keep, 0, -(KEEP_HALF + 3)), inside = w.keepToWorld(keep, 0, -(KEEP_HALF - 6));
    const yaw = Math.atan2(out.z - inside.z, out.x - inside.x);
    const d = clear(out.x, out.z, yaw);
    // three metres from the middle of a wall 2.2 m through: the camera stops short of its face
    expect(d * Math.cos(PITCH)).toBeLessThan(3 - 1.1);
    expect(d * Math.cos(PITCH)).toBeGreaterThan(1.2);
    // facing the wall from the same spot, with the open field behind: nothing in the way
    expect(clear(out.x, out.z, yaw + Math.PI)).toBe(D);

    const house = w.houses[0], away = Math.atan2(house.z, house.x);
    // just beyond the house, looking away from it
    const reach = Math.max(house.w, house.d) / 2 + 2.5;
    const px = house.x + Math.cos(away) * reach, pz = house.z + Math.sin(away) * reach;
    expect(clear(px, pz, away)).toBeLessThan(D);
    // zoomed right out and looking down, the camera is above the roof
    expect(clear(px, pz, away, 1.2, 30)).toBe(30);
  });

  it('counts only what stands tall', () => {
    expect(blocks.circles.filter((c) => c.h == null).length).toBe(6);
    expect(blocks.segments.every((s) => s.h != null)).toBe(true);
  });
});
