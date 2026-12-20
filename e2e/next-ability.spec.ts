import { expect, test } from '@playwright/test';

// These DOM checks keep the full layout while the software GPU draws fewer world pixels.
test.use({ deviceScaleFactor: 0.5 });

test('each specialization line names the next ability it will unlock', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=1&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  const before = await page.evaluate(() => {
    const c = (window as any).game.world.char;
    return { specs: JSON.stringify(c.specs), hotbar: JSON.stringify(c.hotbar) };
  });

  await page.keyboard.press('k');
  const blades = page.locator('.line').filter({ hasText: 'Blades' }).first();
  const next = blades.locator('.next');
  const detail = blades.locator('.nextdetail');
  await expect(next).toHaveText('Next: Backhand at 4');
  await expect(next).toHaveAttribute('aria-describedby', 'next-blades');
  await next.focus();
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Ranks 2, 3 and 4 cost 9 points.');
  await expect(detail).toContainText('Reach level 4');
  await expect(detail).toContainText('Backhand.');
  await next.evaluate((el) => (el as HTMLElement).blur());
  await expect(detail).toBeHidden();
  await next.hover();
  await expect(detail).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(detail).toBeHidden();
  await next.click();
  await page.mouse.move(0, 0);
  await expect(detail).toBeHidden();

  const afterHover = await page.evaluate(() => {
    const c = (window as any).game.world.char;
    return { specs: JSON.stringify(c.specs), hotbar: JSON.stringify(c.hotbar) };
  });
  expect(afterHover).toEqual(before);

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.char.level = 8;
    g.world.char.specs = { blades: 1, shields: 6, defence: 7 };
    g.panels.refresh('abilities');
  });
  await expect(next).toHaveText('Next: Backhand at 4');
  await next.hover();
  await expect(detail).toContainText('You have 5 points toward that.');
  await expect(detail).not.toContainText('Reach level');

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.char.specs.blades = 4;
    g.world.char.level = 8;
    g.panels.refresh('abilities');
  });
  await expect(blades.locator('.next')).toHaveText('Next: Flank Cut at 8');

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.char.specs.blades = 16;
    g.world.char.level = 16;
    g.panels.refresh('abilities');
  });
  await expect(blades.locator('.next')).toHaveText('No further ability');

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.char.cls = 'huskarl';
    g.world.char.realm = 2;
    g.world.char.level = 1;
    g.world.char.specs = { axes: 1, shields: 1, fury: 1 };
    g.panels.refresh('abilities');
  });
  const axes = page.locator('.line').filter({ hasText: 'Axes' }).first();
  await expect(axes.locator('.next')).toHaveText('Next: Gash at 4');

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.char.cls = 'warden';
    g.world.char.realm = 0;
    g.world.char.level = 2;
    g.world.char.specs = { blades: 2, shields: 1, defence: 1 };
    g.panels.refresh('abilities');
  });
  await expect(blades.locator('.next')).toHaveText('Next: Backhand at 4');
  await blades.locator('.next').hover();
  await expect(blades.locator('.nextdetail')).toContainText('Reach level 4');

  await page.evaluate(() => {
    const g = (window as any).game;
    g.world.respec();
    g.panels.refresh('abilities');
  });
  await expect(blades.locator('.next')).toHaveText('Next: Backhand at 4');
  const reset = await page.evaluate(() => (window as any).game.world.char.specs.blades);
  expect(reset).toBe(1);
});

