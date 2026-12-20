import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const bag = (page: Page) => page.evaluate(() => (window as any).game.world.char.bag.map((it: any) => ({ uid: it.uid, slot: it.slot })));

test('the backpack shows gear as icons, compares, sorts and equips upgrades', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=8');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  // Fill the bag with some loot: a fine helm upgrade, a weak weapon, a superior one too high to wear.
  await page.evaluate(() => {
    const { world } = (window as any).game;
    const ch = world.char;
    const base = (slot: string, extra: object) => ({ ...ch.equip[slot], ...extra });
    ch.bag.push(base('weapon', { uid: 9001, name: 'Blunt Sword', dps: 0.5, rarity: 0 }));
    ch.bag.push(base('helm', { uid: 9002, name: 'Fine Helm', af: (ch.equip.helm.af ?? 0) + 20, rarity: 1, bonuses: { con: 3 } }));
    ch.bag.push(base('weapon', { uid: 9003, name: 'Runeblade', dps: 99, level: 30, rarity: 2 }));
  });
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.baggrid .tile')).toHaveCount(30);
  await expect(panel.locator('.baggrid .tile[data-uid]')).toHaveCount(3);
  await expect(panel.locator('.worn .tile[data-uid]')).toHaveCount(6);
  await expect(panel.locator('.tile[data-uid="9002"]')).toHaveClass(/up/);
  await expect(panel.locator('.tile[data-uid="9003"]')).toHaveClass(/locked/);
  await expect(page.locator('[data-b="bag"]')).toHaveClass(/has-up/);

  // Selecting compares it with what is worn; a too-high item can't be equipped.
  await panel.locator('.tile[data-uid="9003"]').click();
  await expect(panel.locator('.bagsel')).toContainText('Requires level 28');
  await expect(panel.locator('.bagsel [data-a="equip"]')).toHaveCount(0);
  await expect(panel.locator('.wornslot.cmp')).toHaveAttribute('data-worn', 'weapon');

  await panel.locator('[data-a="sort"]').click();
  expect((await bag(page))[0].uid).toBe(9002);
  await page.screenshot({ path: 'test-results/bag.png' });

  await panel.locator('[data-a="wearall"]').click();
  expect(await page.evaluate(() => (window as any).game.world.char.equip.helm.uid)).toBe(9002);
  await expect(panel.locator('[data-a="wearall"]')).toHaveCount(0);
  // The glow clears on the bag poll, which needs a few frames. A cold software renderer can take longer than five seconds.
  await expect(page.locator('[data-b="bag"]')).not.toHaveClass(/has-up/, { timeout: 20_000 });

  // Double-click equips straight away (the blunt sword swaps with the worn one).
  await panel.locator('.tile[data-uid="9001"]').dblclick();
  expect(await page.evaluate(() => (window as any).game.world.char.equip.weapon.uid)).toBe(9001);
  expect(errors).toEqual([]);
});

test('try-on distinguishes identical names and cancelling leaves gear, buffs and the save alone', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/?autostart&class=warden&level=8&seed=7&sharp=0.3');
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.dress;
  }, null, { timeout: 90_000 });
  // Compare in one task so autosave and the simulation cannot tick between snapshots.
  const check = await page.evaluate(() => {
    const { world, panels, renderer } = (window as any).game;
    const ch = world.char;
    const chest = { ...ch.equip.chest, name: 'Twin', af: 99 };
    ch.bag.push({ ...chest, uid: 9401, level: 20, rarity: 3 }, { ...chest, uid: 9402 },
      { ...ch.equip.weapon, uid: 9403, weapon: 'greataxe' });
    panels.show('bag');
    const click = (s: string) => document.querySelector<HTMLButtonElement>(s)!.click();
    const snapshot = () => JSON.stringify([ch.bag, ch.equip, ch.copper, world.player.effects,
      world.player.weapon, renderer.views.get(world.player.id).rig.root.uuid, localStorage.getItem('realmfall.chars')]);
    const before = snapshot();
    const inspect = (uid: number) => {
      click('.baggrid [data-uid="' + uid + '"]');
      click('[data-a="try"]');
      const result = {
        details: document.querySelector('.try-on')!.textContent,
        disabled: document.querySelector<HTMLButtonElement>('[data-view="preview"]')!.disabled,
        chest: panels.inspection.preview.worn.chest,
        unchanged: snapshot() === before,
      };
      click('[data-view="close"]');
      return result;
    };
    const locked = inspect(9401), other = inspect(9403), upgrade = inspect(9402);
    return { locked, other, upgrade, unchanged: snapshot() === before };
  });
  expect(check.locked.details).toContain('Requires level 18');
  expect(check.locked.chest).toEqual({ tier: 3, rarity: 3 });
  expect(check.other.disabled).toBe(true);
  expect(check.upgrade.details).toContain('Same appearance');
  expect(check.upgrade.chest).not.toEqual(check.locked.chest);
  for (const item of [check.locked, check.other, check.upgrade]) expect(item.unchanged).toBe(true);
  expect(check.unchanged).toBe(true);
  await page.locator('[data-a="equip"]').click();
  expect(await page.evaluate(() => (window as any).game.world.char.equip.chest.uid)).toBe(9402);
});

