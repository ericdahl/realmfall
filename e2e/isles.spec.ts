import { expect, test } from '@playwright/test';

const eventually = expect.configure({ timeout: 30_000 });

test('a developer party lands on the Shattered Isles, sees their own ground and map, and sails home', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=20&isles');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const state = () => page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const p = world.player;
    return {
      zone: world.zoneAt(p.x, p.z), x: p.x, z: p.z,
      party: world.companions().map((c: any) => Math.hypot(c.x - p.x, c.z - p.z)),
      ground: renderer.isles.group.visible, map: !!renderer.isles.map,
    };
  });
  const there = await state();
  expect(there.zone).toMatchObject({ kind: 'isles', name: 'Ashfall Landing' });
  expect(there.party).toHaveLength(3);
  for (const d of there.party) expect(d).toBeLessThan(10);
  await eventually.poll(async () => (await state()).ground).toBe(true);
  expect(there.map).toBe(true);
  await eventually(page.locator('#mm .zone')).toContainText('Ashfall Landing');
  // the war map shows the isles' chart, not the realms
  await page.evaluate(() => (window as any).game.panels.show('map'));
  await eventually(page.locator('.panel[data-id="map"] .map-surface canvas')).toBeVisible();
  const corner = await page.evaluate(() => [...document.querySelector<HTMLCanvasElement>('.panel[data-id="map"] .map-surface canvas')!.getContext('2d')!.getImageData(4, 4, 1, 1).data]);
  expect(corner.slice(0, 3)).toEqual([0x83, 0xb1, 0xca]);
  await expect(page.locator('.panel[data-id="map"] h3')).toHaveText('The Shattered Isles');
  await expect(page.locator('.panel[data-id="map"] .map-sidebar')).toBeHidden();
  // home again: the mainland, and the isles put away
  expect(await page.evaluate(() => (window as any).game.world.fromIsles())).toBeNull();
  await page.evaluate(() => (window as any).game.panels.show('map'));
  await expect(page.locator('.panel[data-id="map"] h3')).toHaveText('The Realms');
  await expect(page.locator('.panel[data-id="map"] .map-sidebar')).toBeVisible();
  const home = await state();
  expect(home.zone.kind).not.toBe('isles');
  for (const d of home.party) expect(d).toBeLessThan(10);
  await eventually.poll(async () => (await state()).ground).toBe(false);
  expect(errors).toEqual([]);
});
