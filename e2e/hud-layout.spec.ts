import { test, expect, type Page } from '@playwright/test';

const GROUPS = ['#pframe', '#tframe', '#party', '#log', '#mm', '#bottom', '#menubar'];

/** Each shown group's box, and whether it lies inside the window. */
function boxes(page: Page) {
  return page.evaluate((sels) => {
    const vw = window.innerWidth, vh = window.innerHeight;
    return sels.map((sel) => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      const shown = r.width > 0 && r.height > 0;
      return { sel, shown, inside: !shown || (r.left >= 0 && r.top >= 0 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5), left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    });
  }, GROUPS);
}

/** The layout kept in the settings: as the HUD starts, if none was ever kept. */
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('realmfall.settings') ?? '{}').hud ?? { scale: 1, offsets: {} });

test('Edit HUD sizes and moves the HUD, keeps it on screen, and Cancel and Reset put it back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  // a party of four: the hero and three companions
  await page.evaluate(() => {
    const w = (window as any).game.world;
    w.char.copper = 1e6;
    for (const role of ['healer', 'tank', 'archer']) w.hire(role, 0);
  });
  await expect(page.locator('#party .pm')).toHaveCount(3);
  const start = await boxes(page);

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-m="hudreset"]')).toBeDisabled();
  await page.locator('[data-m="hud"]').click();
  const sheet = page.locator('#hudedit');
  await expect(sheet).toBeVisible();
  await expect(page.locator('.panel[data-id="menu"]')).toBeHidden();

  // the game hears nothing while the editor is open: a hotbar key casts nothing, and the hero stays put
  const before = await page.evaluate(() => { const p = (window as any).game.world.player; return { x: p.x, z: p.z }; });
  await page.keyboard.press('Digit1');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  const after = await page.evaluate(() => { const p = (window as any).game.world.player; return { x: p.x, z: p.z, cast: p.cast, gcd: Object.keys(p.cds ?? {}).length }; });
  expect(after.cast).toBeNull();
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);

  // drag the player frame: the party under it comes along
  const handle = page.locator('.hehandle[data-g="player"]');
  const hb = (await handle.boundingBox())!;
  await page.mouse.move(hb.x + 60, hb.y + 40);
  await page.mouse.down();
  await page.mouse.move(hb.x + 260, hb.y + 240, { steps: 8 });
  await page.mouse.up();
  let now = await boxes(page);
  const at = (b: Awaited<ReturnType<typeof boxes>>, sel: string) => b.find((x) => x.sel === sel)!;
  expect(at(now, '#pframe').left - at(start, '#pframe').left).toBeGreaterThan(150);
  expect(at(now, '#party').top - at(start, '#party').top).toBeCloseTo(at(now, '#pframe').top - at(start, '#pframe').top, -1);

  // the arrow keys nudge the picked group, by one, or ten with Shift
  const x0 = at(now, '#pframe').left;
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  expect(at(await boxes(page), '#pframe').left).toBe(x0 - 11);

  // 150%: bigger, and still inside the window
  await page.locator('[data-h="scale"]').fill('150');
  await expect(sheet.locator('.hebar output')).toHaveText('150%');
  now = await boxes(page);
  expect(at(now, '#mm').w).toBeGreaterThan(at(start, '#mm').w * 1.4);
  expect(now.every((b) => b.inside)).toBe(true);
  // in this window, so big a hotbar reaches the chat and the buttons: the editor says so, and marks them
  await expect(sheet.locator('.overnote')).toContainText('Chat and Hotbar');
  await expect(sheet.locator('.hehandle[data-g="hotbar"]')).toHaveClass(/clash/);
  await expect(sheet.locator('.hehandle[data-g="minimap"]')).not.toHaveClass(/clash/);

  // Cancel leaves everything as it was
  await sheet.locator('[data-h="cancel"]').click();
  await expect(sheet).toHaveCount(0);
  expect(await boxes(page)).toEqual(start);
  expect(await saved(page)).toEqual({ scale: 1, offsets: {} });

  // again, a drag of the hotbar far off the edge, at 120%, then Apply
  await page.keyboard.press('Escape');
  await page.locator('[data-m="hud"]').click();
  const bar = (await page.locator('.hehandle[data-g="hotbar"]').boundingBox())!;
  await page.mouse.move(bar.x + bar.width / 2, bar.y + 10);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width / 2 - 2000, bar.y - 300, { steps: 6 });
  await page.mouse.up();
  await page.locator('[data-h="scale"]').fill('120');
  await page.locator('[data-h="apply"]').click();
  await expect(sheet).toHaveCount(0);
  const kept = await saved(page);
  expect(kept.scale).toBe(1.2);
  expect(kept.offsets.hotbar.x).toBeLessThan(0);
  now = await boxes(page);
  expect(at(now, '#bottom').left).toBeGreaterThanOrEqual(0);
  expect(now.every((b) => b.inside)).toBe(true);

  // smaller windows pull it all back in
  for (const [w, h] of [[640, 480], [1920, 1080], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    // the HUD is pulled back in on a frame after the resize, which a slow runner may take a while to draw
    await expect.poll(async () => (await boxes(page)).filter((x) => !x.inside), { message: `${w}×${h}`, timeout: 15_000 }).toEqual([]);
  }

  // it outlives a reload
  await page.reload();
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  // (the page is still busy starting: one look can take seconds on a slow machine)
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById('hud')!).getPropertyValue('--hud-scale').trim()), { timeout: 30_000 }).toBe('1.2');

  // the Menu's Reset puts it back where it starts, from the keyboard alone
  await page.keyboard.press('Escape');
  const reset = page.locator('[data-m="hudreset"]');
  await expect(reset).toBeEnabled();
  await reset.focus();
  await page.keyboard.press('Enter');
  await expect(reset).toBeDisabled();
  expect(await saved(page)).toEqual({ scale: 1, offsets: {} });
  await page.keyboard.press('Escape');
  const back = await boxes(page);
  // (where and how wide: the frames' heights follow their buffs, which a reload clears)
  const place = (b: { left: number; top: number; w: number }) => ({ left: b.left, top: b.top, w: b.w });
  for (const sel of ['#bottom', '#pframe', '#mm', '#menubar']) expect(place(at(back, sel)), sel).toEqual(place(at(start, sel)));
  expect(errors).toEqual([]);
});

test('a broken saved layout falls back to the usual HUD', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('realmfall.settings', JSON.stringify({ hud: { scale: 'enormous', offsets: { player: { x: 'far', y: 3 }, hotbar: { x: 9, y: -9 } } } })));
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player, null, { timeout: 90_000 });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('hud')!).getPropertyValue('--hud-scale').trim())).toBe('1');
  // the hotbar's wild offset is cut to the window's size, and the hotbar kept on screen
  expect((await boxes(page)).every((b) => b.inside)).toBe(true);
});
