import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 800, height: 600 } });

test('Space faces the target and stops auto-run, J jumps, Num Lock auto-runs', async ({ page }) => {
  await page.goto('/?autostart&class=wizard');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const turned = await page.evaluate(() => {
    const { world: w } = (window as any).game;
    const p = w.player;
    const t = w.list.find((e: any) => e.kind === 'npc' && e.realm === p.realm);
    p.target = t.id;
    p.facing = Math.atan2(t.z - p.z, t.x - p.x) + Math.PI;
    return t.id;
  });
  expect(turned).toBeTruthy();
  await page.keyboard.press('NumLock');
  await expect.poll(() => page.evaluate(() => (window as any).game.controls.autorun)).toBe(true);
  await page.keyboard.press('Space');
  const r = await page.evaluate(() => {
    const { world: w, controls } = (window as any).game;
    const p = w.player, t = w.get(p.target);
    let d = Math.atan2(t.z - p.z, t.x - p.x) - p.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    return { off: Math.abs(d), autorun: controls.autorun };
  });
  expect(r.autorun).toBe(false);
  expect(r.off).toBeLessThan(0.3);
  await page.keyboard.down('KeyJ');
  await expect.poll(() => page.evaluate(() => (window as any).game.world.player.vy), { timeout: 10_000 }).toBeGreaterThan(0);
  await page.keyboard.up('KeyJ');
});

test('underground the camera stays close and level, and the outdoor view comes back on leaving', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=15');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const cam = () => page.evaluate(() => { const c = (window as any).game.controls; return { d: c.distance, p: c.pitch }; });
  await page.evaluate(() => { const c = (window as any).game.controls; c.distance = 34; c.pitch = 1.3; });
  expect(await page.evaluate(() => (window as any).game.world.enterDungeon('barrowdeep'))).toBeNull();
  await expect.poll(async () => (await cam()).d).toBeLessThanOrEqual(17);
  expect((await cam()).p).toBeLessThanOrEqual(0.95);
  // zooming out further stops at the limit
  await page.mouse.move(400, 300);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 200);
  await expect.poll(async () => (await cam()).d).toBeLessThanOrEqual(17);
  expect(await page.evaluate(() => { const w = (window as any).game.world; w.player.lastCombat = -99; return w.leaveDungeon(); })).toBeNull();
  // The outdoor distance comes back on the next drawn frame. Software WebGL can take a while to draw one.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(undefined)))));
  await expect.poll(async () => (await cam()).d, { timeout: 20_000 }).toBe(34);
  expect((await cam()).p).toBeCloseTo(1.3);
});

test('a dungeon starts dark beyond the first rooms and opens up as the hero sees into it', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=15');
  await page.waitForFunction(() => (window as any).game?.world.player);
  expect(await page.evaluate(() => (window as any).game.world.enterDungeon('barrowdeep'))).toBeNull();
  await page.waitForFunction(() => (window as any).game.renderer.explored);
  const boss = () => page.evaluate(() => {
    const { world: w, renderer: r } = (window as any).game;
    const b = w.list.find((e: any) => e.rank === 'boss');
    return { covered: r.dungeons.covered(b.x, b.z), seen: r.explored.seen.filter(Boolean).length, rooms: r.explored.seen.length, x: b.x, z: b.z };
  });
  const start = await boss();
  expect(start.covered).toBe(true);
  expect(start.seen).toBeLessThan(start.rooms / 2);
  await page.evaluate(({ x, z }) => { const p = (window as any).game.world.player; p.x = x - 12; p.z = z; }, start);
  await expect.poll(async () => (await boss()).covered).toBe(false);
});

