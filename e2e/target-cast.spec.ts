import { test, expect } from '@playwright/test';

/** Boxes overlap when both have area and their rectangles cross. */
function crosses(a: { left: number; right: number; top: number; bottom: number }, b: { left: number; right: number; top: number; bottom: number }) {
  return a.right - a.left > 1 && b.right - b.left > 1 && a.bottom - a.top > 1 && b.bottom - b.top > 1
    && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

test('the target frame shows an enemy spell or bow draw', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const mend = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    const proto = w.list.find((e: any) => e.mob?.id === 'grave_caller');
    if (!proto) throw new Error('no grave caller');
    const gc = w.makeMob(proto.mob, 12, w.player.x + 6, w.player.z);
    gc.stealthed = false;
    w.add(gc);
    const now = w.t;
    gc.cast = { ab: 'dark_mend', start: now - 1, end: now + 1.5, target: gc.id, focus: false };
    gc.effects = [{ type: 'buff', name: 'Ward', until: now + 30, start: now, value: 1, stat: 'armor', src: gc.id }];
    w.player.target = gc.id;
    g.hud.update(0.2);
    const bar = document.querySelector<HTMLElement>('#tframe .tcast')!;
    const frame = document.querySelector<HTMLElement>('#tframe')!;
    return {
      id: gc.id,
      on: bar.classList.contains('on'),
      shot: bar.classList.contains('shot'),
      name: bar.querySelector('em')!.textContent,
      spell: getComputedStyle(bar.querySelector('.mark.spell')!).display,
      bow: getComputedStyle(bar.querySelector('.mark.bow')!).display,
      width: parseFloat((bar.querySelector('i') as HTMLElement).style.width),
      frame: frame.style.display,
    };
  });
  expect(mend.frame).toBe('block');
  expect(mend.on).toBe(true);
  expect(mend.shot).toBe(false);
  expect(mend.name).toBe('Dark mending');
  expect(mend.spell).not.toBe('none');
  expect(mend.bow).toBe('none');
  expect(mend.width).toBeCloseTo(40, 0);

  const cleared = await page.evaluate((id) => {
    const g = (window as any).game;
    const w = g.world;
    const gc = w.get(id);
    w.interrupt(gc, 'stop');
    g.hud.update(0.2);
    const off = !document.querySelector('#tframe .tcast')!.classList.contains('on');
    const now = w.t;
    gc.cast = { ab: 'dark_mend', start: now - 2, end: now, target: gc.id, focus: false };
    g.hud.update(0.2);
    const back = document.querySelector('#tframe .tcast')!.classList.contains('on');
    gc.abilities = [];
    w.run(0.05);
    g.hud.update(0.2);
    const done = !document.querySelector('#tframe .tcast')!.classList.contains('on') && gc.cast == null;
    const other = w.list.find((e: any) => e.kind === 'npc' && e !== gc);
    w.player.target = other.id;
    g.hud.update(0.2);
    const switched = !document.querySelector('#tframe .tcast')!.classList.contains('on');
    w.player.target = null;
    g.hud.update(0.2);
    const clearedTarget = document.querySelector<HTMLElement>('#tframe')!.style.display === 'none';
    return { off, back, done, switched, clearedTarget };
  }, mend.id);
  expect(cleared.off).toBe(true);
  expect(cleared.back).toBe(true);
  expect(cleared.done).toBe(true);
  expect(cleared.switched).toBe(true);
  expect(cleared.clearedTarget).toBe(true);

  const hidden = await page.evaluate((id) => {
    const g = (window as any).game;
    const w = g.world;
    const gc = w.get(id);
    gc.dead = false;
    gc.hp = gc.maxHp;
    gc.stealthed = true;
    gc.x = w.player.x + 80;
    gc.z = w.player.z;
    gc.cast = { ab: 'dark_mend', start: w.t, end: w.t + 2.5, target: gc.id, focus: false };
    w.player.target = gc.id;
    g.hud.update(0.2);
    const unseen = !document.querySelector('#tframe .tcast')!.classList.contains('on');
    const stillTargeted = w.player.target === gc.id;
    w.run(0.05);
    g.hud.update(0.2);
    return { unseen, stillTargeted, lost: w.player.target == null, frame: document.querySelector<HTMLElement>('#tframe')!.style.display };
  }, mend.id);
  expect(hidden.unseen).toBe(true);
  expect(hidden.stillTargeted).toBe(true);
  expect(hidden.lost).toBe(true);
  expect(hidden.frame).toBe('none');

  const both = await page.evaluate((id) => {
    const g = (window as any).game;
    const w = g.world;
    const gc = w.get(id);
    w.kill(gc, w.player);
    gc.cast = null;
    w.player.target = gc.id;
    g.hud.update(0.2);
    const deadBar = document.querySelector('#tframe .tcast')!.classList.contains('on');
    const archer = w.makeCombatant('soldier', 'yeoman', 1, 12, w.player.x + 8, w.player.z, 'Hostile Yeoman');
    w.add(archer);
    const now = w.t;
    archer.cast = { ab: 'aimed_shot', start: now - 1.3, end: now + 1.3, target: w.player.id, focus: false };
    archer.effects = [{ type: 'buff', name: 'Marked', until: now + 20, start: now, value: 1, stat: 'dmg', src: archer.id }];
    w.player.cast = { ab: 'smite', start: now - 0.5, end: now + 1.7, target: archer.id, focus: false };
    w.player.target = archer.id;
    g.hud.update(0.2);
    const box = (sel: string) => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, display: getComputedStyle(document.querySelector(sel)!).display };
    };
    const bar = document.querySelector<HTMLElement>('#tframe .tcast')!;
    return {
      deadBar,
      name: bar.querySelector('em')!.textContent,
      shot: bar.classList.contains('shot'),
      bow: getComputedStyle(bar.querySelector('.mark.bow')!).display,
      spell: getComputedStyle(bar.querySelector('.mark.spell')!).display,
      width: parseFloat((bar.querySelector('i') as HTMLElement).style.width),
      player: document.querySelector('#castbar span')!.textContent,
      tcast: box('#tframe .tcast'),
      hp: box('#tframe .hp'),
      buffs: box('#tframe .buffs'),
      mine: box('#castbar'),
    };
  }, mend.id);
  expect(both.deadBar).toBe(false);
  expect(both.name).toBe('Aimed Shot');
  expect(both.shot).toBe(true);
  expect(both.bow).not.toBe('none');
  expect(both.spell).toBe('none');
  expect(both.width).toBeCloseTo(50, 0);
  expect(both.player).toBe('Smite');
  expect(crosses(both.tcast, both.hp)).toBe(false);
  expect(crosses(both.tcast, both.buffs)).toBe(false);
  expect(crosses(both.tcast, both.mine)).toBe(false);
  expect(both.tcast.top).toBeGreaterThanOrEqual(both.hp.bottom - 1);
  expect(both.tcast.bottom).toBeLessThanOrEqual(both.buffs.top + 1);
  expect(both.mine.bottom).toBeLessThan(800);
  expect(both.tcast.right).toBeLessThan(600);
});

