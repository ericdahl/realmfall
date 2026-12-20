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