test('a hotbar slot marks why it cannot fire and says so in its tooltip, clearing when it can', async ({ page }) => {
  await page.goto('/?autostart&class=wizard&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const setup = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world, p = w.player;
    const slot = w.char.hotbar.indexOf('fire_bolt');
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named);
    const m = w.add(w.makeMob(proto.mob, p.level, p.x + 50, p.z));
    m.ai.mode = 'idle';
    p.target = m.id;
    g.hud.update(0.2);
    return { slot, id: m.id };
  });
  expect(setup.slot).toBeGreaterThanOrEqual(0);
  const slot = page.locator('#hotbar .slot').nth(setup.slot);
  const state = () => page.evaluate((i) => {
    const s = document.querySelectorAll<HTMLElement>('#hotbar .slot')[i];
    const tip = document.querySelector<HTMLElement>('#tip')!;
    return { mark: s.querySelector<HTMLElement>('.why')!.dataset.k, label: s.getAttribute('aria-label'), tip: tip.style.display === 'none' ? '' : tip.querySelector('.whytip')?.textContent ?? '' };
  }, setup.slot);
  await expect.poll(async () => (await state()).mark).toBe('range');
  expect((await state()).label).toMatch(/^Fire Bolt: Your target is too far away! Move closer: \d+ m away, range 34 m\.$/);
  await slot.hover();
  await expect.poll(async () => (await state()).tip).toMatch(/too far away/);
  // the wolf comes within range: the mark and the tooltip's reason go on the next update
  await page.evaluate((id) => {
    const g = (window as any).game;
    const w = g.world, m = w.get(id);
    m.x = w.player.x + 12;
    g.hud.update(0.2);
  }, setup.id);
  const near = await state();
  expect(near.mark).toBe('');
  expect(near.label).toBe('Fire Bolt');
  expect(near.tip).toBe('');
  // pressing a ready slot by its key casts, with no error in the log
  const errors = await page.evaluate(() => (window as any).game.world.logs.filter((l: any) => l.kind === 'error').length);
  await page.mouse.move(5, 5);
  await page.keyboard.press(String((setup.slot + 1) % 10));
  await expect.poll(() => page.evaluate(() => (window as any).game.world.player.cast?.ab ?? null)).toBe('fire_bolt');
  expect(await page.evaluate(() => (window as any).game.world.logs.filter((l: any) => l.kind === 'error').length)).toBe(errors);
});

test('screenshot mode clears the screen, frames the shot without moving the hero, and gives way and puts everything back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const state = () => page.evaluate(() => {
    const g = (window as any).game, p = g.world.player;
    return {
      on: g.photo.active, body: document.body.classList.contains('photo'), clean: g.renderer.clean,
      hud: getComputedStyle(document.getElementById('hud')!).display, panels: getComputedStyle(document.getElementById('panels')!).display,
      open: [...g.panels.open], view: g.controls.view(), fov: g.renderer.camera.fov, hint: !!document.getElementById('photohint'),
      at: [p.x, p.z], facing: p.facing,
    };
  });
  // a window open before: it goes with everything else and comes back as it was
  await page.keyboard.press('i');
  const before = await state();
  expect(before).toMatchObject({ on: false, body: false, clean: false, hud: 'block', open: ['bag'] });

  await page.keyboard.press('p');
  let s = await state();
  expect(s).toMatchObject({ on: true, body: true, clean: true, hud: 'none', panels: 'none', open: ['bag'], hint: true });
  await expect(page.locator('#photohint')).toContainText('Esc');
  // framing: the hint goes at once, the hero stays put, the view shifts no more than allowed
  await page.keyboard.down('d');
  await page.waitForTimeout(1500);
  await page.keyboard.up('d');
  await page.keyboard.press(']');
  await page.mouse.move(640, 400);
  await page.mouse.wheel(0, -400);
  s = await state();
  expect(s.hint).toBe(false);
  expect(s.at).toEqual(before.at);
  expect(s.facing).toBe(before.facing);
  expect(s.fov).toBe(before.fov + 5);
  const shift = await page.evaluate(() => (window as any).game.controls.photo);
  expect(shift.right).toBeGreaterThan(0.5);
  expect(Math.hypot(shift.right, shift.fwd)).toBeLessThanOrEqual(2.5 + 1e-9);
  // other keys do nothing: no hotbar, no window, no target
  await page.keyboard.press('Tab');
  await page.keyboard.press('c');
  expect(await page.evaluate(() => (window as any).game.world.player.target)).toBeNull();
  // a resize keeps the mode, Escape always leaves it, and all comes back
  await page.setViewportSize({ width: 1000, height: 700 });
  expect((await state()).on).toBe(true);
  await page.keyboard.press('Escape');
  s = await state();
  expect(s).toMatchObject({ on: false, body: false, clean: false, hud: 'block', open: ['bag'], fov: before.fov, view: before.view });
  await page.setViewportSize({ width: 1280, height: 800 });

  // many toggles leave nothing behind
  for (let i = 0; i < 6; i++) await page.keyboard.press('p');
  expect(await state()).toMatchObject({ on: false, body: false, clean: false, open: ['bag'] });
  expect(await page.locator('#photohint').count()).toBe(0);

  // a blow ends it, and says so
  await page.keyboard.press('p');
  expect((await state()).on).toBe(true);
  const why = await page.evaluate(async () => {
    const g = (window as any).game, w = g.world, p = w.player;
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named);
    const m = w.add(w.makeMob(proto.mob, p.level, p.x + 60, p.z));
    m.ai.mode = 'idle';
    w.damage(p, m, 5, 'melee', false, 'hit');
    await new Promise((r) => setTimeout(r, 400));
    w.remove(m);
    return { on: g.photo.active, line: g.hud.root.querySelector('#log .lines')!.textContent };
  });
  expect(why.on).toBe(false);
  expect(why.line).toContain('You are hurt. The view comes back.');
  // in a fight it won't start
  await page.keyboard.press('p');
  expect((await state()).on).toBe(false);
  await expect(page.locator('#log .lines')).toContainText('Not in the middle of a fight.');

  // from the menu, after the fight; and leaving for the title puts everything back
  await page.evaluate(() => { const w = (window as any).game.world; w.player.lastCombat = w.t - 20; });
  await page.keyboard.press('Escape'); // closes the backpack
  await page.keyboard.press('Escape'); // the menu
  await page.click('[data-m="photo"]');
  expect(await state()).toMatchObject({ on: true, open: [] });
  await page.evaluate(() => (window as any).game.quit());
  expect(await page.evaluate(() => ({ on: (window as any).game.photo.active, body: document.body.classList.contains('photo'), clean: (window as any).game.renderer.clean }))).toEqual({ on: false, body: false, clean: false });
});

