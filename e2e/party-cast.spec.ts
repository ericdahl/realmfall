import { test, expect } from '@playwright/test';

/**
 * Drives a hired company through the party-frame cast line: the actual Mend
 * recipient, a bar only while a spell or shot is timing, and a hidden enemy
 * whose name stays off the frame.
 */
test('a companion frame shows whom they are casting at', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=10&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const opened = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    w.char.copper = 100000;
    for (const role of ['healer', 'caster', 'archer']) {
      const why = w.hire(role, 0);
      if (why) throw new Error(why);
    }
    const comps = w.companions().sort((a: any, b: any) => a.slot - b.slot);
    const [healer, caster, archer] = comps;
    for (const c of comps) { c.x = w.player.x; c.z = w.player.z; c.power = c.maxPower; c.endu = 100; }
    w.player.hp = Math.round(w.player.maxHp * 0.5);
    archer.hp = Math.round(archer.maxHp * 0.4);
    const why = w.useAbility(healer, 'mend', archer.id);
    g.hud.update(0.2);
    const line = document.querySelector<HTMLElement>(`#party .pm[data-id="${healer.id}"] .pmcast`);
    return {
      why,
      label: line?.querySelector('span')?.textContent ?? '',
      on: line?.classList.contains('on') ?? false,
      heal: line?.classList.contains('heal') ?? false,
      width: parseFloat((line?.querySelector('i') as HTMLElement | null)?.style.width ?? '0'),
      archer: archer.name,
      ids: { healer: healer.id, caster: caster.id, archer: archer.id },
    };
  });
  expect(opened.why, 'mend should start').toBeNull();
  expect(opened.label).toBe(`Mend → ${opened.archer}`);
  expect(opened.on).toBe(true);
  expect(opened.heal).toBe(true);
  expect(opened.width).toBeGreaterThanOrEqual(0);
  expect(opened.width).toBeLessThan(15);

  const switched = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    const healer = w.get(ids.healer);
    const before = parseFloat((document.querySelector(`#party .pm[data-id="${ids.healer}"] .pmcast i`) as HTMLElement).style.width);
    w.run(0.5);
    g.hud.update(0.2);
    const mid = parseFloat((document.querySelector(`#party .pm[data-id="${ids.healer}"] .pmcast i`) as HTMLElement).style.width);
    const still = document.querySelector(`#party .pm[data-id="${ids.healer}"] .pmcast span`)?.textContent;
    w.interrupt(healer, 'stop');
    g.hud.update(0.2);
    const cleared = document.querySelector<HTMLElement>(`#party .pm[data-id="${ids.healer}"] .pmcast`)!.classList.contains('on');
    const castCleared = healer.cast == null;
    const why = w.useAbility(healer, 'mend', w.player.id);
    g.hud.update(0.2);
    const you = document.querySelector(`#party .pm[data-id="${ids.healer}"] .pmcast span`)?.textContent;
    return { before, mid, still, cleared, castCleared, why, you, archer: w.get(ids.archer).name };
  }, opened.ids);
  expect(switched.mid).toBeGreaterThan(switched.before);
  expect(switched.still).toBe(`Mend → ${switched.archer}`);
  expect(switched.cleared).toBe(false);
  expect(switched.castCleared).toBe(true);
  expect(switched.why).toBeNull();
  expect(switched.you).toBe('Mend → You');

  const finished = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    for (const e of [w.player, ...w.companions()]) e.hp = e.maxHp;
    const healer = w.get(ids.healer);
    if (healer.cast) healer.cast.end = w.t;
    w.run(0.05);
    g.hud.update(0.2);
    const line = document.querySelector<HTMLElement>(`#party .pm[data-id="${ids.healer}"] .pmcast`)!;
    return { cast: w.get(ids.healer).cast, on: line.classList.contains('on') };
  }, opened.ids);
  expect(finished.cast).toBeNull();
  expect(finished.on).toBe(false);

  const hostile = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    const caster = w.get(ids.caster);
    const sample = w.list.find((e: any) => e.kind === 'mob' && e.mob && !e.mob.lurks);
    if (!sample) throw new Error('no mob to cast at');
    const mob = w.makeMob(sample.mob, 8, w.player.x + 6, w.player.z);
    mob.stealthed = false;
    w.add(mob);
    caster.x = w.player.x;
    caster.z = w.player.z;
    caster.power = caster.maxPower;
    const spell = caster.abilities.includes('fire_bolt') ? 'fire_bolt' : caster.abilities.find((id: string) => id.endsWith('_bolt') || id === 'smite' || id === 'sting');
    const why = w.useAbility(caster, spell, mob.id);
    g.hud.update(0.2);
    const line = document.querySelector<HTMLElement>(`#party .pm[data-id="${ids.caster}"] .pmcast`)!;
    const shown = {
      why,
      spell,
      label: line.querySelector('span')!.textContent,
      on: line.classList.contains('on'),
      notime: line.classList.contains('notime'),
      width: parseFloat((line.querySelector('i') as HTMLElement).style.width),
      name: mob.name,
    };
    w.interrupt(caster, 'stop');
    const instantId = ['flame_ring', 'focus', 'frost_nova', 'arcane_shield', 'blessing'].find((id) => caster.abilities.includes(id));
    const instantWhy = instantId ? w.useAbility(caster, instantId, mob.id) : 'no instant';
    g.hud.update(0.2);
    const afterInstant = line.classList.contains('on');
    mob.stealthed = true;
    mob.x = w.player.x + 80;
    mob.z = w.player.z;
    caster.cast = { ab: spell, start: w.t, end: w.t + 2.5, target: mob.id, focus: false };
    g.hud.update(0.2);
    const hidden = line.querySelector('span')!.textContent ?? '';
    const hiddenSees = w.canSee(w.player, mob);
    w.remove(mob);
    caster.cast = null;
    g.hud.update(0.2);
    return { ...shown, instantId, instantWhy, afterInstant, hidden, hiddenSees };
  }, opened.ids);
  expect(hostile.why, hostile.spell).toBeNull();
  expect(hostile.label).toContain('→');
  expect(hostile.label!.toLowerCase()).toContain(hostile.name);
  expect(hostile.on).toBe(true);
  expect(hostile.notime).toBe(false);
  expect(hostile.width).toBeGreaterThanOrEqual(0);
  expect(hostile.instantWhy, hostile.instantId).toBeNull();
  expect(hostile.afterInstant).toBe(false);
  expect(hostile.hiddenSees).toBe(false);
  expect(hostile.hidden.toLowerCase()).not.toContain(hostile.name);
  expect(hostile.hidden).not.toContain('→');

  const fallen = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    const healer = w.get(ids.healer);
    healer.hp = Math.round(healer.maxHp * 0.5);
    w.player.hp = Math.round(w.player.maxHp * 0.5);
    const why = w.useAbility(healer, 'mend', w.player.id);
    w.kill(healer, w.player);
    g.hud.update(0.2);
    const el = document.querySelector<HTMLElement>(`#party .pm[data-id="${ids.healer}"]`)!;
    return {
      why,
      on: el.querySelector('.pmcast')!.classList.contains('on'),
      down: el.querySelector('small')!.textContent,
      present: true,
    };
  }, opened.ids);
  expect(fallen.why).toBeNull();
  expect(fallen.on).toBe(false);
  expect(fallen.down).toBe('Down');

  // Three frames still fit, health stays visible, and clicking a casting frame targets them.
  const layout = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    const caster = w.get(ids.caster);
    const archer = w.get(ids.archer);
    archer.hp = Math.round(archer.maxHp * 0.5);
    caster.cast = { ab: 'fire_bolt', start: w.t, end: w.t + 30, target: archer.id, focus: false };
    g.hud.update(0.2);
    w.player.target = null;
    const frames = [...document.querySelectorAll<HTMLElement>('#party .pm')].map((el) => {
      const r = el.getBoundingClientRect();
      const hp = el.querySelector('.hp')!.getBoundingClientRect();
      const cast = el.querySelector('.pmcast')!.getBoundingClientRect();
      return {
        id: +el.dataset.id!,
        top: r.top, bottom: r.bottom, left: r.left, right: r.right,
        hpH: hp.height, hpBottom: hp.bottom, castTop: cast.top,
        on: el.querySelector('.pmcast')!.classList.contains('on'),
      };
    });
    return { frames, n: frames.length };
  }, opened.ids);
  expect(layout.n).toBe(3);
  const casting = layout.frames.find((f) => f.id === opened.ids.caster)!;
  expect(casting.on).toBe(true);
  for (const f of layout.frames) {
    expect(f.top).toBeGreaterThan(0);
    expect(f.bottom).toBeLessThan(800);
    expect(f.left).toBeGreaterThanOrEqual(0);
    expect(f.right).toBeLessThan(400);
    expect(f.hpH).toBeGreaterThan(4);
  }
  expect(casting.castTop).toBeGreaterThanOrEqual(casting.hpBottom - 1);

  await page.locator(`#party .pm[data-id="${opened.ids.caster}"] .pmcast`).click();
  expect(await page.evaluate(() => (window as any).game.world.player.target)).toBe(opened.ids.caster);

  const formation = page.getByRole('combobox', { name: 'Party formation' });
  await expect(formation).toHaveValue('close');
  await formation.selectOption('guard');
  await expect(formation).not.toBeFocused();
  expect(await page.evaluate(() => (window as any).game.world.formation)).toBe('guard');

  const dismissed = await page.evaluate((ids) => {
    const g = (window as any).game;
    const w = g.world;
    const caster = w.get(ids.caster);
    const slot = caster.slot;
    w.dismiss(slot);
    g.hud.update(0.2);
    return { frame: !!document.querySelector(`#party .pm[data-id="${ids.caster}"]`), left: w.companions().length };
  }, opened.ids);
  expect(dismissed.frame).toBe(false);
  expect(dismissed.left).toBe(2);
  await expect(formation).toHaveValue('guard');
  await page.locator('#party .regroup').click();
  await expect(page.locator('#party .regroup')).toHaveText('Resume fighting');
  await expect(formation).toHaveValue('guard');
  expect(await formation.evaluate(el => el.getBoundingClientRect().right <= el.closest('#party')!.getBoundingClientRect().right)).toBe(true);
});

