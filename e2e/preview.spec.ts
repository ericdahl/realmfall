import { expect, test } from '@playwright/test';
import type { Entity } from '../src/game/types';
import { lookOf } from '../src/render/models';

test('the creation screen shows the hero you are choosing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const drawn = () => page.evaluate(() => (window as any).game.title.preview?.drawn);
  const preview = () => page.evaluate(() => {
    const p = (window as any).game.title.preview;
    return { drawn: p.drawn, height: p.rig.height, race: p.e.race, cls: p.e.cls };
  });
  await expect(page.locator('.preview canvas')).toBeVisible();
  // Watch every frame: the stand is empty or shows the real model, never the old block-built one.
  await page.evaluate(() => {
    const seen = (window as any).previewSeen = new Set();
    const watch = () => { seen.add((window as any).game.title.preview?.drawn ?? null); requestAnimationFrame(watch); };
    watch();
  });
  await expect.poll(drawn, { timeout: 60_000 }).toBe('warden');
  await expect(page.locator('.preview-cap')).toHaveText('Valmoran Warden');
  const plain = await preview();
  await page.screenshot({ path: 'test-results/preview-warden.png' });

  await page.locator('.race[data-race="ironborn"]').click();
  await expect(page.locator('.preview-cap')).toHaveText('Ironborn Warden');
  const big = await preview();
  expect(big.race).toBe('ironborn');
  expect(big.height).toBeGreaterThan(plain.height * 1.1);

  await page.locator('.realm[data-r="2"]').click();
  await page.locator('.race[data-race="troll"]').click();
  await page.locator('.cls[data-c="huskarl"]').click();
  await expect.poll(drawn, { timeout: 60_000 }).toBe('huskarl');
  await expect(page.locator('.preview-cap')).toHaveText('Troll Huskarl');
  // the troll's tusks are on the preview's head, as they will be in game
  expect(await page.evaluate(() => (window as any).game.title.preview.rig.body.getObjectByName('Head').children.filter((c: any) => c.name === 'Tusk').length)).toBe(2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/preview-troll.png' });

  expect(await page.evaluate(() => [...(window as any).previewSeen])).not.toContain('blocks');

  // The hero enters with the face the preview showed.
  await page.locator('#title .namerow input').fill('Grunhild');
  const face = await page.evaluate(() => (window as any).game.title.preview.rig.body.getObjectByName('Head').children.find((c: any) => c.name === 'Brow')?.material.color.getHexString());
  await page.locator('[data-go]').click();
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g.world.player && g.renderer.views.get(g.world.player.id)?.rig.body.getObjectByName('Hips');
  }, null, { timeout: 90_000 });
  const ingame = await page.evaluate(() => {
    const g = (window as any).game;
    return g.renderer.views.get(g.world.player.id).rig.body.getObjectByName('Head').children.find((c: any) => c.name === 'Brow')?.material.color.getHexString();
  });
  expect(ingame).toBe(face);
  expect(errors).toEqual([]);
});

test('a hero whose model is still downloading appears once it arrives, never as blocks first', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  await page.route('**/*huskarl*.glb', async route => {
    await held;
    await route.continue();
  });
  try {
    await page.goto('/');
    await page.waitForFunction(() => (window as any).game?.title.preview, null, { timeout: 90_000 });
    const drawn = () => page.evaluate(() => (window as any).game.title.preview.drawn);
    await expect.poll(drawn, { timeout: 60_000 }).toBe('warden');
    await page.locator('.realm[data-r="2"]').click();
    await page.locator('.cls[data-c="huskarl"]').click();
    await expect(page.locator('.preview-cap')).toHaveText(/Huskarl$/);
    await page.waitForTimeout(1000);
    expect(await drawn()).toBeNull();
    deliver();
    await expect.poll(drawn, { timeout: 60_000 }).toBe('huskarl');
  } finally {
    deliver();
  }
  expect(errors).toEqual([]);
});