test('a hotbar skill that would wake a mesmerized enemy wears a cracked moon and a count, and names them', async ({ page }) => {
  await page.goto('/?autostart&class=wizard&level=16&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const slots = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world, p = w.player, ch = w.char;
    // hold the world still, so the sleepers stay where they are put
    w.step = () => {};
    w.run = () => {};
    if (!ch.hotbar.includes('flame_ring')) ch.hotbar[8] = 'flame_ring';
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named && e.rank !== 'boss' && e.rank !== 'mini');
    const a = w.add(w.makeMob(proto.mob, p.level, p.x + 4, p.z));
    const b = w.add(w.makeMob(proto.mob, p.level, p.x - 5, p.z + 2));
    for (const m of [a, b]) w.addEffect(m, p, { type: 'mez', dur: 60 });
    p.target = a.id;
    w.rebuildGrid();
    w.t += 0.3;
    g.hud.update(0.2);
    return { bolt: ch.hotbar.indexOf('fire_bolt'), ring: ch.hotbar.indexOf('flame_ring') };
  });
  expect(slots.bolt).toBeGreaterThanOrEqual(0);
  const badge = (i: number) => page.evaluate((i) => {
    const s = document.querySelectorAll<HTMLElement>('#hotbar .slot')[i];
    const b = s.querySelector<HTMLElement>('.wake')!;
    return { shown: getComputedStyle(b).display !== 'none', n: b.textContent, label: s.getAttribute('aria-label') };
  }, i);
  expect(await badge(slots.bolt)).toEqual({ shown: true, n: '1', label: expect.stringMatching(/^Fire Bolt: Will wake 1 mesmerized enemy: the .+\.$/) });
  expect(await badge(slots.ring)).toMatchObject({ shown: true, n: '2', label: expect.stringMatching(/^Flame Ring: Will wake 2 mesmerized enemies: 2 .+\.$/) });
  await page.locator('#hotbar .slot').nth(slots.ring).hover();
  await expect(page.locator('#tip .whytip.wake')).toHaveText(/^Will wake 2 mesmerized enemies/);
  // a step out of the ring's reach clears its warning; the bolt still names its target
  await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    w.player.x -= 14;
    w.rebuildGrid();
    w.t += 0.3;
    g.hud.update(0.2);
  });
  expect(await badge(slots.ring)).toEqual({ shown: false, n: '', label: 'Flame Ring' });
  expect((await badge(slots.bolt)).n).toBe('1');
  // the warning never stands in the way of a deliberate cast
  await page.mouse.move(5, 5);
  await page.keyboard.press(String((slots.bolt + 1) % 10));
  await expect.poll(() => page.evaluate(() => (window as any).game.world.player.cast?.ab ?? null)).toBe('fire_bolt');
});

