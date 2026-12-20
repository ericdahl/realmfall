import { test, expect } from '@playwright/test';

const eventually = expect.configure({ timeout: 30_000 });

/**
 * A veteran companion's memories: a gold rim on their badge and a hover on their frame, the
 * Captain's list, and a Dismiss that asks twice for anyone who has earned something.
 */
test('a companion’s memories show on their frame and in the Captain’s list, and dismissing them asks twice', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=20&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const ids = await page.evaluate(() => {
    const w = (window as any).game.world;
    for (const role of ['tank', 'healer', 'caster']) {
      const why = w.hire(role, 0);
      if (why) throw new Error(why);
    }
    const [vet, one] = w.char.party;
    vet.memories = ['boss:barrowdeep', 'keep:keep00', 'fights:10', 'giant:bergelmir'];
    one.memories = ['fights:10'];
    const bySlot = (s: number) => w.companions().find((c: any) => c.slot === s);
    return { vet: bySlot(0).id, one: bySlot(1).id, fresh: bySlot(2).id, keep: w.keeps.find((k: any) => k.site.id === 'keep00').site.name };
  });

  // three memories or more: a gold rim on the badge; fewer, none
  await eventually(page.locator(`#party .pm[data-id="${ids.vet}"]`)).toHaveClass(/veteran/);
  await expect(page.locator(`#party .pm[data-id="${ids.one}"]`)).not.toHaveClass(/veteran/);
  await page.locator(`#party .pm[data-id="${ids.vet}"]`).hover();
  await eventually(page.locator('#tip')).toContainText(`Remembers the fall of Bergelmir, ten fights at your side, the taking of ${ids.keep} and the fall of the Barrow King in Barrowdeep.`);

  // the Captain's list
  await page.evaluate(() => {
    const w = (window as any).game.world;
    const c = w.list.find((e: any) => e.realm === w.player.realm && e.role === 'captain');
    Object.assign(w.player, { x: c.x, z: c.z });
  });
  await eventually(page.locator('#prompt')).toContainText('Captain');
  await page.keyboard.press('f');
  const rows = page.locator('.hireling');
  await eventually(rows).toHaveCount(3);
  const vetNote = rows.nth(0).locator('.memories');
  await expect(vetNote).toHaveText(`Remembers the fall of Bergelmir, ten fights at your side, the taking of ${ids.keep} and 1 more.`);
  await expect(vetNote).toHaveAttribute('title', /and the fall of the Barrow King in Barrowdeep\.$/);
  await expect(rows.nth(1).locator('.memories')).toHaveText('Remembers ten fights at your side.');
  await expect(rows.nth(2).locator('.memories')).toHaveCount(0);
  await expect(page.locator('.dismiss-note')).toContainText('Dismissing is for good');

  const party = () => page.evaluate(() => (window as any).game.world.char.party.map((m: any) => m.role).join(','));
  // a new hire goes at once
  await rows.nth(2).getByRole('button', { name: 'Dismiss' }).click();
  await eventually.poll(party).toBe('tank,healer');
  // the veteran asks first, then goes
  await rows.nth(0).getByRole('button', { name: 'Dismiss' }).click();
  await expect(rows.nth(0).getByRole('button')).toHaveText('Dismiss for good');
  expect(await party()).toBe('tank,healer');
  await rows.nth(0).getByRole('button', { name: 'Dismiss for good' }).click();
  await eventually.poll(party).toBe('healer');
});
