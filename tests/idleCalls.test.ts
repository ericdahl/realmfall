import { describe, expect, it } from 'vitest';
import { MOBS, MOB_BY_ID, classFor } from '../src/game/data';
import { isNightAt } from '../src/game/spotting';
import { World } from '../src/game/world';
import { IDLE, IdleCalls, IdleTimer, canCall, idleCallOf, idleLine, pickCaller, type IdleCandidate } from '../src/ui/idleCalls';
import { VoiceGate, utterance, voiceOf, type IdleUtter, type Line } from '../src/ui/voicePlan';

const cand = (id: number, x: number, over: Partial<IdleCandidate> = {}): IdleCandidate => ({ id, x, z: 0, busy: false, hidden: false, lurks: false, ...over });

/** A seeded 0..1 so the tests repeat. */
function rng(seed = 1) {
  let s = seed;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296;
}

/** The neighbour grid the world rebuilds each tick; these tests set the clock by hand. */
const grid = (w: World) => (w as unknown as { rebuildGrid(): void }).rebuildGrid();

function setup() {
  const w = new World(7, { populate: false, headless: true });
  const p = w.spawnPlayer(World.newChar('Ear', 0, classFor(0, 'tank'), 7));
  p.lastCombat = -100;
  const mob = (id: string, dx: number, dz = 0) => {
    const e = w.makeMob(MOB_BY_ID[id], 10, p.x + dx, p.z + dz);
    w.add(e);
    grid(w);
    return e;
  };
  return { w, p, mob };
}

describe('who calls', () => {
  it('nobody beyond 45 m, in a fight, or hidden', () => {
    expect(pickCaller([cand(1, IDLE.reach + 1)], 0, 0, 0.5)).toBeNull();
    expect(pickCaller([cand(1, 10, { busy: true })], 0, 0, 0.5)).toBeNull();
    expect(pickCaller([cand(1, 10, { hidden: true })], 0, 0, 0.5)).toBeNull();
    expect(pickCaller([cand(1, 10)], 0, 0, 0.5)?.id).toBe(1);
    // a lurker is heard only up close
    expect(canCall(cand(1, 0, { hidden: true, lurks: true }), IDLE.whisper + 1)).toBe(false);
    expect(canCall(cand(1, 0, { hidden: true, lurks: true }), IDLE.whisper - 1)).toBe(true);
  });

  it('nearer ones more likely', () => {
    const near = cand(1, 6), far = cand(2, 40);
    let n = 0;
    for (let i = 0; i < 1000; i++) if (pickCaller([far, near], 0, 0, i / 1000)?.id === 1) n++;
    expect(n).toBeGreaterThan(800);
    // but the far one is heard sometimes
    expect(n).toBeLessThan(1000);
  });
});

describe('how often', () => {
  it('never two calls within four seconds, and none in a fight or five seconds after it', () => {
    const t = new IdleTimer(), roll = rng(3);
    const calls: number[] = [];
    const fight = (now: number) => now >= 60 && now < 70;
    for (let now = 0; now < 200; now += 0.05) {
      if (t.ready(now, fight(now))) { calls.push(now); t.called(now, roll()); }
    }
    for (let i = 1; i < calls.length; i++) expect(calls[i] - calls[i - 1]).toBeGreaterThanOrEqual(IDLE.gap[0] - 1e-9);
    expect(calls.filter((c) => c >= 60 && c < 70 + IDLE.quiet)).toEqual([]);
    // sparse: about one every five and a half seconds
    expect(calls.length).toBeGreaterThan(200 / IDLE.gap[1] - 12);
    expect(calls.length).toBeLessThan(200 / IDLE.gap[0]);
  });
});