test('a positional style wears a chevron once it would land, and the angle mark until then', async ({ page }) => {
  await page.goto('/?autostart&class=cutthroat&realm=0&level=12&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const setup = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world, p = w.player;
    // whatever this build has learned, give it Flank Cut in the first free slot
    if (!p.abilities.includes('flank_cut')) p.abilities.push('flank_cut');
    if (!w.char.hotbar.includes('flank_cut')) w.char.hotbar[w.char.hotbar.indexOf(null)] = 'flank_cut';
    const slot = w.char.hotbar.indexOf('flank_cut');
    const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named);
    const m = w.add(w.makeMob(proto.mob, p.level, p.x + p.radius + 1.2, p.z));
    m.ai.mode = 'idle';
    m.hp = m.maxHp = 1e6;
    m.target = p.id;
    m.facing = Math.atan2(p.z - m.z, p.x - m.x);
    p.target = m.id;
    p.endu = 100;
    w.step = () => {}; w.run = () => {};
    g.hud.update(0.2);
    return { slot, id: m.id };
  });
  expect(setup.slot).toBeGreaterThanOrEqual(0);
  const slot = page.locator('#hotbar .slot').nth(setup.slot);
  const state = () => page.evaluate((i) => {
    const s = document.querySelectorAll<HTMLElement>('#hotbar .slot')[i];
    const tip = document.querySelector<HTMLElement>('#tip')!;
    return { mark: s.querySelector<HTMLElement>('.why')!.dataset.k, label: s.getAttribute('aria-label'), glow: s.classList.contains('active'), tip: tip.style.display === 'none' ? '' : tip.querySelector('.whytip')?.textContent ?? '' };
  }, setup.slot);
  // face to face with a target that is fighting the hero: the angle mark, and no glow
  await expect.poll(async () => (await state()).mark).toBe('position');
  expect((await state()).glow).toBe(false);
  await slot.hover();
  await expect.poll(async () => (await state()).tip).toMatch(/beside or behind/);
  // it turns away: the chevron, the glow, and the tooltip says so
  const turn = (by: number) => page.evaluate(([id, by]) => {
    const g = (window as any).game;
    const m = g.world.get(id);
    m.facing += by;
    g.hud.update(0.2);
  }, [setup.id, by] as const);
  await turn(Math.PI / 2);
  const flank = await state();
  expect(flank.mark).toBe('flank');
  expect(flank.glow).toBe(true);
  expect(flank.label).toBe('Flank Cut: In position: you are at your target’s side or back.');
  expect(flank.tip).toBe('In position: you are at your target’s side or back.');
  // out of endurance the chevron gives way to the reason, though the angle still holds
  await page.evaluate(() => { const g = (window as any).game; g.world.player.endu = 0; g.hud.update(0.2); });
  expect(await state()).toMatchObject({ mark: 'resource', glow: false });
  await page.evaluate(() => { const g = (window as any).game; g.world.player.endu = 100; g.hud.update(0.2); });
  expect((await state()).mark).toBe('flank');
  // showing it moves and turns no one
  const pose = () => page.evaluate((id) => { const w = (window as any).game.world, p = w.player, m = w.get(id); return [p.x, p.z, p.facing, m.x, m.z, m.facing]; }, setup.id);
  const still = await pose();
  await page.evaluate(() => { const g = (window as any).game; for (let k = 0; k < 5; k++) g.hud.update(0.2); });
  expect(await pose()).toEqual(still);
  // its key queues the style, with no error
  const errors = await page.evaluate(() => (window as any).game.world.logs.filter((l: any) => l.kind === 'error').length);
  await page.mouse.move(5, 5);
  await page.keyboard.press(String((setup.slot + 1) % 10));
  await expect.poll(() => page.evaluate(() => (window as any).game.world.player.queuedStyle)).toBe('flank_cut');
  expect(await page.evaluate(() => (window as any).game.world.logs.filter((l: any) => l.kind === 'error').length)).toBe(errors);
  // the target dies: no chevron, no glow
  await page.evaluate((id) => { const g = (window as any).game; g.world.get(id).dead = true; g.hud.update(0.2); }, setup.id);
  expect(await state()).toMatchObject({ glow: false });
  expect((await state()).mark).not.toBe('flank');
});

