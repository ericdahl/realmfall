import { expect, test } from '@playwright/test';

test('every idle call is heard: the new voices and the noises, none louder than a sword blow', async ({ page }) => {
  await page.goto('/?autostart&seed=7');
  await page.waitForFunction(() => (window as any).game, null, { timeout: 90_000 });
  const takes = await page.evaluate(async () => {
    const audio = await import('/src/ui/audio.ts' as string) as typeof import('../src/ui/audio');
    const plan = await import('/src/ui/voicePlan.ts' as string) as typeof import('../src/ui/voicePlan');
    const out: Record<string, { peak: number; hitPeak: number; heard?: number; len?: number }> = {};
    for (const kind of Object.keys(audio.IDLE_LEN) as (keyof typeof audio.IDLE_LEN)[]) {
      const t = await audio.renderIdle(kind);
      out[kind] = { ...t, len: audio.IDLE_LEN[kind] };
    }
    // each idle voice in the throat that makes it
    const voices: [import('../src/ui/voicePlan').IdleUtter, import('../src/ui/voicePlan').Throat, number][] = [
      ['growl', 'wolf', 200], ['pant', 'wolf', 200], ['snuffle', 'beast', 100], ['huff', 'beast', 90], ['squeak', 'shriek', 900],
      ['rasp', 'undead', 85], ['creak', 'wood', 45], ['mutter', 'brute', 80], ['mutter', 'man', 110], ['laugh', 'man', 110],
      ['screech', 'shriek', 800], ['whisper', 'shriek', 900],
    ];
    for (const [u, throat, f0] of voices) {
      const { data, hitPeak } = await audio.renderVoices([{ shape: plan.utterance({ throat, f0 }, u), at: 0.02 }], 2.5);
      let peak = 0;
      for (const x of data) peak = Math.max(peak, Math.abs(x));
      out[`${u} (${throat})`] = { peak, hitPeak };
    }
    return out;
  });
  for (const [kind, t] of Object.entries(takes)) {
    expect(t.peak, kind).toBeGreaterThan(t.hitPeak * 0.08);
    expect(t.peak, kind).toBeLessThan(t.hitPeak * 1.5);
    if (t.len !== undefined) {
      expect(t.heard!, kind).toBeGreaterThan(t.len * 0.5);
      expect(t.heard!, kind).toBeLessThan(t.len + 0.8);
    }
  }
});
