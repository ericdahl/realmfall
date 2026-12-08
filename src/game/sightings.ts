import { REALM_DEFS, type RealmId, type Site } from './geo';
import type { Rng } from './rng';
import { compass } from './survey';
import type { Entity } from './types';
import type { War } from './war';
import type { World } from './world';

/** The least and most seconds between two sightings in realm chat. */
export const REPORT_GAP = [20, 30] as const;
/** Seconds between looks at the enemy groups, and how long what was seen is remembered. */
export const LOOK_EVERY = 2, REMEMBER = 75;
/** A group once reported is not reported again for this long. */
export const REPEAT_AFTER = 120;
/** Sightings saved up while chat is quiet: never more than the chatter, and never a burst. */
const MAX_CREDIT = 2;
/** How far a group must have gone in ten seconds or so to be on the move, in metres. */
const MOVING = 6;

interface Snap { t: number; x: number; z: number; n: number }
interface Seen { band: number; realm: RealmId; snaps: Snap[]; said: number }

export interface Sighting { t: number; band: number; text: string; age: number }

/** How many, as someone counting heads at a distance says it. */
export function roughly(n: number) {
  if (n <= 1) return 'a lone';
  if (n === 2) return 'a pair of';
  if (n <= 4) return 'a few';
  if (n <= 8) return 'half a dozen';
  if (n <= 13) return 'a dozen or so';
  if (n <= 17) return 'fifteen-odd';
  if (n <= 25) return 'twenty-odd';
  if (n <= 35) return 'thirty-odd';
  return 'a host of';
}

/**
 * Enemy groups the player's realm has seen, called out in realm chat now and then: roughly counted,
 * placed by the nearest keep, sometimes a minute late, and only what somebody on the realm's side
 * (a soldier, a guard, a keep's walls) could see. Its dice are its own, seeded from the world, so
 * the war plays out the same with or without anyone listening.
 */
export class Sightings {
  private seen = new Map<number, Seen>();
  private credit = 0;
  private nextAt = 0;
  private lookAt = 0;
  /** The latest sightings said, for the tests. */
  reports: Sighting[] = [];

  constructor(private w: World, private war: War, private rng: Rng) {}

  /** A line of ordinary chatter went by: there is room for one more sighting. */
  heard() {
    // not straight after the line that made room for it, as if in answer
    if (this.credit < 1 && this.nextAt < this.w.t + 6) this.nextAt = this.w.t + this.rng.range(6, 18);
    this.credit = Math.min(MAX_CREDIT, this.credit + 1);
  }

  /** Once a second: look out, and perhaps say something. */
  update() {
    const w = this.w, p = w.player;
    if (!p || p.realm < 0) { this.seen.clear(); return; }
    const realm = p.realm as RealmId;
    if (w.t >= this.lookAt) {
      this.lookAt = w.t + LOOK_EVERY;
      this.look(realm);
    }
    if (w.t >= this.nextAt && this.credit >= 1 && this.report(realm, p)) {
      this.credit -= 1;
      this.nextAt = w.t + this.rng.range(REPORT_GAP[0], REPORT_GAP[1]);
    }
  }

  private look(realm: RealmId) {
    const w = this.w;
    const bands = new Set<number>();
    for (const b of this.war.bands) {
      if (b.realm === realm) continue;
      bands.add(b.id);
      let n = 0, x = 0, z = 0;
      for (const id of b.members) {
        const e = w.get(id);
        if (!e || e.dead || !w.spotted(realm, e)) continue;
        n++; x += e.x; z += e.z;
      }
      if (!n) continue;
      let s = this.seen.get(b.id);
      if (!s) this.seen.set(b.id, s = { band: b.id, realm: b.realm, snaps: [], said: -Infinity });
      s.snaps.push({ t: w.t, x: x / n, z: z / n, n });
    }
    for (const [id, s] of this.seen) {
      while (s.snaps.length && w.t - s.snaps[0].t > REMEMBER) s.snaps.shift();
      // a group that is gone, or long out of sight and not reported lately, is forgotten
      if (!bands.has(id) || (!s.snaps.length && w.t - s.said >= REPEAT_AFTER)) this.seen.delete(id);
    }
  }