test('a saved build shows what switching to it would do, switches only on Switch, and is saved with the hero', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=20&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  const hero = () => page.evaluate(() => {
    const c = (window as any).game.world.char;
    return { specs: { ...c.specs }, hotbar: [...c.hotbar], copper: c.copper, free: !!c.freeRespec };
  });
  await page.evaluate(() => {
    const c = (window as any).game.world.char;
    c.copper = 1_000_000;
    c.freeRespec = false;
  });
  await page.keyboard.press('k');
  const rows = page.locator('.build');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Empty');

  // save what is up now as "Solo", typing a name; the game's keys stay out of the box
  await rows.nth(0).locator('[data-b="save"]').click();
  const name = rows.nth(0).locator('[data-b="name"]');
  await expect(name).toBeFocused();
  await name.fill('Solo <tank>');
  await name.press('Enter');
  await expect(rows.nth(0).locator('b')).toHaveText('Solo tank');
  await expect(rows.nth(0)).toContainText('in use');
  const solo = await hero();

  // a second build: Defence instead of Blades, and a different bar
  await page.evaluate(() => {
    const { world } = (window as any).game;
    world.respec();
    for (let i = 0; i < 12; i++) world.train('defence');
    const c = world.char;
    c.hotbar = [...c.hotbar].reverse();
  });
  await rows.nth(1).locator('[data-b="save"]').click();
  await rows.nth(1).locator('[data-b="ok"]').click();
  await expect(rows.nth(1).locator('b')).toHaveText('Build 2');
  const party = await hero();

  // looking costs nothing: the plan names the lines, the fee and what is learned and lost
  await rows.nth(0).locator('[data-b="use"]').click();
  const plan = rows.nth(0).locator('.bplan');
  await expect(plan).toContainText(`Lines: Blades 1 → ${solo.specs.blades}`);
  await expect(plan).toContainText('A respec:');
  await expect(plan).toContainText('Forget:');
  expect(await hero()).toEqual(party);
  await rows.nth(0).locator('[data-b="cancel"]').click();
  expect(await hero()).toEqual(party);

  // too poor: the reason, no Switch, and nothing changed
  await page.evaluate(() => { (window as any).game.world.char.copper = 5; });
  await rows.nth(0).locator('[data-b="use"]').click();
  await expect(rows.nth(0).locator('.bwhy')).toContainText('You have');
  await expect(rows.nth(0).locator('[data-b="switch"]')).toHaveCount(0);
  expect((await hero()).specs).toEqual(party.specs);

  // with the money, Switch puts up the lines and the bar together, for the fee once
  await page.evaluate(() => { (window as any).game.world.char.copper = 1_000_000; });
  await rows.nth(0).locator('[data-b="cancel"]').click();
  await rows.nth(0).locator('[data-b="use"]').click();
  await rows.nth(0).locator('[data-b="switch"]').click();
  const now = await hero();
  expect(now.specs).toEqual(solo.specs);
  expect(now.hotbar).toEqual(solo.hotbar);
  expect(now.copper).toBeLessThan(1_000_000);
  await expect(rows.nth(0)).toContainText('in use');

  // the bar alone is free
  await page.evaluate(() => { const c = (window as any).game.world.char; c.hotbar = [...c.hotbar].reverse(); });
  await page.keyboard.press('k');
  await page.keyboard.press('k');
  await rows.nth(0).locator('[data-b="use"]').click();
  await expect(rows.nth(0).locator('.bplan')).toContainText('Same lines: only the hotbar changes. Free.');
  const paid = (await hero()).copper;
  await rows.nth(0).locator('[data-b="switch"]').click();
  expect(await hero()).toEqual({ ...solo, copper: paid });

  // both builds are saved with the hero
  await page.evaluate(() => (window as any).game.quit());
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('realmfall.chars')!)
    .find((c: any) => c.id === (window as any).game.world.char?.id || c.builds?.length)?.builds.map((b: any) => b?.name ?? null));
  expect(saved).toEqual(['Solo tank', 'Build 2']);
});

test('an ability tooltip gives its numbers for this hero, and what the next point would change', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=wizard&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world?.player);
  const state = () => page.evaluate(() => {
    const w = (window as any).game.world, p = w.player;
    return JSON.stringify({ specs: p.specs, power: p.power, cds: p.cds, hotbar: w.char.hotbar });
  });
  await page.evaluate(() => {
    // the hero and the save share one set of lines
    (window as any).game.world.char.specs.fire = 9;
  });
  const before = await state();
  await page.keyboard.press('k');
  await page.locator('.abil[data-ab="fire_bolt"]').hover();
  const tip = page.locator('#tip');
  await expect(tip.locator('.est').first()).toHaveText(/^Hits for \d+–\d+$/);
  await expect(tip.locator('.est.next')).toContainText(/Training Fire to 10 \(10 points(, you have \d+)?\):/);
  await expect(tip.locator('.est.next')).toContainText(/Hits for \d+–\d+ → \d+–\d+/);
  await expect(tip.locator('.assume')).toContainText('before the target’s armour and level');
  // a blast not yet learned is shown at the rank that teaches it
  await page.locator('.abil[data-ab="meteor"]').hover();
  await expect(tip.locator('.est').first()).toContainText(/At Fire 15, as you are now:\s*Hits for \d+–\d+ each/);
  await page.mouse.move(0, 0);
  expect(await state()).toEqual(before);
});
