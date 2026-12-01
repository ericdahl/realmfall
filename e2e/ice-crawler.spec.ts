import { expect, test } from '@playwright/test';

test('ice crawlers use the spider fallback while loading and pose independently once armoured', async ({ page }) => {
  let release!: () => void;
  const download = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/ice-crawler.glb', async route => {
    await download;
    await route.continue();
  });
  try {
    await page.goto('/?autostart&realm=2&seed=7', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => (window as any).game?.world.player);
    const ids = await page.evaluate(async () => {
      const data: string = '/src/game/data.ts';
      const { MOB_BY_ID } = await import(data);
      const { world } = (window as any).game;
      return [3, 5].map(offset => {
        const mob = world.makeMob({ ...MOB_BY_ID.ice_crawler, aggro: 0 }, 12, world.player.x + offset, world.player.z);
        world.add(mob);
        return mob.id;
      });
    });
    await page.waitForFunction(ids => ids.every(id => (window as any).game.renderer.views.get(id)?.rig.kind === 'spider'), ids);
    release();
    await page.waitForFunction(ids => ids.every(id => (window as any).game.renderer.views.get(id)?.rig.body.getObjectByName('Jaw')), ids);
    const turns = await page.evaluate(ids => {
      const { renderer } = (window as any).game;
      const [attacker, neighbour] = ids.map(id => renderer.views.get(id).rig);
      const jaw = attacker.body.getObjectByName('Jaw'), other = neighbour.body.getObjectByName('Jaw');
      const initial = jaw.quaternion.clone(), resting = other.quaternion.clone();
      attacker.updatePose(0.20, 0, false, 0);
      return [jaw.quaternion.angleTo(initial), other.quaternion.angleTo(resting)];
    }, ids);
    expect(turns[0]).toBeGreaterThan(0.1);
    expect(turns[1]).toBeLessThan(0.001);
  } finally {
    release();
  }
});
