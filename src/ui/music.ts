/**
 * The music: plays what `musicPlan.ts` writes, on the audio clock. A beat at a time is scheduled
 * a little ahead from a timer, so nothing waits on a frame and nothing is scheduled far ahead
 * that would have to be taken back. A new theme comes in at the next bar line (a boss's or a
 * siege's at the next beat), the old one fading under it; the fight layer comes and goes on the beat.
 */
import { MUSIC, composeBar, cuePhrase, scoreOf, type Choice, type Cue, type Inst, type Note } from './musicPlan';

/** How far ahead the next beats are scheduled, and how often the timer looks. */
export const AHEAD = 0.35, TICK_MS = 90;
/** The music under the effects: its loudest, at the slider's top. */
export const MUSIC_LEVEL = 1.1;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

interface Section { key: string; choice: Choice; level: number; gain: GainNode; fight: GainNode; bpm: number; bar: number; beat: number; at: number; notes: Note[]; fighting: boolean }

export class Music {
  readonly bus: GainNode;
  private send: GainNode;
  private cur: Section | null = null;
  private want: Choice | null = null;
  /** what was asked for, kept while the slider is at nothing */
  private asked: Choice | null = null;
  private volume = 0.6;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** notes started and not yet over, for the tests and the voice count */
  live = 0;
  /** every note scheduled, by instrument, for the tests */
  readonly played: { inst: Inst; at: number; fight: boolean; theme: string }[] = [];
  record = false;

  constructor(private c: BaseAudioContext, out: AudioNode, reverb: AudioNode | null, private white: AudioBuffer | null) {
    this.bus = c.createGain();
    this.bus.gain.value = this.volume * MUSIC_LEVEL;
    this.bus.connect(out);
    this.send = c.createGain();
    this.send.gain.value = 0.35;
    if (reverb) this.send.connect(reverb);
  }

