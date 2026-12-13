import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 640, height: 480 } });

test('a troll hero is big, hunched and tusked; a rimeling soldier is small', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=huskarl&race=troll');
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.body.getObjectByName('Hips');
  }, null, { timeout: 90_000 });

  const hero = await page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const p = world.player;
    const rig = renderer.views.get(p.id).rig;
    renderer.render(0.1);
    const head = rig.body.getObjectByName('Head');
    // The open nasal helm exposes both tusks.
    const features = head.children.filter((c: any) => c.isMesh && c.name === 'Tusk').length;
    const chest = rig.body.getObjectByName('Chest');
    const axe = rig.body.getObjectByName('Axe');
    const hand = rig.body.getObjectByName('Hand_R');
    // gear pivots at the model's origin, so measure the axe's meshes, not its group
    const h = hand.getWorldPosition(new hand.position.constructor());
    let gap = Infinity;
    axe.traverse((m: any) => {
      if (!m.isMesh) return;
      m.geometry.computeBoundingBox();
      gap = Math.min(gap, m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld).distanceToPoint(h));
    });
    return { race: p.race, height: rig.height, features, lean: chest.quaternion.z, axeGap: gap };
  });
  expect(hero.race).toBe('troll');
  expect(hero.height).toBeGreaterThan(2.55);
  expect(hero.features).toBe(2);
  expect(hero.lean).toBeLessThan(-0.05);
  expect(hero.axeGap).toBeLessThan(0.25); // still held, not hanging off somewhere

  const soldier = await page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const p = world.player;
    const e = world.makeCombatant('soldier', 'huskarl', 2, 10, p.x + 3, p.z, 'Snik');
    e.race = 'rimeling';
    world.add(e);
    renderer.render(0.1);
    const rig = renderer.views.get(e.id).rig;
    return { height: rig.height, scale: rig.root.scale.x };
  });
  expect(soldier.height).toBeLessThan(1.6);
  expect(soldier.scale).toBeLessThan(0.8);
  expect(errors).toEqual([]);
});

test('a Troll Seer keeps stone hands when gloves change', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && /shader/i.test(m.text())) errors.push(m.text()); });
  await page.goto('/?autostart&class=seer&race=troll&level=18');
  await page.waitForFunction(() => {
    const g = (window as any).game;
    return g?.world.player && g.renderer.views.get(g.world.player.id)?.rig.dress;
  }, null, { timeout: 90_000 });

  const read = () => page.evaluate(() => {
    const { world, renderer } = (window as any).game;
    const body = renderer.views.get(world.player.id).rig.body;
    const arms = body.getObjectByName('SleevesAndGloves');
    const mask = arms.geometry.getAttribute('raceMask');
    return {
      material: arms.material.uuid,
      tinted: arms.material.userData.raceTint,
      masked: mask?.array.includes(1) && mask.array.includes(0),
      boots: !!body.getObjectByName('BootsAndLeggings').material.userData.raceTint,
      dull: arms.material.userData.gear.gearA.value[3].x,
    };
  });
  const gloved = await read();
  expect(gloved).toMatchObject({ tinted: true, masked: true, boots: false, dull: 0 });
  await page.evaluate(() => { delete (window as any).game.world.char.equip.hands; });
  await expect.poll(read, { timeout: 30_000 }).toEqual({ ...gloved, dull: 1 });
  expect(errors).toEqual([]);
});