test('a typed name stays across realm, people and calling, and the hero enters with that face', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const input = page.locator('#title .namerow input');
  await expect(input).not.toHaveValue('');
  // A suggestion can itself be Aerin; roll until the field is something else so typing is a real edit.
  for (let i = 0; i < 6 && await input.inputValue() === 'Aerin'; i++) await page.locator('.dice').click();
  expect(await input.inputValue()).not.toBe('Aerin');

  await input.fill('Aerin');
  await page.locator('.realm[data-r="1"]').click();
  await expect(input).toHaveValue('Aerin');
  await page.locator('.realm[data-r="2"]').click();
  await expect(input).toHaveValue('Aerin');
  await page.locator('.race[data-race="troll"]').click();
  await expect(input).toHaveValue('Aerin');
  await page.locator('.cls[data-c="seer"]').click();
  await expect(input).toHaveValue('Aerin');
  await expect(page.locator('.preview-cap')).toHaveText('Troll Seer');
  await expect.poll(() => page.evaluate(() => (window as any).game.title.preview?.drawn), { timeout: 60_000 }).toBe('seer');

  // The seer's face is a painted costume. Skin and hair, which follow the name, are what that paint is tinted with.
  const portrait = (from: 'preview' | 'game') => page.evaluate((from: 'preview' | 'game') => {
    const g = (window as any).game;
    const e = from === 'preview' ? g.title.preview.e : g.world.player;
    const rig = from === 'preview' ? g.title.preview.rig : g.renderer.views.get(e.id).rig;
    const tusks = rig.body.getObjectByName('Head').children.filter((c: any) => c.name === 'Tusk').length;
    return { name: e.name as string, realm: e.realm as number, race: e.race as string, cls: e.cls as string, tusks };
  }, from);
  const before = await portrait('preview');
  expect(before).toMatchObject({ name: 'Aerin', realm: 2, race: 'troll', cls: 'seer', tusks: 2 });

  await page.locator('[data-go]').click();
  await page.waitForFunction(() => {
    const g = (window as any).game;
    const p = g.world.player;
    const view = p && g.renderer.views.get(p.id);
    return view?.sculpted && view.rig.body.getObjectByName('Hips');
  }, null, { timeout: 90_000 });
  const after = await portrait('game');
  const stored = await page.evaluate(() => {
    const g = (window as any).game;
    const saved = JSON.parse(localStorage.getItem('realmfall.chars') || '[]')[0];
    return { charName: g.world.char.name as string, saved };
  });
  expect(after).toMatchObject({ name: 'Aerin', realm: 2, race: 'troll', cls: 'seer', tusks: 2 });
  expect(stored.charName).toBe('Aerin');
  expect(stored.saved).toMatchObject({ name: 'Aerin', realm: 2, race: 'troll', cls: 'seer' });
  const face = (p: { name: string; realm: number; race: string; cls: string }) => {
    const look = lookOf({ id: 1, kind: 'player', name: p.name, realm: p.realm, cls: p.cls, race: p.race } as Entity);
    return { skin: look.skin, hair: look.hair };
  };
  expect(face(after)).toEqual(face(before));
  expect(errors).toEqual([]);
});

test('an untouched name still follows the realm and the dice, and a cleared name cannot enter', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const input = page.locator('#title .namerow input');
  const offered = await input.inputValue();
  expect(offered.length).toBeGreaterThan(0);

  // People and calling keep a suggestion; the dice replace it.
  await page.locator('.race[data-race="ironborn"]').click();
  await expect(input).toHaveValue(offered);
  await page.locator('.cls[data-c="wizard"]').click();
  await expect(input).toHaveValue(offered);
  let rolled = offered;
  for (let i = 0; i < 8 && rolled === offered; i++) {
    await page.locator('.dice').click();
    rolled = await input.inputValue();
  }
  expect(rolled).not.toBe(offered);
  expect(rolled.length).toBeGreaterThan(0);

  // A suggestion still changes to suit another realm.
  const seen = new Set([rolled]);
  for (const realm of ['1', '2', '0']) {
    await page.locator(`.realm[data-r="${realm}"]`).click();
    const next = await input.inputValue();
    expect(next.length).toBeGreaterThan(0);
    seen.add(next);
  }
  expect(seen.size).toBeGreaterThan(1);

  // The dice still replace a name the player typed.
  await input.fill('Aerin');
  let afterDice = 'Aerin';
  for (let i = 0; i < 8 && afterDice === 'Aerin'; i++) {
    await page.locator('.dice').click();
    afterDice = await input.inputValue();
  }
  expect(afterDice).not.toBe('Aerin');

  await input.fill('');
  await page.locator('.realm[data-r="1"]').click();
  await expect(input).toHaveValue('');
  await page.locator('.realm[data-r="2"]').click();
  await expect(input).toHaveValue('');
  await page.locator('[data-go]').click();
  await expect(page.locator('.creator')).toBeVisible();
  await input.press('Enter');
  await expect(page.locator('.creator')).toBeVisible();
  await expect(input).toHaveValue('');
  const playing = await page.evaluate(() => {
    const g = (window as any).game;
    return { player: g.world.player, char: g.world.char, saved: localStorage.getItem('realmfall.chars') };
  });
  expect(playing.player).toBeFalsy();
  expect(playing.char).toBeFalsy();
  expect(playing.saved).toBeFalsy();
  expect(errors).toEqual([]);
});
