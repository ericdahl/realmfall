/** Synthesized effects and location ambience. No audio files. */
import type { RealmId } from '../game/geo';
import { AmbientAudio, type Ambience } from './ambience';
import { CombatMix } from './combatMix';
import { Music } from './music';
import type { Choice, Cue } from './musicPlan';
import { utterance, type IdleNoise, type Vowel, type VoiceShape } from './voicePlan';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** effects bus: a compressor so big spells can be loud without clipping */
let bus: AudioNode | null = null;
let combat: CombatMix | undefined;
let reverb: ConvolverNode | null = null;
let white: AudioBuffer | null = null;
let ambient: AmbientAudio | null = null;
let location: Ambience | null = null;
let hidden = false;
let music: Music | null = null;
let tune: Choice | null = null;
let musicVolume = 0.6;
let voices = 0;
export let muted = false;

const LEVEL = 0.35;

/**
 * The three sliders beside the music's. Each is a gain on its sounds before the shared compressor
 * and before the hall, so a group turned down is quieter in the room as well as close to, and at
 * nothing it sends nothing to the hall either. Ambience also has a gain on the beds that play
 * straight to the master level: wind, rain, water and a battle heard from afar.
 * Clicks, rewards and warnings of a blow on its way (`interface`) answer only to mute.
 */
export type SoundGroup = 'combat' | 'ambience' | 'voices';
export const SOUND_GROUPS: readonly SoundGroup[] = ['combat', 'ambience', 'voices'];
export type Channel = SoundGroup | 'interface';
interface Group { dry: GainNode; wet: GainNode; bed: GainNode | null }
let groups: Record<SoundGroup, Group> | null = null;
const groupLevel: Record<SoundGroup, number> = { combat: 1, ambience: 1, voices: 1 };
/** How long a slider's change takes to settle, in seconds: quick, but no click. */
const GROUP_RAMP = 0.08;

/** Compressor, makeup and hall. The live context and the capture comparison share this; a test can fix the hall's noise with `rand`. */
function fxGraph(c: BaseAudioContext, rand: () => number = Math.random) {
  const out = c.createGain();
  out.gain.value = LEVEL;
  out.connect(c.destination);
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 5;
  comp.attack.value = 0.004;
  comp.release.value = 0.2;
  const makeup = c.createGain();
  makeup.gain.value = 1.35;
  comp.connect(makeup).connect(out);
  const rev = c.createConvolver();
  rev.buffer = hall(c, 2.4, rand);
  const wet = c.createGain();
  wet.gain.value = 0.55;
  rev.connect(wet).connect(comp);
  const groups = {} as Record<SoundGroup, Group>;
  for (const g of SOUND_GROUPS) {
    const dry = c.createGain(), send = c.createGain();
    dry.connect(comp);
    send.connect(rev);
    let bed: GainNode | null = null;
    if (g === 'ambience') { bed = c.createGain(); bed.connect(out); }
    groups[g] = { dry, wet: send, bed };
  }
  return { master: out, bus: comp, reverb: rev, groups, combat: new CombatMix(c, groups.combat.dry, groups.combat.wet) };
}

/** A group's gains to `v`, at once or over a short ramp. */
function levelGroup(g: Group, v: number, now?: number) {
  for (const n of [g.dry, g.wet, g.bed]) {
    if (!n) continue;
    if (now === undefined) { n.gain.value = v; continue; }
    n.gain.cancelScheduledValues(now);
    n.gain.setValueAtTime(n.gain.value, now);
    n.gain.linearRampToValueAtTime(v, now + GROUP_RAMP);
  }
}

function ac() {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      const fx = fxGraph(ctx);
      master = fx.master;
      master.gain.value = muted || hidden ? 0 : LEVEL;
      bus = fx.bus;
      combat = fx.combat;
      reverb = fx.reverb;
      groups = fx.groups;
      for (const g of SOUND_GROUPS) levelGroup(groups[g], groupLevel[g]);
      white = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
      const d = white.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      ambient = new AmbientAudio(ctx, groups.ambience.bed!);
      music = new Music(ctx, master, reverb, white);
      music.setVolume(musicVolume);
      syncAmbience();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
  return ctx;
}

/** A stereo impulse: decaying noise, darker as it fades, for a stone-hall tail. */
function hall(c: BaseAudioContext, secs: number, rand: () => number = Math.random) {
  const len = Math.floor(c.sampleRate * secs);
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const k = 0.15 + 0.8 * (1 - t); // lowpass closes over the tail
      lp += k * ((rand() * 2 - 1) - lp);
      d[i] = lp * Math.pow(1 - t, 3) * (i < c.sampleRate * 0.012 ? i / (c.sampleRate * 0.012) : 1);
    }
  }
  return buf;
}

export function resetCombatMix() {
  combat?.reset();
}

export function setMuted(m: boolean) {
  if (m) resetCombatMix();
  muted = m;
  if (master) master.gain.value = muted || hidden ? 0 : LEVEL;
  syncAmbience();
}

function syncAmbience() {
  const silent = muted || hidden || groupLevel.ambience === 0;
  ambient?.set(silent ? null : location);
  // the distant battle's loops go at once; the frames that would fade them stop with a hidden tab
  if (silent && farVoice && ctx) {
    for (const src of farVoice.srcs) src.stop(ctx.currentTime + 0.1);
    farVoice = null;
  }
  // nothing is scheduled while it can't be heard
  music?.set(muted || hidden ? null : tune);
}

/** What the music should be playing, from `pickMusic`; `null` for none. Same rules as the ambience. */
export function setMusic(next: Choice | null) {
  const same = next === tune || (!!next && !!tune && next.theme === tune.theme && next.realm === tune.realm && next.fight === tune.fight);
  tune = next;
  if (!same) syncAmbience();
}

/** The music slider, 0 to 1, saved with the settings. */
export function setMusicVolume(v: number) {
  musicVolume = v;
  music?.setVolume(v);
}

/**
 * A group's slider, 0 to 1, saved with the settings. It makes no sound and starts no audio: before
 * the first click it is only remembered. Mute and a hidden tab leave it alone, so it is where it
 * was when sound comes back. Ambience at nothing lets its loops go, and they come back with it.
 */
export function setGroupVolume(g: SoundGroup, v: number) {
  const level = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
  const was = groupLevel[g];
  groupLevel[g] = level;
  if (ctx && groups) levelGroup(groups[g], level, ctx.currentTime);
  if (g === 'ambience' && (was === 0) !== (level === 0)) syncAmbience();
}

/**
 * A short sample of what a slider sets, when the player asks for one in the menu: a sword striking
 * home, thunder rolling far off, or a war cry. The click that asks is the gesture that lets sound start.
 */
export function previewGroup(g: SoundGroup) {
  if (muted || hidden || !ac()) return;
  if (g === 'combat') sfx.hit({ weapon: 'sword', material: 'chain' }, { wet: 0.2 });
  else if (g === 'ambience') sfx.thunder(0.3);
  else sfx.speak(utterance({ throat: 'man', f0: 118 }, 'cry'), { wet: 0.25 });
}

/** What each group's slider is at, and what its gains are heading for: for the tests. */
export function groupState() {
  const at = (n: GainNode | null) => (n ? Math.round(n.gain.value * 1000) / 1000 : null);
  return SOUND_GROUPS.map((g) => ({ group: g, level: groupLevel[g], dry: at(groups?.[g].dry ?? null), wet: at(groups?.[g].wet ?? null), bed: at(groups?.[g].bed ?? null) }));
}

/** What the music is doing, for the tests: the theme and realm playing, whether the fight layer is in, the notes sounding. */
export function musicState() {
  return { playing: music?.playing ?? null, fighting: music?.fighting ?? false, live: music?.live ?? 0, volume: musicVolume };
}

/**
 * A theme as it sounds through the game's own mix, rendered offline for listening to a change:
 * `secs` of it, the fight layer in from `fightAt` seconds if given.
 */
