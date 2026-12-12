import { expect, test } from '@playwright/test';

test('a keep offers its works at the banner, takes the coin and names the patron', async ({ page }) => {
  await page.goto('/?autostart&seed=7&realm=0&level=20');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const { world: w, panels } = (window as any).game;
    const k = w.keeps.find((x: { site: { id: string } }) => x.site.id === 'keep00');
    w.char.copper = 15_000;
    Object.assign(w.player, { x: k.site.x + 2, z: k.site.z });
    panels.talk(k);
  });
  const dialog = page.locator('#dialog, .panel').filter({ hasText: 'Keep works' }).first();
  await expect(dialog).toContainText('No hero has paid for works here yet.');
  const works = dialog.locator('[data-work]');
  await expect(works).toHaveCount(4);
  // 1 gold 50 silver: the gate, the barracks or the tent, but not the veteran lord (2 gold)
  await expect(dialog.locator('[data-work="lord"]')).toBeDisabled();
  await expect(dialog.locator('[data-work="gate"]')).toBeEnabled();
  await dialog.locator('[data-work="tent"]').click();
  await expect(dialog).toContainText('Patron:');
  await expect(dialog.locator('[data-work="tent"]')).toBeDisabled();
  await expect(dialog.locator('[data-work="tent"]')).toContainText('Built');
  const state = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const k = w.keeps.find((x: { site: { id: string } }) => x.site.id === 'keep00');
    return { copper: w.char.copper, tent: k.works.tent, healer: w.get(k.tentId)?.role, patron: w.war.patron(k), name: w.char.name };
  });
  expect(state).toEqual({ copper: 5_000, tent: true, healer: 'healer', patron: state.name, name: state.name });
});
