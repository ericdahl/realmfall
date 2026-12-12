import { expect, test } from '@playwright/test';

test('each monster sound and the boss wind-up is heard, for about as long as it should be', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const takes = await page.evaluate(async () => {
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const out: Record<string, { heard: number; peak: number; hitPeak: number; len: number }> = {};
    const take = async (kind: Parameters<typeof audio.renderMonster>[0], secs?: number) => {
      const { heard, peak, hitPeak } = await audio.renderMonster(kind, secs);
      return { heard, peak, hitPeak };
    };
    for (const kind of Object.keys(audio.MONSTER_LEN) as (keyof typeof audio.MONSTER_LEN)[]) out[kind] = { ...await take(kind), len: audio.MONSTER_LEN[kind] };
    for (const secs of [2, 3.5]) out[`windup ${secs}`] = { ...await take('windup', secs), len: secs };
    return out;
  });
  for (const [kind, t] of Object.entries(takes)) {
    // not silent, and not louder than a sword blow by much
    expect(t.peak, kind).toBeGreaterThan(t.hitPeak * 0.15);
    expect(t.peak, kind).toBeLessThan(t.hitPeak * 2.5);
    // about its intended length
    expect(t.heard, kind).toBeGreaterThan(t.len * 0.7);
    expect(t.heard, kind).toBeLessThan(t.len + 0.6);
  }
});

test('a boss winds up for exactly its cast, lands with its own sound, and an interrupted wind-up cuts off', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const fight = (boss: string, cut: boolean) => page.evaluate(async ({ boss, cut }) => {
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const { playEvents } = await import('/src/ui/sounds.ts' as string) as typeof import('../src/ui/sounds');
    const { World } = await import('/src/game/world.ts' as string) as typeof import('../src/game/world');
    const { BOSSES, MOB_BY_ID, classFor } = await import('/src/game/data.ts' as string) as typeof import('../src/game/data');
    const w = new World(7, { populate: false, headless: true });
    const ch = World.newChar('Ear', 0, classFor(0, 'tank'), 7);
    ch.level = 20;
    const p = w.spawnPlayer(ch);
    p.hp = p.maxHp = 100_000;
    const b = BOSSES[boss];
    const e = w.makeMob(MOB_BY_ID[b.mob], 20, p.x + 4, p.z, undefined, { boss: b });
    e.y = p.y;
    w.add(e);
    Object.assign(e, { target: p.id });
    e.threat.set(p.id, 1);
    e.ai.mode = 'combat';
    w.engage(p, e);
    w.events.length = 0;
    const { sfx } = audio;
    const original = { ...sfx };
    const heard: { what: string; t: number; vol?: number }[] = [];
    let windupFor = 0, stoppedAt = -1;
    sfx.windup = (dur, pl = {}) => {
      heard.push({ what: 'windup', t: w.t, vol: pl.vol });
      windupFor = dur;
      const tone = original.windup(dur, pl);
      return { stop() { stoppedAt = w.t; tone?.stop(); } };
    };
    sfx.monster = (kind, pl = {}) => { heard.push({ what: kind, t: w.t, vol: pl.vol }); original.monster(kind, pl); };
    sfx.fizzle = (pl) => { heard.push({ what: 'fizzle', t: w.t }); original.fizzle(pl); };
    sfx.release = (...a) => { heard.push({ what: 'release', t: w.t }); original.release(...a); };
    try {
      let start = -1, blowAt = -1;
      for (let i = 0; i < 20 * 40 && blowAt < 0; i++) {
        w.tick(0.05);
        const cast = e.cast;
        if (cast && start < 0) start = w.t;
        if (cut && cast && w.t - cast.start > 0.5) w.interrupt(e, 'stunned');
        playEvents(w, w.events.splice(0));
        if (stoppedAt >= 0) blowAt = w.t;
      }
      return { heard, windupFor, stoppedAt, start };
    } finally {
      Object.assign(sfx, original);
    }
  }, { boss, cut });

  // Ashfall's cast, 2.6 seconds
  const cast = 2.6;
  // (its grave cleave may go off first: an instant, with the same sound)
  const after = (h: { what: string }[]) => h.slice(h.findIndex((x) => x.what === 'windup')).map((x) => x.what);
  const landed = await fight('ash_sentinel', false);
  expect(after(landed.heard)).toEqual(['windup', 'cleave']);
  // the tone is as long as the cast, and stops on the blow
  expect(landed.windupFor).toBeCloseTo(cast, 1);
  const tone = landed.heard.find((h) => h.what === 'windup')!;
  expect(landed.stoppedAt - tone.t).toBeCloseTo(cast, 0);
  expect(landed.heard.at(-1)!.t).toBe(landed.stoppedAt);

  const broken = await fight('ash_sentinel', true);
  expect(after(broken.heard)).toEqual(['windup', 'fizzle']);
  expect(broken.stoppedAt - broken.heard.find((h) => h.what === 'windup')!.t).toBeLessThan(1);
});

test('mute silences the monster sounds and the wind-up', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  await page.keyboard.press('Shift');
  const made = await page.evaluate(async () => {
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const proto = AudioContext.prototype, create = proto.createOscillator;
    const count = (muted: boolean) => {
      let n = 0;
      proto.createOscillator = function () { n++; return create.call(this); };
      audio.setMuted(muted);
      try {
        audio.sfx.monster('knell', {});
        const tone = audio.sfx.windup(2, {});
        tone?.stop();
        return { n, tone: !!tone };
      } finally {
        proto.createOscillator = create;
        audio.setMuted(false);
      }
    };
    return { loud: count(false), muted: count(true) };
  });
  expect(made.loud.n).toBeGreaterThan(0);
  expect(made.loud.tone).toBe(true);
  expect(made.muted).toEqual({ n: 0, tone: false });
});
