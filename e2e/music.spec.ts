import { test, expect } from '@playwright/test';

type Audio = typeof import('../src/ui/audio');
const state = (page: import('@playwright/test').Page) => page.evaluate(async () => {
  const href = '/src/ui/audio.ts';
  return ((await import(/* @vite-ignore */ href)) as Audio).musicState();
});

test('music follows the hero, stops when muted and keeps its volume', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  // nothing until a key or click unlocks the sound, then the town's theme
  expect((await state(page)).playing).toBeNull();
  await page.keyboard.press('Shift');
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toMatch(/^(town|night)\/0$/);
  await expect.poll(async () => (await state(page)).live, { timeout: 20_000 }).toBeGreaterThan(0);

  // underground, at the next bar line
  await page.evaluate(() => { const p = (window as any).game.world.player; p.x = 2600; p.z = 0; });
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toMatch(/^dungeon\//);
  // struck: the fight layer comes in on the beat
  await page.evaluate(() => { const g = (window as any).game; setInterval(() => { g.world.player.lastCombat = g.world.t; }, 200); });
  await expect.poll(async () => (await state(page)).fighting, { timeout: 20_000 }).toBe(true);

  // muted, nothing more is scheduled
  await page.keyboard.press('Escape');
  await page.locator('[data-s="muted"]').check();
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toBeNull();
  await page.locator('[data-s="muted"]').uncheck();
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toMatch(/^dungeon\//);

  // the slider is saved with the settings
  await page.locator('[data-r="music"]').fill('20');
  expect((await state(page)).volume).toBeCloseTo(0.2, 5);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('realmfall.settings') ?? '{}')).music).toBeCloseTo(0.2, 5);
  // and at nothing, the music stops altogether
  await page.locator('[data-r="music"]').fill('0');
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toBeNull();
  // and back up, it picks up again
  await page.locator('[data-r="music"]').fill('50');
  await expect.poll(async () => (await state(page)).playing, { timeout: 20_000 }).toMatch(/^dungeon\//);
  await page.locator('[data-r="music"]').fill('0');
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-r="music"]')).toHaveValue('0');
  expect(errors).toEqual([]);
});
