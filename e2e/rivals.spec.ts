import { test, expect } from '@playwright/test';

const eventually = expect.configure({ timeout: 30_000 });

/**
 * Someone of an enemy company the hero has met: a detail to know them by on the target frame,
 * the ledger in the war map's Rivals section, a rematch that goes on the record, and the title.
 */
test('one who killed the hero twice is known in the target frame and the ledger, and bringing them down earns the title', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?autostart&class=warden&realm=0&level=20&seed=7');
  await page.waitForFunction(() => (window as any).game?.world.player);

  const who = await page.evaluate(() => {
    const w = (window as any).game.world;
    const p = w.player;
    const b = w.war.spawnBand(2, 'elite');
    const people = b.members.map((id: number) => w.get(id));
    // standing off, held where they are, so the hero can look them over
    people.forEach((e: any, i: number) => {
      Object.assign(e, { x: p.x + 18 + (i % 3) * 2, z: p.z + Math.floor(i / 3) * 2 });
      e.effects.push({ type: 'stun', name: 'Held', start: 0, until: 1e9, value: 0, src: e.id });
    });
    w.char.rivals = [{ realm: 2, company: b.company, kills: 2, wipes: 0, streak: 2,
      roster: people.map((e: any, i: number) => ({ name: e.name, cls: e.cls, level: e.level, id: e.rival, ...(i === 1 ? { beat: 2, last: { what: 'beat', day: 1, where: 'Jarnhold' } } : {}) })) }];
    const one = people[1];
    p.target = one.id;
    return { id: one.id, name: one.name, company: b.company, stranger: people[2].id };
  });

  // the target frame: under their company, what marks them out and how it stands, with the whole of it on a hover
  const known = page.locator('#tframe .known');
  await eventually(known).toBeVisible();
  await expect(page.locator('#tframe .sub .st')).toContainText(`· ${who.company}`);
  await expect(known).toHaveText(/^an? .+ · killed you twice$/);
  await expect(known).toHaveAttribute('title', new RegExp(`^${who.name}, [A-Z][a-z]+, an? .+: killed you twice\\.$`));
  const mark = (await known.innerText()).split(' · ')[0];
  // a stranger of the same company shows none
  await page.evaluate((id) => { (window as any).game.world.player.target = id; }, who.stranger);
  await eventually(known).toBeHidden();

  // the war map's ledger
  await page.evaluate(() => (window as any).game.panels.show('map'));
  const ledger = page.locator('.keeplist .ledger li');
  await eventually(ledger).toHaveCount(1);
  await expect(ledger).toContainText(`${who.name}, `);
  await expect(ledger).toContainText(`${mark}: killed you twice.`);
  await expect(ledger.locator('small')).toHaveText(`Last met on day 1 near Jarnhold: ${who.name} killed you.`);

  // the rematch: the hero brings them down, and it goes on the record with the title
  await page.evaluate((id) => {
    const w = (window as any).game.world;
    const e = w.get(id);
    e.dmgBy.set(w.player.id, 500);
    w.kill(e, w.player);
  }, who.id);
  await page.evaluate(() => (window as any).game.panels.show('map'));
  await eventually(ledger).toContainText(`${mark}: killed you twice; fell to you once.`);
  await expect(ledger.locator('small')).toContainText(`${who.name} fell to you.`);
  await expect(page.locator('.keeplist')).toContainText('You are known as Settler of Scores.');
  // the company goes out again, the same person in the same place, with the rematch on the record
  await page.evaluate(() => {
    const w = (window as any).game.world;
    const again = w.get(w.war.spawnBand(2, 'elite').members[1]);
    Object.assign(again, { x: w.player.x + 12, z: w.player.z });
    again.effects.push({ type: 'stun', name: 'Held', start: 0, until: 1e9, value: 0, src: again.id });
    w.player.target = again.id;
  });
  await eventually(known).toHaveText(`${mark} · killed you twice · fell to you once`);
  await page.evaluate(() => (window as any).game.panels.show('char'));
  await eventually(page.locator('.earned')).toHaveText('Known as Settler of Scores');
});