export async function renderMusic(choice: Choice, secs: number, fightAt?: number) {
  const rate = 44100, off = new OfflineAudioContext(2, rate * secs, rate);
  const fx = fxGraph(off);
  const noise = off.createBuffer(1, rate * 4, rate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const m = new Music(off, fx.master, fx.reverb, noise);
  m.setVolume(1);
  m.set({ ...choice, fight: fightAt === undefined ? choice.fight : false });
  if (fightAt === undefined) m.pump(secs);
  else { m.pump(fightAt); m.set({ ...choice, fight: true }); m.pump(secs); }
  m.release();
  return off.startRendering();
}

/** A short phrase for a level, a boss's fall or the hero's death, in the music's key. */
export function musicCue(cue: Cue) {
  if (!muted && !hidden) music?.cue(cue);
}

/** Let something else have the music's place for a while: a keep's fanfare. */
export function duckMusic(secs: number) {
  music?.duck(secs);
}

export function setAmbience(next: Ambience | null) {
  location = next;
  syncAmbience();
}

let rainVoice: { gain: GainNode; hiss: GainNode } | null = null;

/**
 * How hard it is raining on the hero, 0 to 1: a steady wash of noise, with a brighter patter over
 * it as the rain comes on. It plays through the master level, so muting and a hidden tab silence
 * it like everything else, and it waits for the first click or key like every other sound.
 */
export function setRain(amount: number) {
  if (!ctx || !groups || !white) return;
  if (!rainVoice) {
    if (amount <= 0.01 || groupLevel.ambience === 0) return;
    const body = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain();
    const patter = ctx.createBufferSource(), high = ctx.createBiquadFilter(), hiss = ctx.createGain();
    body.buffer = patter.buffer = white;
    body.loop = patter.loop = true;
    low.type = 'bandpass'; low.frequency.value = 900; low.Q.value = 0.35;
    high.type = 'highpass'; high.frequency.value = 4200;
    gain.gain.value = hiss.gain.value = 0;
    body.connect(low).connect(gain).connect(groups.ambience.bed!);
    patter.connect(high).connect(hiss).connect(groups.ambience.bed!);
    body.start();
    patter.start(0, 1.7);
    rainVoice = { gain, hiss };
  }
  const a = Math.max(0, Math.min(1, amount));
  rainVoice.gain.gain.setTargetAtTime(rainLevel(a), ctx.currentTime, 0.6);
  rainVoice.hiss.gain.setTargetAtTime(rainLevel(a) * 0.35 * a, ctx.currentTime, 0.6);
}

let fallsVoice: { roar: GainNode; rush: GainNode } | null = null;

/**
 * How near the hero stands to a waterfall, 0 to 1: a low roar from far off, and the rush of the
 * water itself over it close to. Like the rain it plays through the master level.
 */
export function setFalls(near: number) {
  if (!ctx || !groups || !white) return;
  if (!fallsVoice) {
    if (near <= 0.01 || groupLevel.ambience === 0) return;
    const body = ctx.createBufferSource(), low = ctx.createBiquadFilter(), roar = ctx.createGain();
    const spray = ctx.createBufferSource(), band = ctx.createBiquadFilter(), rush = ctx.createGain();
    body.buffer = spray.buffer = white;
    body.loop = spray.loop = true;
    low.type = 'lowpass'; low.frequency.value = 420; low.Q.value = 0.3;
    band.type = 'bandpass'; band.frequency.value = 2400; band.Q.value = 0.4;
    roar.gain.value = rush.gain.value = 0;
    body.connect(low).connect(roar).connect(groups.ambience.bed!);
    spray.connect(band).connect(rush).connect(groups.ambience.bed!);
    body.start(0, 0.6);
    spray.start(0, 1.1);
    fallsVoice = { roar, rush };
  }
  const a = Math.max(0, Math.min(1, near));
  fallsVoice.roar.gain.setTargetAtTime(fallsLevel(a), ctx.currentTime, 0.5);
  fallsVoice.rush.gain.setTargetAtTime(fallsLevel(a) * 0.45 * a, ctx.currentTime, 0.5);
}

let farVoice: { srcs: AudioBufferSourceNode[]; bed: GainNode; clash: GainNode; lp: BiquadFilterNode; pan: StereoPannerNode; quietSince: number } | null = null;

/**
 * Six seconds of a battle heard from afar, made once: a crowd's roar swelling and sinking, drums
 * under it, and (in its own buffer) steel on steel at no steady beat. Looped, they never line up
 * the same way twice, as they are of different lengths.
 */
function battleBuffers(c: BaseAudioContext) {
  const rate = c.sampleRate;
  const bed = c.createBuffer(1, Math.floor(rate * 6), rate), clash = c.createBuffer(1, Math.floor(rate * 4.3), rate);
  const b = bed.getChannelData(0), k = clash.getChannelData(0);
  // the crowd: noise darkened, swelling as voices rise and fall together
  let lp = 0, lp2 = 0;
  const swells = Array.from({ length: 5 }, () => ({ f: 0.15 + Math.random() * 0.5, p: Math.random() * 6.28 }));
  for (let i = 0; i < b.length; i++) {
    const t = i / rate;
    lp += 0.08 * ((Math.random() * 2 - 1) - lp);
    lp2 += 0.25 * (lp - lp2);
    // the swells: periods that fit the loop, so it joins without a seam
    let sw = 0;
    for (const s of swells) sw += Math.sin(6.2832 * Math.round(s.f * 6) / 6 * t + s.p);
    b[i] = lp2 * 2.2 * (0.65 + 0.12 * sw);
  }
  // drums: a war drum here and there under it
  for (let at = 0.2; at < 5.8; at += 0.45 + Math.random() * 0.5) {
    const i0 = Math.floor(at * rate), f0 = 70 + Math.random() * 30;
    for (let j = 0; j < rate * 0.35 && i0 + j < b.length; j++) {
      const t = j / rate;
      b[i0 + j] += Math.sin(6.2832 * f0 * t * (1 - t)) * Math.exp(-t * 11) * 0.55;
    }
  }
  // steel: a ring of a few inharmonic partials after a bright tick, two to six a second
  for (let at = 0.05; at < 4.2; at += 0.08 + Math.random() * 0.35) {
    const i0 = Math.floor(at * rate), base = 1400 + Math.random() * 1800, g = 0.3 + Math.random() * 0.5;
    const parts = [1, 1.47, 2.09, 2.76].map((m) => base * m);
    for (let j = 0; j < rate * 0.25 && i0 + j < k.length; j++) {
      const t = j / rate;
      let v = (Math.random() * 2 - 1) * Math.exp(-t * 90) * 0.6;
      for (let q = 0; q < parts.length; q++) v += Math.sin(6.2832 * parts[q] * t) * Math.exp(-t * (18 + q * 9)) * (0.5 / (q + 1));
      k[i0 + j] += v * g;
    }
  }
  // each as loud as it can be: the mix sets how loud they play
  for (const d of [b, k]) {
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.9 / peak;
  }
  return { bed, clash };
}

/**
 * The war heard from afar, from `farMix`: a murmur to a roar, muffled by distance, from the side
 * it lies on. It plays through the master level, so muting and a hidden tab silence it; it is
 * taken down altogether once it has been silent a while.
 */
export function setDistantBattle(mix: { vol: number; pan: number; lp: number; roar: number }) {
  if (!ctx || !groups) return;
  const quiet = mix.vol <= 0.001 || muted || hidden || groupLevel.ambience === 0;
  if (!farVoice) {
    if (quiet) return;
    const { bed: bedBuf, clash: clashBuf } = battleBuffers(ctx);
    const bedSrc = ctx.createBufferSource(), clashSrc = ctx.createBufferSource();
    bedSrc.buffer = bedBuf; clashSrc.buffer = clashBuf;
    bedSrc.loop = clashSrc.loop = true;
    const bed = ctx.createGain(), clash = ctx.createGain(), lp = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    bed.gain.value = clash.gain.value = 0;
    lp.type = 'lowpass'; lp.Q.value = 0.5;
    bedSrc.connect(bed).connect(lp);
    clashSrc.connect(clash).connect(lp);
    lp.connect(pan).connect(groups.ambience.bed!);
    bedSrc.start(0, Math.random() * 6);
    clashSrc.start(0, Math.random() * 4);
    farVoice = { srcs: [bedSrc, clashSrc], bed, clash, lp, pan, quietSince: Infinity };
  }
  const now = ctx.currentTime, v = farVoice;
  const vol = quiet ? 0 : mix.vol;
  v.bed.gain.setTargetAtTime(vol, now, 0.7);
  v.clash.gain.setTargetAtTime(vol * (0.25 + 0.75 * mix.roar) * 0.8, now, 0.7);
  v.lp.frequency.setTargetAtTime(mix.lp, now, 0.7);
  v.pan.pan.setTargetAtTime(mix.pan, now, 0.5);
  if (!quiet) { v.quietSince = Infinity; return; }
  if (v.quietSince === Infinity) v.quietSince = now;
  // silent four seconds: let it go, so a quiet world holds no loops
  if (now - v.quietSince > 4 || muted || hidden) {
    for (const src of v.srcs) src.stop(now + 3);
    farVoice = null;
  }
}

/**
 * The distant battle through the game's own mix, rendered offline for listening to a change:
 * each mix in turn for `secs`, easing from one to the next as walking would.
 */
export async function renderDistantBattle(mixes: { vol: number; pan: number; lp: number; roar: number }[], secs: number) {
  const rate = 44100, off = new OfflineAudioContext(2, Math.floor(rate * secs * mixes.length), rate);
  const fx = fxGraph(off);
  const { bed: bedBuf, clash: clashBuf } = battleBuffers(off);
  const bedSrc = off.createBufferSource(), clashSrc = off.createBufferSource();
  bedSrc.buffer = bedBuf; clashSrc.buffer = clashBuf;
  bedSrc.loop = clashSrc.loop = true;
  const bed = off.createGain(), clash = off.createGain(), lp = off.createBiquadFilter(), pan = off.createStereoPanner();
  bed.gain.value = clash.gain.value = 0;
  lp.type = 'lowpass'; lp.Q.value = 0.5;
  bedSrc.connect(bed).connect(lp); clashSrc.connect(clash).connect(lp); lp.connect(pan).connect(fx.groups.ambience.bed!);
  mixes.forEach((m, i) => {
    const at = i * secs;
    bed.gain.setTargetAtTime(m.vol, at, 0.7);
    clash.gain.setTargetAtTime(m.vol * (0.25 + 0.75 * m.roar) * 0.8, at, 0.7);
    lp.frequency.setTargetAtTime(m.lp, at, 0.7);
    pan.pan.setTargetAtTime(m.pan, at, 0.5);
  });
  bedSrc.start(0); clashSrc.start(0);
  return off.startRendering();
}

/** Whether the distant battle is sounding, and how loud it is heading for: for the tests. */
export function distantBattleState() {
  return { on: !!farVoice, vol: farVoice ? farVoice.bed.gain.value : 0 };
}

/** How loud a waterfall is for how near it is: nothing out of earshot, and no louder than hard rain. */
export function fallsLevel(near: number) {
  return near <= 0 ? 0 : 0.14 * near * near;
}

/** How loud the rain is for how hard it falls: nothing when fair, and never over the fight. */
export function rainLevel(amount: number) {
  return amount <= 0 ? 0 : 0.03 + 0.11 * amount * amount;
}

export function setAudioHidden(value: boolean) {
  if (value) resetCombatMix();
  hidden = value;
  if (master) master.gain.value = muted || hidden ? 0 : LEVEL;
  syncAmbience();
}

/** Called from a real gesture, including the first input after ?autostart. */
export function unlockAudio() {
  if (!muted && !hidden) ac();
}

/**
 * A capture phrase can start only once a gesture has unlocked the context,
 * and only while sound is on and the tab is showing. It does not create a context of its own.
 * A suspended context still counts: snd() resumes it, the same as every other cue.
 */
export function captureAudible(): boolean {
  return !muted && !hidden && !!ctx;
}

// ---------- voices ----------

/** Where a sound plays: volume (distance), stereo position and how much hall it gets. */
export interface Place {
  vol?: number;
  pan?: number;
  wet?: number;
  delay?: number;
  /** May be dropped when busy, independent of its mix. */
  minor?: boolean;
  /** Lowpass over the whole sound, for something far off. */
  lp?: number;
  combat?: 'background' | 'critical';
  /** Which slider it answers to (default Combat); `interface` answers only to mute. */
  group?: Channel;
}

interface Env { at?: number; dur: number; gain: number; attack?: number; /** hold at full before the decay, in seconds */ hold?: number }
interface OscOpts extends Env { type?: OscillatorType; f: number; to?: number; /** seconds the slide takes (default: dur) */ slide?: number; detune?: number; vib?: [rate: number, cents: number]; lp?: number; lpTo?: number; q?: number }
interface NoiseOpts extends Env { f: number; to?: number; slide?: number; q?: number; filter?: BiquadFilterType; rate?: number }

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** The mouth's first three formants for each vowel, Hz, for a grown man's voice. */
const FORMANTS: Record<Vowel, [number, number, number]> = {
  a: [730, 1090, 2440], o: [570, 840, 2410], u: [300, 870, 2240], e: [530, 1840, 2480], i: [270, 2290, 3010],
};

interface Route { combat: CombatMix; bus: AudioNode; reverb: ConvolverNode | null; groups: Record<SoundGroup, Group>; white?: AudioBuffer | null }

/** One sound: a gain and pan that its voices feed, and a send to the hall. */
class Snd {
  readonly t: number;
  private out: GainNode;
  private critical?: CombatMix;
  private srcs = 0;
  private nodes: AudioNode[] = [];
  private noiseBuf: AudioBuffer | null;

  constructor(readonly c: BaseAudioContext, p: Place, route?: Route) {
    this.noiseBuf = route ? (route.white ?? null) : white;
    this.t = c.currentTime + 0.005 + (p.delay ?? 0);
    this.out = c.createGain();
    this.out.gain.value = p.vol ?? 1;
    let tail: AudioNode = this.out;
    if (p.lp && p.lp < 16000) {
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = p.lp;
      lp.Q.value = 0.5;
      tail.connect(lp);
      this.nodes.push(lp);
      tail = lp;
    }
    if (p.pan && c.createStereoPanner) {
      const pan = c.createStereoPanner();
      pan.pan.value = Math.max(-1, Math.min(1, p.pan));
      // after the low-pass, if there is one, so a far sound is both muffled and to one side
      tail.connect(pan);
      this.nodes.push(pan);
      tail = pan;
    }
    const ch = p.group ?? 'combat';
    const grp = ch === 'interface' ? null : (route ? route.groups : groups)?.[ch] ?? null;
    const mix = route?.combat ?? combat;
    if (p.combat === 'critical') this.critical = mix;
    // the other fights' quieter mix is Combat's; a voice or footstep keeps to its own slider
    const background = p.combat === 'background' && ch === 'combat' ? mix : undefined;
    tail.connect(background?.dry ?? grp?.dry ?? route?.bus ?? bus!);
    const rev = background?.send ?? grp?.wet ?? (route ? route.reverb : reverb);
    if (p.wet && rev) {
      const send = c.createGain();
      send.gain.value = p.wet;
      tail.connect(send).connect(rev);
      this.nodes.push(send);
    }
  }

  /** Only admitted impact sounds can change the mix. This includes flight delay. */
  contact(at = 0) {
    this.critical?.contact(this.t + at);
  }

  private env(g: AudioParam, o: Env) {
    const t0 = this.t + (o.at ?? 0), a = o.attack ?? 0.005, h = o.hold ?? 0;
    g.setValueAtTime(0.0001, t0);
    g.linearRampToValueAtTime(o.gain, t0 + a);
    if (h) g.setValueAtTime(o.gain, t0 + a + h);
    g.exponentialRampToValueAtTime(0.0001, t0 + Math.max(o.dur, a + h + 0.01));
    return t0 + Math.max(o.dur, a + h + 0.01);
  }

  private track(s: AudioScheduledSourceNode, ...n: AudioNode[]) {
    this.srcs++;
    voices++;
    this.nodes.push(...n);
    s.onended = () => {
      voices--;
      n.forEach((x) => x.disconnect());
      if (--this.srcs === 0) { this.out.disconnect(); this.nodes.forEach((x) => x.disconnect()); }
    };
  }

  osc(o: OscOpts) {
    const c = this.c, t0 = this.t + (o.at ?? 0);
    const s = c.createOscillator(), g = c.createGain();
    s.type = o.type ?? 'sine';
    s.frequency.setValueAtTime(o.f, t0);
    if (o.to) s.frequency.exponentialRampToValueAtTime(Math.max(10, o.to), t0 + (o.slide ?? o.dur));
    if (o.detune) s.detune.value = o.detune;
    const nodes: AudioNode[] = [s, g];
    if (o.vib) {
      const l = c.createOscillator(), d = c.createGain();
      l.frequency.value = o.vib[0];
      d.gain.value = o.vib[1];
      l.connect(d).connect(s.detune);
      l.start(t0);
      l.stop(t0 + o.dur + 0.05);
      nodes.push(l, d);
    }
    let head: AudioNode = s;
    if (o.lp) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(o.lp, t0);
      if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t0 + o.dur);
      f.Q.value = o.q ?? 0.7;
      s.connect(f);
      head = f;
      nodes.push(f);
    }
    head.connect(g).connect(this.out);
    const end = this.env(g.gain, o);
    s.start(t0);
    s.stop(end + 0.05);
    this.track(s, ...nodes);
    return this;
  }

  noise(o: NoiseOpts) {
    const c = this.c, t0 = this.t + (o.at ?? 0);
    if (!this.noiseBuf) return this;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf;
    if (o.rate) s.playbackRate.value = o.rate;
    f.type = o.filter ?? 'bandpass';
    f.frequency.setValueAtTime(o.f, t0);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t0 + (o.slide ?? o.dur));
    f.Q.value = o.q ?? 1;
    s.connect(f).connect(g).connect(this.out);
    const end = this.env(g.gain, o);
    // the noise buffer is 4 s and no one-shot is that long: start anywhere that leaves room
    s.start(t0, Math.random() * Math.max(0, 3.9 - (end - t0)));
    s.stop(end + 0.05);
    this.track(s, s, f, g);
    return this;
  }

  /**
   * A voice: a throat's buzz at a pitch that moves, breath, and the mouth's three formants moving
   * from vowel to vowel, so it is heard as someone shouting, not a tone. A growl roughens it.
   */
  voice(o: VoiceShape) {
    const c = this.c, t0 = this.t + (o.at ?? 0), dur = o.dur;
    const env = c.createGain();
    const nodes: AudioNode[] = [env];
    // the throat
    const src = c.createOscillator();
    src.type = 'sawtooth';
    o.pitch.forEach(([at, f], i) => {
      const t = t0 + at * dur, hz = Math.max(20, o.f0 * f);
      if (i === 0) src.frequency.setValueAtTime(hz, t); else src.frequency.exponentialRampToValueAtTime(hz, t);
    });
    const vib = c.createOscillator(), vd = c.createGain();
    vib.frequency.value = 5 + Math.random() * 2;
    vd.gain.value = 18;
    vib.connect(vd).connect(src.detune);
    nodes.push(vib, vd);
    const throat = c.createGain();
    throat.gain.value = 1 - (o.breath ?? 0.2) * 0.6;
    src.connect(throat);
    nodes.push(throat);
    let into: AudioNode = throat;
    if (o.growl) {
      // a growl: the buzz beaten by a slow rough pulse
      const am = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
      am.gain.value = 1 - o.growl[1];
      lfo.type = 'square';
      lfo.frequency.value = o.growl[0];
      depth.gain.value = o.growl[1];
      lfo.connect(depth).connect(am.gain);
      throat.connect(am);
      into = am;
      nodes.push(am, lfo, depth);
      lfo.start(t0); lfo.stop(t0 + dur + 0.1);
    }
    // breath, through the same mouth
    const breath = c.createGain();
    breath.gain.value = (o.breath ?? 0.2) * 1.6;
    nodes.push(breath);
    let air: AudioBufferSourceNode | null = null;
    if (this.noiseBuf) {
      air = c.createBufferSource();
      air.buffer = this.noiseBuf;
      air.connect(breath);
      nodes.push(air);
    }
    // the mouth: three formants in parallel, moving along the vowels
    const sum = c.createGain();
    nodes.push(sum);
    for (let k = 0; k < 3; k++) {
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = [5, 9, 12][k] * (o.shriek ? 0.5 : 1);
      o.vowels.forEach(([at, v], i) => {
        const t = t0 + at * dur, hz = FORMANTS[v][k] * o.mouth;
        if (i === 0) f.frequency.setValueAtTime(hz, t); else f.frequency.linearRampToValueAtTime(hz, t);
      });
      const g = c.createGain();
      g.gain.value = [1, 0.55, 0.3][k] * [1, 1.4, 2][k];
      into.connect(f); breath.connect(f);
      f.connect(g).connect(sum);
      nodes.push(f, g);
    }
    sum.connect(env).connect(this.out);
    const end = this.env(env.gain, o);
    src.start(t0); vib.start(t0);
    src.stop(end + 0.05); vib.stop(end + 0.05);
    if (air) { air.start(t0, Math.random() * Math.max(0, 3.9 - dur)); air.stop(end + 0.05); }
    this.track(src, ...nodes);
    return this;
  }

  /** Inharmonic partials of struck metal, glass or a bell. */
  ring(base: number, ratios: number[], o: { at?: number; dur: number; gain: number; type?: OscillatorType }) {
    ratios.forEach((r, i) => this.osc({ at: o.at, f: base * r * rnd(0.99, 1.01), dur: o.dur / (1 + i * 0.35), gain: o.gain / (1 + i * 0.6), attack: 0.002, type: o.type }));
    return this;
  }
}

/** A sound if the context is up; null when muted, or when busy and it is minor. */
function snd(p: Place = {}) {
  const c = ac();
  if (!c || muted || hidden || !bus) return null;
  if (voices > (p.minor ? 90 : 220)) return null;
  // a slider at nothing starts nothing: no sources, no voices counted
  const ch = p.group ?? 'combat';
  if (ch !== 'interface' && groupLevel[ch] === 0) return null;
  return new Snd(c, p);
}

/** Clicks, rewards and fanfares: heard at the master level whatever the sliders say. */
const ui = (p: Place = {}) => snd({ ...p, group: 'interface' });

// ---------- melee ----------

/** How a weapon sounds: weight (0 light to 1 heavy), and edge (blade) or blunt. */
export interface Blow {
  weapon?: string;
  crit?: boolean;
  style?: boolean;
  material?: 'plate' | 'chain' | 'leather' | 'bone';
}

function weight(w = 'sword') {
  return ({ dagger: 0.1, sword: 0.45, spores: 0.2, claws: 0.3, fangs: 0.35, axe: 0.75, mace: 0.8, staff: 0.6, spear: 0.5, greatsword: 0.75, halberd: 0.85, greataxe: 0.95, fists: 0.85, branch: 0.95 } as Record<string, number>)[w] ?? 0.5;
}

function whoosh(s: Snd, w: number, power: number, lead = 0) {
  // For a timed swing, let the air build through the wind-up and crest just before contact.
  const len = lead ? lead + 0.08 : 0.14 + w * 0.1;
  const peak = lead ? Math.max(0.005, lead - 0.04) : len * 0.55;
  s.noise({ f: 2600 - w * 1300, to: 520 - w * 250, q: 1.3, dur: len, attack: peak, gain: 0.32 * power });
  s.noise({ at: 0.01, f: 5200 - w * 2000, to: 1800, q: 2, dur: len * 0.8, attack: len * 0.5, gain: 0.08 * power });
}

function flesh(s: Snd, w: number, at: number, big: number, weapon?: string) {
  s.osc({ at, f: 170 - w * 60, to: 42, dur: 0.16 + w * 0.08, gain: 0.75 * big });
  s.noise({ at, f: 2400, to: 300, filter: 'lowpass', q: 0.8, dur: 0.09 + w * 0.04, gain: 0.7 * big });
  s.noise({ at: at + 0.004, f: 850, q: 0.9, dur: 0.06, gain: 0.45 * big });
  if (weapon === 'claws') {
    for (let i = 0; i < 3; i++) s.noise({ at: at + i * 0.03, f: rnd(1800, 3200), to: 900, q: 3, dur: 0.05, gain: 0.25 * big });
  } else if (weapon === 'fangs') {
    s.noise({ at: at - 0.02, f: 3000, q: 1.5, dur: 0.02, gain: 0.35 * big });
    s.osc({ at, type: 'sawtooth', f: 95, to: 70, lp: 500, dur: 0.22, gain: 0.12 * big });
  } else if (w < 0.6) {
    // an edge: a short bright "shk" on top of the thud
    s.noise({ at, f: 4500, filter: 'highpass', dur: 0.045, gain: 0.22 * big });
  }
}

/** A swing that connects: the whoosh, then a meaty impact. Crits crack harder. */
function meleeHit(b: Blow, p: Place, door = false) {
  const s = snd(p);
  if (!s) return;
  const w = weight(b.weapon);
  whoosh(s, w, 0.6);
  const at = 0.07 + w * 0.03;
  if (door) {
    s.contact(at);
    s.osc({ at, f: 120, to: 55, dur: 0.35, gain: 0.8 });
    s.osc({ at, type: 'triangle', f: 230, to: 160, dur: 0.12, gain: 0.3 });
    s.noise({ at, f: 900, filter: 'lowpass', dur: 0.25, gain: 0.6 });
    s.noise({ at: at + 0.04, f: 3000, q: 2, dur: 0.15, gain: 0.08 });
    return;
  }
  meleeContact(s, b, at);
}

