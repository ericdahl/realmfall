import { test, expect, type Page } from '@playwright/test';

/**
 * The practice yard (src/game/practice.ts), in each realm: down from the Captain, a sample counted
 * and reported, and back up as the hero went, with nothing saved from the practice page and no
 * hero duplicated.
 */
const TANKS = ['warden', 'thornguard', 'huskarl'];

/** The saved heroes, as localStorage holds them. */
const saved = (page: Page) => page.evaluate(() => localStorage.getItem('realmfall.chars') ?? '');

async function downFromTheCaptain(page: Page, realm: number) {
  await page.goto(`/?autostart&realm=${realm}&class=${TANKS[realm]}&level=20`);
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  // a companion, a little hurt and a skill cooling: all of it must come back up as it went down
  const before = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const p = w.player, ch = w.char;
    ch.copper += 1e6;
    w.hire('healer');
    const cap = w.list.find((e: any) => e.role === 'captain' && e.realm === p.realm);
    p.x = cap.x + 2;
    p.z = cap.z;
    p.hp = Math.round(p.maxHp * 0.25);
    p.cds.taunt = w.t + 120;
    return { id: ch.id, xp: ch.xp, copper: ch.copper, party: ch.party.map((m: any) => m.name), hp: p.hp, x: p.x, z: p.z };
  });
  await expect(page.locator('#prompt')).toContainText('Captain', { timeout: 10_000 });
  await page.keyboard.press('f');
  await page.locator('[data-practice]').click();
  await page.waitForURL(/practice=/, { timeout: 30_000 });
  await page.waitForFunction(() => (window as any).game?.world?.practice?.target, null, { timeout: 90_000 });
  return before;
}

for (const realm of [0, 1, 2]) {
  test(`practise in realm ${realm} and come back up as you went`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const before = await downFromTheCaptain(page, realm);
    const heroes = await saved(page);
    expect(JSON.parse(heroes).filter((c: any) => c.id === before.id)).toHaveLength(1);

    // clearly practice, with the way out in view
    await expect(page.locator('#practice-tag')).toContainText(/Practice/i);
    await expect(page.locator('#practice-tag button[data-t="leave"]')).toBeVisible();
    const panel = page.locator('.panel[data-id="practice"]');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Nothing done here is kept');
    const down = await page.evaluate(() => {
      const { world: w } = (window as any).game;
      return { instance: w.instance, party: w.char.party.length, others: w.list.filter((e: any) => e !== w.player && !e.dummy).length };
    });
    expect(down).toEqual({ instance: 'practice_yard', party: 0, others: 0 });

    // a heavily armoured target two levels up
    await panel.locator('select[data-set="level"]').selectOption('above');
    await panel.locator('select[data-set="armour"]').selectOption('heavy');
    await expect(panel.locator('.practice-target')).toContainText(/Level 22,/);

    // a sample, cut short to three seconds for the test, swinging at the target
    await panel.locator('[data-pr="sample"]').click();
    await expect(panel.locator('[data-pr="sample"]')).toContainText('Counting');
    await page.evaluate(() => {
      const { world: w } = (window as any).game;
      const p = w.player, t = w.practice.target;
      p.x = t.x - 2.5;
      p.z = t.z;
      p.facing = 0;
      p.target = t.id;
      p.attacking = true;
      w.practice.sample.end = w.practice.sample.start + 3;
    });
    await expect(panel.locator('.practice-report')).toContainText(/In 3 seconds you set \d+ skills? going/, { timeout: 30_000 });
    await expect(panel.locator('.practice-report')).toContainText(/Damage: [\d,]+/);
    const after = await page.evaluate(() => {
      const { world: w } = (window as any).game;
      return { xp: w.char.xp, copper: w.char.copper, dead: w.practice.target.dead, list: w.list.length };
    });
    expect(after.dead).toBe(false);
    expect(after.xp).toBe(before.xp);

    // the practice page saved nothing: not the hero, not a copy of them
    expect(await saved(page)).toBe(heroes);

    // leave by the label, in the middle of whatever is going on
    await page.locator('#practice-tag button[data-t="leave"]').click();
    await page.waitForURL(/play=/, { timeout: 30_000 });
    await page.waitForFunction(() => (window as any).game?.world?.player && !(window as any).game.world.practice, null, { timeout: 90_000 });
    const back = await page.evaluate(() => {
      const { world: w } = (window as any).game;
      const p = w.player, ch = w.char;
      return { id: ch.id, xp: ch.xp, copper: ch.copper, party: ch.party.map((m: any) => m.name), hp: p.hp, maxHp: p.maxHp, taunt: (p.cds.taunt ?? 0) - w.t, x: p.x, z: p.z, instance: w.instance };
    });
    expect(back.id).toBe(before.id);
    expect([back.xp, back.copper, back.party]).toEqual([before.xp, before.copper, before.party]);
    // no fuller and no fresher than they went down: only seconds have passed, mending as anyone does
    // out of a fight, a twentieth of their health a second (a reload would have brought them back whole)
    expect(back.hp).toBeLessThan(back.maxHp * 0.75);
    expect(back.taunt).toBeGreaterThan(60);
    expect(Math.hypot(back.x - before.x, back.z - before.z)).toBeLessThan(1);
    expect(back.instance).toBeNull();
    const list = JSON.parse(await saved(page));
    expect(list.filter((c: any) => c.id === before.id)).toHaveLength(1);
    expect(list.length).toBe(JSON.parse(heroes).length);
    expect(errors).toEqual([]);
  });
}

test('a reload in the yard, mid-cast, starts practice afresh and saves nothing', async ({ page }) => {
  const before = await downFromTheCaptain(page, 0);
  const heroes = await saved(page);
  await page.evaluate(() => {
    const { world: w } = (window as any).game;
    w.char.copper += 999;
    w.player.target = w.practice.friend.id;
    w.useAbility(w.player, 'second_wind');
  });
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.world?.practice?.target, null, { timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).game.world.char.copper)).toBe(before.copper);
  expect(await saved(page)).toBe(heroes);
  // the Menu's Quit leaves the yard, as Leave does
  await page.evaluate(() => (window as any).game.panels.show('menu'));
  await page.locator('.panel[data-id="menu"] [data-m="quit"]').click();
  await page.waitForURL(/play=/, { timeout: 30_000 });
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).game.world.char.id)).toBe(before.id);
});
