import { test, expect } from '@playwright/test';

// Looping sources end only after their fade-out (2.5 s on the audio clock, then 0.1 s), and the
// 'ended' events wait on the main thread, which software WebGL keeps busy: on a loaded runner that
// takes over five seconds, so give it room.
const RELEASE = { timeout: 20_000 };

test('ambience unlocks, follows travel, mutes and releases looping sources', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const loops: AudioBufferSourceNode[] = [];
    const gains: GainNode[] = [];
    const contexts: AudioContext[] = [];
    const NativeContext = window.AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor() { super(); contexts.push(this); }
      createBufferSource() {
        const source = super.createBufferSource();
        loops.push(source);
        source.addEventListener('ended', () => loops.splice(loops.indexOf(source), 1));
        return source;
      }
      createGain() { const gain = super.createGain(); gains.push(gain); return gain; }
    };
    (window as any).audioProbe = {
      loops, gains, contexts,
      count: () => loops.filter((source) => source.loop).length,
    };
  });
  await page.goto('/?autostart');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  expect(await page.evaluate(() => (window as any).audioProbe.contexts.length)).toBe(0);
  await page.keyboard.press('Shift');
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count())).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).audioProbe.contexts[0].state)).toBe('running');

  // Keep a reference to the town loops: travel must replace them, and subsequent
  // frames in the same dungeon must not keep allocating new loops. Wind plus one
  // loop per chime, so the count depends on the location.
  await page.evaluate(() => {
    const probe = (window as any).audioProbe;
    probe.town = probe.loops.filter((source: AudioBufferSourceNode) => source.loop);
    const p = (window as any).game.world.player;
    p.x = 2600; p.z = 0;
  });
  await expect.poll(() => page.evaluate(() => {
    const probe = (window as any).audioProbe;
    const live = probe.loops.filter((source: AudioBufferSourceNode) => source.loop);
    return live.length > 0 && probe.town.length > 0
      && probe.town.every((source: AudioBufferSourceNode) => !probe.loops.includes(source));
  }), RELEASE).toBe(true);
  const dungeonLoops = await page.evaluate(() => {
    const probe = (window as any).audioProbe;
    probe.dungeon = probe.loops.filter((source: AudioBufferSourceNode) => source.loop);
    return probe.dungeon.length;
  });
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => {
    const probe = (window as any).audioProbe;
    return probe.count() === probe.dungeon.length
      && probe.dungeon.every((source: AudioBufferSourceNode) => probe.loops.includes(source));
  })).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('[data-s="muted"]').check();
  expect(await page.evaluate(() => (window as any).audioProbe.gains[0].gain.value)).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count()), RELEASE).toBe(0);
  await page.locator('[data-s="muted"]').uncheck();
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count())).toBe(dungeonLoops);

  // Exercise the visibility event without relying on headless tab focus behavior.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await page.evaluate(() => (window as any).audioProbe.gains[0].gain.value)).toBe(0);
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count()), RELEASE).toBe(0);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count())).toBe(dungeonLoops);
  await page.evaluate(() => (window as any).game.quit());
  await expect.poll(() => page.evaluate(() => (window as any).audioProbe.count()), RELEASE).toBe(0);
  expect(errors).toEqual([]);
});

test('failed player casts have distinct cues and respect audio controls', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });

  const attempt = (cls: 'wizard' | 'yeoman', result: 'interrupt' | 'success' | 'range', muted = false) =>
    page.evaluate(async ({ cls, result, muted }) => {
      const paths = {
        audio: '/src/ui/audio.ts',
        sounds: '/src/ui/sounds.ts',
        world: '/src/game/world.ts',
        data: '/src/game/data.ts',
      };
      const audio = await import(paths.audio) as typeof import('../src/ui/audio');
      const { playEvents } = await import(paths.sounds) as typeof import('../src/ui/sounds');
      const { World } = await import(paths.world) as typeof import('../src/game/world');
      const { MOB_BY_ID } = await import(paths.data) as typeof import('../src/game/data');
      const w = new World(7, { populate: false, headless: true });
      const p = w.spawnPlayer(World.newChar('Audio test', 0, cls, 7));
      const foe = w.makeMob(MOB_BY_ID.grey_wolf, 5, p.x, p.z - 12);
      foe.ai.think = Infinity;
      w.add(foe);
      w.events.length = 0;
      const ab = cls === 'wizard' ? 'fire_bolt' : 'aimed_shot';
      const { sfx } = audio;
      const original = { fizzle: sfx.fizzle, bowSlack: sfx.bowSlack, release: sfx.release, bow: sfx.bow };
      const track = (name: string, play: () => void) => {
        const proto = AudioContext.prototype;
        const create = proto.createOscillator;
        proto.createOscillator = function () { heard.push(name); return create.call(this); };
        try { play(); } finally { proto.createOscillator = create; }
      };
      const heard: string[] = [];
      sfx.fizzle = () => track('fizzle', original.fizzle);
      sfx.bowSlack = () => track('slack string', original.bowSlack);
      sfx.release = (...args) => { heard.push('spell release'); original.release(...args); };
      sfx.bow = (...args) => { heard.push('arrow release'); original.bow(...args); };
      audio.setMuted(muted);
      const flush = () => playEvents(w, w.events.splice(0));
      try {
        // Failed button presses and interrupted NPC casts produce no failure cue.
        w.useAbility(p, ab, null);
        w.useAbility(p, ab, null);
        w.useAbility(foe, 'fire_bolt', p.id);
        w.interrupt(foe, 'Interrupted NPC');
        flush();
        const start = w.useAbility(p, ab, foe.id);
        flush();
        if (result === 'interrupt') {
          w.useAbility(p, ab, foe.id); // queue a follow-up, which the interruption drops
          if (cls === 'wizard') { w.input.mx = 1; w.tick(0.05); }
          else w.damage(p, foe, 5, 'melee', false, 'hit');
        } else {
          if (result === 'range') foe.z -= 100;
          w.run(3);
        }
        flush();
        return { start, heard, log: w.logs.at(-1)?.text, queued: p.queuedCast };
      } finally {
        Object.assign(sfx, original);
        audio.setMuted(false);
      }
    }, { cls, result, muted });

  expect(await attempt('wizard', 'interrupt')).toMatchObject({ start: null, heard: [] });
  await page.keyboard.press('Shift');
  expect(await attempt('wizard', 'interrupt')).toEqual({
    start: null, heard: ['fizzle'], log: 'You move and interrupt your spellcast!', queued: null,
  });
  expect(await attempt('yeoman', 'interrupt')).toEqual({
    start: null, heard: ['slack string'], log: 'You are hit and lose your shot!', queued: null,
  });
  expect(await attempt('wizard', 'success')).toMatchObject({ start: null, heard: ['spell release'] });
  expect(await attempt('yeoman', 'success')).toMatchObject({ start: null, heard: ['arrow release'] });
  expect(await attempt('wizard', 'range')).toMatchObject({ heard: ['fizzle'], log: 'Your target is too far away!' });
  expect(await attempt('yeoman', 'interrupt', true)).toMatchObject({ heard: [] });
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(await attempt('wizard', 'interrupt')).toMatchObject({ heard: [] });
});