/** Short resonances on the same voice and contact as the underlying blow. */
function surface(s: Snd, material: Blow['material'], at: number) {
  switch (material) {
    case 'plate':
      // Higher than a shield block and much shorter than a parry.
      s.ring(rnd(1020, 1110), [1, 1.74], { at, dur: 0.19, gain: 0.15 });
      break;
    case 'chain':
      s.noise({ at, f: rnd(5400, 6500), q: 3, attack: 0.002, dur: 0.065, gain: 0.35 });
      s.noise({ at: at + 0.031, f: rnd(3500, 4300), q: 3, attack: 0.003, dur: 0.08, gain: 0.32 });
      break;
    case 'leather':
      s.osc({ at, type: 'triangle', f: rnd(365, 405), to: 160, attack: 0.004, dur: 0.115, gain: 0.24 });
      break;
    case 'bone':
      s.osc({ at, type: 'triangle', f: rnd(790, 880), to: 470, attack: 0.001, dur: 0.066, gain: 0.28 });
      s.osc({ at, f: rnd(1910, 2090), to: 1400, attack: 0.001, dur: 0.04, gain: 0.18 });
      break;
  }
}

function meleeContact(s: Snd, b: Blow, at: number) {
  s.contact(at);
  flesh(s, weight(b.weapon), at, b.crit ? 1.35 : b.style ? 1.15 : 1, b.weapon);
  if (b.crit) {
    s.noise({ at, f: 3500, filter: 'highpass', dur: 0.03, gain: 0.6 });
    s.osc({ at: at + 0.01, f: 85, to: 28, dur: 0.35, gain: 0.65 });
    s.noise({ at: at + 0.02, f: 600, filter: 'lowpass', dur: 0.3, gain: 0.25 });
  }
  if (b.material) surface(s, b.material, at);
}

/** A ram against a gate: the gate's blow, under a deep, slow thud of the trunk. */
function ramBlow(p: Place) {
  meleeHit({ weapon: 'branch' }, p, true);
  const s = snd(p);
  if (!s) return;
  s.osc({ at: 0.09, f: 70, to: 28, dur: 0.7, gain: 0.95 });
  s.noise({ at: 0.09, f: 320, filter: 'lowpass', dur: 0.5, gain: 0.55 });
  s.osc({ at: 0.12, type: 'triangle', f: 48, to: 32, dur: 0.5, gain: 0.35 });
}

/** All air: a long whoosh that carries on past where the target was. */
function meleeMiss(b: Blow, p: Place) {
  const s = snd(p);
  if (!s) return;
  const w = weight(b.weapon);
  const len = 0.28 + w * 0.12;
  s.noise({ f: 3000 - w * 1200, to: 380, q: 1.6, dur: len, attack: len * 0.45, gain: 0.5 });
  s.noise({ at: 0.02, f: 6000, to: 1500, q: 2.5, dur: len * 0.9, attack: len * 0.4, gain: 0.12 });
  // the follow-through falls away, a little quieter and lower
  s.noise({ at: len * 0.6, f: 900, to: 250, q: 1.2, dur: 0.2, attack: 0.06, gain: 0.14 });
}

/** The target slips aside: the swing's whoosh, then a quick body-and-cloth swish. */
function meleeEvade(b: Blow, p: Place) {
  const s = snd(p);
  if (!s) return;
  const w = weight(b.weapon);
  whoosh(s, w, 0.7);
  s.noise({ at: 0.08, f: 3200, to: 1400, filter: 'highpass', q: 0.7, dur: 0.22, attack: 0.05, gain: 0.18 });
  s.noise({ at: 0.1, f: 1500, to: 700, q: 1.5, dur: 0.18, attack: 0.07, gain: 0.2 });
  s.noise({ at: 0.24, f: 300, filter: 'lowpass', dur: 0.06, gain: 0.25 }); // a foot lands
}

/** Steel meets steel: a bright ringing clang with a scrape. */
function meleeParry(b: Blow, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.25 });
  if (!s) return;
  const w = weight(b.weapon);
  whoosh(s, w, 0.5);
  const at = 0.06 + w * 0.03;
  s.noise({ at, f: 3500, filter: 'highpass', dur: 0.03, gain: 0.7 });
  s.ring(rnd(760, 900), [1, 1.48, 2.09, 2.76, 3.64, 4.9], { at, dur: 0.75, gain: 0.3 });
  s.ring(rnd(1500, 1700), [1, 1.33], { at: at + 0.003, dur: 0.4, gain: 0.08 });
  s.noise({ at: at + 0.05, f: 4200, to: 2200, q: 5, dur: 0.2, attack: 0.02, gain: 0.12 });
}

/** A shield takes it: a deep wooden thunk with a dull iron rim. */
function meleeBlock(b: Blow, p: Place, arrow = false) {
  const s = snd(p);
  if (!s) return;
  const w = weight(b.weapon);
  if (!arrow) whoosh(s, w, 0.5);
  const at = arrow ? 0 : 0.06 + w * 0.03;
  const k = arrow ? 0.7 : 1;
  s.osc({ at, f: 210, to: 85, dur: 0.18, gain: 0.85 * k });
  s.osc({ at, type: 'triangle', f: 125, to: 100, dur: 0.24, gain: 0.3 * k });
  s.noise({ at, f: 1100, filter: 'lowpass', q: 1.2, dur: 0.12, gain: 0.8 * k });
  s.ring(rnd(300, 360), [1, 1.62, 2.31], { at, dur: 0.22, gain: 0.1 * k, type: 'triangle' });
}

/** A ward soaks the blow: a muffled thump and a glassy ting. */
function absorbed(p: Place) {
  const s = snd({ ...p, wet: 0.3 });
  if (!s) return;
  s.noise({ f: 500, filter: 'lowpass', dur: 0.12, gain: 0.7 });
  s.ring(1250, [1, 1.5, 2.25], { at: 0.005, dur: 0.45, gain: 0.2 });
}

// ---------- bows ----------

function draw(p: Place = {}) {
  if (!ctx) return;
  const s = snd(p);
  if (!s) return;
  s.noise({ f: 380, to: 950, q: 7, dur: 0.85, attack: 0.6, gain: 0.18 });
  s.osc({ type: 'sawtooth', f: 62, to: 96, lp: 420, q: 4, dur: 0.85, attack: 0.6, gain: 0.05 });
  for (let i = 0; i < 4; i++) s.noise({ at: 0.1 + i * 0.16 + rnd(0, 0.05), f: rnd(500, 900), q: 9, dur: 0.05, gain: 0.05 });
}

/** A slack string flutters against the bow before it settles. */
function bowSlack() {
  if (!ctx) return;
  const s = snd();
  if (!s) return;
  s.noise({ f: 1100, to: 420, q: 3.5, dur: 0.085, gain: 0.23 });
  s.osc({ type: 'triangle', f: 96, to: 55, dur: 0.09, gain: 0.1 });
  s.noise({ at: 0.043, f: 620, q: 1.6, dur: 0.055, gain: 0.12 });
}

function loose(p: Place = {}, big = false) {
  const s = snd(p);
  if (!s) return;
  s.osc({ type: 'triangle', f: 190, to: 150, slide: 0.08, dur: 0.3, gain: 0.4 });
  s.osc({ type: 'square', f: 380, to: 300, lp: 1500, dur: 0.1, gain: 0.06 });
  s.noise({ f: 4000, filter: 'highpass', dur: 0.05, gain: 0.25 });
  s.noise({ at: 0.02, f: 3200, to: 1300, q: 1.5, dur: big ? 0.45 : 0.3, attack: 0.03, gain: big ? 0.25 : 0.16 });
}

function arrowHit(crit: boolean, p: Place) {
  const s = snd(p);
  if (!s) return;
  s.contact();
  const k = crit ? 2.1 : 1.6;
  s.noise({ f: 2200, filter: 'lowpass', dur: 0.06, gain: 0.55 * k });
  s.osc({ f: 320, to: 110, dur: 0.09, gain: 0.45 * k });
  s.osc({ type: 'triangle', f: 640, to: 420, dur: 0.05, gain: 0.16 });
  if (crit) s.osc({ at: 0.005, f: 90, to: 32, dur: 0.3, gain: 0.5 });
}

function arrowWhiz(p: Place) {
  const s = snd(p);
  if (!s) return;
  s.noise({ f: 4500, to: 1800, q: 3, dur: 0.3, attack: 0.12, gain: 0.38 });
  s.noise({ at: 0.2, f: 400, filter: 'lowpass', dur: 0.05, gain: 0.22 }); // into the dirt
}

// ---------- spells ----------

export type School = 'fire' | 'cold' | 'energy' | 'holy' | 'light' | 'void' | 'nature';
const SCHOOLS = new Set(['fire', 'cold', 'energy', 'holy', 'light', 'void', 'nature']);
const school = (s: string): School => (SCHOOLS.has(s) ? s : 'energy') as School;

/** Pentatonic notes for sparkles and chimes. */
const PENTA = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349.3, 2637, 3136, 3520];

function sparkle(s: Snd, n: number, from: number, span: number, gain: number, lo = 0) {
  for (let i = 0; i < n; i++) {
    const f = PENTA[Math.floor(rnd(lo, PENTA.length))];
    s.osc({ at: from + rnd(0, span), f, dur: rnd(0.25, 0.5), gain: gain * rnd(0.6, 1), attack: 0.003 });
  }
}

function crackle(s: Snd, n: number, from: number, span: number, gain: number) {
  for (let i = 0; i < n; i++) s.noise({ at: from + rnd(0, span), f: rnd(1800, 5000), filter: 'highpass', dur: rnd(0.008, 0.025), gain: gain * rnd(0.4, 1) });
}

/** A sustained build while a spell is cast. Fades in, climbs, and stops when the cast ends. */
export interface Charge { stop(): void }

export function charge(sch: string, dur: number, heal = false): Charge | null {
  if (!ctx || muted || hidden || !bus || !groups || groupLevel.combat === 0) return null;
  const c = ac();
  if (!c) return null;
  const t0 = c.currentTime + 0.01, len = Math.max(0.5, dur), end = t0 + len + 2;
  const out = c.createGain();
  out.gain.setValueAtTime(0.0001, t0);
  out.gain.exponentialRampToValueAtTime(1, t0 + Math.min(0.6, len * 0.4));
  out.connect(groups.combat.dry);
  const send = c.createGain();
  send.gain.value = 0.35;
  out.connect(send);
  send.connect(groups.combat.wet);
  const nodes: AudioNode[] = [out, send];
  const srcs: AudioScheduledSourceNode[] = [];
  const S = school(sch);

  const add = (s: AudioScheduledSourceNode, ...n: AudioNode[]) => { srcs.push(s); nodes.push(s, ...n); s.start(t0); s.stop(end); };
  /** a held oscillator; gain swells from a to b over the cast */
  const tone = (type: OscillatorType, f: number, to: number, a: number, b: number, o: { lp?: number; lpTo?: number; q?: number; vib?: [number, number]; trem?: [number, number]; detune?: number } = {}) => {
    const s = c.createOscillator(), g = c.createGain();
    s.type = type;
    s.frequency.setValueAtTime(f, t0);
    s.frequency.exponentialRampToValueAtTime(to, t0 + len);
    if (o.detune) s.detune.value = o.detune;
    g.gain.setValueAtTime(a, t0);
    g.gain.linearRampToValueAtTime(b, t0 + len);
    let head: AudioNode = s;
    if (o.lp) {
      const fl = c.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.setValueAtTime(o.lp, t0);
      fl.frequency.exponentialRampToValueAtTime(o.lpTo ?? o.lp, t0 + len);
      fl.Q.value = o.q ?? 1;
      s.connect(fl);
      head = fl;
      nodes.push(fl);
    }
    if (o.vib) {
      const l = c.createOscillator(), d = c.createGain();
      l.frequency.value = o.vib[0];
      d.gain.value = o.vib[1];
      l.connect(d).connect(s.detune);
      add(l, d);
    }
    if (o.trem) {
      const tg = c.createGain(), l = c.createOscillator(), d = c.createGain();
      tg.gain.value = 1 - o.trem[1];
      l.frequency.setValueAtTime(o.trem[0], t0);
      l.frequency.linearRampToValueAtTime(o.trem[0] * 2, t0 + len);
      d.gain.value = o.trem[1];
      l.connect(d).connect(tg.gain);
      head.connect(tg);
      head = tg;
      add(l, d, tg);
    }
    head.connect(g).connect(out);
    add(s, g);
  };
  const hiss = (filter: BiquadFilterType, f: number, to: number, a: number, b: number, q = 1) => {
    const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = white;
    s.loop = true;
    fl.type = filter;
    fl.frequency.setValueAtTime(f, t0);
    fl.frequency.exponentialRampToValueAtTime(to, t0 + len);
    fl.Q.value = q;
    g.gain.setValueAtTime(a, t0);
    g.gain.linearRampToValueAtTime(b, t0 + len);
    s.connect(fl).connect(g).connect(out);
    add(s, fl, g);
  };

  if (heal) {
    // a warm major chord blooming, with a soft airy rise
    const root = S === 'void' ? 196 : 261.6;
    const third = S === 'void' ? 1.189 : 1.26;
    [1, third, 1.5, 2].forEach((r, i) => {
      tone('triangle', root * r, root * r * 1.01, 0.01, 0.05, { vib: [4.5 + i * 0.4, 6], lp: 1400, lpTo: 2600 });
      tone('sine', root * r * 2, root * r * 2.02, 0, 0.018, { detune: 7 });
    });
    hiss('bandpass', 1200, 3200, 0.005, 0.05, 1.5);
  } else if (S === 'fire') {
    tone('sine', 62, 110, 0.08, 0.28);
    tone('sawtooth', 58, 98, 0.02, 0.07, { lp: 220, lpTo: 600 });
    hiss('lowpass', 500, 2600, 0.04, 0.26, 0.8);
    hiss('bandpass', 2400, 4200, 0.005, 0.05, 2);
  } else if (S === 'cold') {
    [1318.5, 1760, 2093, 2637].forEach((f, i) => tone('sine', f, f * 1.06, 0.004, 0.025, { vib: [5 + i * 1.3, 18], detune: (i - 1.5) * 6 }));
    tone('triangle', 330, 392, 0.01, 0.05, { lp: 900 });
    hiss('highpass', 5000, 7000, 0.01, 0.08, 0.5);
    hiss('bandpass', 1800, 3600, 0.004, 0.05, 6);
  } else if (S === 'holy' || S === 'light') {
    // a choir-like pad of detuned saws, opening up
    const root = S === 'holy' ? 220 : 293.7;
    [1, 1.26, 1.5, 2].forEach((r) => {
      tone('sawtooth', root * r, root * r * 1.02, 0.006, 0.03, { lp: 500, lpTo: 2400, vib: [5.2, 9], detune: -8 });
      tone('sawtooth', root * r, root * r * 1.02, 0.006, 0.03, { lp: 500, lpTo: 2400, vib: [4.7, 9], detune: 8 });
    });
    tone('sine', root * 8, root * 8.2, 0, 0.02, { trem: [7, 0.6] });
    hiss('bandpass', 2500, 6000, 0.004, 0.04, 3);
  } else if (S === 'void') {
    tone('sawtooth', 55, 41, 0.05, 0.14, { lp: 380, lpTo: 700, q: 3 });
    tone('sawtooth', 55.9, 41.6, 0.05, 0.14, { lp: 380, lpTo: 700, q: 3 });
    tone('sine', 110, 82, 0.05, 0.18, { trem: [3, 0.5] });
    hiss('bandpass', 250, 1400, 0.03, 0.2, 2);
    hiss('bandpass', 2200, 1600, 0.01, 0.05, 9);
  } else if (S === 'nature') {
    hiss('bandpass', 1500, 2400, 0.03, 0.12, 0.8);
    tone('sawtooth', 190, 230, 0.01, 0.04, { lp: 1200, vib: [17, 35] });
    tone('sawtooth', 280, 300, 0.005, 0.025, { lp: 1600, vib: [23, 40] });
    tone('sine', 98, 130, 0.04, 0.12);
  } else {
    // energy: a crackling buzz whose pulse speeds up
    tone('sawtooth', 110, 330, 0.03, 0.12, { lp: 600, lpTo: 2600, q: 6, trem: [11, 0.7] });
    tone('square', 55, 82, 0.02, 0.05, { lp: 400 });
    tone('sine', 880, 1760, 0, 0.03, { vib: [9, 25] });
    hiss('highpass', 3000, 5000, 0.005, 0.04, 1);
  }
  voices += srcs.length;
  let done = false;
  srcs[0].onended = () => { voices -= srcs.length; nodes.forEach((n) => n.disconnect()); };
  return {
    stop() {
      if (done) return;
      done = true;
      const now = c.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), now);
      out.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      srcs.forEach((s) => { try { s.stop(now + 0.3); } catch { /* already stopped */ } });
    },
  };
}

