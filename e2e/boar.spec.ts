import { expect, test } from '@playwright/test';
import type { Entity } from '../src/game/types';

test.use({ viewport: { width: 640, height: 480 } });

test('a wild boar waits for its model, trots, gores and falls', async ({ page }) => {
  // Hold the model: the boar is not drawn at all until it arrives, never from blocks.
  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  await page.route('**/*wild-boar*.glb', async route => {
    await held;
    await route.continue();
  });
  try {
    await page.goto('/?autostart&class=warden');
    await page.waitForFunction(() => (window as any).game?.world.player);
    const id = await page.evaluate(() => {
      const { world } = (window as any).game;
      const p = world.player;
      const boar = world.list.filter((e: Entity) => e.mob?.id === 'boar')
        .sort((a: Entity, b: Entity) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      p.x = boar.x + 3;
      p.z = boar.z;
      return boar.id;
    });
    await page.waitForFunction(() => (window as any).game.renderer.views.has((window as any).game.world.player.id));
    await page.waitForTimeout(1000);
    expect(await page.evaluate(id => (window as any).game.renderer.views.has(id), id)).toBe(false);
    deliver();
    await page.waitForFunction(id => (window as any).game.renderer.views.get(id)?.rig.body.getObjectByName('Head'), id);

    const poses = await page.evaluate(id => {
      const { world, renderer } = (window as any).game;
      const boar = world.get(id);
      const body = renderer.views.get(id).rig.body;
      const head = body.getObjectByName('Head'), leg = body.getObjectByName('ForeNear0'), spine = body.getObjectByName('Body');
      const planted = leg.quaternion.clone();
      boar.x += 0.3;
      // (only the poses are read here, so the frames are worked out and not drawn: a drawn one takes most of a second)
      renderer.render(0.16, false);
      const legTurn = leg.quaternion.angleTo(planted);

      renderer.render(0.5, false);
      const level = head.quaternion.clone();
      world.swing(boar, world.player, false);
      renderer.handle(world.events.splice(0));
      renderer.render(0.22, false);
      const goreTurn = head.quaternion.angleTo(level);

      const standing = spine.quaternion.clone();
      world.kill(boar, world.player);
      renderer.render(0.8, false);
      const fallen = spine.quaternion.clone();
      renderer.render(0.2, false);
      return { legTurn, goreTurn, fallTurn: fallen.angleTo(standing), restTurn: spine.quaternion.angleTo(fallen) };
    }, id);
    expect(poses.legTurn).toBeGreaterThan(0.03);
    expect(poses.goreTurn).toBeGreaterThan(0.2);
    expect(poses.fallTurn).toBeGreaterThan(1);
    expect(poses.restTurn).toBeLessThan(0.01);
  } finally {
    deliver();
  }
});
