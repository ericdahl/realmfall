import { expect, test } from '@playwright/test';

test('a home dungeon’s door offers its Heroic challenge, and a restless monster’s grave must be held', async ({ page }) => {
  await page.goto('/?autostart&seed=7&realm=0&level=20');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const { world: w, panels } = (window as any).game;
    // (only this challenge on offer, whichever the door would have named)
    w.challengeList = w.challengeList.filter((c: { id: string }) => c.id === 'restless');
    const en = w.entrances.find((e: { dungeon: { id: string } }) => e.dungeon.id === 'barrowdeep');
    Object.assign(w.player, { x: en.x + 2, z: en.z, lastCombat: -99 });
    panels.talk({ portal: 'enter', dungeon: en.dungeon, x: en.x, z: en.z });
  });
  const dialog = page.locator('.panel').filter({ hasText: 'Barrowdeep' }).filter({ has: page.locator('[data-dungeon]') }).first();
  await expect(dialog).toContainText('This door’s challenge, until the end of day 3: Restless Dead.');
  await expect(dialog.locator('[data-dungeon]')).toHaveText(['Go in', 'Enter on Heroic (levels 18 to 23)', 'Enter on Heroic with Restless Dead']);
  await dialog.locator('[data-dungeon="challenge"]').click();
  await expect(page.locator('#mm .zone')).toHaveText('Barrowdeep (Heroic: Restless Dead)');
  const run = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    return { heroic: w.heroic, challenge: w.challenge, restless: w.list.filter((e: { restless?: boolean }) => e.restless).length };
  });
  expect(run).toEqual({ heroic: true, challenge: 'restless', restless: 5 });

  // the target frame says what a restless monster is; when it falls, its grave heaves
  await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const r = w.list.find((e: { restless?: boolean }) => e.restless);
    w.player.target = r.id;
    Object.assign(w.player, { x: r.x - 3, z: r.z, hp: 1e7, maxHp: 1e7 });
  });
  await expect(page.locator('#tframe .nm')).toHaveText(/^Restless /);
  await expect(page.locator('#tframe .sub')).toContainText('Restless: hold its grave shut when it falls');
  const grave = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const r = w.get(w.player.target);
    // its pack goes, so nothing else is fighting
    for (const e of [...w.list]) if (e.dungeon === 'barrowdeep' && e !== r && Math.hypot(e.x - r.x, e.z - r.z) < 10) w.remove(e);
    r.dmgBy.set(w.player.id, r.maxHp);
    w.kill(r, w.player);
    const h = w.hazards.find((x: { rule?: string }) => x.rule === 'restless');
    Object.assign(w.player, { x: h.shape.x, z: h.shape.z });
    return { rule: h.rule, warn: Math.round((h.until - h.start) * 100) / 100 };
  });
  expect(grave).toEqual({ rule: 'restless', warn: 4 });
  await expect(page.locator('#log')).toContainText('grave heaves. Stand on it to hold it shut!');
  await expect(page.locator('#log')).toContainText('You stamp the grave shut.', { timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).game.world.list.some((e: { name: string }) => e.name.startsWith('risen ')))).toBe(false);
});

test('on Spiteful Dead the ground where a spiteful monster falls is marked, then bites whoever stays in it', async ({ page }) => {
  await page.goto('/?autostart&seed=7&realm=0&level=20');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const { world: w, panels } = (window as any).game;
    w.challengeList = w.challengeList.filter((c: { id: string }) => c.id === 'spite');
    const en = w.entrances.find((e: { dungeon: { id: string } }) => e.dungeon.id === 'barrowdeep');
    Object.assign(w.player, { x: en.x + 2, z: en.z, lastCombat: -99 });
    panels.talk({ portal: 'enter', dungeon: en.dungeon, x: en.x, z: en.z });
  });
  const dialog = page.locator('.panel').filter({ hasText: 'Barrowdeep' }).filter({ has: page.locator('[data-dungeon]') }).first();
  await expect(dialog).toContainText('This door’s challenge, until the end of day 3: Spiteful Dead.');
  await dialog.locator('[data-dungeon="challenge"]').click();
  await expect(page.locator('#mm .zone')).toHaveText('Barrowdeep (Heroic: Spiteful Dead)');
  const run = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    return { challenge: w.challenge, spiteful: w.list.filter((e: { spiteful?: boolean }) => e.spiteful).length };
  });
  expect(run.challenge).toBe('spite');
  expect(run.spiteful).toBeGreaterThan(0);

  // the target frame says what a spiteful monster is
  await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const s = w.list.find((e: { spiteful?: boolean }) => e.spiteful);
    w.player.target = s.id;
    Object.assign(w.player, { x: s.x - 3, z: s.z, hp: 1e7, maxHp: 1e7 });
  });
  await expect(page.locator('#tframe .nm')).toHaveText(/^Spiteful /);
  await expect(page.locator('#tframe .sub')).toContainText('Spiteful: step out where it falls');

  // it falls; the hero stays in its ground and is bitten
  const ground = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const s = w.get(w.player.target);
    // its pack goes, so nothing else is fighting
    for (const e of [...w.list]) if (e.dungeon === 'barrowdeep' && e !== s && Math.hypot(e.x - s.x, e.z - s.z) < 10) w.remove(e);
    Object.assign(w.player, { x: s.x, z: s.z });
    s.dmgBy.set(w.player.id, s.maxHp);
    w.kill(s, w.player);
    const h = w.hazards.find((x: { spite?: boolean }) => x.spite);
    return h && { warn: Math.round((h.until - h.start) * 100) / 100, r: h.shape.r };
  });
  expect(ground).toEqual({ warn: 1.5, r: 2.5 });
  await expect(page.locator('#log')).toContainText('curses the ground where it falls. Get out of it!');
  await expect(page.locator('#log')).toContainText('The spiteful ground bites at you!', { timeout: 15_000 });
});
