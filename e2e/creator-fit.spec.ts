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
  const hero = World.newChar('Ada', 0, 'warden', 7);
  await page.addInitScript((saved) => localStorage.setItem('realmfall.chars', JSON.stringify([saved])), hero);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?seed=7');
  await page.getByRole('button', { name: 'Create a new hero' }).click();
  await page.waitForSelector('[data-go]');
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toBeVisible();
  expect(await fits(page)).toBe(true);

  await page.setViewportSize({ width: 1280, height: 500 });
  const room = await page.evaluate(() => getComputedStyle(document.querySelector('#title')!).overflowY);
  expect(room).toBe('auto');
  await page.locator('#title').evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const go = await page.locator('[data-go]').boundingBox();
  expect(go).toBeTruthy();
  expect(go!.y).toBeGreaterThanOrEqual(0);
  expect(go!.y + go!.height).toBeLessThanOrEqual(500);
});
