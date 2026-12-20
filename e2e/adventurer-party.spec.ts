import { expect, test } from '@playwright/test';

test('an adventurer out with a party says whose it is in its target frame', async ({ page }) => {
  await page.goto('/?autostart&seed=7&realm=0&level=16');
  await page.waitForFunction(() => (window as any).game?.world?.player, null, { timeout: 90_000 });
  const names = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const p = w.parties[1];
    const team = p.ids.map((id: number) => w.get(id));
    const lead = w.get(p.leader);
    const other = team.find((e: { id: number }) => e !== lead);
    Object.assign(w.player, { x: lead.x - 6, z: lead.z, lastCombat: -99 });
    w.player.target = other.id;
    return { lead: lead.name, other: other.name, leadId: lead.id };
  });
  await expect(page.locator('#tframe .nm')).toHaveText(names.other);
  await expect(page.locator('#tframe .sub')).toContainText(`· ${names.lead}’s party`);
  await page.evaluate((id) => { (window as any).game.world.player.target = id; }, names.leadId);
  await expect(page.locator('#tframe .sub')).toContainText('· Leads a party');
});
