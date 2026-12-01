import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/game/world';
import {
  CAPTURE_GAIN, CAPTURE_PHRASES, captureAudible, capturePhrase, phraseEnd, renderCapture, renderCaptureComparison, setAudioHidden, setMuted, sfx,
} from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';

function peak(data: Float32Array) {
  let m = 0;
  for (let i = 0; i < data.length; i++) m = Math.max(m, Math.abs(data[i]));
  return m;
}

afterEach(() => {
  setMuted(false);
  setAudioHidden(false);
  vi.restoreAllMocks();
});

describe('keep capture phrases', () => {
  it('maps one phrase to each realm, and none to anyone else', () => {
    expect(CAPTURE_PHRASES.map((p) => [p.realm, p.name])).toEqual([[0, 'Valmora'], [1, 'Eldwyn'], [2, 'Hroth']]);
    expect(capturePhrase(0)).toBe(CAPTURE_PHRASES[0]);
    expect(capturePhrase(1)).toBe(CAPTURE_PHRASES[1]);
    expect(capturePhrase(2)).toBe(CAPTURE_PHRASES[2]);
    expect(capturePhrase(-1)).toBeNull();
    expect(capturePhrase(3)).toBeNull();
  });

  it('gives the three phrases different rhythms, each under two seconds and at the same gain', () => {
    const [valmora, eldwyn, hroth] = CAPTURE_PHRASES;
    expect(valmora.notes.map((n) => n.at)).toEqual([0, 0.46, 0.92]);
    expect(valmora.notes.every((n) => n.freq === valmora.notes[0].freq && n.to === undefined && n.wave === 'sawtooth')).toBe(true);
    const gaps = [valmora.notes[1].at - valmora.notes[0].at, valmora.notes[2].at - valmora.notes[1].at];
    expect(gaps[0]).toBeCloseTo(gaps[1]);

    expect(eldwyn.notes).toHaveLength(2);
    expect(eldwyn.notes.every((n) => n.wave === 'triangle')).toBe(true);
    expect(eldwyn.notes[0].to!).toBeGreaterThan(eldwyn.notes[0].freq);
    expect(eldwyn.notes[1].freq).toBeGreaterThan(eldwyn.notes[0].freq);
    expect(eldwyn.notes[1].to!).toBeGreaterThan(eldwyn.notes[1].freq);

    expect(hroth.notes).toHaveLength(1);
    expect(hroth.notes[0].wave).toBe('sawtooth');
    expect(hroth.notes[0].freq).toBeLessThan(150);
    expect(hroth.notes[0].to!).toBeLessThan(hroth.notes[0].freq);

    const patterns = CAPTURE_PHRASES.map((p) => p.notes.map((n) => n.at).join(','));
    expect(new Set(patterns).size).toBe(3);

    for (const phrase of CAPTURE_PHRASES) {
      expect(phraseEnd(phrase)).toBeLessThan(2);
      const notes = [...phrase.notes].sort((a, b) => a.at - b.at);
      for (let i = 1; i < notes.length; i++) expect(notes[i].at).toBeGreaterThanOrEqual(notes[i - 1].at + notes[i - 1].dur);
    }

    const sr = 44100;
    const peaks = CAPTURE_PHRASES.map((p) => peak(renderCapture(sr, p)));
    for (const value of peaks) {
      expect(value).toBeGreaterThan(CAPTURE_GAIN * 0.95);
      expect(value).toBeLessThanOrEqual(CAPTURE_GAIN * 1.01);
    }
    const comparison = renderCaptureComparison(sr);
    let cursor = 0;
    CAPTURE_PHRASES.forEach((phrase, i) => {
      const len = Math.ceil(phraseEnd(phrase) * sr);
      const slice = comparison.subarray(cursor, cursor + len);
      expect(peak(slice)).toBeCloseTo(peaks[i], 5);
      cursor += len + Math.round(0.4 * sr);
    });
    expect(cursor - Math.round(0.4 * sr)).toBe(comparison.length);
    // A connected blow is scheduled near 0.75, so this stays under a fight next to the hero.
    expect(CAPTURE_GAIN).toBeLessThan(0.2);
  });

  it('stays silent while muted, while the tab is hidden, and before a gesture unlocks audio', () => {
    expect(captureAudible()).toBe(false);
    expect(() => sfx.capture(0)).not.toThrow();
    setMuted(true);
    expect(captureAudible()).toBe(false);
    setMuted(false);
    setAudioHidden(true);
    expect(captureAudible()).toBe(false);
    setAudioHidden(false);
    expect(captureAudible()).toBe(false);
  });
});

describe('keep capture triggering', () => {
  it('plays one phrase per capture and never for a breach alone', () => {
    const spy = vi.spyOn(sfx, 'capture').mockImplementation(() => {});
    const w = new World(4, { populate: false, headless: true });
    w.spawnPlayer(World.newChar('Listener', 0, 'warden', 4));
    playEvents(w, [
      { type: 'capture', keep: 0, realm: 0 },
      { type: 'capture', keep: 1, realm: 1 },
      { type: 'breach', keep: 2 },
      { type: 'capture', keep: 2, realm: 2 },
      { type: 'capture', keep: 0, realm: -1 },
    ]);
    expect(spy.mock.calls.map((c) => c[0])).toEqual([0, 1, 2]);
  });

  it('plays the victor when a lord falls, and stays quiet when only the gate breaks', () => {
    const spy = vi.spyOn(sfx, 'capture').mockImplementation(() => {});
    const w = new World(7, { populate: false, headless: true });
    w.war.setup();
    w.spawnPlayer(World.newChar('Listener', 0, 'warden', 5));
    const keep = w.keeps.find((k) => k.owner !== 0);
    expect(keep).toBeTruthy();
    const lord = w.get(keep!.lordId);
    expect(lord).toBeTruthy();
    const raider = w.makeCombatant('soldier', 'warden', 0, 20, lord!.x, lord!.z, 'Raider');
    w.damage(lord!, raider, lord!.hp, 'melee', false, 'hit');
    const fallen = w.events.splice(0);
    expect(fallen.filter((e) => e.type === 'capture')).toEqual([{ type: 'capture', keep: keep!.index, realm: 0 }]);
    playEvents(w, fallen);
    expect(spy.mock.calls).toEqual([[0]]);

    spy.mockClear();
    const other = w.keeps.find((k) => k.index !== keep!.index);
    expect(other).toBeTruthy();
    const door = w.get(other!.doorId);
    expect(door).toBeTruthy();
    w.war.breached(door!);
    const broken = w.events.splice(0);
    expect(broken.some((e) => e.type === 'breach')).toBe(true);
    expect(broken.some((e) => e.type === 'capture')).toBe(false);
    playEvents(w, broken);
    expect(spy).not.toHaveBeenCalled();
  });
});
