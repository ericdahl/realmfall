import { expect, test } from '@playwright/test';

// These DOM checks keep the full layout while the software GPU draws fewer world pixels.
test.use({ deviceScaleFactor: 0.5 });

test('a pin stays on one copy through sorting, equipping and a reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    const weapon = ch.equip.weapon;
    ch.bag.push({ ...weapon, uid: 9101, name: 'Side Sword', dps: 1, value: 40 });
    ch.bag.push({ ...weapon, uid: 9102, name: 'Side Sword', dps: 1, value: 40 });
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator('.tile[data-uid="9101"]').click();
  await panel.getByRole('button', { name: 'Pin Side Sword' }).click();
  await expect(panel.locator('.tile[data-uid="9101"]')).toHaveClass(/pinned/);
  await expect(panel.locator('.tile[data-uid="9101"]')).toHaveAttribute('aria-label', 'Side Sword, pinned');
  await expect(panel.locator('.tile[data-uid="9102"]')).not.toHaveClass(/pinned/);

  await panel.locator('[data-a="sort"]').click();
  await expect(panel.locator('.tile[data-uid="9101"]')).toHaveClass(/pinned/);
  await expect(panel.locator('.tile[data-uid="9102"]')).not.toHaveClass(/pinned/);

  await panel.locator('.tile[data-uid="9101"]').dblclick();
  await expect(panel.locator('.worn .tile[data-uid="9101"]')).toHaveClass(/pinned/);
  await expect(panel.locator('.baggrid .tile[data-uid="9102"]')).not.toHaveClass(/pinned/);

  await page.evaluate(() => (window as any).game.quit());
  await page.goto('/?seed=7');
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForFunction(() => (window as any).game?.world?.player);
  await page.keyboard.press('i');
  const again = page.locator('.panel.bag');
  await expect(again.locator('.worn .tile[data-uid="9101"]')).toHaveClass(/pinned/);
  await expect(again.locator('.baggrid .tile[data-uid="9102"]')).not.toHaveClass(/pinned/);
  expect(await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    return { worn: ch.equip.weapon.uid, wornPin: ch.equip.weapon.pinned, other: ch.bag.find((it: any) => it.uid === 9102)?.pinned ?? null };
  })).toEqual({ worn: 9101, wornPin: true, other: null });
});

test('the merchant sells the spare and leaves the pinned sidegrade', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    ch.copper = 0;
    ch.bag.push({ ...ch.equip.weapon, uid: 9201, name: 'Side Sword', dps: 1, value: 50 });
    ch.bag.push({ ...ch.equip.helm, uid: 9202, name: 'Spare Helm', af: 0.2, value: 30 });
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator('.tile[data-uid="9201"]').click();
  await panel.getByRole('button', { name: 'Pin Side Sword' }).click();
  await page.evaluate(() => (window as any).game.panels.openShop());
  await expect(panel.locator('h3')).toHaveText('Merchant');
  await expect(panel.locator('.row.sellall small')).toHaveText(/^Sells 1 item for .+ · keeps 1 pinned$/);

  await panel.getByRole('button', { name: "Sell everything that isn't an upgrade" }).click();
  expect(await page.evaluate(() => (window as any).game.world.char.copper)).toBe(30);
  await expect(panel.locator('.tile[data-uid="9201"]')).toHaveCount(1);
  await expect(panel.locator('.tile[data-uid="9202"]')).toHaveCount(0);

  await panel.locator('.tile[data-uid="9201"]').click();
  await expect(panel.locator('[data-a="sell"]')).toBeDisabled();
  await panel.getByRole('button', { name: 'Unpin Side Sword' }).click();
  await expect(panel.locator('[data-a="sell"]')).toBeEnabled();
  await panel.locator('[data-a="sell"]').click();
  expect(await page.evaluate(() => (window as any).game.world.char.copper)).toBe(80);
  await expect(panel.locator('.tile[data-uid="9201"]')).toHaveCount(0);
});

test('a pinned item can’t be dropped until it is unpinned, and P pins the item with the keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    ch.bag.push({ ...ch.equip.weapon, uid: 9401, name: 'Side Sword', dps: 1, value: 40, rarity: 0 });
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  const tile = panel.locator('.tile[data-uid="9401"]');
  await tile.focus();
  await page.keyboard.press('p');
  await expect(tile).toHaveClass(/pinned/);
  await expect(tile).toBeFocused();
  await expect(panel.locator('.pinlock')).toContainText('can’t be sold or dropped until you unpin it');
  await expect(panel.getByRole('button', { name: 'Drop' })).toBeDisabled();
  // the command itself refuses, whatever the panel shows
  expect(await page.evaluate(() => (window as any).game.world.destroy(9401))).toBe(false);
  await expect(tile).toHaveCount(1);
  // P again takes the pin off, and the item drops as any common one does, without asking
  await page.keyboard.press('p');
  await expect(tile).not.toHaveClass(/pinned/);
  await expect(panel.locator('.pinlock')).toHaveCount(0);
  let asked = false;
  page.once('dialog', async (d) => { asked = true; await d.dismiss(); });
  await panel.getByRole('button', { name: 'Drop' }).click();
  expect(asked).toBe(false);
  await expect(tile).toHaveCount(0);
});

test('bulk sale leaves a bag of pinned items and the purse untouched', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    ch.copper = 100;
    ch.bag.push({ ...ch.equip.weapon, uid: 9301, name: 'Side Sword', dps: 1, value: 50 });
    ch.bag.push({ ...ch.equip.helm, uid: 9302, name: 'Spare Helm', af: 0.2, value: 30 });
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator('.tile[data-uid="9301"]').click();
  await panel.getByRole('button', { name: 'Pin Side Sword' }).click();
  await panel.locator('.tile[data-uid="9302"]').click();
  await panel.getByRole('button', { name: 'Pin Spare Helm' }).click();
  await page.evaluate(() => (window as any).game.panels.openShop());
  await expect(panel.locator('.row.sellall small')).toHaveText('Nothing to sell · keeps 2 pinned');
  await expect(panel.getByRole('button', { name: "Sell everything that isn't an upgrade" })).toBeDisabled();
  await page.evaluate(() => (window as any).game.world.sellSpares());
  expect(await page.evaluate(() => (window as any).game.world.char.copper)).toBe(100);
  await expect(panel.locator('.tile[data-uid="9301"]')).toHaveCount(1);
  await expect(panel.locator('.tile[data-uid="9302"]')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).game.world.char.bag.every((it: any) => it.pinned))).toBe(true);
});
