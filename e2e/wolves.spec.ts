import { expect, test } from '@playwright/test';
import type { Entity } from '../src/game/types';

test.use({ viewport: { width: 640, height: 480 } });

test('a wild pack loads its coats and animates each wolf independently', async ({ page }) => {
  // Hold the model: the wolf is not drawn at all until it arrives, never from blocks.
  let deliver!: () => void;
  const held = new Promise<void>(resolve => { deliver = resolve; });
  await page.route('**/*timber-wolf*.glb', async route => {
    await held;
    await route.continue();
  });
  try {
    await page.goto('/?autostart&class=warden&seed=42');
    await page.waitForFunction(() => (window as any).game?.world.player);
    const id = await page.evaluate(() => {
      const { world } = (window as any).game;
      // a living wolf of a pack still two strong: by now an adventurer may have hunted some down
      const alive = (e: Entity) => e.mob?.id === 'young_wolf' && !e.dead;
      const wolf = world.list.find((e: Entity) => alive(e) &&
        world.list.some((o: Entity) => o !== e && alive(o) && Math.hypot(o.x - e.x, o.z - e.z) < 30));
      // and none comes to kill it while its coat is held back
      for (const e of world.list.filter((e: Entity) => e.kind === 'adventurer')) world.remove(e);
      world.player.x = wolf.x + 2;
      world.player.z = wolf.z;
      return wolf.id;
    });
    await page.waitForFunction(() => (window as any).game.renderer.views.has((window as any).game.world.player.id));
    await page.waitForTimeout(1000);
    expect(await page.evaluate(id => (window as any).game.renderer.views.has(id), id)).toBe(false);
    deliver();
    await page.waitForFunction(id => (window as any).game.renderer.views.get(id)?.rig.body.getObjectByName('Jaw'), id);

    const poses = await page.evaluate(id => {
      const { world, renderer } = (window as any).game;
      const wolf = world.get(id);
      const mate = world.list.find((e: Entity) => e.id !== id && e.mob?.id === wolf.mob.id && !e.dead &&
        Math.hypot(e.x - wolf.x, e.z - wolf.z) < 30);
      const body = renderer.views.get(id).rig.body;
      const other = renderer.views.get(mate.id).rig.body;
      const jaw = body.getObjectByName('Jaw'), otherJaw = other.getObjectByName('Jaw');
      const foreleg = body.getObjectByName('ForeNear0'), spine = body.getObjectByName('Body');
      const planted = foreleg.quaternion.clone();
      // a few steps, so a wolf that had been standing still has time to fall into its gait
      // (only the poses are read here, so the frames are worked out and not drawn: a drawn one takes most of a second)
      for (let i = 0; i < 3; i++) {
        wolf.x += 0.3;
        renderer.render(0.16, false);
      }
      const legTurn = foreleg.quaternion.angleTo(planted);

      const closed = jaw.quaternion.clone(), otherClosed = otherJaw.quaternion.clone();
      world.swing(wolf, world.player, false);
      renderer.handle(world.events.splice(0));
      renderer.render(0.15, false);
      const jawTurn = jaw.quaternion.angleTo(closed), mateTurn = otherJaw.quaternion.angleTo(otherClosed);

      const standing = spine.quaternion.clone();
      world.kill(wolf, world.player);
      renderer.render(0.8, false);
      const fallen = spine.quaternion.clone();
      renderer.render(0.2, false);
      return { legTurn, jawTurn, mateTurn, fallTurn: fallen.angleTo(standing), restTurn: spine.quaternion.angleTo(fallen) };
    }, id);
    expect(poses.legTurn).toBeGreaterThan(0.03);
    expect(poses.jawTurn).toBeGreaterThan(0.15);
    expect(poses.mateTurn).toBeLessThan(0.01);
    expect(poses.fallTurn).toBeGreaterThan(1);
    expect(poses.restTurn).toBeLessThan(0.01);
  } finally {
    deliver();
  }
});
