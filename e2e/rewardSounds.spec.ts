import { test, expect } from '@playwright/test';

test('reward sounds play, each its own, and Mute silences them all', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  // a key press unlocks the audio, as a player's first touch does
  await page.keyboard.press('Shift');

  const voices = (muted: boolean) => page.evaluate(async (muted) => {
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const { sfx } = audio;
    const plays: [string, () => void][] = [
      ['item 0', () => sfx.item(0)], ['item 1', () => sfx.item(1)], ['item 2', () => sfx.item(2)], ['item 3', () => sfx.item(3)],
      ['potion', sfx.potion], ['bagFull', sfx.bagFull], ['task', sfx.task], ['paid', sfx.paid],
      ['realmLevel 0', () => sfx.realmLevel(0)], ['realmLevel 1', () => sfx.realmLevel(1)], ['realmLevel 2', () => sfx.realmLevel(2)],
      ['realmRank 2', () => sfx.realmRank(2)], ['learn', sfx.learn],
    ];
    const proto = AudioContext.prototype;
    const osc = proto.createOscillator, buf = proto.createBufferSource;
    const out: Record<string, number> = {};
    audio.setMuted(muted);
    try {
      for (const [name, play] of plays) {
        let n = 0;
        proto.createOscillator = function () { n++; return osc.call(this); };
        proto.createBufferSource = function () { n++; return buf.call(this); };
        try { play(); } finally { proto.createOscillator = osc; proto.createBufferSource = buf; }
        out[name] = n;
      }
    } finally {
      audio.setMuted(false);
    }
    return out;
  }, muted);

  const heard = await voices(false);
  for (const [name, n] of Object.entries(heard)) expect(n, name).toBeGreaterThan(0);
  // the rarer the item, the more there is to it
  expect(heard['item 0']).toBeLessThan(heard['item 1']);
  expect(heard['item 1']).toBeLessThan(heard['item 2']);
  expect(heard['item 2']).toBeLessThan(heard['item 3']);
  expect(heard['realmLevel 2']).toBeLessThan(heard['realmRank 2']);
  const muted = await voices(true);
  for (const [name, n] of Object.entries(muted)) expect(n, `${name} muted`).toBe(0);
});