/**
 * A mixed company fights a real pack; once it has been quiet for eight seconds, the combat log's
 * Last fight tab says what each of them did, with the companions behind a Party section.
 */
test('the Last fight tab tells what each of the party did in the fight just over', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=cleric&realm=0&level=10&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const fought = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    w.char.copper = 100000;
    for (const role of ['tank', 'archer', 'singer']) {
      const why = w.hire(role, 0);
      if (why) throw new Error(why);
    }
    const p = w.player;
    const d = (e: any) => Math.hypot(e.x - p.x, e.z - p.z);
    const pack = w.list.filter((e: any) => e.kind === 'mob' && !e.dead && !e.boss && !e.named).sort((a: any, b: any) => d(a) - d(b)).slice(0, 2);
    pack.forEach((m: any, i: number) => {
      m.x = p.x + 4 + i; m.z = p.z;
      m.spawn = { x: m.x, z: m.z };
      m.ai.mode = 'combat';
      m.level = p.level;
      m.maxHp = m.hp = 300;
      m.target = p.id;
      m.threat.set(p.id, 10);
    });
    p.target = pack[0].id;
    p.attacking = true;
    for (let i = 0; i < 90 && !w.fightLog.last; i++) w.run(1);
    const f = w.fightLog.last;
    // hold the world still, so no later fight takes this one's place before the tab is read
    w.step = () => {};
    w.run = () => {};
    return { ended: !!f, defeated: f?.defeated ?? 0, rows: f?.rows.length, names: w.companions().map((c: any) => c.name) };
  });
  expect(fought.ended, 'the fight should end').toBe(true);
  // near town a guard may take one of the pair, and a foe the party never hurt isn't theirs
  expect(fought.defeated).toBeGreaterThanOrEqual(1);
  expect(fought.rows).toBe(4);

  await page.click('#log .tabs button[data-f="fight"]');
  const view = page.locator('#log .lines.fightview');
  await expect(view.locator('.fhead')).toContainText(`${fought.defeated} ${fought.defeated === 1 ? 'foe' : 'foes'} defeated`);
  await expect(view.locator('.fr').first()).toContainText('You');
  await expect(view.locator('.fr').first()).toContainText('dealt');
  const party = view.locator('details.party');
  await expect(party.locator('summary')).toHaveText('Party · 3 companions');
  await expect(party).not.toHaveAttribute('open', '');
  await party.locator('summary').click();
  for (const name of fought.names) await expect(party).toContainText(name);
  await expect(view.locator('.fnote')).toContainText('overkill, overhealing and misses are left out');

  // the section stays open when the view redraws for the next fight
  await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    const m = w.list.find((e: any) => e.kind === 'mob' && !e.dead && !e.boss);
    w.damage(m, w.player, 5, 'melee', false, 'hit');
    w.fightLog.close('quiet');
    g.hud.update(0.2);
  });
  await expect(view.locator('.fhead')).toContainText('0 foes defeated');
  await expect(view.locator('details.party')).toHaveAttribute('open', '');

  // back to the log: its lines return
  await page.click('#log .tabs button[data-f="all"]');
  await expect(page.locator('#log .lines')).not.toHaveClass(/fightview/);
  expect(await page.locator('#log .lines div').count()).toBeGreaterThan(0);
});

