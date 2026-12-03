import { test, expect } from '@playwright/test';
import { watchpost } from '../src/game/beacon';

test.use({ viewport: { width: 800, height: 600 } });
const eventually = expect.configure({ timeout: 30_000 });

test('the Captain offers a recruit and the brazier answers the use key', async ({ page }) => {
  // what goes wrong in the page is part of any failure below
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.goto('/?autostart&class=cleric');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const guide = page.getByText('Captain · first mission', { exact: true });
  await eventually(guide).toBeVisible();
  await page.evaluate(() => {
    const w = (window as any).game.world;
    const c = w.list.find((e: any) => e.realm === w.player.realm && e.role === 'captain');
    w.player.x = c.x;
    w.player.z = c.z;
  });
  await eventually(page.locator('#prompt')).toContainText('Captain');
  await eventually(guide).toBeHidden();
  await page.keyboard.press('f');
  await page.getByRole('button', { name: 'Take a Warden with me' }).click();
  // the game's side of the handshake first, so a failure says whether the mission was taken or only never shown
  await eventually.poll(async () => {
    const state = await page.evaluate(() => {
      const g = (window as any).game, c = g.world.char;
      return `${c.beacon}, ${c.party.length} hired, dialog ${g.panels.open.has('dialog') ? 'open' : 'closed'}`;
    });
    return errors.length ? `${state}; page errors: ${errors.join(' | ')}` : state;
  }).toBe('warning, 1 hired, dialog closed');
  // then the tracker, which needs a frame to be drawn: say how many were, and what stopped them.
  // Without a graphics card a frame of the town takes seconds, so this waits for a few of them.
  await expect.configure({ timeout: 90_000 }).poll(async () => {
    const shown = await page.evaluate(() => `${document.querySelector('#task')!.textContent} (frame ${(window as any).game.renderer.renderer.info.render.frame})`);
    return errors.length ? `${shown}; page errors: ${errors.join(' | ')}` : shown;
  }).toContain('Watchpost');
  await eventually(guide).toBeHidden();
  const post = watchpost(0);
  await page.evaluate(({ x, z }) => {
    const w = (window as any).game.world;
    w.player.x = x;
    w.player.z = z;
  }, post);
  await eventually(page.locator('#prompt')).toContainText('Deliver the warning');
  await page.keyboard.press('f');
  await eventually(page.locator('#task')).toContainText('Protect the signal runner');
  await page.evaluate(() => {
    const w = (window as any).game.world;
    const runner = w.list.find((e: any) => e.name === 'Signal runner');
    // Mend whoever is hurt worse, as a player would: healing draws the scouts
    // onto the cleric, and a test that only heals the runner can lose its hero.
    for (let i = 0; i < 17; i++) {
      const p = w.player;
      w.useAbility(p, 'mend', p.hp / p.maxHp < runner.hp / runner.maxHp ? p.id : runner.id);
      w.run(1);
    }
  });
  await eventually(page.locator('#prompt')).toContainText('Light the beacon');
  await page.keyboard.press('f');
  await eventually.poll(() => page.evaluate(() => (window as any).game.world.char.beacon)).toBe('lit');
});
