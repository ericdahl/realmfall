import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 640, height: 480 } });

// Sculpted creatures that don't live by the starting town: each is brought to the hero.
for (const [id, name, tint, legName] of [['bear', 'moss bear', 'Moss', 'ForeNear0'], ['rat', 'river rat', 'Belly', 'ForeNear0'], ['spider', 'cave spider', 'Pattern', 'Leg1Near0'], ['ice_crawler', 'ice crawler', 'Coat', 'Leg1Near0'], ['shore_crab', 'shore crab', 'Pattern', 'Leg1Near0'], ['wisp', 'will-o-wisp', 'Core', 'Brush'], ['sprite', 'bog sprite', 'Skin', 'WingNear0'], ['ice_wraith', 'ice wraith', 'Rag', 'Brush'], ['storm_harpy', 'storm harpy', 'Pale', 'WingNear0'], ['treant', 'thornback treant', 'Leaf', 'LegNear0'], ['grove_warden', 'grove warden', 'Ward', 'LegNear0'], ['troll', 'frost troll', 'Cloth', 'LegNear0'], ['ogre', 'hill ogre', 'Cloth', 'LegNear0'], ['frost_giant', 'frost giant', 'Cloth', 'LegNear0'], ['rime_jotun', 'rime jotun', 'Ice', 'LegNear0'], ['ghoul', 'ghoul', 'Cloth', 'LegNear0'], ['skeleton', 'skeleton', 'Rag', 'LegNear0'], ['wight', 'barrow wight', 'Rag', 'LegNear0']] as const) test(`a ${name} swaps to its model, moves, bites and falls`, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?autostart&class=warden&level=12');
  await page.waitForFunction(() => (window as any).game?.world.player);
  const mob = await page.evaluate(async (id) => {
    const data: string = '/src/game/data.ts'; // served by Vite, not resolved by TypeScript
    const { MOB_BY_ID } = await import(data);
    const { world } = (window as any).game;
    const p = world.player;
    const e = world.makeMob({ ...MOB_BY_ID[id], aggro: 0, flees: false, lurks: false, explodes: false, rises: false }, 12, p.x + 4, p.z);
    world.add(e);
    return e.id;
  }, id);
  await page.waitForFunction(id => (window as any).game.renderer.views.get(id)?.rig.body.getObjectByName('Jaw'), mob, { timeout: 90_000 });

  const poses = await page.evaluate(([id, tint, legName, creatureId]) => {
    const { world, renderer } = (window as any).game;
    const bear = world.get(id); // the creature under test
    const body = renderer.views.get(id).rig.body;
    const coat = (() => { let found = ''; body.traverse((o: any) => { if (o.isMesh && o.material?.name === tint) found = o.material.color.getHexString(); }); return found; })();
    const leg = body.getObjectByName(legName), spine = body.getObjectByName('Body'), jaw = body.getObjectByName('Jaw');
    const planted = leg.quaternion.clone();
    bear.x += 0.3;
    // (only the poses are read here, so the frames are worked out and not drawn: a drawn one takes most of a second)
    renderer.render(0.16, false);
    let legTurn = leg.quaternion.angleTo(planted);
    // One frame can catch the stride as it fades in, or as the leg passes its standing pose.
    // Keep the creature walking a few frames more and take the furthest the leg gets.
    for (let frame = 0; frame < 8 && legTurn <= 0.03; frame++) {
      bear.x += 0.05;
      renderer.render(0.05, false);
      legTurn = Math.max(legTurn, leg.quaternion.angleTo(planted));
    }
    if (creatureId === 'sprite') {
      // Idle and stride can show the same wing angle. Measure within the stride
      // after the crossfade, keeping the sprite moving throughout a wingbeat.
      const wingStart = leg.quaternion.clone();
      legTurn = 0;
      for (let frame = 0; frame < 10; frame++) {
        bear.x += 0.04;
        renderer.render(0.025, false);
        legTurn = Math.max(legTurn, leg.quaternion.angleTo(wingStart));
      }
    }

    renderer.render(0.5, false);
    const shut = jaw.quaternion.clone();
    world.swing(bear, world.player, false);
    renderer.handle(world.events.splice(0));
    let biteTurn = 0;
    for (let i = 0; i < 10; i++) { renderer.render(0.05, false); biteTurn = Math.max(biteTurn, jaw.quaternion.angleTo(shut)); }

    const standing = spine.quaternion.clone(), stood = leg.quaternion.clone();
    world.kill(bear, world.player);
    renderer.render(0.9, false);
    const fallen = spine.quaternion.clone();
    // a beast rolls over; a spider curls its legs in
    const fallTurn = fallen.angleTo(standing) + leg.quaternion.angleTo(stood);
    renderer.render(0.2, false);
    return { coat, legTurn, biteTurn, fallTurn, restTurn: spine.quaternion.angleTo(fallen) };
  }, [mob, tint, legName, id] as const);
  expect(poses.coat).not.toBe(''); // the second material is dyed with the creature's second colour
  expect(poses.legTurn).toBeGreaterThan(0.03);
  expect(poses.biteTurn).toBeGreaterThan(0.1);
  expect(poses.fallTurn).toBeGreaterThan(0.8);
  expect(poses.restTurn).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});
