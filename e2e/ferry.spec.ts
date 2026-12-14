import { expect, test } from '@playwright/test';

const eventually = expect.configure({ timeout: 30_000 });

test('a party boards its realm’s ferry with F, crosses to the Shattered Isles and sails home', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=20&seed=7&ferry');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const where = () => page.evaluate(() => {
    const { world } = (window as any).game, p = world.player;
    return { zone: world.zoneAt(p.x, p.z), party: world.companions().map((c: any) => Math.hypot(c.x - p.x, c.z - p.z)) };
  });

  // on the jetty: the prompt names the isles and the levels they are meant for
  const prompt = page.locator('#prompt');
  await eventually(prompt).toContainText('Ferry to the Shattered Isles');
  await expect(prompt).toContainText('18–20');
  await page.keyboard.press('KeyF');
  const dialog = page.locator('.panel[data-id="dialog"]');
  await eventually(dialog).toBeVisible();
  await expect(dialog.locator('h3')).toHaveText('The ferry to the Shattered Isles');
  await expect(dialog).toContainText('levels 18 to 20');
  // not now: nothing happens
  await dialog.getByRole('button', { name: 'Not now' }).click();
  await expect(dialog).toBeHidden();
  expect((await where()).zone.kind).not.toBe('isles');

  await page.keyboard.press('KeyF');
  await dialog.getByRole('button', { name: 'Sail to the Shattered Isles' }).click();
  await expect(page.locator('#crossing')).toContainText('The Shattered Isles');
  const there = await where();
  expect(there.zone).toMatchObject({ kind: 'isles', name: 'Ashfall Landing' });
  expect(there.party).toHaveLength(3);
  // the crossing clears itself
  await eventually(page.locator('#crossing')).toHaveCount(0);

  // down the beach to the boat home
  await page.evaluate(() => { const { world } = (window as any).game; world.player.x = world.isleDock.x; world.player.z = world.isleDock.z; world.gatherParty(false); });
  await eventually(prompt).toContainText('Sail home to Valmora');
  await page.keyboard.press('KeyF');
  await expect(dialog.locator('h3')).toHaveText('The boat home');
  await dialog.getByRole('button', { name: 'Sail home' }).click();
  const home = await where();
  expect(home.zone.kind).toBe('home');
  expect(home.party).toHaveLength(3);
  for (const d of home.party) expect(d).toBeLessThan(10);
  expect(errors).toEqual([]);
});