/** The charge's last note falls away as the spell fizzles. */
function fizzleOut(p: Place = {}) {
  if (!ctx) return;
  const s = snd(p);
  if (!s) return;
  s.osc({ f: 620, to: 140, type: 'triangle', dur: 0.24, gain: 0.14 });
  s.noise({ f: 1850, to: 350, q: 1.2, dur: 0.19, gain: 0.12 });
}

/** A cast the hero broke: a short, dry crack with the spell's note snapped off, unlike a fizzle's fall. */
function castBreak(p: Place = {}) {
  if (!ctx) return;
  const s = snd({ ...p, wet: 0 });
  if (!s) return;
  s.noise({ f: 3400, to: 900, q: 0.7, attack: 0.001, dur: 0.06, gain: 0.55 });
  s.osc({ type: 'square', f: 190, to: 70, slide: 0.05, dur: 0.09, gain: 0.16 });
  s.osc({ type: 'triangle', f: 940, to: 240, slide: 0.06, dur: 0.11, gain: 0.15 });
}

export interface Release { aoe?: boolean; radius?: number; big?: boolean; drain?: boolean; stun?: boolean; root?: boolean }

/** The moment the spell leaves the hands: loud, wide and wet. */
function release(cue: string, r: Release, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + (r.aoe ? 0.55 : 0.35) });
  if (!s) return;
  const k = r.aoe ? 1.25 : r.big ? 1.15 : 1;
  switch (cue) {
    case 'hoarfrost':
      // A single fracture, with a low thump under the ringing ice.
      s.noise({ f: 5900, to: 480, slide: 0.075, q: 0.6, attack: 0.001, dur: 0.18, gain: 0.92 });
      s.osc({ type: 'sine', f: 206, to: 52, slide: 0.065, dur: 0.46, gain: 0.88 });
      s.noise({ f: 310, to: 85, q: 1.1, dur: 0.44, gain: 0.56 });
      for (const f of [1540, 2240, 3590]) {
        s.osc({ type: 'sine', at: 0.025, f, to: f * 0.94, dur: 0.52, gain: 0.075 });
      }
      break;
    case 'mana_collapse':
      // A glass edge over a low, falling chord. All voices start at the caster.
      s.noise({ f: 3800, to: 520, slide: 0.09, q: 0.8, dur: 0.26, gain: 0.7 });
      s.osc({ type: 'sine', f: 172, to: 48, slide: 0.12, dur: 0.75, gain: 0.86 });
      s.osc({ type: 'triangle', f: 322, to: 98, slide: 0.16, dur: 0.52, gain: 0.43 });
      s.noise({ f: 440, to: 110, attack: 0.035, q: 1.2, dur: 0.82, gain: 0.54 });
      break;
    case 'thunderclap':
      // The snap stays at the caster. A second short tear fuses with the first.
      s.noise({ f: 1450, filter: 'highpass', attack: 0.001, dur: 0.085, gain: 0.94 });
      s.noise({ f: 3400, to: 650, q: 0.7, attack: 0.002, hold: 0.008, dur: 0.2, gain: 0.76 });
      s.noise({ at: rnd(0.018, 0.032), f: 4800, to: 1200, filter: 'lowpass', attack: 0.001, dur: 0.1, gain: 0.7 });
      crackle(s, 4, 0.012, 0.065, 0.44);
      break;
    case 'fire':
      // A spark catches, then the flame opens up and rushes away from the hand.
      s.noise({ f: 3600, to: 1100, q: 0.65, attack: 0.001, dur: 0.065, gain: 0.40 });
      s.noise({ f: 320, to: 2550, slide: 0.085, filter: 'lowpass', attack: 0.032, hold: 0.04, dur: 0.46 * k, gain: 0.52 * k });
      s.noise({ at: 0.047, f: 1470, to: 230, slide: 0.26, q: 0.95, attack: 0.055, dur: 0.5 * k, gain: 0.42 * k });
      s.osc({ type: 'triangle', f: 155, to: 60, slide: 0.14, attack: 0.009, dur: 0.28 * k, gain: 0.42 * k });
      crackle(s, r.aoe ? 10 : 3, 0.01, r.aoe ? 0.55 : 0.11, 0.21);
      break;
    case 'frost_lance':
    case 'cold':
      // A quick sweep of air and a short glassy edge. Save the fracture for contact.
      s.noise({ f: 1350, to: 4300, slide: 0.095, q: 1.25, attack: 0.012, dur: 0.35 * k, gain: 0.61 * k });
      s.noise({ at: 0.027, f: 3400, to: 820, q: 1.5, attack: 0.032, dur: 0.39 * k, gain: 0.33 });
      s.ring(rnd(1290, 1390), [1, 1.48, 2.09], { at: 0.008, dur: 0.38, gain: 0.14 });
      s.osc({ f: 275, to: 95, slide: 0.095, dur: 0.19, gain: (cue === 'frost_lance' ? 0.34 : 0.21) * k });
      break;
    case 'holy':
      s.ring(523.3, [1, 2.0, 2.76, 4.07, 5.4], { dur: 1.8, gain: 0.25 * k });
      s.noise({ f: 2500, filter: 'highpass', dur: 0.05, gain: 0.35 });
      [1, 1.26, 1.5, 2].forEach((x, i) => s.osc({ at: 0.01, type: 'sawtooth', f: 220 * x, lp: 2400, lpTo: 600, dur: 1.1 * k, attack: 0.05, gain: 0.05, detune: i % 2 ? 7 : -7 }));
      sparkle(s, 6, 0.05, 0.5, 0.04, 3);
      break;
    case 'light':
      [1, 1.26, 1.5, 2, 2.52].forEach((x, i) => s.osc({ type: 'sawtooth', f: 293.7 * x, lp: 600, lpTo: 5000, dur: 0.9 * k, attack: 0.12, gain: 0.05, detune: i * 3 }));
      s.ring(1174.7, [1, 2.0, 2.76], { at: 0.1, dur: 1.2, gain: 0.15 });
      s.noise({ f: 1500, to: 7000, q: 1.5, dur: 0.4, attack: 0.1, gain: 0.25 * k });
      sparkle(s, 8, 0.1, 0.6, 0.04, 4);
      break;
    case 'oblivion':
    case 'void': {
      // The pull belongs to the caster, even on a resist. Leave the low hit to the target.
      const pull = r.big ? 0.145 : 0.105;
      s.noise({ f: 320, to: 2350, slide: pull, q: 1.45, attack: pull, dur: pull + 0.09, gain: 0.56 * k });
      for (const detune of [-12, 12]) {
        s.osc({ type: 'sawtooth', f: 132, to: 196, detune, slide: pull, lp: 440, lpTo: 1180,
          attack: pull * 0.8, dur: pull + 0.15, gain: 0.17 * k });
      }
      if (r.drain) s.noise({ at: 0.35, f: 600, to: 3000, q: 4, dur: 0.6, attack: 0.5, gain: 0.15 });
      break;
    }
    case 'nature':
      s.noise({ f: 2800, to: 600, q: 1.4, dur: 0.25, attack: 0.02, gain: 0.6 * k });
      s.osc({ type: 'triangle', f: 950, to: 280, dur: 0.08, gain: 0.25 });
      s.noise({ at: 0.06, f: 1800, q: 0.8, dur: 0.45 * k, attack: 0.1, gain: 0.18 });
      s.osc({ at: 0.02, f: 140, to: 60, dur: 0.3, gain: 0.5 * k });
      for (let i = 0; i < 5; i++) s.osc({ at: 0.05 + i * 0.07, type: 'triangle', f: [392, 440, 523, 587, 659][i] * 2, dur: 0.18, gain: 0.04 });
      break;
    default: // energy: a crack of lightning and a falling zap
      s.noise({ f: 1500, filter: 'highpass', dur: 0.05, gain: 0.8 * k });
      s.osc({ type: 'sawtooth', f: 2200, to: 70, dur: 0.3, gain: 0.22 * k, lp: 6000 });
      s.osc({ type: 'square', f: 1100, to: 60, dur: 0.2, gain: 0.06, lp: 3000 });
      crackle(s, 10, 0.0, 0.25, 0.35);
      s.noise({ at: 0.04, f: 500, to: 70, filter: 'lowpass', dur: (r.big || r.aoe ? 1.6 : 0.7), gain: (r.big || r.aoe ? 0.7 : 0.4) });
      s.ring(880, [1, 1.5], { at: 0.02, dur: 0.5, gain: 0.05 });
  }
  if (r.aoe) {
    // a wide blast under everything
    s.osc({ at: 0.04, f: 70, to: 24, dur: 1.4, gain: 0.8 });
    s.noise({ at: 0.04, f: 3500, to: 120, filter: 'lowpass', dur: 1.5, gain: 0.55 });
  }
  if (r.stun) s.ring(1180, [1, 1.04, 2.1], { at: 0.15, dur: 1.1, gain: 0.08 });
  if (r.root) {
    s.noise({ at: 0.1, f: 250, filter: 'lowpass', dur: 0.5, attack: 0.1, gain: 0.4 });
    s.osc({ at: 0.1, f: 70, to: 45, dur: 0.6, gain: 0.35 });
  }
}

/** The thunder comes from the target. Keep some midrange above the low roll for small speakers. */
function thunderclap(s: Snd, k: number) {
  s.osc({ type: 'triangle', f: 145, to: 48, slide: 0.13, dur: 0.32, attack: 0.004, hold: 0.02, gain: 0.5 * k });
  s.noise({ f: 1700, to: 180, filter: 'lowpass', dur: 0.48, attack: 0.008, gain: 0.88 * k });
  // Successive reflections arrive farther apart, each duller than the last.
  s.noise({ at: 0.09, f: 780, to: 175, filter: 'lowpass', attack: 0.035, dur: 0.96, gain: 0.51 });
  s.noise({ at: rnd(0.2, 0.25), f: 510, to: 120, filter: 'lowpass', attack: 0.07, dur: 1.04, gain: 0.45 });
  s.noise({ at: rnd(0.39, 0.46), f: 340, to: 85, filter: 'lowpass', attack: 0.105, dur: 1.17, gain: 0.33 });
  s.noise({ at: rnd(0.68, 0.8), f: 220, to: 65, filter: 'lowpass', attack: 0.15, dur: 1.14, gain: 0.21 });
}

/** The spell lands on its target. */
function impact(cue: string, crit: boolean, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.2 });
  if (!s) return;
  s.contact();
  const k = crit ? 1.35 : 1;
  switch (cue) {
    case 'thunderclap':
      thunderclap(s, k);
      break;
    case 'fire':
      // The burst starts wide and collapses into a low roar. A few embers outlast it.
      s.osc({ f: 135, to: 44, slide: 0.11, attack: 0.005, hold: 0.024, dur: 0.43, gain: 0.59 * k });
      s.noise({ f: 2650, to: 290, slide: 0.17, filter: 'lowpass', attack: 0.004, hold: 0.021, dur: 0.48, gain: 0.64 * k });
      s.noise({ at: 0.026, f: 850, to: 185, q: 0.7, attack: 0.036, hold: 0.046, dur: 0.55, gain: 0.53 * k });
      s.noise({ at: 0.09, f: 870, to: 135, filter: 'lowpass', attack: 0.084, dur: 0.48, gain: 0.53 });
      for (let i = 0; i < 5; i++) {
        s.noise({ at: 0.08 * i + rnd(0.05, 0.12), f: rnd(1600, 3700), attack: 0.001, dur: rnd(0.025, 0.06), gain: 0.24 - 0.04 * i });
      }
      break;
    case 'frost_lance':
    case 'cold': {
      const lance = cue === 'frost_lance';
      s.noise({ f: 3150, to: 830, slide: 0.054, q: 0.7, attack: 0.001, hold: 0.006, dur: 0.099, gain: 0.74 * k });
      s.noise({ at: 0.009, f: 2050, to: 440, q: 0.85, attack: 0.002, dur: 0.135, gain: 0.54 * k });
      s.osc({ type: 'triangle', f: lance ? 185 : 270, to: lance ? 68 : 130, slide: 0.07, attack: 0.003, dur: lance ? 0.25 : 0.15, gain: (lance ? 0.52 : 0.31) * k });
      s.ring(lance ? 1140 : 1440, [1, 1.61, 2.37], { at: 0.004, dur: 0.18, gain: 0.122 * k });
      // Stagger the pieces so their attacks don't stack into a second crack.
      for (let i = 0; i < (lance ? 4 : 3); i++) {
        const at = 0.053 * i + rnd(0.046, 0.089), f = rnd(1500, 3000), gain = 0.06 - i * 0.011;
        s.noise({ at, f, q: 1.6, attack: 0.001, dur: 0.048, gain: gain * 5 });
        s.osc({ at, f, attack: 0.001, dur: rnd(0.075, 0.155), gain });
      }
      break;
    }
    case 'holy':
    case 'light':
      s.noise({ f: 3000, to: 900, q: 1, dur: 0.3, gain: 0.35 * k });
      s.ring(cue === 'holy' ? 1046.5 : 1174.7, [1, 2.0, 2.76], { dur: 0.6, gain: 0.14 });
      s.osc({ f: 160, to: 60, dur: 0.2, gain: 0.4 * k });
      break;
    case 'oblivion':
    case 'void': {
      // A hollow knock above the falling bass keeps the hit audible on small speakers.
      const deep = cue === 'oblivion';
      s.osc({ f: 148, to: deep ? 42 : 61, slide: 0.105, attack: 0.005, hold: deep ? 0.045 : 0.023, dur: deep ? 0.67 : 0.41, gain: 0.76 * k });
      s.noise({ f: 1520, to: 255, slide: 0.095, q: 0.85, attack: 0.004, dur: 0.35, gain: 0.51 * k });
      s.osc({ type: 'triangle', f: 510, to: 294, slide: 0.052, attack: 0.009, dur: 0.38, gain: 0.27 * k });
      // Let the resonance swell back in and cut away softly. Oblivion answers once more, lower and quieter.
      const echo = (at: number, pitch: number, gain: number, rise: number) => {
        s.osc({ at, type: 'triangle', f: pitch * 0.84, to: pitch, slide: rise, attack: rise, dur: rise + 0.11, gain });
        s.noise({ at, f: pitch, to: pitch * 4, q: 2, slide: rise, attack: rise, dur: rise + 0.09, gain: gain * 3.5 });
      };
      echo(0.074, 294, 0.11, deep ? 0.19 : 0.125);
      if (deep) echo(0.285, 196, 0.068, 0.21);
      break;
    }
    case 'nature':
      s.noise({ f: 1600, q: 0.9, dur: 0.18, gain: 0.5 * k });
      for (let i = 0; i < 3; i++) s.osc({ at: i * 0.025, type: 'triangle', f: rnd(700, 1100), to: 300, dur: 0.05, gain: 0.15 });
      s.osc({ f: 130, to: 55, dur: 0.18, gain: 0.35 * k });
      break;
    default:
      s.noise({ f: 2000, filter: 'highpass', dur: 0.04, gain: 0.6 * k });
      s.osc({ type: 'sawtooth', f: 1500, to: 90, dur: 0.18, gain: 0.18 * k, lp: 5000 });
      crackle(s, 6, 0.01, 0.15, 0.3);
      s.osc({ f: 140, to: 50, dur: 0.2, gain: 0.35 * k });
  }
  if (crit) s.osc({ at: 0.01, f: 80, to: 26, dur: 0.45, gain: 0.5 });
}

function resisted(p: Place) {
  const s = snd(p);
  if (!s) return;
  s.noise({ f: 1400, to: 250, q: 1.1, dur: 0.3, gain: 0.6 });
  s.osc({ f: 420, to: 140, dur: 0.22, gain: 0.16, type: 'triangle' });
}

