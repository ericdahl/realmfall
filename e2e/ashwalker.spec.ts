import { expect, test } from '@playwright/test';

// These DOM checks keep the full layout while the software GPU draws fewer world pixels.
test.use({ deviceScaleFactor: 0.5 });

const eventually = expect.configure({ timeout: 30_000 });

test('the Ashwalker is heard waking, is on the isles’ map while it walks, and is gone from it once it falls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=20&seed=7&isles=summit');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const key = page.locator('.panel[data-id="map"] .isles-key');

  // before it wakes: no skull in the key
  await page.keyboard.press('KeyM');
  await eventually(key).toBeVisible();
  await expect(key).not.toContainText('The Ashwalker');
  await page.keyboard.press('KeyM');

  // a minute's warning, then it strides out
  await page.evaluate(() => { const w = (window as any).game.world; w.isleBoss.next = w.t + 62; });
  await eventually(page.locator('#log')).toContainText('Something is climbing out of the crater', { timeout: 30_000 });
  await page.evaluate(() => { const w = (window as any).game.world; w.isleBoss.next = w.t + 1; });
  await eventually(page.locator('#log')).toContainText('The Ashwalker strides out of the smoke');
  await page.keyboard.press('KeyM');
  await eventually(key).toContainText('The Ashwalker');
  await expect(key).toContainText('level 22');
  await page.keyboard.press('KeyM');

  // it falls: those on the isles hear it once, and the map forgets it
  await page.evaluate(() => {
    const w = (window as any).game.world, b = w.get(w.isleBoss.id);
    b.dmgBy.set(w.player.id, b.maxHp);
    w.kill(b, w.player);
  });
  await eventually(page.locator('#log')).toContainText('The Ashwalker has fallen');
  await page.keyboard.press('KeyM');
  await eventually(key).toBeVisible();
  await expect(key).not.toContainText('The Ashwalker');
  const after = await page.evaluate(() => { const w = (window as any).game.world; return { up: w.list.filter((e: any) => e.isleBoss && !e.dead).length, wait: w.isleBoss.next - w.t }; });
  expect(after.up).toBe(0);
  expect(after.wait).toBeGreaterThan(19 * 60);
  expect(errors).toEqual([]);
});
