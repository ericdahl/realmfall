import { expect, test, type Page } from '@playwright/test';
import { World } from '../src/game/world';

/** The title, the name, the dice and Enter are all inside the window, without having scrolled. */
async function fits(page: Page) {
  return page.evaluate(() => {
    const title = document.querySelector('#title') as HTMLElement;
    const boxes = ['.logo h1', '.namerow input', '.dice', '[data-go]'].map((sel) => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight;
    });
    return title.scrollTop === 0 && boxes.every(Boolean);
  });
}

test('the hero creator fits a 1280×800 screen', async ({ page }) => {
  // three realms, three peoples and six callings each: 54 previews drawn in software, and a slow runner
  // needs more than the usual three minutes
  test.setTimeout(420_000);
  await page.goto('/?seed=7');
  await page.waitForSelector('[data-go]');
  expect(await fits(page)).toBe(true);
  const realms = page.locator('.realm');
  for (let r = 0; r < await realms.count(); r++) {
    await realms.nth(r).click();
    await expect(realms.nth(r)).toHaveClass(/on/);
    await expect(page.locator('.preview .homeland')).toHaveAttribute('data-realm', String(r));
    const races = page.locator('.race');
    for (let a = 0; a < await races.count(); a++) {
      await races.nth(a).click();
      await expect(races.nth(a)).toHaveClass(/on/);
      const classes = page.locator('.cls');
      for (let c = 0; c < await classes.count(); c++) {
        await classes.nth(c).click();
        await expect(classes.nth(c)).toHaveClass(/on/);
        expect(await fits(page)).toBe(true);
      }
    }
  }
});

test('a saved hero’s creator still shows Enter, and a short window can scroll to it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const hero = World.newChar('Ada', 0, 'warden', 7);
  await page.addInitScript((saved) => localStorage.setItem('realmfall.chars', JSON.stringify([saved])), hero);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?seed=7');
  await page.getByRole('button', { name: 'Create a new hero' }).click();
  await page.waitForSelector('[data-go]');
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);

  await expect(page.locator('.homeland .pennant')).toHaveCount(2);
  expect(await page.locator('.homeland').evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.locator('#title').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const card = page.locator('.preview');
  await expect(card).toBeInViewport({ ratio: 1 });
  await expect(card.locator('canvas')).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 500 });
  const room = await page.evaluate(() => getComputedStyle(document.querySelector('#title')!).overflowY);
  expect(room).toBe('auto');
  await page.locator('#title').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const go = await page.locator('[data-go]').boundingBox();
  expect(go).toBeTruthy();
  expect(go!.y).toBeGreaterThanOrEqual(0);
  expect(go!.y + go!.height).toBeLessThanOrEqual(500);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.homeland')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).game.title.preview.raf)).toBe(0);
});

test('a small people stands back on the card, and switching never adds up', async ({ page }) => {
  await page.goto('/?seed=7');
  await page.waitForSelector('[data-go]');
  await page.click('.realm[data-r="2"]');
  /** the preview's camera distance once this people's hero is drawn, and the distance that would just frame it */
  const pick = async (race: string) => {
    await page.click(`.race[data-race="${race}"]`);
    await page.waitForFunction(() => {
      const p = (window as unknown as { game: { title: { preview: { drawn: unknown; rig: { height: number } | null } } } }).game.title.preview;
      return !!p.drawn && !!p.rig;
    });
    return page.evaluate(() => {
      const p = (window as unknown as { game: { title: { preview: { distance: number; rig: { height: number } } } } }).game.title.preview;
      return { dist: p.distance, fit: (p.rig.height * 1.25) / Math.tan((15 * Math.PI) / 180) / 2 + 0.6 };
    });
  };
  const first = await pick('rimeling');
  expect(first.dist / first.fit).toBeCloseTo(1.12, 5);
  const troll = await pick('troll');
  expect(troll.dist / troll.fit).toBeCloseTo(1, 5);
  const medium = await pick('hrothi');
  expect(medium.dist / medium.fit).toBeCloseTo(1, 5);
  /** the preview's lights, the shadow casters among them, and the shadow maps the renderer has made */
  const lights = () => page.evaluate(() => {
    const p = (window as unknown as { game: { title: { preview: { scene: { traverse(f: (o: { isLight?: boolean; castShadow?: boolean; shadow?: { map: unknown } }) => void): void } } } } }).game.title.preview;
    let n = 0, casters = 0, maps = 0;
    p.scene.traverse((o) => { if (o.isLight) { n++; if (o.castShadow) casters++; if (o.shadow?.map) maps++; } });
    return { n, casters, maps };
  });
  const before = await lights();
  expect(before.casters).toBe(1);
  for (const race of ['rimeling', 'troll', 'rimeling']) await pick(race);
  expect((await pick('rimeling')).dist).toBeCloseTo(first.dist, 6);
  for (const cls of ['hunter', 'nightwolf', 'runecarver', 'hunter']) {
    await page.click(`.cls[data-c="${cls}"]`);
    await expect(page.locator(`.cls[data-c="${cls}"]`)).toHaveClass(/on/);
  }
  expect(await lights()).toEqual(before);
});
