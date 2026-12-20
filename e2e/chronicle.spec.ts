import { expect, test, type Page } from '@playwright/test';

// These DOM checks keep the full layout while the software GPU draws fewer world pixels.
test.use({ deviceScaleFactor: 0.5 });

const eventually = expect.configure({ timeout: 30_000 });

async function openChronicle(page: Page) {
  await page.keyboard.press('KeyM');
  const panel = page.locator('.panel[data-id="map"]');
  await eventually(panel).toBeVisible();
  await panel.getByRole('tab', { name: 'Chronicle' }).click();
  await eventually(panel.locator('.chronicle')).toBeVisible();
  await expect(panel.locator('.mapwrap')).toBeHidden();
  return panel;
}

test('the war map’s Chronicle tells what happened, the hero’s part in it, and keeps it through a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=2&level=20&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });

  let panel = await openChronicle(page);
  await panel.getByRole('button', { name: 'Yours' }).click();
  await eventually(panel.locator('.chronempty')).toContainText('Nothing of yours is written yet');

  // Hroth breaks Valmora's gate at the hero's side and takes the keep with the hero there
  const keep = await page.evaluate(() => {
    const { world } = (window as any).game;
    const k = world.keeps.find((kk: any) => kk.site.id === 'keep00');
    Object.assign(world.player, { x: k.site.x + 5, z: k.site.z });
    const raider = world.add(world.makeCombatant('soldier', world.player.cls, 2, 25, 0, 0, 'Raider'));
    const door = world.get(k.doorId);
    door.dmgBy.set(world.player.id, 50);
    world.kill(door, raider);
    world.kill(world.get(k.lordId), raider);
    return k.site.name as string;
  });
  const mine = panel.locator('.chron.yours');
  await eventually(mine).toHaveCount(1);
  await expect(mine).toContainText(`Hroth took ${keep} from Valmora.`);
  await expect(mine.locator('.chroncredit')).toHaveText('You helped breach the gate. You were there when it fell.');
  await expect(panel.getByRole('button', { name: 'Yours (1)' })).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'All', exact: true }).click();
  await eventually(panel.locator('.chronsep').first()).toHaveText('Campaign 1 · under way');
  await expect(panel.locator('.chron', { hasText: `Hroth took ${keep}` })).toContainText('Day 1');
  // back to the map, as it was
  await panel.getByRole('tab', { name: 'Map' }).click();
  await eventually(panel.locator('.mapwrap')).toBeVisible();
  await expect(panel.locator('.chronicle')).toBeHidden();

  // another hero opens the same world: the capture is there, the first hero's part is not theirs
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  panel = await openChronicle(page);
  const row = panel.locator('.chron', { hasText: `Hroth took ${keep} from Valmora.` });
  await eventually(row).toHaveCount(1);
  await expect(row.locator('.chroncredit')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Yours' }).click();
  await eventually(panel.locator('.chronempty')).toBeVisible();
  expect(errors).toEqual([]);
});