describe('what each says', () => {
  it('a wolf growls or pants by day and sometimes howls at night; a brigand mutters and sometimes laughs', () => {
    const day = Array.from({ length: 100 }, (_, i) => idleCallOf('grey_wolf', false, i / 100));
    const night = Array.from({ length: 100 }, (_, i) => idleCallOf('grey_wolf', true, i / 100));
    expect(day.some((c) => c && 'noise' in c)).toBe(false);
    expect(new Set(day.map((c) => c && 'utter' in c && c.utter))).toEqual(new Set(['growl', 'pant']));
    expect(night.filter((c) => c && 'noise' in c && c.noise === 'howl').length).toBe(IDLE.howlChance * 100);
    const brigand = Array.from({ length: 100 }, (_, i) => idleCallOf('brigand', false, i / 100));
    expect(new Set(brigand.map((c) => c && 'utter' in c && c.utter))).toEqual(new Set(['laugh', 'mutter']));
  });

  it('gives nearly every monster a call it can make', () => {
    const { mob } = setup();
    const silent: string[] = [];
    for (const def of MOBS) {
      const call = idleCallOf(def.id, false, 0.9);
      const line = call && idleLine(mob(def.id, 20), call);
      if (!line) silent.push(def.id);
    }
    // only the briar, a bush, keeps still
    expect(silent).toEqual(['briar']);
  });

  it('shapes every idle voice', () => {
    const { mob } = setup();
    const utters: IdleUtter[] = ['growl', 'pant', 'snuffle', 'huff', 'squeak', 'rasp', 'creak', 'mutter', 'laugh', 'screech', 'whisper'];
    for (const u of utters) {
      const s = utterance(voiceOf(mob('grey_wolf', 5))!, u);
      expect(s.dur, u).toBeGreaterThan(0.1);
      expect(s.gain, u).toBeGreaterThan(0);
      expect(s.gain, u).toBeLessThan(0.4);
    }
  });

  it('an idle call is quieter than any fight: an event voice always wins the gate', () => {
    const { mob } = setup();
    const wolf = mob('grey_wolf', 10), brigand = mob('brigand', 8);
    const idle = idleLine(wolf, { utter: 'growl' })!;
    const cry: Line = { id: brigand.id, voice: voiceOf(brigand)!, utter: 'cry', reach: 140, prio: 0 };
    const other: Line = { ...cry, id: brigand.id + 1000 };
    const picked = new VoiceGate().pick([{ line: idle, d: 10 }, { line: cry, d: 30 }, { line: other, d: 40 }], 0);
    expect(picked.map((c) => c.line.prio)).toEqual([0, 0]);
  });
});

describe('in the world', () => {
  it('a wolf near the hero is heard every several seconds, and stops the moment a fight starts', () => {
    const { w, p, mob } = setup();
    const wolf = mob('grey_wolf', 18, 6);
    const idle = new IdleCalls(rng(5));
    const heard: number[] = [];
    for (let t = 0; t < 60; t += 0.05) {
      w.t = 1000 + t;
      if (t >= 30 && t < 31) p.lastCombat = w.t;
      for (const l of idle.update(w)) { heard.push(t); expect(l.id).toBe(wolf.id); expect(l.prio).toBeLessThan(0); }
    }
    expect(heard.length).toBeGreaterThan(4);
    for (let i = 1; i < heard.length; i++) expect(heard[i] - heard[i - 1]).toBeGreaterThanOrEqual(IDLE.gap[0] - 1e-9);
    expect(heard.filter((t) => t >= 30 && t < 31 + IDLE.quiet)).toEqual([]);
    expect(heard.some((t) => t > 31 + IDLE.quiet)).toBe(true);
  });

  it('a monster after the hero, or after anyone, makes no idle call', () => {
    const { w, p, mob } = setup();
    const wolf = mob('grey_wolf', 10);
    wolf.target = p.id;
    const idle = new IdleCalls(rng(2));
    for (let t = 0; t < 20; t += 0.05) { w.t = 1000 + t; expect(idle.update(w)).toEqual([]); }
  });

  it('a hidden ice wraith whispers only once the hero is close', () => {
    const { w, mob } = setup();
    const wraith = mob('ice_wraith', 25);
    expect(wraith.stealthed).toBe(true);
    const idle = new IdleCalls(rng(4));
    for (let t = 0; t < 30; t += 0.05) { w.t = 1000 + t; expect(idle.update(w)).toEqual([]); }
    wraith.x = w.player!.x + 9;
    grid(w);
    const lines: Line[] = [];
    for (let t = 30; t < 60; t += 0.05) { w.t = 1000 + t; lines.push(...idle.update(w)); }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.utter === 'whisper' && l.reach === IDLE.whisper)).toBe(true);
  });

  it('at night a howl is answered from elsewhere a second or two later', () => {
    const { w, p, mob } = setup();
    while (!isNightAt(w.dayFrac())) w.t += 30;
    const near = mob('grey_wolf', 12);
    const far = mob('grey_wolf', 12 + 70, 20);
    // always howl, and the answer comes after 1.5 s
    const idle = new IdleCalls(() => 0.1);
    const t0 = w.t;
    let howl: { t: number; id: number } | null = null, answer: { t: number; id: number } | null = null;
    for (let t = 0; t < 10 && !answer; t += 0.05) {
      w.t = t0 + t;
      for (const l of idle.update(w)) {
        expect(l.noise).toBe('howl');
        expect(l.reach).toBe(IDLE.howlReach);
        if (!howl) howl = { t, id: l.id }; else answer = { t, id: l.id };
      }
    }
    expect(howl?.id).toBe(near.id);
    expect(answer?.id).toBe(far.id);
    expect(answer!.t - howl!.t).toBeGreaterThanOrEqual(IDLE.answer[0] - 0.06);
    expect(answer!.t - howl!.t).toBeLessThanOrEqual(IDLE.answer[1] + 0.06);
    expect(p).toBeDefined();
  });
});