test('a selected piece says what wearing it would change, and a swap does exactly that', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const ch = (window as any).game.world.char;
    ch.bag.push({ ...ch.equip.chest, uid: 9101, name: 'Stout Hauberk', af: (ch.equip.chest.af ?? 0) + 30, rarity: 1, bonuses: { ...ch.equip.chest.bonuses, con: (ch.equip.chest.bonuses.con ?? 0) + 6 } });
    ch.bag.push({ ...ch.equip.chest, uid: 9102, name: 'Far Hauberk', level: 30, rarity: 2 });
  });
  const before = await page.evaluate(() => JSON.stringify({ equip: (window as any).game.world.char.equip, hp: (window as any).game.world.player.maxHp }));
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator('.tile[data-uid="9101"]').click();
  const fx = panel.locator('.bagsel .gearfx');
  await expect(fx).toContainText('Wearing it instead');
  const health = fx.locator('tr').filter({ hasText: 'Health' });
  await expect(health).toContainText(/\d+ → \d+\s*\+\d+ better/);
  await expect(fx.locator('tr').filter({ hasText: 'A 100-point blow lands for' })).toContainText(/−\d+ better/);
  // looking put nothing on
  expect(await page.evaluate(() => JSON.stringify({ equip: (window as any).game.world.char.equip, hp: (window as any).game.world.player.maxHp }))).toBe(before);
  const promised = Number((await health.locator('td').first().textContent())!.split('→')[1]);
  await panel.locator('.bagsel [data-a="equip"]').click();
  expect(await page.evaluate(() => (window as any).game.world.player.maxHp)).toBe(promised);
  // a piece too high to wear says so instead
  await panel.locator('.tile[data-uid="9102"]').click();
  await expect(fx).toHaveText('You can wear it from level 28.');
});

test('giving a piece shows each companion what it would change, and gives only on Give', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const hired = await page.evaluate(() => {
    const { world } = (window as any).game;
    const ch = world.char;
    ch.copper = 1e9;
    for (const role of ['tank', 'healer', 'caster']) world.hire(role);
    // a helm with health and Constitution on it, which anyone can wear
    ch.bag.push({ ...ch.equip.helm, uid: 9301, name: 'Hale Coif', bonuses: { hp: 40, con: 5 }, rarity: 1, pinned: true });
    return ch.party.map((m: any) => m.name);
  });
  expect(hired).toHaveLength(3);
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await panel.locator('.tile[data-uid="9301"]').click();
  const rows = panel.locator('.giverow');
  await expect(rows).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await expect(rows.nth(i)).toContainText(hired[i]);
    await expect(rows.nth(i)).toContainText('Carries nothing there');
    await expect(rows.nth(i).locator('.chg')).toContainText('health');
    await expect(rows.nth(i).locator('.chg')).toContainText('+5 Constitution');
  }
  await expect(panel.locator('.giveto')).toContainText('stays pinned');
  // nothing has moved yet
  expect(await page.evaluate(() => (window as any).game.world.char.party.map((m: any) => m.gear?.helm?.uid ?? null))).toEqual([null, null, null]);
  const healer = await page.evaluate(() => (window as any).game.world.companions().find((c: any) => c.slot === 1).maxHp);
  const promised = await rows.nth(1).locator('.chg .up').first().textContent();
  await rows.nth(1).locator('button').click();
  expect(await page.evaluate(() => (window as any).game.world.char.party.map((m: any) => m.gear?.helm?.uid ?? null))).toEqual([null, 9301, null]);
  const now = await page.evaluate(() => (window as any).game.world.companions().find((c: any) => c.slot === 1).maxHp);
  expect(`+${now - healer} health`).toBe(promised);
});