/** A soft hiss for a damage-over-time tick: bleeding, burning, withering. */
/** A hoof dragged back through the dirt, twice, and a low grunt: a charge is coming. */
function hoofScrape(p: Place) {
  // a warning of a charge on its way: never lost to the Combat slider
  const s = snd({ ...p, group: 'interface' });
  if (!s) return;
  for (const at of [0, 0.42]) {
    s.noise({ at, f: 700, to: 260, q: 0.8, dur: 0.28, attack: 0.05, gain: 0.34 });
    s.noise({ at: at + 0.02, f: 2400, to: 1200, q: 1.5, dur: 0.18, attack: 0.04, gain: 0.1 }); // grit
  }
  s.osc({ at: 0.15, f: 95, to: 70, dur: 0.35, attack: 0.04, gain: 0.2, type: 'sawtooth' });
}

// ---------- monsters ----------

/** The sounds monster abilities and boss moves make instead of their school's. */
export type MonsterSound = 'slam' | 'breath' | 'spit' | 'cleave' | 'roots' | 'coals' | 'knell' | 'gaze' | 'rush' | 'ward';

/** About how long each lasts, in seconds. */
export const MONSTER_LEN: Record<MonsterSound, number> = { slam: 0.75, breath: 1.2, spit: 0.16, cleave: 1.05, roots: 0.95, coals: 0.75, knell: 2.2, gaze: 0.9, rush: 1.6, ward: 1.2 };

const MONSTER: Record<MonsterSound, (s: Snd) => void> = {
  /** a deep thud, then a rattle of debris */
  slam(s) {
    s.osc({ f: 70, to: 35, dur: 0.6, gain: 0.95 });
    s.noise({ f: 320, filter: 'lowpass', dur: 0.28, gain: 0.65 });
    for (let i = 0; i < 7; i++) s.noise({ at: 0.14 + i * 0.07 + rnd(0, 0.04), f: rnd(1400, 3400), q: 3, dur: 0.05, gain: 0.16 - i * 0.015 });
  },
  /** hissing that sweeps up, glassy and cold */
  breath(s) {
    s.noise({ f: 900, to: 5200, q: 1.1, dur: 1.2, attack: 0.25, hold: 0.6, gain: 0.34 });
    s.noise({ f: 3200, to: 8000, filter: 'highpass', dur: 1.2, attack: 0.3, hold: 0.5, gain: 0.12 });
    s.ring(2637, [1, 1.41, 2.13], { at: 0.2, dur: 1.0, gain: 0.035 });
  },
  /** a short, wet flick */
  spit(s) {
    s.noise({ f: 1800, to: 600, q: 2, dur: 0.11, gain: 0.8 });
    s.osc({ type: 'triangle', f: 900, to: 300, dur: 0.08, gain: 0.3 });
    s.noise({ at: 0.09, f: 3000, to: 1500, q: 3, dur: 0.06, gain: 0.4 });
  },
  /** a wide, heavy whoosh ending in a clang */
  cleave(s) {
    s.noise({ f: 1600, to: 300, q: 1, dur: 0.45, attack: 0.25, gain: 0.48 });
    s.osc({ at: 0.4, f: 90, to: 45, dur: 0.3, gain: 0.6 });
    s.noise({ at: 0.4, f: 3500, filter: 'highpass', dur: 0.04, gain: 0.5 });
    s.ring(rnd(420, 480), [1, 1.48, 2.09, 2.76, 3.64], { at: 0.42, dur: 0.88, gain: 0.24 });
  },
  /** wood creaking, then a crack */
  roots(s) {
    s.osc({ type: 'sawtooth', f: 95, to: 140, lp: 900, q: 8, dur: 0.7, attack: 0.2, gain: 0.13, vib: [17, 60] });
    s.osc({ at: 0.1, type: 'sawtooth', f: 70, to: 60, lp: 600, q: 6, dur: 0.6, gain: 0.09, vib: [23, 80] });
    s.noise({ at: 0.72, f: 2500, filter: 'highpass', dur: 0.05, gain: 0.6 });
    s.noise({ at: 0.73, f: 500, filter: 'lowpass', dur: 0.2, gain: 0.5 });
    s.osc({ at: 0.72, f: 120, to: 60, dur: 0.2, gain: 0.4 });
  },
  /** for each coal, a crackle and a soft whump */
  coals(s) {
    for (const at of [0, 0.2, 0.4]) {
      for (let i = 0; i < 4; i++) s.noise({ at: at + i * 0.025 + rnd(0, 0.015), f: rnd(2000, 4500), q: 4, dur: 0.025, gain: 0.18 });
      s.osc({ at: at + 0.12, f: 80, to: 45, dur: 0.22, gain: 0.4 });
      s.noise({ at: at + 0.12, f: 420, filter: 'lowpass', dur: 0.2, gain: 0.35 });
    }
  },
  /** one low bell */
  knell(s) {
    s.noise({ f: 2500, filter: 'highpass', dur: 0.03, gain: 0.3 });
    s.ring(rnd(98, 104), [1, 2, 2.4, 3, 4.2, 5.4], { dur: 3.2, gain: 0.36 });
    s.osc({ f: 49, dur: 2.5, gain: 0.22 });
  },
  /** a thin rising whine that cuts off */
  gaze(s) {
    s.osc({ f: 900, to: 2400, dur: 0.9, attack: 0.5, hold: 0.36, gain: 0.12, vib: [7, 30] });
    s.osc({ f: 1350, to: 3600, dur: 0.9, attack: 0.5, hold: 0.36, gain: 0.06 });
  },
  /** heavy footfalls speeding up, then an impact */
  rush(s) {
    for (const at of [0, 0.3, 0.55, 0.75, 0.9, 1.02, 1.12]) {
      s.osc({ at, f: 75, to: 40, dur: 0.18, gain: 0.45 });
      s.noise({ at, f: 260, filter: 'lowpass', dur: 0.1, gain: 0.35 });
    }
    s.osc({ at: 1.25, f: 110, to: 40, dur: 0.4, gain: 0.8 });
    s.noise({ at: 1.25, f: 900, filter: 'lowpass', dur: 0.3, gain: 0.6 });
  },
  /** the ward's shimmer, pitched down for a monster */
  ward(s) {
    s.osc({ f: 110, to: 55, dur: 0.4, gain: 0.45 });
    s.noise({ f: 250, to: 1500, q: 1.4, dur: 0.45, attack: 0.2, gain: 0.15 });
    [264, 396, 528].forEach((f, i) => s.osc({ at: 0.2, f, dur: 1.3, attack: 0.12, gain: 0.05, vib: [5 + i, 15] }));
    s.ring(792, [1, 1.5], { at: 0.24, dur: 1, gain: 0.08 });
  },
};

function monster(kind: MonsterSound, p: Place) {
  const s = snd(p);
  if (s) MONSTER[kind](s);
}

/** How the wind-up is built, on a live context or offline: a tone rising for exactly `len`, pulsing faster as it goes. */
function windupInto(c: BaseAudioContext, into: AudioNode, len: number, ice = false) {
  const t0 = c.currentTime + 0.01, end = t0 + len;
  const nodes: AudioNode[] = [];
  const srcs: AudioScheduledSourceNode[] = [];
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.16, end);
  g.gain.setValueAtTime(0.16, end);
  g.gain.exponentialRampToValueAtTime(0.0001, end + 0.04);
  // a pulse that speeds up toward the blow
  const am = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
  am.gain.value = 0.55;
  lfo.type = 'square';
  lfo.frequency.setValueAtTime(ice ? 7 : 3, t0);
  lfo.frequency.exponentialRampToValueAtTime(ice ? 27 : 14, end);
  depth.gain.value = 0.45;
  lfo.connect(depth).connect(am.gain);
  am.connect(g).connect(into);
  nodes.push(g, am, depth);
  srcs.push(lfo);
  // Beating partials pull apart as the ice strains.
  const voices = ice
    ? [['triangle', 370, 1050, 0.55], ['sine', 376, 1100, 0.31], ['sine', 990, 2540, 0.16]] as const
    : [['triangle', 180, 720, 1], ['sine', 360, 1440, 0.35]] as const;
  for (const [type, f, to, gain] of voices) {
    const o = c.createOscillator(), og = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(to, end);
    og.gain.value = gain;
    o.connect(og).connect(am);
    nodes.push(og);
    srcs.push(o);
  }
  for (const s of srcs) { s.start(t0); s.stop(end + 0.06); }
  return { g, nodes, srcs };
}

/**
 * A boss's wind-up: a tone that rises for exactly the cast's length and ends on the blow, so a
 * player can time the dodge by ear. `stop()` cuts it off early, as when the cast is broken.
 */
function windup(dur: number, p: Place, ice = false): Charge | null {
  const c = ac();
  if (!c || !ctx || muted || hidden || !bus) return null;
  if (voices > (p.minor ? 90 : 220)) return null;
  const out = c.createGain();
  out.gain.value = p.vol ?? 1;
  let tail: AudioNode = out;
  const extra: AudioNode[] = [out];
  if (p.pan && c.createStereoPanner) {
    const pan = c.createStereoPanner();
    pan.pan.value = Math.max(-1, Math.min(1, p.pan));
    out.connect(pan);
    tail = pan;
    extra.push(pan);
  }
  tail.connect(bus);
  if (p.wet && reverb) {
    const send = c.createGain();
    send.gain.value = p.wet;
    tail.connect(send).connect(reverb);
    extra.push(send);
  }
  const { g, nodes, srcs } = windupInto(c, out, Math.max(0.3, dur), ice);
  voices += srcs.length;
  let done = false;
  srcs[0].onended = () => { voices -= srcs.length; [...nodes, ...extra].forEach((n) => n.disconnect()); };
  return {
    stop() {
      if (done) return;
      done = true;
      const now = c.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
      srcs.forEach((s) => { try { s.stop(now + 0.08); } catch { /* already stopped */ } });
    },
  };
}

/**
 * A monster sound, or a wind-up of `secs`, through the game's own mix, rendered offline for the
 * tests: how long it is heard for (to where it falls 40 dB under its loudest), and how loud it gets
 * beside a sword blow.
 */
export async function renderMonster(kind: MonsterSound | 'windup', secs = 1.2) {
  const len = kind === 'windup' ? secs : MONSTER_LEN[kind];
  const take = await renderTake(len + 2.5, (c, route) => {
    if (kind === 'windup') windupInto(c, route.bus, secs);
    else MONSTER[kind](new Snd(c, { delay: 0.02 }, route));
  });
  const hit = await renderTake(0.6, (c, route) => swordHit(new Snd(c, { delay: 0.02 }, route)));
  const loud = peak(take.data, 0, take.data.length);
  // the dry sound, not the hall's tail: 10 ms windows, the last one within 40 dB of the loudest
  const win = Math.round(take.sampleRate / 100);
  let last = 0;
  for (let i = 0; i < take.data.length; i += win) if (rms(take.data, i, i + win) > loud / 100) last = i + win;
  return { heard: last / take.sampleRate, peak: loud, hitPeak: peak(hit.data, 0, hit.data.length), data: take.data, sampleRate: take.sampleRate };
}

// ---------- monsters out of a fight ----------

/** About how long each idle noise lasts, in seconds. */
export const IDLE_LEN: Record<IdleNoise, number> = { howl: 1.5, chitter: 0.6, clack: 0.4, rattle: 0.6, hum: 1.4 };

/** What a creature with no voice makes out of a fight, heard before it is seen. */
const IDLE: Record<IdleNoise, (s: Snd) => void> = {
  /** long, rising, then falling away */
  howl(s) {
    s.osc({ type: 'triangle', f: 210, to: 386, slide: 0.48, dur: 1.45, attack: 0.18, hold: 0.5, gain: 0.38, vib: [4.8, 12] });
    s.osc({ type: 'sine', f: 420, to: 772, slide: 0.48, dur: 1.3, attack: 0.22, gain: 0.1 });
  },
  /** dry clicks, quick as a spider's legs, in two bursts */
  chitter(s) {
    let at = 0;
    for (let burst = 0; burst < 2; burst++) {
      const n = 6 + Math.floor(rnd(0, 4));
      for (let i = 0; i < n; i++) {
        s.noise({ at, f: rnd(3400, 5200), q: 7, dur: 0.012, attack: 0.001, gain: 0.32 });
        at += rnd(0.022, 0.036);
      }
      at += rnd(0.08, 0.14);
    }
  },
  /** claws knocking together, three or four times */
  clack(s) {
    const n = 3 + Math.floor(rnd(0, 2));
    for (let i = 0; i < n; i++) {
      const at = i * rnd(0.1, 0.14);
      s.noise({ at, f: rnd(1900, 2600), q: 5, dur: 0.03, attack: 0.001, gain: 0.34 });
      s.osc({ at, type: 'square', f: rnd(820, 980), dur: 0.025, attack: 0.001, gain: 0.05 });
    }
  },
  /** hollow bones knocking, unevenly */
  rattle(s) {
    let at = 0;
    for (let i = 0; i < 9; i++) {
      s.noise({ at, f: rnd(1100, 1700), q: 3.5, dur: 0.028, attack: 0.001, gain: 0.3 - i * 0.015 });
      s.osc({ at, type: 'triangle', f: rnd(520, 900), dur: 0.035, attack: 0.001, gain: 0.07 });
      at += rnd(0.035, 0.08);
    }
  },
  /** a glassy hum that wavers */
  hum(s) {
    const f = rnd(480, 560);
    s.osc({ f, to: f * 1.06, dur: 1.4, attack: 0.4, hold: 0.4, gain: 0.16, vib: [5.5, 28] });
    s.osc({ f: f * 1.5, dur: 1.2, attack: 0.5, gain: 0.05, vib: [3.8, 40] });
    s.osc({ f: f * 2.76, dur: 0.9, attack: 0.3, gain: 0.025 });
  },
};

/** One idle noise rendered offline through the game's own mix, as `renderMonster` does. */
export async function renderIdle(kind: IdleNoise) {
  const take = await renderTake(IDLE_LEN[kind] + 2.5, (c, route) => IDLE[kind](new Snd(c, { delay: 0.02 }, route)));
  const hit = await renderTake(0.6, (c, route) => swordHit(new Snd(c, { delay: 0.02 }, route)));
  const loud = peak(take.data, 0, take.data.length);
  const win = Math.round(take.sampleRate / 100);
  let last = 0;
  for (let i = 0; i < take.data.length; i += win) if (rms(take.data, i, i + win) > loud / 100) last = i + win;
  return { heard: last / take.sampleRate, peak: loud, hitPeak: peak(hit.data, 0, hit.data.length), data: take.data, sampleRate: take.sampleRate };
}

/** A snort and the drum of hooves breaking into a run. */
function chargeRush(p: Place) {
  const s = snd(p);
  if (!s) return;
  s.noise({ f: 1800, to: 600, q: 1.2, dur: 0.16, attack: 0.01, gain: 0.3 });
  for (let i = 0; i < 5; i++) s.noise({ at: 0.12 + i * 0.11, f: 260, filter: 'lowpass', dur: 0.07, gain: 0.3 - i * 0.03 });
}

function tickDmg(p: Place) {
  const s = snd({ ...p, minor: true });
  if (!s) return;
  s.noise({ f: 900, to: 400, q: 0.9, dur: 0.12, gain: 0.18 });
  s.osc({ f: 120, to: 70, dur: 0.1, gain: 0.12 });
}

// ---------- heals ----------

export type HealSize = 'small' | 'normal' | 'big' | 'group' | 'hot' | 'bandage' | 'dark';

/** A warm chord bloom, rising glints and an airy lift: the sound of being made whole. */
function healBloom(size: HealSize, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.6 });
  if (!s) return;
  const dark = size === 'dark';
  const root = dark ? 196 : 523.25;
  const chord = dark ? [1, 1.189, 1.5, 2] : [1, 1.26, 1.5, 2];
  const big = size === 'big' || size === 'group';
  if (size === 'bandage') {
    s.noise({ f: 2500, to: 1200, q: 0.8, dur: 0.25, attack: 0.05, gain: 0.15 });
    s.noise({ at: 0.2, f: 3000, to: 1500, q: 0.8, dur: 0.2, attack: 0.04, gain: 0.12 });
  }
  if (size === 'hot') {
    // three rising chimes and a shimmer
    [1, 1.5, 2].forEach((r, i) => s.osc({ at: i * 0.09, f: root * r, dur: 0.9, gain: 0.09, attack: 0.004 }));
    sparkle(s, 5, 0.2, 0.6, 0.03, 4);
    s.noise({ f: 1500, to: 5000, q: 2, dur: 0.6, attack: 0.3, gain: 0.05 });
    return;
  }
  const g = size === 'small' ? 0.6 : 1;
  // the arpeggio
  chord.forEach((r, i) => {
    s.osc({ at: i * 0.07, type: 'triangle', f: root * r, dur: big ? 1.6 : 1.1, attack: 0.02, gain: 0.11 * g });
    s.osc({ at: i * 0.07, f: root * r * 2, dur: big ? 1.2 : 0.8, attack: 0.01, gain: 0.03 * g, detune: 6 });
  });
  // a pad underneath
  if (size !== 'small') chord.forEach((r) => s.osc({ type: 'sine', f: root * r * 0.5, dur: big ? 2 : 1.3, attack: 0.25, gain: 0.05 * g, vib: [5, 6] }));
  if (big) {
    s.osc({ type: 'sine', f: root * 0.25, dur: 2.2, attack: 0.3, gain: 0.12 });
    // a harp glissando up
    for (let i = 0; i < 10; i++) s.osc({ at: 0.15 + i * 0.045, type: 'triangle', f: PENTA[i] * (dark ? 0.5 : 0.5), dur: 0.7, attack: 0.003, gain: 0.05 });
  }
  if (!dark) sparkle(s, big ? 14 : size === 'small' ? 4 : 8, 0.15, big ? 1.1 : 0.7, 0.035, 2);
  s.noise({ f: 900, to: 4500, q: 1.6, dur: big ? 1 : 0.7, attack: big ? 0.5 : 0.35, gain: 0.07 * g });
}

