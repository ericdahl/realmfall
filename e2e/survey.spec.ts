import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 800, height: 600 } });
const eventually = expect.configure({ timeout: 60_000 });

test('the Taskmaster’s survey is taken, looked at from its stake with the use key, and paid for once', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=5');
  await page.waitForFunction(() => (window as any).game?.world.player);
  // to the Taskmaster, and take the scouting work
  await page.evaluate(() => {
    const w = (window as any).game.world;
    w.char.beacon = 'lit'; // the Captain's first errand is another test's business
    const tm = w.list.find((e: any) => e.realm === w.player.realm && e.role === 'taskmaster');
    w.player.x = tm.x + 2;
    w.player.z = tm.z;
  });
  await eventually(page.locator('#prompt')).toContainText('Taskmaster');
  await page.keyboard.press('f');
  await page.getByRole('button', { name: /Take the survey/ }).click();
  await eventually(page.locator('#task')).toContainText('Survey');
  const task = await page.evaluate(() => ({ ...(window as any).game.world.char.task }));
  expect(task.kind).toBe('survey');
  expect(task.seen).toBe(false);

  // out to the stake: the prompt, the key, three seconds of standing still
  await page.evaluate(() => {
    const w = (window as any).game.world, t = w.char.task;
    w.player.x = t.x + 1.5;
    w.player.z = t.z;
  });
  await eventually(page.locator('#prompt')).toContainText('Survey the country');
  // The key starts the look. Its three seconds are played out on the world's own clock: a page
  // gives the world a tenth of a second a frame at most, and headless frames are too few to pass
  // them in good time. A passing wolf can spoil a look, as it can for a player: the answer is
  // the key again.
  await eventually.poll(async () => {
    const looking = await page.evaluate(() => (window as any).game.world.survey.progress() != null);
    if (!looking) await page.keyboard.press('f');
    return page.evaluate(() => {
      const w = (window as any).game.world;
      if (w.survey.progress() != null) w.run(3.2);
      return w.char.task.seen as boolean;
    });
  }).toBe(true);
  await eventually(page.locator('#task')).toContainText('Return to the Taskmaster');
  // the stake is standing there, in the realm's colour
  expect(await page.evaluate(() => {
    const g = (window as any).game, stake = g.renderer.scene.getObjectByName('survey stake'), t = g.world.char.task;
    return stake.visible && Math.hypot(stake.position.x - t.x, stake.position.z - t.z) < 0.01 && stake.getObjectByName('done ribbon').visible;
  })).toBe(true);

  // home, and the pay, once
  const before = await page.evaluate(() => {
    const w = (window as any).game.world;
    const tm = w.list.find((e: any) => e.realm === w.player.realm && e.role === 'taskmaster');
    w.player.x = tm.x + 2;
    w.player.z = tm.z;
    return w.char.copper;
  });
  await eventually(page.locator('#prompt')).toContainText('Taskmaster');
  await page.keyboard.press('f');
  await page.getByRole('button', { name: /Collect/ }).click();
  const after = await page.evaluate(() => {
    const g = (window as any).game, c = g.world.char;
    return { copper: c.copper, task: c.task, surveyed: c.surveyed, stake: g.renderer.scene.getObjectByName('survey stake').visible };
  });
  expect(after.copper).toBe(before + task.copper);
  expect(after.task).toBeNull();
  expect(after.surveyed).toEqual([task.place]);
  await eventually.poll(() => page.evaluate(() => (window as any).game.renderer.scene.getObjectByName('survey stake').visible)).toBe(false);
  expect(errors).toEqual([]);
});
