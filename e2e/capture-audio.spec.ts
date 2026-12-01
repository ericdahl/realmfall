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