/** One heal-over-time tick: a single soft glint. */
function healTick(p: Place) {
  const s = snd({ ...p, wet: 0.5, minor: true });
  if (!s) return;
  const f = PENTA[Math.floor(rnd(2, 7))];
  s.osc({ f, dur: 0.5, gain: 0.075, attack: 0.004 });
  s.osc({ at: 0.06, f: f * 1.5, dur: 0.4, gain: 0.04, attack: 0.004 });
}

// ---------- buffs and other instants ----------

/** A realm's instrument: a lute for Valmora, a harp for Eldwyn, horn and drum for Hroth. */
export type SongVoice = 0 | 1 | 2;

/** The first bar of a song as it is struck up. Each realm's is the same rising figure on its own instrument. */
function songStart(voice: SongVoice, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.35 });
  if (!s) return;
  if (voice === 0) {
    // lute: plucked gut, quick decay, a little body under each note
    [293.7, 370, 440, 587.3, 440].forEach((f, i) => {
      s.osc({ at: i * 0.13, type: 'triangle', f, dur: 0.38, gain: 0.16 });
      s.osc({ at: i * 0.13, type: 'sawtooth', f, lp: 2600, lpTo: 700, dur: 0.22, gain: 0.05 });
      s.noise({ at: i * 0.13, f: 2400, q: 2, dur: 0.02, gain: 0.08 });
    });
  } else if (voice === 1) {
    // harp: a soft arpeggio that rings on
    [329.6, 392, 493.9, 659.3, 784, 987.8].forEach((f, i) => {
      s.ring(f, [1, 2, 3.01], { at: i * 0.09, dur: 1.5, gain: 0.07 });
      s.osc({ at: i * 0.09, type: 'triangle', f, dur: 0.9, attack: 0.005, gain: 0.06 });
    });
  } else {
    // horn over a drum: two long notes and a marching beat
    s.osc({ type: 'sawtooth', f: 146.8, to: 196, slide: 0.35, lp: 500, lpTo: 1900, dur: 1.1, attack: 0.07, hold: 0.6, gain: 0.14, vib: [5, 10] });
    s.osc({ type: 'sawtooth', f: 220, to: 293.7, slide: 0.35, lp: 500, lpTo: 1900, dur: 1.1, attack: 0.07, hold: 0.6, gain: 0.08, vib: [5.4, 10] });
    [0, 0.3, 0.45, 0.75].forEach((t) => { s.osc({ at: t, f: 88, to: 44, dur: 0.22, gain: 0.5 }); s.noise({ at: t, f: 300, filter: 'lowpass', dur: 0.08, gain: 0.25 }); });
  }
}

/** A mesmerize landing: a music-box figure falling asleep. */
function lullaby(p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.5 });
  if (!s) return;
  [1046.5, 880, 698.5, 587.3, 523.3].forEach((f, i) => s.ring(f, [1, 2.76, 5.4], { at: i * 0.17, dur: 1.1 + i * 0.15, gain: 0.09 - i * 0.008 }));
  s.osc({ at: 0.1, f: 261.6, to: 196, dur: 1.5, attack: 0.4, gain: 0.05, vib: [3, 8] });
}

/** Waking: the figure runs back up, fast. */
function wake(p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.3 });
  if (!s) return;
  [523.3, 698.5, 1046.5].forEach((f, i) => s.ring(f, [1, 2.76], { at: i * 0.05, dur: 0.5, gain: 0.1 }));
  s.noise({ f: 1500, to: 5000, q: 1.5, dur: 0.18, attack: 0.02, gain: 0.08 });
}

/** A sour note that breaks a spell: a clashing pair, bent downward. */
function discord(p: Place) {
  const s = snd(p);
  if (!s) return;
  s.osc({ type: 'sawtooth', f: 466.2, to: 415.3, lp: 2400, dur: 0.45, gain: 0.14 });
  s.osc({ type: 'sawtooth', f: 493.9, to: 392, lp: 2400, dur: 0.45, gain: 0.14 });
  s.noise({ f: 3000, q: 3, dur: 0.06, gain: 0.2 });
}

export type BuffKind = 'holy' | 'arcane' | 'martial' | 'shout' | 'ward' | 'shadow' | 'nature' | 'stealth';

function buff(kind: BuffKind, p: Place) {
  const s = snd({ ...p, wet: (p.wet ?? 0) + 0.45 });
  if (!s) return;
  switch (kind) {
    case 'holy':
      s.ring(659.3, [1, 2.0, 2.76, 4.07], { dur: 1.6, gain: 0.16 });
      [1, 1.26, 1.5, 2].forEach((r, i) => s.osc({ at: 0.05 + i * 0.05, type: 'triangle', f: 392 * r, dur: 1.2, attack: 0.08, gain: 0.06 }));
      sparkle(s, 8, 0.1, 0.8, 0.035, 3);
      break;
    case 'arcane':
      for (let i = 0; i < 4; i++) s.osc({ at: i * 0.04, f: 300 * (i + 1), to: 1200 * (i + 1), dur: 0.6, attack: 0.25, gain: 0.05, detune: i * 9 });
      s.ring(1568, [1, 1.5, 2.0], { at: 0.45, dur: 1, gain: 0.1 });
      s.noise({ f: 800, to: 6000, q: 2, dur: 0.55, attack: 0.4, gain: 0.08 });
      break;
    case 'martial':
      s.osc({ f: 110, to: 50, dur: 0.35, gain: 0.7 });
      s.noise({ f: 700, filter: 'lowpass', dur: 0.2, gain: 0.5 });
      s.osc({ at: 0.05, type: 'sawtooth', f: 146.8, lp: 500, lpTo: 1800, dur: 0.7, attack: 0.08, hold: 0.25, gain: 0.12 });
      s.osc({ at: 0.05, type: 'sawtooth', f: 220, lp: 500, lpTo: 1800, dur: 0.7, attack: 0.08, hold: 0.25, gain: 0.08 });
      s.noise({ at: 0.02, f: 5000, filter: 'highpass', dur: 0.1, gain: 0.1 }); // armour rattle
      break;
    case 'shout':
      // a war horn and drums
      s.osc({ type: 'sawtooth', f: 110, to: 131, slide: 0.15, lp: 400, lpTo: 2200, dur: 0.9, attack: 0.05, hold: 0.4, gain: 0.16, vib: [5, 12] });
      s.osc({ type: 'sawtooth', f: 165, to: 196, slide: 0.15, lp: 400, lpTo: 2200, dur: 0.9, attack: 0.05, hold: 0.4, gain: 0.1, vib: [5.5, 12] });
      s.noise({ f: 600, to: 1400, q: 3, dur: 0.7, attack: 0.1, gain: 0.12 });
      [0, 0.18, 0.36].forEach((t) => s.osc({ at: t, f: 95, to: 45, dur: 0.25, gain: 0.55 }));
      break;
    case 'ward':
      s.osc({ f: 180, to: 90, dur: 0.3, gain: 0.45 });
      s.noise({ f: 400, to: 2500, q: 1.4, dur: 0.35, attack: 0.15, gain: 0.15 });
      [440, 660, 880].forEach((f, i) => s.osc({ at: 0.15, f, dur: 1.1, attack: 0.1, gain: 0.05, vib: [6 + i, 15] }));
      s.ring(1320, [1, 1.5], { at: 0.18, dur: 0.8, gain: 0.08 });
      break;
    case 'shadow':
      s.noise({ f: 2400, to: 300, q: 1.2, dur: 0.6, attack: 0.15, gain: 0.25 });
      s.osc({ type: 'sawtooth', f: 98, to: 55, lp: 600, dur: 0.8, attack: 0.1, gain: 0.1 });
      s.osc({ f: 196, to: 98, dur: 0.6, attack: 0.1, gain: 0.08, vib: [4, 20] });
      break;
    case 'nature':
      s.noise({ f: 1200, to: 2600, q: 0.8, dur: 0.6, attack: 0.2, gain: 0.15 });
      [392, 523.3, 659.3, 784].forEach((f, i) => s.osc({ at: i * 0.08, type: 'triangle', f, dur: 0.7, gain: 0.07 }));
      break;
    case 'stealth':
      s.noise({ f: 1800, to: 250, q: 1, dur: 0.5, attack: 0.08, gain: 0.18 });
      s.osc({ f: 160, to: 80, dur: 0.4, gain: 0.08 });
      break;
  }
}

function kill(p: Place) {
  const s = snd(p);
  if (!s) return;
  s.osc({ at: 0.1, f: 110, to: 38, dur: 0.35, gain: 0.55 });
  s.noise({ at: 0.1, f: 500, filter: 'lowpass', dur: 0.3, gain: 0.45 });
  s.osc({ at: 0.32, f: 80, to: 35, dur: 0.25, gain: 0.3 });
  s.noise({ at: 0.32, f: 350, filter: 'lowpass', dur: 0.2, gain: 0.25 });
}

/** Loudness of one capture voice before a phrase's trim. A sword impact is several times a phrase. */
export const CAPTURE_GAIN = 0.05;
/** Silence between queued phrases, so two keeps falling together stay distinct. */
export const CAPTURE_GAP = 0.2;
/** A phrase that would start later than this is dropped. The banner still shows. */
export const CAPTURE_LATE = 3;
/** The longest a capture may sound, a loser's lament included. */
export const CAPTURE_MAX = 2.5;
/** Within this many metres of the keep the hero is at the siege and hears the fanfare in full. */
export const CAPTURE_NEAR = 120;
/** Someone else's capture, or the enemy's over your own keep, is heard as from at least this far. */
export const CAPTURE_DISTANT = 400;
/** The quietest a far-off fanfare gets: the war is map-wide news. */
export const CAPTURE_FLOOR = 0.2;
/** An enemy's fanfare over a keep your realm lost, against the same fanfare heard from as far. */
const LOSS_DIM = 0.7;

/** What a voice in a fanfare is: each realm's brass, horns and drums, and its lute, harp or bell. */
export type CaptureInst = 'brass' | 'horn' | 'warhorn' | 'lute' | 'harp' | 'snare' | 'timpani' | 'drum' | 'shout' | 'bell';

export interface CaptureNote {
  /** Seconds from the start of the phrase. */
  at: number;
  dur: number;
  /** Pitch; a snare roll or a shout's middle. */
  freq: number;
  inst: CaptureInst;
  /** Against the phrase's other voices; 1 if left out. */
  gain?: number;
}

export interface CapturePhrase {
  realm: RealmId;
  name: string;
  /** Scales CAPTURE_GAIN so the three realms land at a similar loudness. */
  trim: number;
  notes: CaptureNote[];
}

/** A rising call on one instrument: each note short, the last held. */
const call = (inst: CaptureInst, freqs: number[], step: number, last: number, gain = 1): CaptureNote[] =>
  freqs.map((freq, i) => ({ at: Math.round(i * step * 1000) / 1000, dur: i === freqs.length - 1 ? last : step * 0.9, freq, inst, gain }));

/**
 * Each realm's fanfare as its army claims a fortress, on the instruments its singers play.
 * Valmora: a brass call rising through D major over a snare roll, a timpani stroke and the lute on the last note.
 * Eldwyn: two horns a fifth apart over a rolling harp, A then a held D chord.
 * Hroth: a deep war horn, two long notes the second higher, over a marching drum, and the warband's shout.
 */
export const CAPTURE_PHRASES: CapturePhrase[] = [
  {
    realm: 0, name: 'Valmora', trim: 1.1,
    notes: [
      { at: 0, dur: 0.6, freq: 0, inst: 'snare', gain: 0.8 },
      ...call('brass', [293.66, 369.99, 440, 587.33], 0.2, 1.2),
      { at: 0.6, dur: 1.2, freq: 440, inst: 'brass', gain: 0.55 },
      { at: 0.6, dur: 1.3, freq: 73.42, inst: 'timpani' },
      { at: 0.6, dur: 0.9, freq: 587.33, inst: 'lute', gain: 0.9 },
    ],
  },
  {
    realm: 1, name: 'Eldwyn', trim: 0.85,
    notes: [
      ...[220, 277.18, 329.63, 440, 554.37, 659.25].map((freq, i): CaptureNote => ({ at: i * 0.07, dur: 1.0, freq, inst: 'harp' })),
      { at: 0.05, dur: 0.7, freq: 220, inst: 'horn' },
      { at: 0.05, dur: 0.7, freq: 329.63, inst: 'horn', gain: 0.8 },
      ...[293.66, 369.99, 440, 587.33].map((freq, i): CaptureNote => ({ at: 0.8 + i * 0.05, dur: 1.15, freq, inst: 'harp' })),
      { at: 0.8, dur: 1.2, freq: 293.66, inst: 'horn' },
      { at: 0.8, dur: 1.2, freq: 440, inst: 'horn', gain: 0.8 },
    ],
  },
  {
    realm: 2, name: 'Hroth', trim: 1.1,
    notes: [
      { at: 0, dur: 0.75, freq: 110, inst: 'warhorn' },
      { at: 0.8, dur: 0.95, freq: 164.81, inst: 'warhorn' },
      ...[0, 0.4, 0.6, 1.0, 1.2].map((at, i): CaptureNote => ({ at, dur: 0.3, freq: i % 2 ? 70 : 84, inst: 'drum' })),
      { at: 1.45, dur: 0.5, freq: 150, inst: 'shout' },
      { at: 1.45, dur: 0.35, freq: 84, inst: 'drum' },
    ],
  },
];

/**
 * What a realm plays when an enemy takes its keep, after the victor's far-off fanfare:
 * Valmora tolls a bell, Eldwyn's harp falls through A minor, Hroth's horn sinks.
 */
export const CAPTURE_LAMENTS: CapturePhrase[] = [
  { realm: 0, name: 'Valmora', trim: 1, notes: [{ at: 0, dur: 1.0, freq: 196, inst: 'bell' }, { at: 0, dur: 0.9, freq: 65.41, inst: 'timpani', gain: 0.5 }] },
  { realm: 1, name: 'Eldwyn', trim: 1, notes: [659.25, 523.25, 440, 329.63].map((freq, i): CaptureNote => ({ at: i * 0.13, dur: 0.6, freq, inst: 'harp' })) },
  { realm: 2, name: 'Hroth', trim: 1, notes: [{ at: 0, dur: 0.9, freq: 146.83, inst: 'warhorn', gain: 0.8 }, { at: 0, dur: 0.4, freq: 70, inst: 'drum' }] },
];

export function capturePhrase(realm: number): CapturePhrase | null {
  return CAPTURE_PHRASES.find((p) => p.realm === realm) ?? null;
}

export function captureLament(realm: number): CapturePhrase | null {
  return CAPTURE_LAMENTS.find((p) => p.realm === realm) ?? null;
}

export function phraseEnd(phrase: CapturePhrase): number {
  return Math.max(...phrase.notes.map((n) => n.at + n.dur));
}

/** How a capture sounds to the hero: the realm won the keep, lost it, or watched someone else take it. */
export type CaptureMood = 'win' | 'loss' | 'neutral';

export function captureMood(taker: number, from: number | undefined, mine: number): CaptureMood {
  if (taker === mine) return 'win';
  if (from === mine) return 'loss';
  return 'neutral';
}

/** How a phrase is placed: its loudness, a lowpass over it, and how much hall. */
export interface CaptureMix { vol: number; lp: number; wet: number }