test('a reactive style drains its rim, and a sword or axe chain link counts to the next swing and finishes with a flourish', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [cls, first, link, fin] of [['warden', 'slash', 'backhand', 'executioner'], ['huskarl', 'cleave', 'gash', 'skullsplitter']]) {
    await page.goto(`/?autostart&class=${cls}&realm=0&level=15&seed=7`);
    await page.waitForFunction(() => (window as any).game?.world.player);
    const slots = await page.evaluate(([link, fin]) => {
      const g = (window as any).game;
      const w = g.world, p = w.player;
      for (const id of [link, fin, 'shield_slam']) {
        if (!p.abilities.includes(id)) p.abilities.push(id);
        if (!w.char.hotbar.includes(id)) w.char.hotbar[w.char.hotbar.indexOf(null)] = id;
      }
      const proto = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.named);
      const m = w.add(w.makeMob(proto.mob, p.level, p.x + p.radius + 1.2, p.z));
      m.ai.mode = 'idle';
      m.hp = m.maxHp = 1e6;
      m.facing = Math.atan2(p.z - m.z, p.x - m.x);
      p.facing = Math.atan2(m.z - p.z, m.x - p.x);
      p.target = m.id;
      p.endu = 100;
      w.step = () => {}; w.run = () => {};
      g.hud.update(0.2);
      return { link: w.char.hotbar.indexOf(link), fin: w.char.hotbar.indexOf(fin), slam: w.char.hotbar.indexOf('shield_slam'), foe: m.id };
    }, [link, fin]);
    const slot = (i: number) => page.locator('#hotbar .slot').nth(i);
    const read = (i: number) => page.evaluate((i) => {
      const s = document.querySelectorAll<HTMLElement>('#hotbar .slot')[i];
      return { window: s.classList.contains('window'), chained: s.classList.contains('chained'), n: s.querySelector('.n')!.textContent, left: s.style.getPropertyValue('--left'), label: s.getAttribute('aria-label') ?? '' };
    }, i);

    // the opener landed: while attacking, the link counts down to the swing; it has no clock of its own
    await page.evaluate((first) => {
      const g = (window as any).game, w = g.world, p = w.player;
      p.lastStyle = { id: first, t: w.t };
      p.attacking = true;
      p.swingAt = w.t + 1.5;
      g.hud.update(0.2);
    }, first);
    expect(await read(slots.link)).toMatchObject({ chained: true, window: false, n: '1.5' });
    expect((await read(slots.link)).label).toContain('open now');
    await slot(slots.link).hover();
    await expect(page.locator('#tip .whytip.window')).toContainText(/landed: .+ is open for your next swing, in 1\.5 s/);
    await page.evaluate(() => { const g = (window as any).game, p = g.world.player; p.attacking = false; g.hud.update(0.2); });
    expect(await read(slots.link)).toMatchObject({ chained: true, n: '' });
    await expect(page.locator('#tip .whytip.window')).toContainText('Queue it before you attack again');

    // a block opens Shield Slam: the rim drains with its five seconds, and is gone after them
    await page.evaluate(() => { const g = (window as any).game, w = g.world; w.player.lastDefense = { kind: 'block', t: w.t - 2.5 }; g.hud.update(0.2); });
    const slam = await read(slots.slam);
    expect(slam).toMatchObject({ window: true, n: '2.5' });
    expect(+slam.left).toBeCloseTo(0.5, 2);
    await page.evaluate(() => { const g = (window as any).game, w = g.world; w.t += 2.6; g.hud.update(0.2); });
    expect(await read(slots.slam)).toMatchObject({ window: false });

    // the link lands, then the finisher: a word over the target, once, for the one that landed
    const floats = await page.evaluate(([link, fin, foe]) => {
      const g = (window as any).game, w = g.world, p = w.player, m = w.get(foe);
      const swing = (style: string | null) => { p.queuedStyle = style; w.swing(p, m, false); };
      const roll = w.rng.chance;
      w.rng.chance = () => false;
      p.lastStyle = null;
      swing(link === 'backhand' ? 'slash' : 'cleave');
      swing(link);
      const before = w.events.length;
      swing(fin);
      w.rng.chance = roll;
      const landed = w.events.slice(before).some((e: any) => e.type === 'dmg' && e.src === p.id && e.result === 'hit');
      return { landed, last: p.lastStyle?.id };
    }, [link, fin, slots.foe] as const);
    expect(floats).toEqual({ landed: true, last: fin });
    await expect(page.locator('#floaters .fl.finish')).toHaveCount(1);
    await expect(page.locator('#floaters .fl.finish')).toHaveText('Chain complete!');
  }
});
