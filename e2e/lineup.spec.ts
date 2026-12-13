import { expect, test } from '@playwright/test';

test('the model line-up shows five brutes with measured heights and a metre ruler', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/lineup.html?set=brutes');
  await page.waitForFunction(() => window.ready || window.failed);
  expect(await page.evaluate(() => window.failed)).toBeUndefined();
  expect(errors).toEqual([]);

  const names = ['Hrothi Huskarl', 'Frost Troll', 'Hill Ogre', 'Frost Giant', 'Rime Jotun'];
  const labels = page.locator('.lab');
  await expect(labels).toHaveCount(5);
  await expect(labels).toContainText(names, { ignoreCase: true });
  await expect(labels.locator('small')).toHaveText(names.map(() => /^\d+\.\d{2} m$/));
  await expect(page.locator('.tick').first()).toHaveText('1 m');
});

test('a close-up selects one hero by position in a custom row', async ({ page }) => {
  await page.goto('/lineup.html?hero=seer.hrothi,huskarl.troll&view=three&focus=1&span=1.1');
  await page.waitForFunction(() => window.ready || window.failed);
  expect(await page.evaluate(() => window.failed)).toBeUndefined();
  await expect(page.locator('.lab')).toContainText('Troll Huskarl');
});

test('an unknown model reports a failed capture', async ({ page }) => {
  await page.goto('/lineup.html?mob=missing');
  await expect(page.getByRole('alert')).toContainText('Unknown monster "missing"');
  expect(await page.evaluate(() => window.failed)).toContain('Unknown monster');
  expect(await page.evaluate(() => window.ready)).toBeFalsy();
});
