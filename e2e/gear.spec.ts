import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 640, height: 480 } });

test('a level-20 Artifact chest changes the hero’s coat, and only the coat, without a rebuild', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=huskarl&realm=2&level=20&sharp=0.3');
  await page.waitForFunction(() => { const g = (window as any).game; return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.dress; }, null, { timeout: 60_000 });

  const read = () => page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const v = renderer.views.get(world.player.id);
    const coat = v.rig.body.getObjectByName('RivetedHarness');
    const m = Array.isArray(coat.material) ? coat.material[0] : coat.material;
    const u = m.userData.gear;
    return { rig: v.rig.root.uuid, material: m.uuid, chest: u.gearA.value[1].toArray(), helm: u.gearA.value[0].toArray(), pulse: u.gearP.value[1] };
  });
  const wear = (uid: number, level: number, rarity: number) => page.evaluate(([uid, level, rarity]) => {
    const { world } = (window as any).game;
    const piece = { ...world.char.equip.chest, uid, level, rarity, name: `Test Harness ${uid}` };
    world.char.bag.push(piece);
    world.equip(uid);
  }, [uid, level, rarity]);

  // a level-1 common harness is plain and a little dulled
  await wear(987653, 1, 0);
  await expect.poll(async () => (await read()).chest, { timeout: 30_000 }).toEqual([1, 0, 0, 0]);
  const before = await read();
  expect(before.pulse).toBe(0);

  const inspectCoat = async () => {
    await page.locator('[data-a="inspect"]').click();
    await expect(page.locator('.inspect canvas')).toHaveAttribute('data-model', 'huskarl');
    const colour = await page.evaluate(() => {
      const p = (window as any).game.panels.inspection.preview;
      const coat = p.rig.body.getObjectByName('RivetedHarness');
      const m = Array.isArray(coat.material) ? coat.material[0] : coat.material;
      return m.userData.gear.gearA.value[1].toArray();
    });
    await page.keyboard.press('Escape');
    return colour;
  };
  await page.keyboard.press('b');
  expect(await inspectCoat()).toEqual(before.chest);
  await wear(987654, 20, 3);
  await expect.poll(async () => (await read()).pulse, { timeout: 30_000 }).toBe(1);
  const after = await read();
  // tier 3 (richer, trimmed) and an Artifact's pulse on the chest...
  expect(after.chest).toEqual([0, 1, 1, 0]);
  // ...the helm untouched, and the same rig and material: only uniforms changed
  expect(await inspectCoat()).toEqual(after.chest);
  expect(after.helm).toEqual(before.helm);
  expect(after.rig).toBe(before.rig);
  expect(after.material).toBe(before.material);
  expect(errors).toEqual([]);
});

test('trying a merchant halberd keeps the same camera and leaves the real Warden armed with a shield', async ({ page }) => {
  await page.goto('/?autostart&class=warden&level=10&seed=7&sharp=0.3');
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.dress;
  }, null, { timeout: 90_000 });
  await page.evaluate(() => {
    const { world, panels } = (window as any).game;
    world.char.copper = 0;
    panels.openShop();
  });
  const halberd = page.locator('.stock').filter({ hasText: /halberd/i });
  await halberd.locator('[data-try]').click();
  await expect(page.locator('.try-on')).toContainText('Not enough coin');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  const view = () => page.evaluate(() => {
    const { world, panels, renderer } = (window as any).game;
    const p = panels.inspection.preview;
    const live = renderer.views.get(world.player.id).rig;
    // The GLB's Shield group stays visible. Its mesh children toggle with the grip.
    const shieldVisible = (rig: any) => {
      let shown = false;
      rig.body.getObjectByName('Shield').traverseVisible((node: any) => { if (node.isMesh) shown = true; });
      return shown;
    };
    return {
      camera: [p.turn, p.zoom, p.distance, ...p.camera.position.toArray()],
      grip: p.e.weapon.kind, shield: shieldVisible(p.rig),
      live: shieldVisible(live),
    };
  });
  const candidate = await view();
  expect(candidate).toMatchObject({ grip: 'halberd', shield: false, live: true });
  await page.locator('[data-view="current"]').click();
  expect(await view()).toEqual({ ...candidate, grip: 'sword', shield: true });
  await page.locator('[data-view="preview"]').click();
  expect(await view()).toEqual(candidate);
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => {
    const { char, player } = (window as any).game.world;
    return [char.copper, char.bag.length, player.weapon.kind];
  })).toEqual([0, 0, 'sword']);
  await page.evaluate(() => { (window as any).game.world.char.copper = 10000; });
  await halberd.locator('[data-stock]').click();
  expect(await page.evaluate(() => (window as any).game.world.char.bag[0].weapon)).toBe('halberd');
});
