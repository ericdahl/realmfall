import { expect, test } from '@playwright/test';

test('critical contact dips only other fights, without stacking or leaving scheduled dips after reset', async ({ page }) => {
  // Run the live sound entry points against an audio clock we can render faster than real time.
  await page.route('**/mix-test', r => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto('/mix-test');
  const mix = await page.evaluate(async () => {
    const { CombatMix } = await import('/src/ui/combatMix.ts' as string) as typeof import('../src/ui/combatMix');
    const rate = 44100;
    const offline = new OfflineAudioContext(2, 2 * rate, rate);
    window.AudioContext = class { constructor() { return offline; } } as unknown as typeof AudioContext;
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const { sfx } = audio;
    const contacts: number[] = [];
    const original = CombatMix.prototype.contact;
    const buses = new Set<GainNode>();
    CombatMix.prototype.contact = function (at) {
      buses.add(this.dry);
      contacts.push(at);
      original.call(this, at);
    };

    let seed = 7;
    Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const crit = { combat: 'critical', vol: 0.0001, pan: 1 } as const;
    // Each reset must cancel an already queued impact's automation.
    sfx.arrowHit(true, { ...crit, delay: 0.1 });
    audio.setMuted(true);
    sfx.contact({ crit: true }, crit);
    audio.setMuted(false);
    sfx.arrowHit(true, { ...crit, delay: 0.2 });
    audio.setAudioHidden(true);
    sfx.contact({ crit: true }, crit);
    audio.setAudioHidden(false);
    sfx.arrowHit(true, { ...crit, delay: 0.3 });
    audio.resetCombatMix();
    // Queue out of order. Only the contact of a timed swing can trigger the dip.
    sfx.impact('fire', true, { ...crit, delay: 1.1 });
    sfx.arrowHit(true, { ...crit, delay: 0.56 });
    sfx.meleeWindup({ crit: true }, crit, 0.5);
    sfx.contact({ crit: true }, { ...crit, delay: 0.5 });
    sfx.hit({ weapon: 'sword', crit: true }, { ...crit, delay: 1.45 });
    // Identical quiet probes stay below the compressor knee. Left is an ordinary
    // bystander, right has the same minor priority but no combat routing.
    const clear = [0.12, 0.22, 0.32, 0.43, 0.93, 1.48, 1.63, 1.9];
    const dipped = [0.53, 0.61, 1.14, 1.57];
    const times = [...clear, ...dipped];
    for (const delay of times) {
      for (const pan of [-1, 1]) {
        seed = 7;
        sfx.dot({ vol: 0.12, pan, delay, combat: pan < 0 ? 'background' : undefined });
      }
    }
    // Leave during the last dip, while its gain is still at the floor. A new
    // hero must hear full volume immediately, before the natural recovery.
    const pause = offline.suspend(1.615);
    const rendering = offline.startRendering();
    await pause;
    audio.resetCombatMix();
    await offline.resume();
    const buffer = await rendering;
    const rms = (ch: number, at: number) => {
      const data = buffer.getChannelData(ch);
      const first = Math.round((at + 0.01) * rate);
      let sum = 0;
      for (let i = first; i < first + 1200; i++) sum += data[i] ** 2;
      return Math.sqrt(sum / 1200);
    };
    const levels = times.map(time => ({ time, left: rms(0, time), right: rms(1, time), dip: dipped.includes(time) }));
    return { contacts, count: buses.size, levels };
  });
  expect(mix.count).toBe(1);
  const expected = [0.105, 0.205, 0.305, 1.105, 0.565, 0.505, 1.5385];
  expect(mix.contacts).toHaveLength(expected.length);
  mix.contacts.forEach((t, i) => expect(t).toBeCloseTo(expected[i], 4));
  for (const { left, right, dip, time } of mix.levels) {
    expect(right).toBeGreaterThan(0.0001);
    expect(left / right, 'at ' + time).toBeCloseTo(dip ? 0.76 : 1, 1);
  }
});