test('a heal being cast shows as a hatched part of the bar it will fill, and goes when it is stopped', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/?autostart&class=cleric&realm=0&level=10&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const read = (sel: string) => page.evaluate((sel) => {
    const bar = document.querySelector<HTMLElement>(sel)!;
    const inc = bar.querySelector<HTMLElement>('.inc')!;
    const r = inc.getBoundingClientRect(), b = bar.getBoundingClientRect();
    return { on: inc.classList.contains('on'), left: parseFloat(inc.style.left), width: parseFloat(inc.style.width), inside: r.right <= b.right + 0.5, label: bar.querySelector('span')?.textContent ?? '' };
  }, sel);
  const ids = await page.evaluate(() => {
    const g = (window as any).game;
    const w = g.world;
    w.step = () => {}; w.run = () => {};
    w.char.copper = 100000;
    if (w.hire('healer', 0)) throw new Error('no hire');
    const healer = w.companions()[0];
    healer.x = w.player.x + 2; healer.z = w.player.z; healer.power = healer.maxPower;
    w.player.hp = Math.round(w.player.maxHp * 0.5);
    if (w.useAbility(healer, 'mend', w.player.id)) throw new Error('no mend');
    // the world is held still, so place the new hire on its map of who is where, as a tick would
    w.rebuildGrid();
    g.hud.update(0.2);
    return { healer: healer.id };
  });
  // the companion's Mend on the hero: just after the hero's health, with its size on the label
  const hero = await read('#pframe .bar.hp');
  expect(hero.on).toBe(true);
  expect(hero.left).toBeCloseTo(50, 0);
  expect(hero.width).toBeGreaterThan(0);
  expect(hero.inside).toBe(true);
  expect(hero.label).toMatch(/^\d+ \/ \d+ · \+\d+ incoming$/);
  // the hero's own Mend on the companion shows on the party frame, named there too
  await page.evaluate((ids) => {
    const g = (window as any).game, w = g.world, healer = w.get(ids.healer);
    healer.hp = Math.round(healer.maxHp * 0.95);
    if (w.useAbility(w.player, 'mend', healer.id)) throw new Error('no mend');
    g.hud.update(0.2);
  }, ids);
  const mate = await read(`#party .pm[data-id="${ids.healer}"] .bar.hp`);
  expect(mate.on).toBe(true);
  // a heal bigger than what is missing stops at the end of the bar
  expect(mate.left + mate.width).toBeCloseTo(100, 0);
  expect(mate.inside).toBe(true);
  await expect(page.locator(`#party .pm[data-id="${ids.healer}"] .incn`)).toHaveText(/^\+\d+ incoming$/);
  // stopped: both go at once, and health hasn't moved
  const hp = await page.evaluate(() => (window as any).game.world.player.hp);
  await page.evaluate((ids) => {
    const g = (window as any).game, w = g.world;
    w.interrupt(w.get(ids.healer), 'stop');
    w.interrupt(w.player, 'stop');
    g.hud.update(0.2);
  }, ids);
  expect((await read('#pframe .bar.hp')).on).toBe(false);
  expect((await read(`#party .pm[data-id="${ids.healer}"] .bar.hp`)).on).toBe(false);
  await expect(page.locator(`#party .pm[data-id="${ids.healer}"] .incn`)).toHaveText('');
  expect(await page.evaluate(() => (window as any).game.world.player.hp)).toBe(hp);
});