  private report(realm: RealmId, p: Entity) {
    const w = this.w, r = this.rng;
    const owned = this.war.keeps.filter((k) => k.owner === realm).map((k) => k.site);
    const fresh = [...this.seen.values()].filter((s) => s.snaps.length && w.t - s.said >= REPEAT_AFTER);
    if (!fresh.length) return false;
    // big groups first, and those near you or near your own keeps
    const s = r.weighted(fresh, (s) => {
      const last = s.snaps[s.snaps.length - 1];
      const you = Math.max(0, 1 - Math.hypot(last.x - p.x, last.z - p.z) / 400);
      const home = owned.some((k) => Math.hypot(last.x - k.x, last.z - k.z) < 160) ? 1 : 0;
      return last.n * (1 + 2 * you + home);
    });
    // sometimes it reaches chat a good while after it was seen
    const lag = r.chance(0.35) ? r.range(25, 60) : 0;
    const snap = [...s.snaps].reverse().find((q) => q.t <= w.t - lag) ?? s.snaps[0];
    const before = [...s.snaps].reverse().find((q) => q.t <= snap.t - 8);
    const after = s.snaps.find((q) => q.t >= snap.t + 8);
    const [from, to] = before ? [before, snap] : after ? [snap, after] : [snap, snap];
    const moving = Math.hypot(to.x - from.x, to.z - from.z) > MOVING;
    const teller = this.teller(realm, snap);
    if (!teller) return false;
    // heads are miscounted at a distance
    const n = r.chance(0.4) ? Math.max(1, Math.round(snap.n * r.range(0.7, 1.4))) : snap.n;
    const who = `${roughly(n)} ${REALM_DEFS[s.realm].adjective}`;
    const where = this.where(snap, moving ? { x: to.x - from.x, z: to.z - from.z } : undefined);
    const age = w.t - snap.t;
    const when = age >= 40 ? ', a minute back' : age >= 20 ? ', a little while ago' : '';
    const opener = r.pick(['', '', 'heads up, ', 'eyes up: ', 'seen ']);
    const text = `${opener}${who} ${where}${when}`;
    w.log(`[Realm] ${teller.name}: ${text}`, 'chat');
    s.said = w.t;
    this.reports.push({ t: w.t, band: s.band, text, age });
    if (this.reports.length > 50) this.reports.shift();
    return true;
  }

  /** Who calls it out: the realm's soldier or guard nearest where the group was seen. */
  private teller(realm: RealmId, at: { x: number; z: number }) {
    let best: Entity | undefined, bd = Infinity;
    for (const e of this.w.list) {
      if (e.dead || e.realm !== realm || (e.kind !== 'soldier' && e.kind !== 'guard')) continue;
      const d = Math.hypot(e.x - at.x, e.z - at.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** Where the group is, by the nearest keep, and where it is heading if it is on the move. */
  private where(at: { x: number; z: number }, dir?: { x: number; z: number }) {
    const sites = this.war.keeps.map((k) => k.site);
    const d = (k: Site) => Math.hypot(k.x - at.x, k.z - at.z);
    const nearest = sites.reduce((a, b) => (d(b) < d(a) ? b : a));
    if (dir) {
      const len = Math.hypot(dir.x, dir.z);
      // the keep ahead of them, if one lies roughly the way they are going
      let ahead: Site | undefined;
      for (const k of sites) {
        const dk = d(k);
        if (dk < 40 || dk > 400) continue;
        if (((k.x - at.x) * dir.x + (k.z - at.z) * dir.z) / (dk * len) < 0.8) continue;
        if (!ahead || dk < d(ahead)) ahead = k;
      }
      const verb = this.rng.pick(['crossing', 'heading', 'moving']);
      // named by the keep they near, not one far off past another
      if (ahead && d(ahead) < d(nearest) + 80) return `${verb} toward ${ahead.name} from the ${compass(at.x - ahead.x, at.z - ahead.z)}`;
      return `${verb} ${compass(dir.x, dir.z)} ${d(nearest) < 60 ? 'out of' : 'past'} ${nearest.name}`;
    }
    if (d(nearest) < 60) return `at ${nearest.name}`;
    return `${this.rng.pick(['sitting', 'waiting', 'holding'])} ${compass(at.x - nearest.x, at.z - nearest.z)} of ${nearest.name}`;
  }
}