test('the backpack sorts by the order chosen, and keeps itself sorted when asked, across a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const add = (items: { uid: number; slot: string; rarity: number; level: number }[]) => page.evaluate((items) => {
    const { world } = (window as any).game;
    const ch = world.char;
    for (const x of items) ch.bag.push({ ...ch.equip[x.slot], uid: x.uid, name: `Loot ${x.uid}`, rarity: x.rarity, level: x.level, pinned: false });
  }, items);
  const uids = () => page.evaluate(() => (window as any).game.world.char.bag.map((it: any) => it.uid));
  // a sort waits for the windows' next refresh, which waits for a frame; under a test one frame runs
  // up to a second of the whole war, which a busy machine can take seconds over
  const NEXT_FRAMES = { timeout: 15_000 };
  await add([{ uid: 9101, slot: 'feet', rarity: 0, level: 4 }, { uid: 9102, slot: 'helm', rarity: 2, level: 6 }, { uid: 9103, slot: 'weapon', rarity: 1, level: 8 }]);
  await page.keyboard.press('i');
  const panel = page.locator('.panel.bag');
  await expect(panel).toBeVisible();
  // by hand, as before: choosing an order alone moves nothing
  await panel.locator('[data-a="order"]').selectOption('rarity');
  expect(await uids()).toEqual([9101, 9102, 9103]);
  await panel.locator('[data-a="sort"]').click();
  expect(await uids()).toEqual([9102, 9103, 9101]);

  // auto-sort by level: on at once, then new drops take their places after the next look
  await panel.locator('[data-a="order"]').selectOption('level');
  await panel.locator('[data-a="autosort"]').check();
  expect(await uids()).toEqual([9103, 9102, 9101]);
  await panel.locator('.tile[data-uid="9102"]').click();
  await add([{ uid: 9104, slot: 'hands', rarity: 0, level: 7 }, { uid: 9105, slot: 'legs', rarity: 1, level: 5 }]);
  await page.mouse.move(5, 5);
  await expect.poll(uids, NEXT_FRAMES).toEqual([9103, 9104, 9102, 9105, 9101]);
  // the selection followed its item, not its old place
  await expect(panel.locator('.tile.sel')).toHaveAttribute('data-uid', '9102');

  // while the pointer is over the tiles, a new drop waits at the end; it moves once the pointer leaves
  await panel.locator('.tile[data-uid="9101"]').hover();
  await add([{ uid: 9106, slot: 'chest', rarity: 2, level: 9 }]);
  await page.waitForTimeout(1500);
  expect((await uids())[0]).toBe(9103);
  await page.mouse.move(5, 5);
  await expect.poll(async () => (await uids())[0], NEXT_FRAMES).toBe(9106);

  // the choice outlives a reload
  await page.evaluate(() => (window as any).game.panels.close('bag'));
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.keyboard.press('i');
  await expect(panel.locator('[data-a="order"]')).toHaveValue('level');
  await expect(panel.locator('[data-a="autosort"]')).toBeChecked();

  // turned off, a hand-made order stays as it is when more loot comes
  await panel.locator('[data-a="autosort"]').uncheck();
  await page.evaluate(() => { const ch = (window as any).game.world.char; ch.bag.reverse(); });
  const manual = await page.evaluate(() => (window as any).game.world.char.bag.map((it: any) => it.uid));
  await add([{ uid: 9107, slot: 'feet', rarity: 2, level: 12 }]);
  await page.waitForTimeout(1500);
  expect(await uids()).toEqual([...manual, 9107]);
  expect(errors).toEqual([]);
});

test('with auto-sort on, a sale at the merchant sells the item picked, and a purchase takes its place', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=8&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const g = (window as any).game, ch = g.world.char;
    for (const [uid, rarity, level] of [[9201, 0, 3], [9202, 1, 9], [9203, 2, 5]]) ch.bag.push({ ...ch.equip.legs, uid, name: `Legs ${uid}`, rarity, level, pinned: false });
    g.panels.settings.bagOrder = 'level';
    g.panels.settings.autoSort = true;
    g.world.char.copper = 1e7;
    g.panels.openShop();
  });
  const panel = page.locator('.panel.bag');
  await expect(panel).toBeVisible();
  const uids = () => page.evaluate(() => (window as any).game.world.char.bag.map((it: any) => it.uid));
  expect(await uids()).toEqual([9202, 9203, 9201]);
  await panel.locator('.tile[data-uid="9203"]').click();
  await panel.locator('.bagsel [data-a="sell"]').click();
  expect(await uids()).toEqual([9202, 9201]);
  // a bought piece lands in level order with the rest
  await panel.locator('[data-stock]').first().click();
  const bag = await page.evaluate(() => (window as any).game.world.char.bag.map((it: any) => it.level));
  expect(bag).toEqual([...bag].sort((a: number, b: number) => b - a));
});
