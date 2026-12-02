import { classFor, type Role } from './data';
import { REALM_DEFS, ROADS, siteById, type RealmId } from './geo';
import type { Entity } from './types';
import { dist, type World } from './world';

/** How far down the gate road the brazier stands, in metres from the town. */
const WATCH_ALONG = 95;
/** Beside the road, clear of the wheel ruts, and still inside the 7 m prompt. */
const WATCH_ASIDE = 4.2;

/** The town-to-gate road for this realm. */
export function gateRoad(realm: RealmId) {
  const town = siteById(`town${realm}`);
  const gate = siteById(`gate${realm}`);
  const road = ROADS.find((r) => r[0] === town && r[r.length - 1] === gate);
  if (!road) throw new Error(`no gate road for realm ${realm}`);
  return road;
}

/** A point this many metres from the town, and the direction of the road there (toward the gate). */
export function alongGateRoad(realm: RealmId, metres: number) {
  const road = gateRoad(realm);
  let left = Math.max(0, metres);
  for (let i = 0; i < road.length - 1; i++) {
    const a = road[i], b = road[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= len || i === road.length - 2) {
      const t = len === 0 ? 0 : Math.min(1, left / len);
      const dx = len === 0 ? 1 : (b.x - a.x) / len;
      const dz = len === 0 ? 0 : (b.z - a.z) / len;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz };
    }
    left -= len;
  }
  const last = road[road.length - 1];
  return { x: last.x, z: last.z, dx: 1, dz: 0 };
}

/** The brazier stands on the shoulder of the gate road, within reach of anyone following it. */
export function watchpost(realm: RealmId) {
  const road = alongGateRoad(realm, WATCH_ALONG);
  return { x: road.x + road.dz * WATCH_ASIDE, z: road.z - road.dx * WATCH_ASIDE };
}

/** The warning travels with the hero. The skirmish itself restarts at the post after a retreat. */
export class BeaconMission {
  private runner?: Entity;
  private troops: Entity[] = [];
  private readyAt = 0;
  private dismissAt = 0;

  constructor(private w: World) {}

  invitesRecruit() {
    const ch = this.w.char;
    return ch?.beacon === 'available' && ch.level < 5;
  }

  accept(role: Role | null) {
    const ch = this.w.char;
    if (!ch || ch.beacon !== 'available') return;
    if (role && this.w.hire(role, 0)) return;
    ch.beacon = 'warning';
    this.w.log('Carry the warning down the gate road to the watchpost. Press F at the brazier.', 'realm');
  }

  prompt() {
    const p = this.w.player, ch = this.w.char;
    if (!p || p.dead || ch?.beacon !== 'warning' || dist(p, watchpost(ch.realm)) > 7) return '';
    if (!this.runner) return 'Deliver the warning';
    return this.w.t >= this.readyAt ? 'Light the beacon' : '';
  }

  tracker() {
    const p = this.w.player, ch = this.w.char;
    if (!p || ch?.beacon !== 'warning') return '';
    if (!this.runner) return `Follow the road toward ${REALM_DEFS[ch.realm].gate}. Watchpost · ${Math.round(dist(p, watchpost(ch.realm)))} m`;
    if (this.w.t >= this.readyAt) return 'The tinder is ready. Press F at the brazier to call the reserves!';
    return `Protect the signal runner · ${Math.ceil(this.readyAt - this.w.t)}s · ${Math.ceil(100 * this.runner.hp / this.runner.maxHp)}% health`;
  }

  private guard(realm: RealmId, role: Role, name: string, x: number, z: number, hp = 1) {
    const road = alongGateRoad(this.w.char!.realm, WATCH_ALONG);
    const e = this.w.makeCombatant('guard', classFor(realm, role), realm, 1, x, z, name, hp);
    e.ai.post = { x: road.x, z: road.z, facing: Math.atan2(road.dz, road.dx) };
    e.noReward = true;
    this.troops.push(this.w.add(e));
    return e;
  }

  interact() {
    if (!this.prompt()) return;
    const w = this.w, ch = w.char!;
    const post = watchpost(ch.realm);
    const road = alongGateRoad(ch.realm, WATCH_ALONG);
    const dx = road.dx, dz = road.dz;
    if (!this.runner) {
      this.runner = this.guard(ch.realm, 'archer', 'Signal runner', post.x + dz * 2, post.z - dx * 2, 1.4);
      this.runner.hp = Math.ceil(this.runner.maxHp * 0.7);
      this.readyAt = w.t + 16;
      const enemy = REALM_DEFS[(ch.realm + 1) % 3];
      for (const side of [-2, 2]) {
        const scout = this.guard(enemy.id, 'tank', `${enemy.adjective} scout`, post.x + dx * 19 + dz * side, post.z + dz * 19 - dx * side, 0.8);
        scout.threat.set(this.runner.id, 1);
      }
      w.log('The wounded runner sets the tinder. Enemy scouts are coming! Keep the runner alive until the beacon is ready.', 'realm');
      return;
    }
    if (this.runner.dead) return;
    ch.beacon = 'lit';
    for (const side of [-2, 0, 2]) {
      this.guard(ch.realm, 'tank', `${REALM_DEFS[ch.realm].adjective} reserve`, post.x - dx * 24 + dz * side, post.z - dz * 24 - dx * side, 2);
    }
    this.dismissAt = w.t + 45;
    w.log('The beacon catches! Three reserves rush up the road to relieve the watchpost.', 'realm');
    w.gainXp(120, ' (watchpost relieved)');
    w.gainRp(25);
  }

  update() {
    if (!this.runner) return;
    const w = this.w, p = w.player, ch = w.char;
    if (!p || !ch || (ch.beacon === 'lit' && w.t >= this.dismissAt)) this.clear();
    else if (ch.beacon === 'warning' && (this.runner.dead || p.dead || dist(p, watchpost(ch.realm)) > 55)) {
      this.clear();
      w.log('The signal failed. Regroup at the watchpost and press F to try again.', 'realm');
    }
  }

  clear() {
    for (const e of this.troops) if (this.w.get(e.id)) this.w.remove(e);
    this.troops = [];
    this.runner = undefined;
  }
}
