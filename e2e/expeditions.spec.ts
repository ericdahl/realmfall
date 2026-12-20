import { test, expect } from '@playwright/test';

const eventually = expect.configure({ timeout: 30_000 });

/**
 * Rival Expeditions: the door names the challenge, the chat says when a party comes in, and one of
 * it shows its expedition, and that it is worth nothing, on its nameplate and target frame.
 */
test('an expedition comes in, named in the chat, and one of it shows as such in the target frame', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=20&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const who = await page.evaluate(() => {
    const w = (window as any).game.world;
    w.challengeList = w.challengeList.filter((c: any) => c.id === 'expeditions');
    w.player.lastCombat = -99;
    const no = w.enterDungeon('barrowdeep', true, true);
    if (no) throw new Error(no);
    w.run(41);
    const x = w.expeditions[0];
    const lead = w.get(x.ids[0]);
    // held where they are, so the hero can look them over
    for (const id of x.ids) w.get(id).effects.push({ type: 'stun', name: 'Held', start: 0, until: 1e9, value: 0, src: id });
    w.player.target = lead.id;
    return { title: lead.title, name: lead.name, zone: w.zoneAt(w.player.x, w.player.z).name };
  });
  expect(who.title).toBe('Eldwynn expedition');
  expect(who.zone).toBe('Barrowdeep (Heroic: Rival Expeditions)');

  await eventually(page.locator('#log')).toContainText('an expedition of Eldwyn has come into Barrowdeep by a way of its own');
  const line = page.locator('#tframe .known');
  await eventually(line).toBeVisible();
  await expect(line).toHaveText('Eldwynn expedition · worth no reward');
  await expect(line).toHaveAttribute('title', /carries nothing worth having/);
  await expect(page.locator('#tframe .sub .st')).toHaveText(/^Eldwyn /);
  await expect(page.locator('#tframe .sub .st')).not.toContainText('expedition');

  // one of the dungeon's own shows no such line
  await page.evaluate(() => {
    const w = (window as any).game.world;
    w.player.target = w.list.find((e: any) => e.kind === 'mob' && !e.dead && e.dungeon === w.instance).id;
  });
  await eventually(line).toBeHidden();
});
