import { expect, test } from '@playwright/test';
import type { World } from '../src/game/world';

test('a discovered ruin appears on the map under its banner name', async ({ page }) => {
  await page.goto('/?autostart&class=warden&realm=0&level=4&seed=7&sharp=0.4');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const marker = page.locator('.ruin-markers [data-ruin]');
  await page.keyboard.press('m');
  await expect(page.locator('.ruin-markers')).toBeVisible();
  await expect(marker).toHaveCount(0);
  await page.keyboard.press('Escape');
  const name = await page.evaluate(async () => {
    const { world, renderer } = (window as any).game;
    const w = world as World, ruin = renderer.ruins.sites[0];
    w.player!.x = ruin.x + 3;
    w.player!.z = ruin.z;
    w.run(1);
    // The HUD consumes simulation events on the next animation frame.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    return ruin.name as string;
  });
  await expect(page.locator('#banner.show')).toHaveText(name);
  await page.keyboard.press('m');
  await expect(marker).toHaveCount(1);
  await expect(marker).toHaveAttribute('aria-label', name);
  await expect(marker.locator('title')).toHaveText(name);
});
