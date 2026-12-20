import { expect, test } from '@playwright/test';
import { World } from '../src/game/world';

// The page reloads after an import, and is slow to start when drawn in software.
const reloaded = { timeout: 60_000 };

test('a hero and the war move to another browser by file, and back by code', async ({ page, browser, baseURL }) => {
  // The game starts four times here, twice side by side: a slow CI runner needs more than one spec's usual time.
  test.setTimeout(420_000);
  await page.addInitScript((saved) => {
    if (localStorage.getItem('realmfall.chars')) return;
    localStorage.setItem('realmfall.chars', JSON.stringify([saved]));
    // a fifth campaign, where a fresh browser starts with none, so the imported war can be told apart
    localStorage.setItem('realmfall.war', JSON.stringify({ version: 2, seeds: { 7: { owners: { keep00: 2 }, savedAt: Date.now(), flips: [], works: {}, campaign: 5 } } }));
  }, World.newChar('Ada', 0, 'warden', 7));
  await page.goto('/?seed=7');
  await page.getByRole('button', { name: 'Export / Import' }).click();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download file' }).click();
  const path = await (await waiting).path();

  const other = await browser.newContext({ baseURL });
  const there = await other.newPage();
  await there.goto('/?seed=7');
  await there.getByRole('button', { name: 'Import a save' }).click();
  await there.locator('#transfer textarea').fill('nonsense');
  await there.getByRole('button', { name: 'Import code' }).click();
  await expect(there.locator('#transfer .status')).toHaveText('That does not look like a Realmfall save.');
  await there.locator('#transfer input[type=file]').setInputFiles(path);
  await expect(there.locator('.char b')).toHaveText('Ada', reloaded);
  // leaving the old page did not write its own war over the imported one
  expect(await there.evaluate(() => JSON.parse(localStorage.getItem('realmfall.war')!).seeds[7].campaign)).toBe(5);

  await there.getByRole('button', { name: 'Export / Import' }).click();
  await there.getByRole('button', { name: 'Copy code' }).click();
  await expect(there.locator('#transfer textarea')).toHaveValue(/^RF1\./);
  const code = await there.locator('#transfer textarea').inputValue();
  await other.close();

  // Ada is already here: refusing the prompt changes nothing, accepting it replaces her
  await page.locator('#transfer textarea').fill(code);
  const asked: string[] = [];
  page.once('dialog', (d) => { asked.push(d.message()); void d.dismiss(); });
  await page.getByRole('button', { name: 'Import code' }).click();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toContain('Replace Ada');
  await expect(page.locator('#transfer')).toBeVisible();
  page.on('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Import code' }).click();
  await expect(page.locator('#transfer')).toHaveCount(0, reloaded);
  await expect(page.locator('.char b')).toHaveText('Ada', reloaded);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('realmfall.war')!).seeds[7].campaign)).toBe(5);
});