test('the larger enemy cast bar reads clearly, counts down and keeps clear of the rest', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  await page.evaluate(() => (window as any).game.panels.show('menu'));
  await page.locator('select[data-c="castBar"]').selectOption('large');
  await page.locator('[data-s="castTime"]').check();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('realmfall.settings')!))).toMatchObject({ castBar: 'large', castTime: true });
  await page.evaluate(() => (window as any).game.panels.close('menu'));

  const look = (sizes: { w: number; h: number }) => page.evaluate(({ w: vw }) => {
    const g = (window as any).game;
    const w = g.world;
    let archer = w.list.find((e: any) => e.name === 'Hostile Yeoman');
    if (!archer) {
      archer = w.makeCombatant('soldier', 'yeoman', 1, 12, w.player.x + 8, w.player.z, 'Hostile Yeoman');
      archer.effects = [{ type: 'buff', name: 'Marked', until: w.t + 600, start: w.t, value: 1, stat: 'dmg', src: archer.id }];
      w.add(archer);
    }
    const now = w.t;
    archer.cast = { ab: 'aimed_shot', start: now - 1.3, end: now + 1.3, target: w.player.id, focus: false };
    w.player.cast = { ab: 'smite', start: now - 0.5, end: now + 1.7, target: archer.id, focus: false };
    w.player.target = archer.id;
    g.hud.update(0.2);
    const box = (sel: string) => {
      const r = document.querySelector(sel)!.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const bar = document.querySelector<HTMLElement>('#tframe .tcast')!;
    const fill = bar.querySelector<HTMLElement>('i')!;
    const em = bar.querySelector<HTMLElement>('em')!;
    return {
      vw,
      id: archer.id,
      label: em.textContent,
      clipped: em.scrollWidth > em.clientWidth + 1,
      left: bar.querySelector('.left')!.textContent,
      height: bar.getBoundingClientRect().height,
      arrow: getComputedStyle(fill).clipPath,
      width: parseFloat(fill.style.width),
      tcast: box('#tframe .tcast'), hp: box('#tframe .hp'), buffs: box('#tframe .buffs'), mine: box('#castbar'), frame: box('#tframe'),
    };
  }, sizes);

  for (const size of [{ w: 1280, h: 800 }, { w: 640, h: 480 }]) {
    await page.setViewportSize({ width: size.w, height: size.h });
    const r = await look(size);
    expect(r.label).toBe('Shot: Aimed Shot');
    expect(r.clipped).toBe(false);
    expect(r.left).toBe('1.3');
    expect(r.height).toBeGreaterThanOrEqual(24);
    expect(r.arrow).toContain('polygon');
    expect(r.width).toBeCloseTo(50, 0);
    expect(crosses(r.tcast, r.hp)).toBe(false);
    expect(crosses(r.tcast, r.buffs)).toBe(false);
    expect(crosses(r.tcast, r.mine)).toBe(false);
    expect(r.frame.right).toBeLessThanOrEqual(size.w);
  }

  // high contrast keeps the same timing, and an interruption clears it at once
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(() => (window as any).game.panels.show('menu'));
  await page.locator('select[data-c="castBar"]').selectOption('contrast');
  await page.evaluate(() => (window as any).game.panels.close('menu'));
  const contrast = await look({ w: 1280, h: 800 });
  expect(contrast.label).toBe('Shot: Aimed Shot');
  expect(contrast.left).toBe('1.3');
  expect(await page.evaluate(() => document.querySelector('#tframe')!.classList.contains('cast-contrast'))).toBe(true);
  const cleared = await page.evaluate((id) => {
    const g = (window as any).game;
    const w = g.world, a = w.get(id);
    w.interrupt(a, 'stop');
    g.hud.update(0.2);
    const off = !document.querySelector('#tframe .tcast')!.classList.contains('on');
    // nor does a hidden archer show one
    a.cast = { ab: 'aimed_shot', start: w.t - 1, end: w.t + 1, target: w.player.id, focus: false };
    a.stealthed = true;
    a.x = w.player.x + 30;
    g.hud.update(0.2);
    return { off, hidden: !document.querySelector('#tframe .tcast')!.classList.contains('on') };
  }, contrast.id);
  expect(cleared).toEqual({ off: true, hidden: true });
});

