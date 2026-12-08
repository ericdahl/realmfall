import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/game/world';
import {
  CAPTURE_DISTANT, CAPTURE_FLOOR, CAPTURE_GAIN, CAPTURE_GAP, CAPTURE_LAMENTS, CAPTURE_LATE, CAPTURE_MAX, CAPTURE_NEAR, CAPTURE_PHRASES,
  captureAudible, captureLament, captureMix, captureMood, capturePhrase, capturePlan, captureSlot, phraseEnd, resetCaptureQueue, setAudioHidden, setMuted, sfx, unlockAudio,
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

  it('gives each realm its own instruments and figure, every phrase under its limit and at a modest gain', () => {
    const [valmora, eldwyn, hroth] = CAPTURE_PHRASES;
    const insts = (p: typeof valmora) => new Set(p.notes.map((n) => n.inst));
    expect([...insts(valmora)].sort()).toEqual(['brass', 'lute', 'snare', 'timpani']);
    expect([...insts(eldwyn)].sort()).toEqual(['harp', 'horn']);
    expect([...insts(hroth)].sort()).toEqual(['drum', 'shout', 'warhorn']);

    // Valmora: a brass call of four rising notes, the lute doubling the last, which the timpani strikes under
    const brass = valmora.notes.filter((n) => n.inst === 'brass' && (n.gain ?? 1) === 1);
    expect(brass).toHaveLength(4);
    for (let i = 1; i < brass.length; i++) expect(brass[i].freq).toBeGreaterThan(brass[i - 1].freq);
    const last = brass.at(-1)!;
    expect(valmora.notes.find((n) => n.inst === 'lute')).toMatchObject({ at: last.at, freq: last.freq });
    expect(valmora.notes.find((n) => n.inst === 'timpani')!.at).toBe(last.at);
    expect(valmora.notes.find((n) => n.inst === 'snare')!.at).toBe(0);

    // Eldwyn: horns in pairs a fifth apart, the second pair held as a chord over the harp
    const horns = eldwyn.notes.filter((n) => n.inst === 'horn');
    expect(horns).toHaveLength(4);
    for (const pair of [horns.slice(0, 2), horns.slice(2)]) {
      expect(pair[0].at).toBe(pair[1].at);
      expect(pair[1].freq / pair[0].freq).toBeCloseTo(1.5, 1);
    }
    expect(eldwyn.notes.filter((n) => n.inst === 'harp').length).toBeGreaterThanOrEqual(6);

    // Hroth: a deep war horn, two long notes the second higher, a drum beat and a shout to end
    const horn = hroth.notes.filter((n) => n.inst === 'warhorn');
    expect(horn).toHaveLength(2);
    expect(horn[1].freq).toBeGreaterThan(horn[0].freq);
    expect(horn.every((n) => n.dur >= 0.7 && n.freq < 200)).toBe(true);
    expect(hroth.notes.filter((n) => n.inst === 'drum').length).toBeGreaterThanOrEqual(4);
    const shout = hroth.notes.find((n) => n.inst === 'shout')!;
    expect(shout.at).toBeGreaterThan(horn[1].at);

    for (const phrase of [...CAPTURE_PHRASES, ...CAPTURE_LAMENTS]) {
      expect(phraseEnd(phrase)).toBeLessThanOrEqual(CAPTURE_MAX);
      expect(CAPTURE_GAIN * phrase.trim).toBeLessThan(0.2);
    }
    expect(CAPTURE_LAMENTS.map((p) => p.realm)).toEqual([0, 1, 2]);
    for (const r of [0, 1, 2]) expect(captureLament(r)!.realm).toBe(r);
    expect(captureLament(-1)).toBeNull();
  });

  it('plays the realm\'s fanfare for a win, the enemy\'s far off and then a lament for a loss, and the taker\'s far off otherwise', () => {
    expect(captureMood(0, 1, 0)).toBe('win');
    expect(captureMood(1, 0, 0)).toBe('loss');
    expect(captureMood(1, 2, 0)).toBe('neutral');
    expect(captureMood(1, -1, 0)).toBe('neutral');
    expect(captureMood(2, undefined, 0)).toBe('neutral');

    const win = capturePlan(0, 1, 0, 30)!;
    expect(win.mood).toBe('win');
    expect(win.parts.map((p) => p.phrase)).toEqual([CAPTURE_PHRASES[0]]);
    expect(win.parts[0].mix).toEqual(captureMix(30));

    const loss = capturePlan(2, 1, 1, 30)!;
    expect(loss.mood).toBe('loss');
    expect(loss.parts.map((p) => p.phrase)).toEqual([CAPTURE_PHRASES[2], CAPTURE_LAMENTS[1]]);
    // the enemy's fanfare is quieter and duller than if your realm had won it from the same spot, and than a stranger's
    expect(loss.parts[0].mix.vol).toBeLessThan(capturePlan(2, 1, 2, 30)!.parts[0].mix.vol * 0.5);
    expect(loss.parts[0].mix.lp).toBeLessThan(5000);
    expect(loss.parts[0].mix.wet).toBeGreaterThan(win.parts[0].mix.wet);
    expect(loss.parts[1].at).toBeGreaterThan(loss.parts[0].at);

    const neutral = capturePlan(1, 2, 0, 30)!;
    expect(neutral.mood).toBe('neutral');
    expect(neutral.parts.map((p) => p.phrase)).toEqual([CAPTURE_PHRASES[1]]);
    expect(neutral.parts[0].mix).toEqual(captureMix(CAPTURE_DISTANT));
    expect(loss.parts[0].mix.vol).toBeLessThan(neutral.parts[0].mix.vol);

    expect(capturePlan(-1, 0, 0, 30)).toBeNull();

    // every plan, whatever the realms and distance, stays under the limit
    for (const taker of [0, 1, 2]) for (const from of [-1, 0, 1, 2]) for (const mine of [0, 1, 2]) for (const d of [0, 200, 2000]) {
      if (taker === from) continue;
      const plan = capturePlan(taker, from, mine, d)!;
      expect(plan.dur).toBeLessThanOrEqual(CAPTURE_MAX);
      for (const part of plan.parts) expect(part.at + phraseEnd(part.phrase)).toBeLessThanOrEqual(plan.dur);
    }
  });

  it('is full at the siege, then falls away and dulls with distance, but is never silent', () => {
    expect(captureMix(0)).toEqual(captureMix(CAPTURE_NEAR));
    expect(captureMix(0).vol).toBe(1);
    let prev = captureMix(CAPTURE_NEAR);
    for (let d = CAPTURE_NEAR + 20; d <= 3000; d += 20) {
      const m = captureMix(d);
      expect(m.vol).toBeLessThanOrEqual(prev.vol);
      expect(m.lp).toBeLessThanOrEqual(prev.lp);
      expect(m.wet).toBeGreaterThanOrEqual(prev.wet);
      expect(m.vol).toBeGreaterThanOrEqual(CAPTURE_FLOOR);
      prev = m;
    }
    expect(captureMix(600).vol).toBeLessThan(0.5);
    expect(captureMix(600).lp).toBeLessThan(2000);
    expect(captureMix(Infinity).vol).toBe(CAPTURE_FLOOR);
    expect(captureMix(CAPTURE_NEAR + 1).vol).toBeCloseTo(1, 1);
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
    // three keeps falling at once: the second waits for the first and its gap, the third would be too late
    const dur = capturePlan(2, 0, 2, 0)!.dur;
    sfx.capture(2, 0, 2, 0);
    expect(resumed).toBeGreaterThan(0);
    const one = starts.length;
    expect(Math.min(...starts)).toBeCloseTo(0.005, 3);
    sfx.capture(2, 0, 2, 0);
    expect(starts.length).toBe(one * 2);
    expect(Math.min(...starts.slice(one))).toBeCloseTo(0.005 + dur + CAPTURE_GAP, 3);
    expect(Math.max(...starts.slice(one))).toBeLessThan(CAPTURE_LATE + CAPTURE_MAX);
    sfx.capture(2, 0, 2, 0);
    expect(starts.length).toBe(one * 2);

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
    const from = keep!.owner;
    const raider = w.makeCombatant('soldier', 'warden', 0, 20, lord!.x, lord!.z, 'Raider');
    w.damage(lord!, raider, lord!.hp, 'melee', false, 'hit');
    const fallen = w.events.splice(0);
    expect(fallen.filter((e) => e.type === 'capture')).toEqual([{ type: 'capture', keep: keep!.index, realm: 0, from }]);
    playEvents(w, fallen);
    expect(spy.mock.calls).toHaveLength(1);
    expect(spy.mock.calls[0].slice(0, 3)).toEqual([0, from, 0]);
    expect(spy.mock.calls[0][3]).toBeCloseTo(Math.hypot(keep!.site.x - w.player!.x, keep!.site.z - w.player!.z));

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
  createBufferSource() { return Object.assign(new Node(), { playbackRate: new Param() }); }
  createStereoPanner() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { getChannelData: () => data, length, sampleRate, numberOfChannels: _channels };
  }
}
