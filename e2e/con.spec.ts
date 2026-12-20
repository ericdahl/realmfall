import { test, expect } from '@playwright/test';

const BANDS = [
  ['grey', 'Trivial', -5], ['green', 'Easy', -3], ['blue', 'Fair', -1], ['yellow', 'Even', 0],
  ['orange', 'Tough', 2], ['red', 'Dangerous', 3], ['purple', 'Deadly', 4],
] as const;

test('each difficulty band reads in the target frame, the legend and over a monster without its colour', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=15&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const frames = await page.evaluate((bands) => {
    const g = (window as any).game;
    const w = g.world;
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named && !e.dead);
    const out: { band: string; shown: boolean; name: string; label: string | null; title: string; color: string }[] = [];
    for (const [band, , d] of bands) {
      const m = w.add(w.makeMob(proto.mob, w.player.level + d, w.player.x + 6, w.player.z));
      w.player.target = m.id;
      g.hud.update(0.2);
      const con = document.querySelector<HTMLElement>('#tframe .con')!;
      out.push({ band, shown: !con.hidden && getComputedStyle(con).display !== 'none', name: con.querySelector('b')?.textContent ?? '', label: con.getAttribute('aria-label'), title: con.title, color: con.querySelector('path')!.getAttribute('fill')! });
      w.remove?.(m);
    }
    return out;
  }, BANDS as unknown as [string, string, number][]);
  for (const [i, [band, name]] of BANDS.entries()) {
    const f = frames[i];
    expect(f.band).toBe(band);
    expect(f.shown).toBe(true);
    expect(f.name).toBe(name);
    expect(f.label).toBe(`Difficulty ${f.title}`);
    expect(f.title.startsWith(`${name}: `)).toBe(true);
  }
  expect(frames[0].title).toMatch(/no reward/);
  expect(new Set(frames.map((f) => f.color)).size).toBe(7);

  // the frame of a friend or yourself carries no band
  const friendly = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    w.player.target = w.player.id;
    g.hud.update(0.2);
    return document.querySelector<HTMLElement>('#tframe .con')!.hidden;
  });
  expect(friendly).toBe(true);

  // the legend in How to play lists all seven, weakest first
  const legend = await page.evaluate(() => {
    const g = (window as any).game;
    g.panels.show('help');
    return [...document.querySelectorAll('.conlegend li b')].map((b) => b.textContent);
  });
  expect(legend).toEqual(BANDS.map(([, name]) => name));
  await page.addStyleTag({ content: 'body { filter: grayscale(1); }' });
  await info.attach('legend-greyscale', { body: await page.locator('.conlegend').screenshot(), contentType: 'image/png' });
  await page.evaluate(() => (window as any).game.panels.close('help'));

  // overhead marks are off until the Menu turns them on, and go again when it turns them off
  const plate = () => page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    const m = w.get(w.player.target);
    return g.renderer.plateInfo(m).mark ?? null;
  });
  await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named && !e.dead);
    const m = w.add(w.makeMob(proto.mob, w.player.level + 3, w.player.x + 6, w.player.z));
    w.player.target = m.id;
  });
  expect(await plate()).toBeNull();
  await page.evaluate(() => (window as any).game.panels.show('menu'));
  await page.locator('[data-s="conMarks"]').check();
  expect(await plate()).toMatch(/^M/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('realmfall.settings')!).conMarks)).toBe(true);
  await page.locator('[data-s="conMarks"]').uncheck();
  expect(await plate()).toBeNull();
});