test('a cast the hero breaks stays on the target frame a moment, marked as broken', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const broken = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    const proto = w.list.find((e: any) => e.mob?.id === 'grave_caller');
    if (!proto) throw new Error('no grave caller');
    const gc = w.makeMob(proto.mob, 12, w.player.x + 6, w.player.z);
    gc.stealthed = false;
    w.add(gc);
    const now = w.t;
    gc.cast = { ab: 'dark_mend', start: now - 1, end: now + 1.5, target: gc.id, focus: false };
    w.player.target = gc.id;
    g.hud.update(0.2);
    const bar = document.querySelector<HTMLElement>('#tframe .tcast')!;
    const from = w.events.length;
    w.interrupt(gc, 'You are interrupted!', w.player);
    // (the HUD moves the log into the chat, and drops a floater over a mob the scene has yet to draw: read both first)
    const log = w.logs.filter((l: any) => l.text.startsWith('You interrupt')).map((l: any) => l.text);
    g.hud.handle(w.events.splice(from));
    const floater = [...document.querySelectorAll('#floaters .fl.interrupt')].map((e) => e.textContent);
    g.hud.update(0.2);
    return {
      on: bar.classList.contains('on'),
      broke: bar.classList.contains('broke'),
      name: bar.querySelector('em')!.textContent,
      width: parseFloat((bar.querySelector('i') as HTMLElement).style.width),
      floater,
      log,
    };
  });
  expect(broken.on).toBe(true);
  expect(broken.broke).toBe(true);
  expect(broken.name).toBe('Interrupted · Dark mending');
  expect(broken.width).toBeCloseTo(40, 0);
  expect(broken.floater).toContain('Interrupted!');
  expect(broken.log).toEqual(["You interrupt the grave caller's dark mending."]);

  // a moment later (a second and a half of game time, which runs slowly here) the frame lets it go
  await page.waitForFunction(() => {
    const g = (window as any).game;
    g.hud.update(0.05);
    return !document.querySelector('#tframe .tcast')!.classList.contains('broke');
  }, null, { timeout: 20_000, polling: 250 });
});
