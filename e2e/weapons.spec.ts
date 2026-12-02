import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Whether the player's model shows a gear mesh. */
const shows = (page: Page, name: string) => page.evaluate((name) => {
  const g = (window as any).game;
  const o = g.renderer.views.get(g.world.player.id)?.rig.body.getObjectByName(name);
  let v = !!o;
  o?.traverse((c: any) => { if (c.isMesh) v = v && c.visible; });
  return v;
}, name);

test('a Warden takes up a halberd: the bag says what it costs, the shield goes, and the sword brings it back', async ({ page }) => {
  test.setTimeout(360_000); // the model is rebuilt twice, in software
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=10&seed=4');
  await page.waitForFunction(() => { const g = (window as any).game; return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.body.getObjectByName('Sallet'); }, null, { timeout: 90_000 });
  expect(await shows(page, 'Shield')).toBe(true);

  const halberdUid = await page.evaluate(() => {
    const { world } = (window as any).game;
    const ch = world.char;
    const halberd = world.shopStock().find((item: { weapon?: string }) => item.weapon === 'halberd');
    if (!world.buy(halberd)) throw new Error('Starter funds should cover the halberd');
    ch.bag.push({ ...ch.equip.weapon, uid: 9102, name: 'Bearded Greataxe', weapon: 'greataxe', speed: 4.8, bonuses: {}, rarity: 0 });
    return ch.bag.find((item: { weapon?: string }) => item.weapon === 'halberd').uid;
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator(`.tile[data-uid="${halberdUid}"]`).click();
  const sel = panel.locator('.bagsel');
  await expect(sel).toContainText('Halberd · two hands, no shield · 4.6 m reach (+1.0 m)');
  await expect(sel).toContainText('No blocking, Shield Bash or Shield Slam');
  await expect(sel).toContainText('Sword · one hand, with your shield · 3.6 m reach');
  await page.screenshot({ path: 'test-results/weapons-compare.png' });

  // Someone else's realm weapon can't be equipped.
  await panel.locator('.tile[data-uid="9102"]').click();
  await expect(sel).toContainText('Only Huskarls can fight with this');
  await expect(sel.locator('[data-a="equip"]')).toHaveCount(0);

  await panel.locator(`.tile[data-uid="${halberdUid}"]`).click();
  await sel.locator('[data-a="equip"]').click();
  await expect.poll(() => shows(page, 'Shield'), { timeout: 30_000 }).toBe(false);
  expect(await page.evaluate(() => { const p = (window as any).game.world.player; return { kind: p.weapon.kind, shield: p.shield, range: p.weapon.range }; })).toEqual({ kind: 'halberd', shield: false, range: 4.6 });
  expect(await shows(page, 'Shield')).toBe(false);
  expect(await shows(page, 'Halberd')).toBe(true);
  expect(await shows(page, 'Sword')).toBe(false);
  await page.keyboard.press('i');
  await page.keyboard.press('c');
  await expect(page.locator('.panel[data-id="char"]')).toContainText('Halberdtwo hands · 4.6 m');
  await expect(page.locator('.panel[data-id="char"]')).toContainText('/ 0%');
  await page.screenshot({ path: 'test-results/weapons-char.png' });
  await page.keyboard.press('c');

  // Back to sword and shield.
  await page.evaluate(() => {
    const { world } = (window as any).game;
    world.equip(world.char.bag.find((it: any) => it.weapon === 'sword').uid);
  });
  await expect.poll(() => shows(page, 'Shield'), { timeout: 30_000 }).toBe(true);
  expect(await page.evaluate(() => (window as any).game.world.player.shield)).toBe(true);
  expect(errors).toEqual([]);
});