/** Full at the siege, within CAPTURE_NEAR; beyond, quieter and duller into a far-off horn, but never silent. */
export function captureMix(d: number): CaptureMix {
  if (!(d > CAPTURE_NEAR)) return { vol: 1, lp: 18000, wet: 0.35 };
  const r = Number.isFinite(d) ? CAPTURE_NEAR / d : 0;
  return { vol: Math.max(CAPTURE_FLOOR, r ** 0.8), lp: Math.max(700, 18000 * r * r), wet: Math.min(0.9, 0.35 + 0.55 * (1 - r)) };
}

export interface CapturePlan {
  mood: CaptureMood;
  parts: { phrase: CapturePhrase; at: number; mix: CaptureMix }[];
  /** seconds from the first note to the last */
  dur: number;
}

/**
 * What to play when `taker` takes a keep from `from`, for a hero of realm `mine` this far from it.
 * Your realm's capture is its fanfare as near as you are. Someone else's is that fanfare heard from afar.
 * Losing a keep is the enemy's fanfare, further off still, and then your own realm's lament.
 */
export function capturePlan(taker: number, from: number | undefined, mine: number, d: number): CapturePlan | null {
  const fanfare = capturePhrase(taker);
  if (!fanfare) return null;
  const mood = captureMood(taker, from, mine);
  const far = captureMix(Math.max(d, CAPTURE_DISTANT));
  const parts: CapturePlan['parts'] = [{ phrase: fanfare, at: 0, mix: mood === 'win' ? captureMix(d) : mood === 'loss' ? { ...far, vol: far.vol * LOSS_DIM } : far }];
  const lament = mood === 'loss' ? captureLament(mine) : null;
  if (lament) parts.push({ phrase: lament, at: Math.min(phraseEnd(fanfare) - 0.3, CAPTURE_MAX - phraseEnd(lament)), mix: { vol: 0.85, lp: 18000, wet: 0.5 } });
  return { mood, parts, dur: Math.max(...parts.map((p) => p.at + phraseEnd(p.phrase))) };
}

/**
 * When the next phrase may start. `freeAt` is the context time the previous phrase's gap ends.
 * Returns null when the phrase would begin more than CAPTURE_LATE seconds from now.
 */
export function captureSlot(now: number, freeAt: number, dur: number): { at: number; freeAt: number } | null {
  const at = Math.max(now, freeAt);
  if (at - now > CAPTURE_LATE) return null;
  return { at, freeAt: at + dur + CAPTURE_GAP };
}

let captureFreeAt = 0;

/** Test hook. The game never needs to forget a phrase it has already scheduled. */
export function resetCaptureQueue() {
  captureFreeAt = 0;
}

/** One voice of a fanfare. Brass and horns are two or three detuned reeds with a breath on the attack, never one bare oscillator. */
function voiceNote(s: Snd, n: CaptureNote, gain: number) {
  const at = n.at, f = n.freq, dur = n.dur, g = gain * (n.gain ?? 1);
  switch (n.inst) {
    case 'brass':
      for (const detune of [-8, 0, 7]) s.osc({ at, type: 'sawtooth', f: f * 0.98, to: f, slide: 0.05, detune, lp: 700, lpTo: 2600, dur, attack: 0.03, hold: dur * 0.5, gain: g * 0.45, vib: [5.5, 5] });
      s.noise({ at, f: Math.min(6000, f * 5), q: 1.4, dur: 0.07, attack: 0.008, gain: g * 0.5 });
      break;
    case 'horn':
      for (const detune of [-6, 6]) s.osc({ at, type: 'sawtooth', f, detune, lp: 500, lpTo: 1300, dur, attack: 0.09, hold: dur * 0.55, gain: g * 0.42, vib: [4.8, 6] });
      s.osc({ at, type: 'triangle', f, dur, attack: 0.07, hold: dur * 0.55, gain: g * 0.5 });
      s.noise({ at, f: f * 3, q: 1.2, dur: 0.12, attack: 0.03, gain: g * 0.25 });
      break;
    case 'warhorn':
      for (const detune of [-11, 0, 12]) s.osc({ at, type: 'sawtooth', f: f * 0.92, to: f, slide: 0.14, detune, lp: 350, lpTo: 1250, dur, attack: 0.08, hold: dur * 0.55, gain: g * 0.55, vib: [4.2, 7] });
      // the octave above carries it to a laptop speaker
      s.osc({ at, type: 'sawtooth', f: f * 1.84, to: f * 2, slide: 0.14, lp: 900, dur, attack: 0.1, hold: dur * 0.5, gain: g * 0.3 });
      s.osc({ at, f: f * 0.5, dur, attack: 0.08, hold: dur * 0.5, gain: g * 0.4 });
      s.noise({ at, f: f * 4, q: 1, dur: 0.15, attack: 0.03, gain: g * 0.4 });
      break;
    case 'lute':
      s.osc({ at, type: 'triangle', f, dur, gain: g * 1.3 });
      s.osc({ at, type: 'sawtooth', f, lp: 2600, lpTo: 700, dur: dur * 0.6, gain: g * 0.45 });
      s.noise({ at, f: 2400, q: 2, dur: 0.02, gain: g * 0.6 });
      break;
    case 'harp':
      s.ring(f, [1, 2, 3.01], { at, dur, gain: g * 0.6 });
      s.osc({ at, type: 'triangle', f, dur: dur * 0.6, gain: g * 0.45 });
      break;
    case 'snare': {
      // a roll swelling into the call's last note
      const hits = Math.max(1, Math.round(dur / 0.045));
      for (let i = 0; i < hits; i++) s.noise({ at: at + i * 0.045, f: 2600, q: 0.8, dur: 0.06, attack: 0.002, gain: g * (0.35 + 0.65 * i / hits) });
      s.noise({ at: at + dur, f: 2000, q: 0.7, dur: 0.14, attack: 0.002, gain: g * 1.2 });
      break;
    }
    case 'timpani':
      s.osc({ at, f, to: f * 0.97, dur, attack: 0.004, gain: g * 2.4 });
      s.osc({ at, f: f * 1.5, dur: dur * 0.6, attack: 0.004, gain: g * 0.9 });
      s.osc({ at, f: f * 2, dur: dur * 0.4, attack: 0.004, gain: g * 0.6 });
      s.noise({ at, f: 420, filter: 'lowpass', dur: 0.12, attack: 0.002, gain: g * 1.4 });
      break;
    case 'drum':
      s.osc({ at, f, to: f * 0.5, dur, attack: 0.003, gain: g * 3 });
      s.noise({ at, f: 320, filter: 'lowpass', dur: 0.09, attack: 0.002, gain: g * 1.6 });
      break;
    case 'shout':
      // a dozen throats on "hah!": rough voices rising together, and the vowel's breath
      for (let i = 0; i < 6; i++) {
        const v = f * rnd(0.82, 1.25);
        s.osc({ at: at + rnd(0, 0.04), type: 'sawtooth', f: v, to: v * 1.22, slide: dur * 0.3, detune: rnd(-20, 20), lp: 1500, lpTo: 700, dur, attack: 0.04, hold: dur * 0.35, gain: g * 0.22, vib: [rnd(5, 7), 25] });
      }
      s.noise({ at, f: 780, q: 3, dur, attack: 0.04, hold: dur * 0.3, gain: g * 0.9 });
      s.noise({ at, f: 1250, q: 4, dur: dur * 0.9, attack: 0.04, hold: dur * 0.3, gain: g * 0.6 });
      break;
    case 'bell':
      s.ring(f, [0.5, 1, 1.19, 1.5, 2, 2.52, 3.01], { at, dur, gain: g * 1.6 });
      break;
  }
}

function voicePhrase(s: Snd, phrase: CapturePhrase) {
  for (const n of phrase.notes) voiceNote(s, n, CAPTURE_GAIN * phrase.trim);
}

function playCapture(taker: number, from: number | undefined, mine: number, d: number) {
  const plan = capturePlan(taker, from, mine, d);
  if (!plan || !captureAudible()) return;
  const live = ctx;
  if (!live) return;
  const slot = captureSlot(live.currentTime, captureFreeAt, plan.dur);
  if (!slot) return;
  const sounds = plan.parts.map((part) => ({ part, s: ui({ vol: part.mix.vol, lp: part.mix.lp, wet: part.mix.wet, delay: slot.at - live.currentTime + part.at }) }));
  if (sounds.some((x) => !x.s)) return;
  captureFreeAt = slot.freeAt;
  for (const { part, s } of sounds) voicePhrase(s!, part.phrase);
  // the music makes room for the fanfare
  music?.duck(slot.at - live.currentTime + plan.dur);
}

/**
 * The fanfares as a player hears them, one after another with a pause between, for listening to a change:
 * each realm taking a keep at the hero's feet, the same far across the map, then the hero's realm losing one.
 */
export async function captureSample(mine: RealmId = 0) {
  const plans: CapturePlan[] = [];
  for (const r of [0, 1, 2]) plans.push(capturePlan(r, -1, r, 40)!);
  for (const r of [0, 1, 2]) plans.push(capturePlan(r, -1, r, 900)!);
  const enemy = ((mine + 1) % 3) as RealmId;
  plans.push(capturePlan(enemy, mine, mine, 300)!);
  const pause = 0.7;
  const seconds = plans.reduce((t, p) => t + p.dur + pause, 0.5) + 1.5;
  const take = await renderTake(seconds, (c, route) => {
    let t = 0.2;
    for (const plan of plans) {
      for (const part of plan.parts) voicePhrase(new Snd(c, { vol: part.mix.vol, lp: part.mix.lp, wet: part.mix.wet, delay: t + part.at }, route), part.phrase);
      t += plan.dur + pause;
    }
  });
  return { data: Array.from(take.data), sampleRate: take.sampleRate };
}

function rms(data: Float32Array, from: number, to: number) {
  let sum = 0;
  const a = Math.max(0, from), b = Math.min(data.length, to);
  for (let i = a; i < b; i++) sum += data[i] * data[i];
  return Math.sqrt(sum / Math.max(1, b - a));
}

function peak(data: Float32Array, from: number, to: number) {
  let m = 0;
  const a = Math.max(0, from), b = Math.min(data.length, to);
  for (let i = a; i < b; i++) m = Math.max(m, Math.abs(data[i]));
  return m;
}

/** Roughly where a laptop or phone speaker stops carrying a tone. */
function speaker(data: Float32Array, sampleRate: number) {
  const rc = 1 / (2 * Math.PI * 150);
  const a = rc / (rc + 1 / sampleRate);
  const out = new Float32Array(data.length);
  let y = 0, prev = 0;
  for (let i = 0; i < data.length; i++) {
    y = a * (y + data[i] - prev);
    prev = data[i];
    out[i] = y;
  }
  return out;
}

/** A fixed stand-in for Math.random, the same sequence from the same seed, for takes the tests compare. */
function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

