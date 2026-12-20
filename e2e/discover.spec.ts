import { expect, test } from '@playwright/test';
import type { World } from '../src/game/world';

test('a discovered ruin appears on the map under its banner name', async ({ page }) => {
  await page.goto('/?autostart&class=warden&realm=0&level=4&seed=7&sharp=0.4');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const marker = page.locator('.ruin-markers [data-ruin]');
  await page.keyboard.press('m');
  await expect(page.locator('.ruin-markers')).toBeVisible();
  await expect(marker).toHaveCount(0);
  await page.keyboard.press('Escape');
  const name = await page.evaluate(async () => {
    const { world, renderer } = (window as any).game;
    const w = world as World, ruin = renderer.ruins.sites[0];
    w.player!.x = ruin.x + 3;
    w.player!.z = ruin.z;
    w.run(1);
    // The HUD consumes simulation events on the next animation frame.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    return ruin.name as string;
  });
  await expect(page.locator('#banner.show')).toHaveText(name);
  await page.keyboard.press('m');
  await expect(marker).toHaveCount(1);
  await expect(marker).toHaveAttribute('aria-label', name);
  await expect(marker.locator('title')).toHaveText(name);
});

test('a creature the hero sees goes in the bestiary, which finds it by name, region and kills, and keeps it after a reload', async ({ page }) => {
  await page.goto('/?autostart&class=warden&realm=0&level=10&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  const book = page.locator('.panel.beasts');
  await page.keyboard.press('n');
  await expect(book).toBeVisible();
  await expect(book.locator('.beastlist .empty')).toContainText('haven’t met any creatures yet');
  await page.keyboard.press('n');
  await expect(book).toBeHidden();

  // a grey wolf and Old Greyjaw come into view, out on the road
  const region = await page.evaluate(() => {
    const w = (window as any).game.world as World, p = w.player!;
    const def = w.list.find((e) => e.mob?.id === 'grey_wolf')!.mob!;
    for (const [dx, named] of [[25, undefined], [30, 'Old Greyjaw']] as const) {
      const m = w.add(w.makeMob(def, 8, p.x + dx, p.z + 3, named));
      m.ai.mode = 'idle';
      m.respawn = undefined;
    }
    w.run(1);
    return w.geo.zoneAt(p.x + 25, p.z + 3).name;
  });
  expect(await page.evaluate(() => Object.keys((window as any).game.world.char.bestiary).sort())).toEqual(['mob:grey_wolf', 'named:Old Greyjaw']);
  await expect(page.locator('#log')).toContainText('New in your bestiary: the grey wolf.');

  await page.keyboard.press('n');
  const pages = book.locator('.beastlist .beast');
  await expect(pages).toHaveCount(2);
  await expect(book.locator('.beastcount')).toHaveText('2 kinds met · 0 defeated');
  await expect(pages.filter({ hasText: 'Old Greyjaw' })).toContainText('A named grey wolf');
  await expect(pages.first()).toContainText(`First seen in ${region}, day 1`);

  // typing in the search moves nobody and opens nothing
  const before = await page.evaluate(() => { const p = (window as any).game.world.player; return [p.x, p.z]; });
  const search = book.locator('[data-f="q"]');
  await search.fill('');
  await search.pressSequentially('greyjaw');
  await expect(pages).toHaveCount(1);
  await expect(pages.first()).toContainText('Old Greyjaw');
  expect(await page.evaluate(() => { const p = (window as any).game.world.player; return [p.x, p.z]; })).toEqual(before);
  await expect(page.locator('.panel.bag')).toBeHidden();
  await search.fill('dragon');
  await expect(book.locator('.beastlist .empty')).toHaveText('Nothing you have met matches.');
  await search.fill('wolf');
  await expect(pages).toHaveCount(2);
  await search.fill('');
  await expect(book.locator('[data-f="at"] option')).toHaveText(['All regions', region]);

  // the hero puts the wolf down: defeated once, and the filters follow
  await page.evaluate(() => {
    const w = (window as any).game.world as World, p = w.player!;
    const wolf = w.list.find((e) => e.mob?.id === 'grey_wolf' && !e.named && !e.dead && e.respawn === undefined)!;
    w.kill(wolf, p);
  });
  await expect(book.locator('.beastcount')).toHaveText('2 kinds met · 1 defeated');
  await expect(pages.filter({ hasText: 'grey wolf' }).first()).toContainText('Defeated once');
  await book.locator('[data-f="won"]').selectOption('won');
  await expect(pages).toHaveCount(1);
  await book.locator('[data-f="won"]').selectOption('not');
  await expect(pages).toHaveCount(1);
  await expect(pages.first()).toContainText('Old Greyjaw');

  // the book goes with the hero: back from the title screen after a reload, it is all there
  await page.evaluate(() => window.dispatchEvent(new Event('beforeunload')));
  await page.goto('/?seed=7');
  await page.locator('#title .play').first().click();
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.keyboard.press('n');
  await expect(book.locator('.beastcount')).toHaveText('2 kinds met · 1 defeated');
});