  /** The slider, 0 to 1. At 0 nothing is scheduled at all. */
  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    this.bus.gain.setTargetAtTime(this.volume * MUSIC_LEVEL, this.c.currentTime, 0.1);
    this.set(this.asked);
  }

  /** What should be playing: `null` for silence (muted, hidden, on the title screen or dead). */
  set(choice: Choice | null) {
    this.asked = choice;
    this.want = choice && this.volume > 0 ? choice : null;
    this.wake();
  }

  private wake() {
    const on = !!this.want || !!this.cur;
    if (on && !this.timer && typeof setInterval === 'function') this.timer = setInterval(() => this.pump(), TICK_MS);
    if (!on && this.timer) { clearInterval(this.timer); this.timer = null; }
    this.pump();
  }

  /** Schedule every beat that starts before `until` (the audio clock plus `AHEAD`). */
  pump(until = this.c.currentTime + AHEAD) {
    for (let guard = 0; guard < 64; guard++) {
      const cur = this.cur, want = this.want;
      if (!cur) {
        if (!want) return;
        this.cur = this.begin(want, this.c.currentTime + 0.05, 1.5);
        continue;
      }
      if (cur.at > until) return;
      // a change of theme waits for the bar line, unless a boss or a siege is upon the hero
      const key = want ? `${want.theme}/${want.realm}` : '';
      const urgent = want && (want.theme === 'boss' || want.theme === 'siege');
      if (key !== cur.key && (cur.beat === 0 || urgent)) {
        const beat = 60 / cur.bpm;
        this.end(cur, cur.at, urgent ? beat : 4 * beat);
        this.cur = want ? this.begin(want, cur.at, urgent ? beat : 4 * beat) : null;
        if (!this.cur) { this.wake(); return; }
        continue;
      }
      this.beat(cur);
    }
  }

  private begin(choice: Choice, at: number, fadeIn: number): Section {
    const gain = this.c.createGain(), fight = this.c.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    const level = scoreOf(choice.theme, choice.realm).level;
    gain.gain.exponentialRampToValueAtTime(level, at + fadeIn);
    fight.gain.value = 0;
    fight.connect(gain);
    gain.connect(this.bus);
    gain.connect(this.send);
    return { key: `${choice.theme}/${choice.realm}`, choice, level, gain, fight, bpm: scoreOf(choice.theme, choice.realm).bpm, bar: 0, beat: 0, at, notes: [], fighting: false };
  }

  private end(s: Section, at: number, fadeOut: number) {
    s.gain.gain.cancelScheduledValues(at);
    s.gain.gain.setTargetAtTime(0, at, fadeOut / 3);
    const left = Math.max(0, at - this.c.currentTime) + fadeOut * 2 + 4;
    setTimeout(() => { s.gain.disconnect(); s.fight.disconnect(); }, left * 1000);
  }

  /** One beat of the section: its notes, and the fight layer in or out on it. */
  private beat(s: Section) {
    const len = 60 / s.bpm;
    if (s.beat === 0) s.notes = composeBar(s.choice.theme, s.choice.realm, s.bar, true);
    const fight = !!this.want?.fight && this.want.theme === s.choice.theme;
    if (fight !== s.fighting) {
      s.fighting = fight;
      // the fight is as loud over a quiet theme as over a loud one
      s.fight.gain.setTargetAtTime(fight ? Math.min(1, 0.75 / s.level) : 0, s.at, fight ? 0.05 : len * 1.5);
    }
    for (const n of s.notes) {
      if (n.at < s.beat || n.at >= s.beat + 1) continue;
      // the fight layer is only played while it can be heard
      if (n.fight && !s.fighting) continue;
      this.note(n, s.at + (n.at - s.beat) * len, n.dur * len, n.fight ? s.fight : s.gain, s.choice.theme);
    }
    s.at += len;
    if (++s.beat === 4) { s.beat = 0; s.bar++; }
  }

  /** A short phrase for something that happened: the music dips under it and comes back. */
  cue(cue: Cue) {
    const theme = this.cur?.choice.theme ?? this.want?.theme ?? 'wilds', realm = this.cur?.choice.realm ?? this.want?.realm ?? 0;
    if (this.volume <= 0) return;
    const now = this.c.currentTime + 0.05, len = 60 / 96;
    const notes = cuePhrase(cue, theme, realm);
    const out = this.c.createGain();
    out.gain.value = 1.2;
    out.connect(this.bus);
    out.connect(this.send);
    let end = 0;
    for (const n of notes) { this.note(n, now + n.at * len, n.dur * len, out, 'cue'); end = Math.max(end, (n.at + n.dur) * len); }
    if (this.cur) this.duck(end + 0.5, cue === 'death' ? 0 : 0.3);
    setTimeout(() => out.disconnect(), (end + 4) * 1000);
  }

  /** Dip the playing theme for `secs`: under a cue, or a keep's own fanfare. */
  duck(secs: number, to = 0.3) {
    const s = this.cur;
    if (!s) return;
    const now = this.c.currentTime, g = s.gain.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(Math.max(0.0001, to * s.level), now, 0.08);
    g.setTargetAtTime(s.level, now + secs, 0.8);
  }

  /** One note of one instrument, from `at` for `dur` seconds, into `to`. */
  private note(n: Note, at: number, dur: number, to: AudioNode, theme: string) {
    const c = this.c, f = hz(n.midi), v = n.vel;
    if (this.record) this.played.push({ inst: n.inst, at, fight: !!n.fight, theme });
    const env = c.createGain();
    env.connect(to);
    const g = env.gain;
    const nodes: AudioScheduledSourceNode[] = [];
    const osc = (type: OscillatorType, freq: number, into: AudioNode = env, detune = 0) => {
      const o = c.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(into);
      nodes.push(o);
      return o;
    };
    const lowpass = (freq: number, q = 0.7) => {
      const l = c.createBiquadFilter();
      l.type = 'lowpass'; l.frequency.value = freq; l.Q.value = q;
      l.connect(env);
      return l;
    };
    const noise = (type: BiquadFilterType, freq: number, q = 0.8) => {
      if (!this.white) return;
      const b = c.createBufferSource();
      b.buffer = this.white;
      const fl = c.createBiquadFilter();
      fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
      b.connect(fl).connect(env);
      nodes.push(b);
      return b;
    };
    let end = at + dur;
    g.setValueAtTime(0.0001, at);
    switch (n.inst) {
      case 'pad': {
        const l = lowpass(700 + 500 * v);
        osc('sawtooth', f, l, -7); osc('sawtooth', f, l, 7);
        g.exponentialRampToValueAtTime(0.03 * v, at + Math.min(0.8, dur * 0.3));
        g.setTargetAtTime(0.0001, at + dur * 0.85, 0.35);
        end = at + dur + 1.2;
        break;
      }
      case 'pluck': {
        osc('triangle', f); osc('sine', f * 2, env);
        g.exponentialRampToValueAtTime(0.09 * v, at + 0.006);
        g.exponentialRampToValueAtTime(0.0001, at + Math.min(1.2, dur * 2.2));
        end = at + Math.min(1.2, dur * 2.2) + 0.05;
        break;
      }
      case 'lead': {
        const o = osc('triangle', f);
        if (dur > 0.4) {
          const lfo = c.createOscillator(), depth = c.createGain();
          lfo.frequency.value = 5.2; depth.gain.setValueAtTime(0, at); depth.gain.linearRampToValueAtTime(f * 0.006, at + dur);
          lfo.connect(depth).connect(o.frequency);
          nodes.push(lfo);
        }
        g.exponentialRampToValueAtTime(0.07 * v, at + 0.05);
        g.setTargetAtTime(0.0001, at + dur * 0.9, 0.12);
        end = at + dur + 0.6;
        break;
      }
      case 'horn': {
        const l = lowpass(350, 1.2);
        l.frequency.setValueAtTime(350, at);
        l.frequency.exponentialRampToValueAtTime(1500 + 600 * v, at + 0.12);
        l.frequency.setTargetAtTime(900, at + 0.15, 0.3);
        osc('sawtooth', f, l, -4); osc('sawtooth', f, l, 4);
        g.exponentialRampToValueAtTime(0.05 * v, at + 0.07);
        g.setTargetAtTime(0.0001, at + dur * 0.9, 0.15);
        end = at + dur + 0.8;
        break;
      }
      case 'bell': {
        osc('sine', f); osc('sine', f * 2.76, env); osc('sine', f * 5.4, env);
        g.exponentialRampToValueAtTime(0.06 * v, at + 0.004);
        g.exponentialRampToValueAtTime(0.0001, at + 2.8);
        end = at + 2.9;
        break;
      }
      case 'bass': {
        const l = lowpass(380);
        osc('triangle', f, l); osc('sine', f, l);
        g.exponentialRampToValueAtTime(0.11 * v, at + 0.02);
        g.setTargetAtTime(0.0001, at + dur * 0.8, 0.08);
        end = at + dur + 0.4;
        break;
      }
      case 'kick': {
        const o = osc('sine', 110);
        o.frequency.setValueAtTime(110, at);
        o.frequency.exponentialRampToValueAtTime(42, at + 0.14);
        g.exponentialRampToValueAtTime(0.4 * v, at + 0.004);
        g.exponentialRampToValueAtTime(0.0001, at + 0.32);
        end = at + 0.34;
        break;
      }
      case 'drum': {
        const o = osc('sine', 170);
        o.frequency.setValueAtTime(170, at);
        o.frequency.exponentialRampToValueAtTime(85, at + 0.2);
        noise('bandpass', 900, 1.2);
        g.exponentialRampToValueAtTime(0.22 * v, at + 0.004);
        g.exponentialRampToValueAtTime(0.0001, at + 0.42);
        end = at + 0.45;
        break;
      }
      case 'hat': {
        noise('highpass', 7000);
        g.exponentialRampToValueAtTime(0.05 * v, at + 0.002);
        g.exponentialRampToValueAtTime(0.0001, at + 0.06);
        end = at + 0.08;
        break;
      }
    }
    this.live++;
    for (const s of nodes) {
      if ('buffer' in s) (s as AudioBufferSourceNode).start(at, Math.random() * 3); else s.start(at);
      s.stop(end);
    }
    nodes[0].onended = () => { this.live--; env.disconnect(); };
  }

  /** The theme and realm playing (`town/0`), or null. */
  get playing() { return this.cur?.key ?? null; }

  /** Whether the fight layer is in. */
  get fighting() { return !!this.cur?.fighting; }

  /** Stop scheduling and let go, leaving what is scheduled to play out: for an offline render. */
  release() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.want = this.cur = this.asked = null;
  }

  stop() {
    this.want = this.asked = null;
    if (this.cur) { this.end(this.cur, this.c.currentTime, 0.5); this.cur = null; }
    this.wake();
  }
}

export { MUSIC };