async function renderTake(seconds: number, play: (c: OfflineAudioContext, route: Route) => void) {
  const sampleRate = 44100;
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  // Every random choice in the take (the noise, the hall, each sound's own small variations) comes
  // from the same fixed sequence, so two takes that start alike stay alike: a sword blow rendered
  // alone and under a voice is the same blow, and a test compares the sounds rather than the dice.
  // Nothing else can run while the take is set up, and the rendering itself draws no numbers.
  const random = Math.random;
  Math.random = seeded(7);
  try {
    const noise = offline.createBuffer(1, sampleRate * 4, sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    play(offline, { ...fxGraph(offline), white: noise });
  } finally {
    Math.random = random;
  }
  const data = (await offline.startRendering()).getChannelData(0);
  return { data, sampleRate };
}

/**
 * A fixed tone through the game's own mix, rendered offline, for the tests: its loudness (RMS) on
 * `channel` with each group's slider at `levels`, over the tone and over the hall's tail after it.
 */
export async function renderGroupLevel(channel: Channel, levels: Partial<Record<SoundGroup, number>> = {}) {
  const sampleRate = 44100, seconds = 1.6;
  const offline = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  // the same hall every time, so two takes differ only by the sliders
  const fx = fxGraph(offline, seeded(7));
  for (const g of SOUND_GROUPS) levelGroup(fx.groups[g], levels[g] ?? 1);
  new Snd(offline, { delay: 0.02, wet: 0.5, group: channel }, { ...fx, white: null })
    .osc({ type: 'triangle', f: 330, attack: 0.01, hold: 0.4, dur: 0.5, gain: 0.08 });
  const data = (await offline.startRendering()).getChannelData(0);
  return { tone: rms(data, 0, Math.floor(0.55 * sampleRate)), tail: rms(data, Math.floor(0.6 * sampleRate), data.length) };
}

/**
 * Voices through the game's own mix, rendered offline for listening to a change: each shape at
 * its own time. Returns the samples, and the loudest of a sword blow for comparison.
 */
export async function renderVoices(lines: { shape: VoiceShape; at: number }[], seconds: number) {
  const take = await renderTake(seconds, (c, route) => { for (const l of lines) new Snd(c, { delay: l.at, wet: 0.25 }, route).voice(l.shape); });
  const hit = await renderTake(0.6, (c, route) => swordHit(new Snd(c, { delay: 0.02 }, route)));
  return { data: take.data, sampleRate: take.sampleRate, hitPeak: peak(hit.data, 0, hit.data.length) };
}

/** A connected sword blow, the same whoosh and impact the fight plays. */
function swordHit(s: Snd) {
  const w = weight('sword');
  whoosh(s, w, 0.6);
  flesh(s, w, 0.07 + w * 0.03, 1, 'sword');
}

/**
 * Each phrase through the live graph (compressor, hall, the real oscillator envelope),
 * then the sword tone alone and with Valmora under it. Loudness is after a 150 Hz highpass.
 */
export async function compareCaptureCues() {
  const phrases: { name: string; rms: number }[] = [];
  for (const phrase of CAPTURE_PHRASES) {
    const take = await renderTake(phraseEnd(phrase) + 0.6, (c, route) => voicePhrase(new Snd(c, { wet: 0.35, delay: 0.02 }, route), phrase));
    const heard = speaker(take.data, take.sampleRate);
    phrases.push({ name: phrase.name, rms: rms(heard, 0, heard.length) });
  }
  const window = (take: { data: Float32Array; sampleRate: number }) => {
    const a = Math.floor(0.08 * take.sampleRate), b = Math.floor(0.32 * take.sampleRate);
    const heard = speaker(take.data, take.sampleRate);
    return {
      rms: rms(heard, a, b),
      peak: peak(heard, a, b),
      rawPeak: peak(take.data, a, b),
    };
  };
  const hit = window(await renderTake(0.6, (c, route) => swordHit(new Snd(c, { delay: 0.02 }, route))));
  const mix = window(await renderTake(0.6, (c, route) => {
    swordHit(new Snd(c, { delay: 0.02 }, route));
    voicePhrase(new Snd(c, { wet: 0.35, delay: 0.02 }, route), CAPTURE_PHRASES[0]);
  }));
  const motif = window(await renderTake(0.6, (c, route) => voicePhrase(new Snd(c, { wet: 0.35, delay: 0.02 }, route), CAPTURE_PHRASES[0])));
  return { phrases, hit, mix, motif };
}

/** A gate giving way, the lead-in to a capture: timber splitting, the gate's fall, and the attackers' shout as they pour in. */
function breach(p: Place) {
  const s = snd({ ...p, wet: 0.6 });
  if (!s) return;
  // the bar and the planks split: sharp cracks, the grain tearing down the board between them
  for (let i = 0; i < 5; i++) {
    const at = i * 0.05 + rnd(0, 0.03);
    s.noise({ at, f: rnd(1800, 3200), filter: 'highpass', dur: 0.03, attack: 0.001, gain: rnd(0.25, 0.4) });
    s.noise({ at, f: rnd(900, 1400), to: rnd(300, 500), q: 3, dur: rnd(0.12, 0.22), attack: 0.002, gain: rnd(0.15, 0.25) });
  }
  s.osc({ type: 'triangle', f: 180, to: 90, dur: 0.18, attack: 0.002, gain: 0.25 });
  // the gate comes down
  s.osc({ at: 0.22, f: 60, to: 22, dur: 1.6, gain: 0.9 });
  s.noise({ at: 0.22, f: 2500, to: 100, filter: 'lowpass', dur: 1.6, gain: 0.8 });
  for (let i = 0; i < 10; i++) s.noise({ at: 0.35 + rnd(0, 1.0), f: rnd(300, 1500), q: 2, dur: rnd(0.05, 0.15), gain: rnd(0.1, 0.3) });
  // and the attackers' shout
  voiceNote(s, { at: 0.55, dur: 0.6, freq: 165, inst: 'shout' }, 0.09);
}

/** Which surfaces a footfall can sound like. */
export type StepSurface = 'grass' | 'stone' | 'snow' | 'earth' | 'water';

/**
 * One quiet footfall. Each surface has its own shape: grass is brushed, stone is short and hard,
 * snow is soft and pressed down, earth is a dull thud, water a small splash. `variant` (0 to 2)
 * and the foot shift the pitch, so no two steps running are the same. It is a minor sound: in a
 * busy fight it is the first thing dropped, and it never covers a hit or an interrupt.
 */
function footfall(surface: StepSurface, variant: number, foot: 0 | 1, landing = false, indoors = false) {
  const s = snd({ vol: landing ? 1.5 : 1, pan: foot ? 0.07 : -0.07, wet: indoors ? 0.22 : 0, minor: true, group: 'ambience' });
  if (!s) return;
  const k = [0.9, 1, 1.13][variant % 3] * rnd(0.96, 1.04);
  if (surface === 'grass') {
    s.noise({ f: 2400 * k, to: 1100 * k, q: 0.7, dur: 0.1, attack: 0.012, gain: 0.03 });
    s.osc({ f: 85 * k, to: 60, dur: 0.06, gain: 0.02 });
  } else if (surface === 'stone') {
    s.noise({ f: 2600 * k, filter: 'highpass', dur: 0.03, attack: 0.001, gain: 0.035 });
    s.osc({ type: 'triangle', f: 190 * k, to: 120 * k, dur: 0.045, attack: 0.001, gain: 0.04 });
  } else if (surface === 'snow') {
    // the crust gives, then the powder under it packs
    s.noise({ f: 900 * k, to: 420 * k, filter: 'lowpass', dur: 0.15, attack: 0.02, gain: 0.05 });
    s.noise({ at: 0.045, f: 1700 * k, q: 2.5, dur: 0.07, attack: 0.01, gain: 0.018 });
  } else if (surface === 'earth') {
    s.noise({ f: 520 * k, filter: 'lowpass', dur: 0.07, attack: 0.004, gain: 0.04 });
    s.osc({ f: 105 * k, to: 68, dur: 0.07, gain: 0.03 });
  } else {
    s.noise({ f: 1500 * k, to: 650 * k, q: 0.9, dur: 0.2, attack: 0.01, gain: 0.045 });
    s.noise({ at: 0.06, f: 3200 * k, q: 1.5, dur: 0.1, attack: 0.01, gain: 0.014 });
  }
}

/** How long thunder rolls, in seconds, by how near the strike fell (0 far, 1 overhead). */
export function thunderRoll(near: number) {
  return 2.2 + 3.2 * (1 - Math.max(0, Math.min(1, near)));
}

/** Thunder: a crack when it is near, and always the long roll after, which is all that is left of a far one. */
function thunder(near: number) {
  near = Math.max(0, Math.min(1, near));
  const s = snd({ vol: 0.55 + 0.75 * near, pan: rnd(-0.5, 0.5), wet: 0.3, group: 'ambience' });
  if (!s) return;
  const roll = thunderRoll(near);
  if (near > 0.45) {
    s.noise({ f: 1800, to: 500, filter: 'lowpass', dur: 0.22, attack: 0.003, gain: 0.16 * near });
    s.noise({ at: 0.05, f: 3200, q: 0.8, dur: 0.09, attack: 0.002, gain: 0.06 * near });
  }
  // the roll: low rumbles overlapping, each duller and later than the last
  for (let i = 0; i < 4; i++) {
    const at = 0.06 + i * roll * 0.17 * rnd(0.8, 1.2);
    s.noise({ at, f: rnd(140, 220) - i * 22, to: 60, filter: 'lowpass', dur: roll * (0.55 - i * 0.07), attack: 0.05 + i * 0.05, gain: (0.2 - i * 0.035) });
  }
  s.osc({ at: 0.02, f: 52, to: 34, dur: roll * 0.7, attack: 0.04, gain: 0.07 + 0.08 * near });
}

export const sfx = {
  step: footfall,
  thunder,
  // melee, resolved: what happened to the swing
  hit: (b: Blow = {}, p: Place = {}) => meleeHit(b, p),
  meleeWindup(b: Blow, p: Place, lead: number) {
    const s = snd(p);
    if (s) whoosh(s, weight(b.weapon), 0.6, lead);
  },
  contact(b: Blow, p: Place) {
    const s = snd(p);
    if (s) meleeContact(s, b, 0);
  },
  door: (b: Blow = {}, p: Place = {}) => meleeHit(b, p, true),
  ram: (p: Place = {}) => ramBlow(p),
  miss: (b: Blow = {}, p: Place = {}) => meleeMiss(b, p),
  evade: (b: Blow = {}, p: Place = {}) => meleeEvade(b, p),
  parry: (b: Blow = {}, p: Place = {}) => meleeParry(b, p),
  block: (b: Blow = {}, p: Place = {}, arrow = false) => meleeBlock(b, p, arrow),
  absorbed: (p: Place = {}) => absorbed(p),
  // bows
  draw: (p: Place = {}) => draw(p),
  bowSlack,
  bow: (p: Place = {}, big = false) => loose(p, big),
  arrowHit: (crit = false, p: Place = {}) => arrowHit(crit, p),
  arrowWhiz: (p: Place = {}) => arrowWhiz(p),
  // spells
  charge,
  release: (cue: string, r: Release = {}, p: Place = {}) => release(cue, r, p),
  impact: (cue: string, crit = false, p: Place = {}) => impact(cue, crit, p),
  resist: (p: Place = {}) => resisted(p),
  fizzle: (p: Place = {}) => fizzleOut(p),
  castBreak: (p: Place = {}) => castBreak(p),
  monster: (kind: MonsterSound, p: Place = {}) => monster(kind, p),
  iceCreak: (dur: number, p: Place = {}) => windup(dur, p, true),
  windup: (dur: number, p: Place = {}) => windup(dur, p),
  dot: (p: Place = {}) => tickDmg(p),
  // a charging beast
  // the warning before the pack is called: never lost to the Combat slider
  wolfBreath: (p: Place) => snd({ ...p, group: 'interface' })?.noise({ f: 440, to: 1150, dur: 0.55, attack: 0.2, gain: 0.26 }),
  wolfHowl: (p: Place) => { const s = snd({ ...p, group: 'voices' }); if (s) IDLE.howl(s); },
  /** a monster out of a fight with no voice to speak in: claws, bones, a hum, a howl */
  idle: (kind: IdleNoise, p: Place = {}) => { const s = snd({ ...p, group: 'voices' }); if (s) IDLE[kind](s); },
  hoofScrape: (p: Place = {}) => hoofScrape(p),
  chargeRush: (p: Place = {}) => chargeRush(p),
  heal: (size: HealSize = 'normal', p: Place = {}) => healBloom(size, p),
  healTick: (p: Place = {}) => healTick(p),
  buff: (kind: BuffKind, p: Place = {}) => buff(kind, p),
  battleHorn(p: Place) {
    const s = snd({ ...p, wet: 0.22 });
    if (!s) return;
    // Two short calls up to the G–D fifth of the Skald's opening bar.
    for (const [at, f, dur] of [[0, 146.8, 0.16], [0.14, 196, 0.42]]) {
      s.noise({ at, f: 820, q: 1.6, dur: 0.055, gain: 0.055 });
      s.osc({ at, type: 'sawtooth', f: f * 0.96, to: f, slide: 0.035, lp: 620, lpTo: 1700, attack: 0.022, hold: 0.055, dur, gain: 0.14 });
      s.osc({ at, type: 'triangle', f: f * 1.49, to: f * 1.5, slide: 0.05, attack: 0.03, hold: 0.05, dur, gain: 0.11 });
    }
  },
  hearth(p: Place) {
    const s = snd({ ...p, wet: 0.2 });
    if (!s) return;
    // A quiet answer to the Skald's opening horn fifth, without the marching drum.
    s.osc({ type: 'sawtooth', f: 185, to: 196, slide: 0.06, lp: 650, lpTo: 1150, attack: 0.04, hold: 0.08, dur: 0.48, gain: 0.105 });
    s.osc({ type: 'triangle', f: 277, to: 293.7, slide: 0.06, attack: 0.05, hold: 0.08, dur: 0.52, gain: 0.08 });
  },
  catchBreath() {
    const s = snd({ wet: 0.14 });
    if (!s) return;
    // A soft exhale and the last two notes of the Bard's harp.
    s.noise({ f: 1600, to: 550, attack: 0.06, dur: 0.38, gain: 0.13 });
    s.osc({ f: 784, attack: 0.009, dur: 0.23, gain: 0.065 });
    s.osc({ at: 0.075, f: 987.8, attack: 0.009, dur: 0.37, gain: 0.055 });
  },
  song: (voice: SongVoice, p: Place = {}) => songStart(voice, p),
  lullaby: (p: Place = {}) => lullaby(p),
  wake: (p: Place = {}) => wake(p),
  discord: (p: Place = {}) => discord(p),
  teleport: () => { release('energy', { big: true }, {}); buff('arcane', {}); },
  kill: (p: Place = {}) => kill(p),
  breach: (p: Place = {}) => breach(p),
  // game and interface
  /** a voice, from `voicePlan`: a war cry, a grunt, a cry of pain, a death, a roar */
  speak: (shape: VoiceShape, p: Place = {}) => { snd({ ...p, group: 'voices' })?.voice(shape); },
  level: () => {
    const s = ui({ wet: 0.5 });
    if (!s) return;
    [392, 523.3, 659.3, 784, 1046.5].forEach((f, i) => { s.osc({ at: i * 0.09, type: 'triangle', f, dur: 0.9, gain: 0.12 }); s.osc({ at: i * 0.09, f: f * 2, dur: 0.6, gain: 0.03 }); });
    [523.3, 659.3, 784].forEach((f) => s.osc({ at: 0.45, type: 'sawtooth', f, lp: 800, lpTo: 3000, dur: 1.4, attack: 0.05, gain: 0.05 }));
    s.osc({ at: 0.45, f: 65.4, to: 60, dur: 1.2, gain: 0.3 });
    sparkle(s, 12, 0.45, 1, 0.035, 2);
  },
  death: () => {
    const s = ui({ wet: 0.6 });
    if (!s) return;
    s.osc({ f: 120, to: 35, dur: 0.6, gain: 0.6 });
    s.noise({ f: 600, filter: 'lowpass', dur: 0.4, gain: 0.4 });
    [220, 261.6, 329.6].forEach((f, i) => s.osc({ at: 0.15 + i * 0.12, type: 'sawtooth', f, to: f * 0.5, lp: 900, lpTo: 200, dur: 2, attack: 0.1, gain: 0.07 }));
  },
  click: () => ui()?.osc({ type: 'square', f: 700, dur: 0.05, gain: 0.06 }),
  error: () => ui()?.osc({ type: 'square', f: 160, dur: 0.12, gain: 0.08 }),
  horn: () => {
    const s = ui({ wet: 0.5 });
    if (!s) return;
    s.osc({ type: 'sawtooth', f: 147, to: 150, lp: 500, lpTo: 1800, dur: 1.5, attack: 0.15, hold: 0.7, gain: 0.12, vib: [4.5, 8] });
    s.osc({ at: 0.1, type: 'sawtooth', f: 220, to: 224, lp: 500, lpTo: 1800, dur: 1.4, attack: 0.15, hold: 0.6, gain: 0.08, vib: [5, 8] });
  },
  /**
   * A keep has fallen to `realm` from `from`: the victor's fanfare, as the hero of realm `mine`, `d` metres off, hears it.
   * One call is one capture; a breach does not come here.
   */
  capture: (realm: number, from?: number, mine = realm, d = 0) => playCapture(realm, from, mine, d),
  coin: () => {
    const s = ui();
    if (!s) return;
    s.ring(1320, [1, 2.4], { dur: 0.12, gain: 0.08 });
    s.ring(1760, [1, 2.4], { at: 0.06, dur: 0.2, gain: 0.07 });
  },
  /** An item into the backpack, by its rarity: a thump, then nothing, one note, two rising, or three with a shimmer. */
  item: (rarity: number) => itemSound(rarity),
  /** A draught picked up: glass on glass. */
  potion: () => {
    const s = ui();
    if (!s) return;
    s.ring(2637, [1, 2.76, 5.4], { dur: 0.22, gain: 0.05 });
    s.ring(3136, [1, 2.76, 5.4], { at: 0.07, dur: 0.3, gain: 0.04 });
  },
  /** The backpack is full and the item is lost: the error tone, twice and lower. */
  bagFull: () => {
    const s = ui();
    if (!s) return;
    s.osc({ type: 'square', f: 120, dur: 0.12, gain: 0.08 });
    s.osc({ at: 0.18, type: 'square', f: 105, dur: 0.16, gain: 0.08 });
  },
  /** A task's last requirement met: a short "done". */
  task: () => {
    const s = ui({ wet: 0.25 });
    if (!s) return;
    s.osc({ type: 'triangle', f: 784, dur: 0.2, gain: 0.1 });
    s.osc({ at: 0.13, type: 'triangle', f: 1046.5, dur: 0.45, gain: 0.11 });
    s.osc({ at: 0.13, f: 2093, dur: 0.3, gain: 0.025 });
  },
  /** The Taskmaster pays: a stamp, then coins. */
  paid: () => {
    const s = ui();
    if (!s) return;
    s.osc({ f: 110, to: 60, dur: 0.12, attack: 0.002, gain: 0.3 });
    s.noise({ f: 500, filter: 'lowpass', dur: 0.07, attack: 0.002, gain: 0.3 });
    s.ring(1320, [1, 2.4], { at: 0.16, dur: 0.12, gain: 0.08 });
    s.ring(1760, [1, 2.4], { at: 0.22, dur: 0.16, gain: 0.07 });
    s.ring(1568, [1, 2.4], { at: 0.29, dur: 0.22, gain: 0.06 });
  },
  /** A new realm level: four notes on the hero's realm's instrument. A new rank: the phrase fuller and longer, with a drum. */
  realmLevel: (realm: number) => realmPhrase(realm, false),
  realmRank: (realm: number) => realmPhrase(realm, true),
  /** A new ability learned: a quick upward sparkle. */
  learn: () => {
    const s = ui({ wet: 0.3 });
    if (!s) return;
    PENTA.slice(2, 8).forEach((f, i) => s.osc({ at: i * 0.035, f, dur: 0.28, attack: 0.003, gain: 0.035 }));
  },
};

/** What each rarity's pickup sounds like, as notes over the leather thump. */
export const ITEM_NOTES: number[][] = [[], [1318.5], [1046.5, 1568], [1046.5, 1318.5, 1760]];

function itemSound(rarity: number) {
  const r = Math.max(0, Math.min(3, Math.round(rarity)));
  const s = ui({ wet: r === 3 ? 0.45 : r === 2 ? 0.2 : 0.05 });
  if (!s) return;
  // the bag taking it: a soft leather thump
  s.noise({ f: 260, filter: 'lowpass', dur: 0.09, attack: 0.004, gain: 0.22 });
  s.osc({ f: 120, to: 75, dur: 0.1, attack: 0.003, gain: 0.16 });
  ITEM_NOTES[r].forEach((f, i) => {
    s.ring(f, [1, 2, 3.01], { at: 0.05 + i * 0.09, dur: r === 3 ? 0.7 : 0.4, gain: 0.05 });
    s.osc({ at: 0.05 + i * 0.09, type: 'triangle', f, dur: 0.3, gain: 0.04 });
  });
  if (r === 3) {
    sparkle(s, 8, 0.25, 0.5, 0.03, 4);
    duckMusic(0.5);
  }
}

/** The realm's own instrument: Valmora's lute, Eldwyn's harp, Hroth's horn. */
export const REALM_INST: CaptureInst[] = ['lute', 'harp', 'horn'];

function realmPhrase(realm: number, rank: boolean) {
  const inst = REALM_INST[realm] ?? 'lute';
  const s = ui({ wet: rank ? 0.5 : 0.35 });
  if (!s) return;
  const notes = rank ? [392, 523.3, 659.3, 784, 659.3, 1046.5] : [392, 523.3, 659.3, 784];
  const step = rank ? 0.17 : 0.13;
  notes.forEach((freq, i) => {
    const last = i === notes.length - 1;
    voiceNote(s, { at: i * step, dur: last ? (rank ? 1.3 : 0.8) : step * 1.6, freq, inst }, CAPTURE_GAIN * (rank ? 2.4 : 2));
    // fuller: the octave under each note
    if (rank) voiceNote(s, { at: i * step, dur: last ? 1.3 : step * 1.6, freq: freq / 2, inst }, CAPTURE_GAIN * 1.2);
  });
  if (rank) {
    for (const at of [0, step * 2, step * 4, step * 5]) voiceNote(s, { at, dur: 0.35, freq: 70, inst: 'drum' }, CAPTURE_GAIN * 2);
    duckMusic(1.5);
  }
}
