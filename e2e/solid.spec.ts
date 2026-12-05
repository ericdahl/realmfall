import { expect, test } from '@playwright/test';

/**
 * A ruined tower in the running game: the hero walks at it from the side away from its breach and
 * is stopped by the wall, then walks in through the breach.
 */
test('a ruined tower’s wall stops the hero, and its breach lets the hero in', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=10&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });

  const result = await page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const p = world.player;
    const tower = renderer.ruins.sites.find((r: any) => r.kind === 'tower');
    const o = world.obstacles.find((x: any) => x.x === tower.x && x.z === tower.z);
    const breach = Math.atan2(o.entry.z - tower.z, o.entry.x - tower.x), back = breach + Math.PI;
    const walk = (fromX: number, fromZ: number, seconds: number) => {
      p.x = fromX; p.z = fromZ;
      let closest = Infinity;
      for (let t = 0; t < seconds; t += 0.25) {
        world.input.mx = tower.x - p.x; world.input.mz = tower.z - p.z;
        world.run(0.25);
        closest = Math.min(closest, Math.hypot(p.x - tower.x, p.z - tower.z));
      }
      world.input.mx = world.input.mz = 0;
      return closest;
    };
    const blocked = walk(tower.x + Math.cos(back) * 12, tower.z + Math.sin(back) * 12, 4);
    const throughBreach = walk(o.entry.x, o.entry.z, 3);
    return { blocked, throughBreach, inside: o.inside(p.x, p.z) };
  });
  // the wall's outer face stands about 3.6 m out; through the breach the hero reaches the middle
  expect(result.blocked).toBeGreaterThan(3.3);
  expect(result.throughBreach).toBeLessThan(1.5);
  expect(result.inside).toBe(true);
  expect(errors).toEqual([]);
});
