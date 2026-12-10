import { test, expect } from '@playwright/test';

type Audio = typeof import('../src/ui/audio');
const state = (page: import('@playwright/test').Page) => page.evaluate(async () => {
  const href = '/src/ui/audio.ts';
  return ((await import(/* @vite-ignore */ href)) as Audio).distantBattleState();
});

test('a keep fought for is heard from afar, and goes quiet when muted', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  await page.keyboard.press('Shift');
  // 250 m from a keep whose garrison is fighting
  await page.evaluate(() => {
    const w = (window as any).game.world, p = w.player, k = w.keeps[3];
    p.x = k.site.x + Math.cos(k.site.facing) * 250; p.z = k.site.z + Math.sin(k.site.facing) * 250;
    setInterval(() => {
      k.lastAttacked = w.t;
      for (const e of w.list) if ((e.kind === 'guard' || e.kind === 'lord') && Math.hypot(e.x - k.site.x, e.z - k.site.z) < 60) e.lastCombat = w.t;
    }, 200);
  });
  await expect.poll(async () => (await state(page)).on, { timeout: 30_000 }).toBe(true);
  await expect.poll(async () => (await state(page)).vol, { timeout: 30_000 }).toBeGreaterThan(0.005);
  await page.keyboard.press('Escape');
  await page.locator('[data-s="muted"]').check();
  await expect.poll(async () => (await state(page)).on, { timeout: 10_000 }).toBe(false);
  await page.locator('[data-s="muted"]').uncheck();
  await expect.poll(async () => (await state(page)).on, { timeout: 30_000 }).toBe(true);
  expect(errors).toEqual([]);
});
