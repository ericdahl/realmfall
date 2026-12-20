import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '../src/ui/save';

/** localStorage holding `saved` under the settings key, as an older or a hand-edited version left it. */
const stub = (saved?: unknown) => {
  const store = new Map<string, string>();
  if (saved !== undefined) store.set('realmfall.settings', JSON.stringify(saved));
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
};

describe('the volume sliders', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('start at full for Combat, Ambience and Voices, which is the mix as it was before they could be set', () => {
    stub();
    expect(loadSettings()).toMatchObject({ music: 0.6, combat: 1, ambience: 1, voices: 1 });
  });

  it('come up at full beside the music an older version saved', () => {
    stub({ muted: false, music: 0.3, shake: false });
    expect(loadSettings()).toMatchObject({ music: 0.3, combat: 1, ambience: 1, voices: 1, shake: false });
  });

  it('are remembered, each on its own, and survive mute', () => {
    stub();
    saveSettings({ ...loadSettings(), combat: 0.25, ambience: 0, voices: 0.8, muted: true });
    expect(loadSettings()).toMatchObject({ combat: 0.25, ambience: 0, voices: 0.8, muted: true });
    saveSettings({ ...loadSettings(), muted: false });
    expect(loadSettings()).toMatchObject({ combat: 0.25, ambience: 0, voices: 0.8, muted: false });
  });

  it('fall back to the default for a value that is no number, and are held between nothing and full', () => {
    stub({ combat: 'loud', ambience: null, voices: 7, music: -2 });
    const s = loadSettings();
    expect(s.combat).toBe(DEFAULT_SETTINGS.combat);
    expect(s.ambience).toBe(DEFAULT_SETTINGS.ambience);
    expect(s.voices).toBe(1);
    expect(s.music).toBe(0);
  });
});
