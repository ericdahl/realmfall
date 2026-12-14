import { expect, test, type Page } from '@playwright/test';

// These DOM checks keep the full layout while the software GPU draws fewer world pixels.
test.use({ deviceScaleFactor: 0.5 });

const eventually = expect.configure({ timeout: 30_000 });

/** What the map panel shows now. */
async function mapState(page: Page) {
  const panel = page.locator('.panel[data-id="map"]');
  await eventually(panel).toBeVisible();
  return panel.evaluate((el) => ({
    title: el.querySelector('h3')!.textContent,
    key: !(el.querySelector('.isles-key') as HTMLElement).hidden,
    keyText: el.querySelector('.isles-key')!.textContent,
    sidebar: (el.querySelector('.map-sidebar') as HTMLElement).style.display !== 'none',
    ruins: el.querySelectorAll('.ruin-markers [data-ruin]').length,
    clickable: !!(el.querySelector('.map-surface canvas') as HTMLCanvasElement).onclick,
  }));
}

const coords = (page: Page) => page.locator('#mm .coords').textContent().then((t) => t!.split(' · ')[0].split(', ').map(Number));

test('the map follows the party to the Shattered Isles and home again, through a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&level=20&seed=7&ferry');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  // a ruin the hero has found, so the mainland map has a glyph on it
  await page.evaluate(() => { const { world } = (window as any).game; world.char.found.push(world.landmarks[0].id); });

  await page.keyboard.press('KeyM');
  const realms = await mapState(page);
  expect(realms).toMatchObject({ title: 'The Realms', key: false, sidebar: true, ruins: 1, clickable: true });
  await page.keyboard.press('KeyM');

  // over the water
  await page.evaluate(() => { const { world } = (window as any).game; world.player.lastCombat = -100; world.toIsles(); });
  await page.keyboard.press('KeyM');
  const isles = await mapState(page);
  expect(isles).toMatchObject({ title: 'The Shattered Isles', key: true, sidebar: false, ruins: 0, clickable: false });
  expect(isles.keyText).toContain('Levels 18–20');
  expect(isles.keyText).toContain('sails you home to Valmora');
  // a click on the chart does nothing, and breaks nothing
  await page.locator('.panel[data-id="map"] .map-surface canvas').click({ position: { x: 40, y: 40 } });
  await page.keyboard.press('KeyM');
  // the minimap reads from the isles' middle: the landing is a little south-west of it
  const [e, n] = await coords(page);
  expect(Math.abs(e)).toBeLessThan(400);
  expect(Math.abs(n)).toBeLessThan(400);

  // saved and reloaded on the isles: still their map
  await page.evaluate(() => (window as any).game.quit());
  await page.goto('/?seed=7&ferry');
  await page.getByRole('button', { name: 'Play' }).click();
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.keyboard.press('KeyM');
  expect(await mapState(page)).toMatchObject({ title: 'The Shattered Isles', key: true, sidebar: false });
  await page.keyboard.press('KeyM');

  // home: the realm's map again, with the ruin found before the voyage, and the warbands to click
  await page.evaluate(() => { const { world } = (window as any).game; world.player.lastCombat = -100; world.fromIsles(); });
  await page.keyboard.press('KeyM');
  expect(await mapState(page)).toMatchObject({ title: 'The Realms', key: false, sidebar: true, ruins: 1, clickable: true });
  const [x, z] = await coords(page);
  const p = await page.evaluate(() => { const { player } = (window as any).game.world; return [player.x, player.z]; });
  expect(x).toBe(Math.round(p[0]));
  expect(z).toBe(Math.round(-p[1]));
  expect(errors).toEqual([]);
});

test('on a narrow screen the isles’ chart and its key both fit', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 900 });
  await page.goto('/?autostart&class=warden&level=20&seed=1234&ferry');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.evaluate(() => { const { world } = (window as any).game; world.player.lastCombat = -100; world.toIsles(); });
  await page.keyboard.press('KeyM');
  const panel = page.locator('.panel[data-id="map"]');
  await eventually(panel).toBeVisible();
  const chart = (await panel.locator('.map-surface canvas').boundingBox())!;
  expect(chart.x).toBeGreaterThanOrEqual(0);
  expect(chart.x + chart.width).toBeLessThanOrEqual(600);
  expect(Math.abs(chart.width - chart.height)).toBeLessThan(2);
  const key = (await panel.locator('.isles-key').boundingBox())!;
  expect(key.x + key.width).toBeLessThanOrEqual(600);
  await expect(panel.locator('.isles-key')).toContainText('Boat home');
});
