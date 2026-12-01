import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/game/world';
import {
  CAPTURE_GAIN, CAPTURE_GAP, CAPTURE_LATE, CAPTURE_PHRASES, captureAudible, capturePhrase, captureSlot, phraseEnd, resetCaptureQueue, setAudioHidden, setMuted, sfx, unlockAudio,
} from '../src/ui/audio';
import { playEvents } from '../src/ui/sounds';

afterEach(() => {
  setMuted(false);
  setAudioHidden(false);
  resetCaptureQueue();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
    expect(hroth.notes[0].freq).toBeGreaterThanOrEqual(200);
    expect(hroth.notes[0].to!).toBeLessThan(hroth.notes[0].freq);
    expect(hroth.notes[0].to!).toBeGreaterThanOrEqual(120);
    expect(hroth.notes[0].lpTo!).toBeGreaterThanOrEqual(500);

    const patterns = CAPTURE_PHRASES.map((p) => p.notes.map((n) => n.at).join(','));
    expect(new Set(patterns).size).toBe(3);

    for (const phrase of CAPTURE_PHRASES) {
      expect(phraseEnd(phrase)).toBeLessThan(2);
      const notes = [...phrase.notes].sort((a, b) => a.at - b.at);
      for (let i = 1; i < notes.length; i++) expect(notes[i].at).toBeGreaterThanOrEqual(notes[i - 1].at + notes[i - 1].dur);
    }

    for (const phrase of CAPTURE_PHRASES) expect(CAPTURE_GAIN * phrase.trim).toBeLessThan(0.2);
  });

  it('spaces a burst of captures and drops one that would start too late', () => {
    const first = captureSlot(10, 0, 1.28);
    expect(first).toEqual({ at: 10, freeAt: 10 + 1.28 + CAPTURE_GAP });
    const second = captureSlot(10, first!.freeAt, 1.46);
    expect(second!.at).toBeCloseTo(first!.freeAt);
    expect(second!.at - 10).toBeLessThanOrEqual(CAPTURE_LATE);
    expect(captureSlot(10, 10 + CAPTURE_LATE + 0.01, 1)).toBeNull();
  });

  it('stays silent while muted, while the tab is hidden, and before a gesture unlocks audio', () => {
    expect(captureAudible()).toBe(false);
    expect(() => sfx.capture(0)).not.toThrow();

    const made: FakeCtx[] = [];
    const starts: number[] = [];
    vi.stubGlobal('AudioContext', class extends FakeCtx {
      constructor() { super(); made.push(this); }
    });
    // The fake records every oscillator start, including the vibrato LFO on the same instant.
    FakeCtx.starts = starts;
    unlockAudio();
    expect(captureAudible()).toBe(true);

    made[0].state = 'suspended';
    let resumed = 0;
    made[0].resume = () => { resumed++; made[0].state = 'running'; return Promise.resolve(); };
    sfx.capture(2);
    expect(resumed).toBeGreaterThan(0);
    sfx.capture(2);
    sfx.capture(2);
    expect([...new Set(starts.map((t) => Math.round(t * 1000)))].sort((a, b) => a - b)).toEqual([5, 1755]);

    setMuted(true);
    expect(captureAudible()).toBe(false);
    setMuted(false);
    expect(captureAudible()).toBe(true);
    setAudioHidden(true);
    expect(captureAudible()).toBe(false);
    setAudioHidden(false);
    expect(captureAudible()).toBe(true);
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

class Param {
  value = 0;
  setValueAtTime() { return this; }
  linearRampToValueAtTime() { return this; }
  exponentialRampToValueAtTime() { return this; }
  cancelScheduledValues() { return this; }
}

class Node {
  gain = new Param();
  frequency = new Param();
  detune = new Param();
  threshold = new Param();
  knee = new Param();
  ratio = new Param();
  attack = new Param();
  release = new Param();
  pan = new Param();
  Q = new Param();
  type = '';
  buffer: unknown = null;
  onended: (() => void) | null = null;
  connect(dest?: { connect?: unknown }) {
    return dest && typeof dest.connect === 'function' ? dest : undefined;
  }
  disconnect() {}
  start(when = 0) { FakeCtx.starts.push(when); }
  stop() {}
}

class FakeCtx {
  static starts: number[] = [];
  state = 'running';
  sampleRate = 44100;
  currentTime = 0;
  destination = new Node();
  resume(): Promise<void> { this.state = 'running'; return Promise.resolve(); }
  createGain() { return new Node(); }
  createDynamicsCompressor() { return new Node(); }
  createConvolver() { return new Node(); }
  createOscillator() { return new Node(); }
  createStereoPanner() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data, length, sampleRate, numberOfChannels: _channels };
  }
}
