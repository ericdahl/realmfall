import { expect, test } from '@playwright/test';

test('capture phrases share a loudness and stay under a sword blow', async ({ page }) => {
  await page.goto('/');
  const heard = await page.evaluate(async () => {
    const href = '/src/ui/audio.ts';
    const audio = (await import(/* @vite-ignore */ href)) as {
      compareCaptureCues(): Promise<{
        phrases: { name: string; rms: number }[];
        hit: { rms: number; peak: number; rawPeak: number };
        mix: { rms: number; peak: number; rawPeak: number };
        motif: { rms: number; peak: number; rawPeak: number };
      }>;
    };
    return audio.compareCaptureCues();
  });
  const levels = heard.phrases.map((phrase) => phrase.rms);
  const quiet = Math.min(...levels);
  const loud = Math.max(...levels);
  expect(quiet, JSON.stringify(heard)).toBeGreaterThan(0.001);
  // Same graph, after a 150 Hz highpass, so a laptop speaker is part of the comparison.
  expect(loud / quiet, JSON.stringify(heard)).toBeLessThan(1.5);
  // The blow peaks above the motif, including through the small-speaker filter, and mixing them leaves the blow in place.
  expect(heard.hit.rawPeak, JSON.stringify(heard)).toBeGreaterThan(heard.motif.rawPeak * 2);
  expect(heard.hit.peak, JSON.stringify(heard)).toBeGreaterThan(heard.motif.peak * 1.5);
  expect(heard.mix.rawPeak, JSON.stringify(heard)).toBeGreaterThan(heard.hit.rawPeak * 0.85);
});

test('each volume slider sets only its own sounds, hall and all, and at full the mix is as it was', async ({ page }) => {
  await page.goto('/');
  const heard = await page.evaluate(async () => {
    const href = '/src/ui/audio.ts';
    const audio = (await import(/* @vite-ignore */ href)) as typeof import('../src/ui/audio');
    // the same fixed tone straight to the compressor and the hall, as every sound went before the sliders
    const before = await audio.renderGroupLevel('interface');
    const groups: Record<string, Record<string, { tone: number; tail: number }>> = {};
    for (const g of audio.SOUND_GROUPS) {
      const others = Object.fromEntries(audio.SOUND_GROUPS.filter((o) => o !== g).map((o) => [o, 0]));
      groups[g] = {
        full: await audio.renderGroupLevel(g),
        half: await audio.renderGroupLevel(g, { [g]: 0.5 }),
        none: await audio.renderGroupLevel(g, { [g]: 0 }),
        alone: await audio.renderGroupLevel(g, others),
      };
    }
    // a click or a warning is not on any slider: every slider at nothing leaves it as it was
    const quiet = Object.fromEntries(audio.SOUND_GROUPS.map((o) => [o, 0]));
    return { before, groups, ui: await audio.renderGroupLevel('interface', quiet) };
  });
  const why = JSON.stringify(heard);
  expect(heard.before.tone, why).toBeGreaterThan(0.001);
  expect(heard.before.tail, why).toBeGreaterThan(0.00001);
  expect(heard.ui, why).toEqual(heard.before);
  for (const [, take] of Object.entries(heard.groups)) {
    expect(take.full, why).toEqual(heard.before);
    // the others at nothing change nothing here
    expect(take.alone, why).toEqual(take.full);
    expect(take.half.tone / take.full.tone, why).toBeGreaterThan(0.45);
    expect(take.half.tone / take.full.tone, why).toBeLessThan(0.55);
    expect(take.half.tail / take.full.tail, why).toBeLessThan(0.55);
    // nothing dry, and nothing through the hall
    expect(take.none, why).toEqual({ tone: 0, tail: 0 });
  }
});
