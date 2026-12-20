import { test, expect } from '@playwright/test';

/**
 * The party's calls for help: the buttons under the companions' frames say whom each is for, a press
 * or its shortcut is answered by a companion or says why not, and the shortcuts leave the panels they
 * share a key with alone.
 */
test('a call for a heal is answered from the buttons, and a call no one can answer says why', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  await page.evaluate(() => {
    const w = (window as any).game.world;
    w.char.copper = 100000;
    for (const role of ['healer', 'tank']) {
      const why = w.hire(role, 0);
      if (why) throw new Error(why);
    }
  });
  const heal = page.locator('#party .ask[data-ask="heal"]');
  const interrupt = page.locator('#party .ask[data-ask="interrupt"]');
  await expect(heal).toBeVisible();
  await expect(page.locator('#party .ask')).toHaveCount(3);
  // whom each is for, before asking
  await expect(heal.locator('small')).toHaveText('you');
  await expect(heal).toHaveAttribute('aria-keyshortcuts', 'Shift+H');
  await expect(heal).toHaveAttribute('aria-label', /No one can: You are unhurt\./);

  // hurt: the healer will answer, the button says who, and the press is heard
  await page.evaluate(() => { const p = (window as any).game.world.player; p.hp = Math.round(p.maxHp * 0.45); });
  await expect(heal).toHaveAttribute('aria-label', /For you\. \S+ would use (Mend|Renew)\./);
  await heal.click();
  // (the healer may already be mid-Mend on the hero: that Mend is the answer)
  await expect(page.locator('#log')).toContainText(/will heal you with|is already healing you with/);
  await expect.poll(() => page.evaluate(() => (window as any).game.world.askNews.heal?.state), { timeout: 15000 }).toBe('done');
  await expect(heal).toHaveClass(/done/);
  // the press gave the keys back to the game
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BUTTON');

  // no enemy is casting: Shift+I says so and the bag stays shut; Shift+H doesn't open help
  await page.keyboard.press('Shift+I');
  await expect(page.locator('#log')).toContainText('No enemy in sight is casting.');
  await expect(interrupt).toHaveClass(/failed/);
  await expect(page.locator('.panel[data-id="bag"]')).toBeHidden();
  await page.keyboard.press('Shift+H');
  await expect(page.locator('.panel[data-id="help"]')).toBeHidden();
  // Shift+P asks for protection and leaves screenshot mode (P) alone
  await page.keyboard.press('Shift+P');
  await expect(page.locator('#party .ask').nth(2)).toHaveClass(/pending|done|failed/);
  expect(await page.evaluate(() => (window as any).game.photo.active)).toBe(false);
  // the plain keys still do what they did
  await page.keyboard.press('KeyI');
  await expect(page.locator('.panel[data-id="bag"]')).toBeVisible();
  await page.keyboard.press('KeyI');

  // an enemy casting beside the tank: the button names it, and Shift+I has the tank bash it
  const bashed = await page.evaluate(async () => {
    const { MOB_BY_ID } = await import('/src/game/data.ts' as string) as typeof import('../src/game/data');
    const w = (window as any).game.world, p = w.player;
    const tank = w.companions().find((c: any) => c.cls === 'warden');
    // nobody else is to fight it or break its cast: a passing adventurer or a town guard would answer before the tank
    for (const e of [...w.list]) if ((e.kind === 'adventurer' || e.kind === 'guard' || e.kind === 'soldier') && Math.hypot(e.x - p.x, e.z - p.z) < 100) w.remove(e);
    const m = w.add(w.makeMob(MOB_BY_ID.sprite, 12, p.x + 6, p.z));
    m.maxHp = m.hp = 3000;
    m.cast = { ab: 'bog_bolt', start: w.t, end: w.t + 60, target: p.id, focus: false };
    tank.x = m.x - 2; tank.z = m.z;
    tank.cds = {};
    // a melee blow misses one time in ten: this step is about the call, not the dice, so none go against it
    const chance = w.rng.chance.bind(w.rng);
    w.rng.chance = (p: number) => (p >= 1 ? chance(p) : false);
    (window as any).restoreDice = () => { w.rng.chance = chance; };
    return m.id;
  });
  await expect(interrupt.locator('small')).toHaveText('bog sprite');
  await page.keyboard.press('Shift+I');
  await expect(page.locator('#log')).toContainText('will interrupt the bog sprite with Shield Bash.');
  await expect.poll(() => page.evaluate((id) => !(window as any).game.world.get(id).cast, bashed), { timeout: 15000 }).toBe(true);
  await expect(page.locator('#log')).toContainText('interrupts the bog sprite with Shield Bash.');
  await page.evaluate(() => (window as any).restoreDice());
  expect(errors).toEqual([]);
});
