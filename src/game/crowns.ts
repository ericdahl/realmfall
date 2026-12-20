/**
 * The three crowns: a way to win the war. Each realm's crown rests at its frontier gate, kept by a
 * Crownwarden who can't be hurt while the realm holds a keep. A realm that has held none for three
 * minutes has its crown exposed: the Crownwarden and the four Gate Wardens can be beaten, and the
 * other realms send their next bands for it. Whoever takes a crown wins the campaign, and the war
 * starts again. No DOM.
 */
import { REALM_DEFS, siteById, type RealmId } from './geo';
import { classFor } from './data';
import type { Entity, Team } from './types';
import { dist, type World } from './world';
import { Rng } from './rng';
import { crownFell } from './chronicle';

export const CROWN = {
  /** seconds a realm must hold no keep before its crown can be taken */
  exposeAfter: 180,
  /** the Crownwarden: always this sturdy, and beatable only while the crown is exposed */
  level: 30, exposedLevel: 22, hpMul: 6, dmgMul: 1.4,
  /** the Gate Wardens: as they stand, and while the crown is exposed */
  wardenLevel: 30, wardenHp: 3, exposedWardenLevel: 22, exposedWardenHp: 2, wardenDmg: 2,
  /** how far behind the gate the Crownwarden stands: on the road, just past the arch (6.5 m back) */
  behind: 10,
  /** what a hero of the winning realm who was there gets */
  rp: 2000, near: 150,
};

export interface CrownState {
  realm: RealmId;
  wardenId: number;
  /** the four Gate Wardens at the realm's gate */
  gateIds: number[];
  /** since when the realm has held no keep, or null */
  bareSince: number | null;
  exposed: boolean;
}

/** How a campaign went, for the summary shown when one ends. */
export interface CampaignSummary {
  campaign: number;
  winner: RealmId;
  fallen: RealmId;
  /** how long it lasted, in seconds */
  secs: number;
  /** keeps each realm took */
  taken: [number, number, number];
  /** the hero's own: realm kills and realm points since the campaign began (or since they joined it), and whether they were rewarded */
  kills: number;
  rp: number;
  rewarded: boolean;
}

/** The ribbon for taking a realm's crown. */
export const crownRibbon = (realm: Team) => `crown${realm}`;

export class Crowns {
  crowns: CrownState[] = [];
  /** the campaign under way, counted from 0 */
  campaign = 0;
  /** when it began, in the world's seconds, and how long it had already run before this session */
  began = 0;
  before = 0;
  /** the hero's realm kills and points when they joined this campaign */
  private heroFrom?: { name: string; kills: number; rp: number };
  /** the last campaign to end */
  last?: CampaignSummary;

  /** the crowns' own dice, so that posting Crownwardens leaves the rest of the world's draws as they were */
  private rng: Rng;

  constructor(private w: World) {
    this.rng = new Rng(w.seed * 131 + 3);
  }

  /** How long the campaign has run, in seconds. */
  age() {
    return this.before + this.w.t - this.began;
  }

  /** Posts every realm's Gate Wardens and Crownwarden, the crowns safe. */
  setup() {
    for (const r of REALM_DEFS) {
      const c: CrownState = { realm: r.id, wardenId: 0, gateIds: [], bareSince: null, exposed: false };
      this.crowns.push(c);
      this.post(c);
    }
  }

  /** (Re)posts a realm's Gate Wardens and Crownwarden, as strong as the crown's state says. */
  private post(c: CrownState) {
    const w = this.w;
    for (const id of [c.wardenId, ...c.gateIds]) {
      const e = w.get(id);
      if (e) w.remove(e);
    }
    const r = REALM_DEFS[c.realm];
    const g = siteById(`gate${r.id}`);
    c.gateIds = [];
    for (let i = 0; i < 4; i++) {
      const a = g.facing + (i - 1.5) * 0.5;
      const x = g.x + Math.cos(a) * 16, z = g.z + Math.sin(a) * 16;
      const e = w.makeCombatant('guard', classFor(r.id, i % 2 ? 'archer' : 'tank'), r.id,
        c.exposed ? CROWN.exposedWardenLevel : CROWN.wardenLevel, x, z, `${r.adjective} Gate Warden`,
        c.exposed ? CROWN.exposedWardenHp : CROWN.wardenHp, CROWN.wardenDmg);
      e.ai.post = { x, z, facing: a };
      e.facing = a;
      w.add(e);
      c.gateIds.push(e.id);
    }
    // the Crownwarden, a little way behind the gate on the homeland side
    const x = g.x - Math.cos(g.facing) * CROWN.behind, z = g.z - Math.sin(g.facing) * CROWN.behind;
    const worlds = w.rng;
    w.rng = this.rng;
    let cw: Entity;
    try {
      cw = w.makeCombatant('guard', classFor(r.id, 'tank'), r.id, c.exposed ? CROWN.exposedLevel : CROWN.level, x, z, `${r.adjective} Crownwarden`, CROWN.hpMul, CROWN.dmgMul);
    } finally {
      w.rng = worlds;
    }
    cw.ai.post = { x, z, facing: g.facing };
    cw.facing = g.facing;
    cw.scale = 1.2;
    cw.invulnerable = !c.exposed;
    w.add(cw);
    c.wardenId = cw.id;
  }

  /** The realm whose Crownwarden this is, or undefined. */
  crownOf(e: Entity): CrownState | undefined {
    return this.crowns.find((c) => c.wardenId === e.id);
  }

  /** The crowns that can be taken now, of realms other than `realm`. */
  exposedFor(realm: RealmId) {
    return this.crowns.filter((c) => c.exposed && c.realm !== realm);
  }

  /** Once a second: a realm bare of keeps long enough has its crown exposed; one that has a keep again, safe. */
  update(owned: number[]) {
    const w = this.w;
    if (w.char && this.heroFrom?.name !== w.char.name) this.heroFrom = { name: w.char.name, kills: w.char.realmKills, rp: w.char.rp };
    for (const c of this.crowns) {
      if (owned[c.realm] > 0) {
        c.bareSince = null;
        if (c.exposed) {
          c.exposed = false;
          this.post(c);
          if (w.player) w.log(`${REALM_DEFS[c.realm].name} holds a keep again. Its crown is safe.`, 'realm');
        }
        continue;
      }
      c.bareSince ??= w.t;
      if (!c.exposed && w.t - c.bareSince >= CROWN.exposeAfter) {
        c.exposed = true;
        this.post(c);
        if (w.player) w.log(`${REALM_DEFS[c.realm].name} holds no keeps. Its crown can be taken!`, 'realm');
        w.events.push({ type: 'crownExposed', realm: c.realm });
      }
    }
  }

  /**
   * A Crownwarden has fallen: the realm that did it most damage takes the crown and wins the
   * campaign. Returns the summary, or null if this was no Crownwarden or nobody else hurt it.
   */
  slain(d: Entity, killer: Entity, taken: [number, number, number]): CampaignSummary | null {
    const c = this.crownOf(d);
    if (!c || !c.exposed) return null;
    const w = this.w;
    const by = new Map<Team, number>();
    for (const [id, v] of d.dmgBy) {
      const a = w.get(id);
      if (a && a.realm !== c.realm && a.realm !== -1) by.set(a.realm, (by.get(a.realm) ?? 0) + v);
    }
    let winner: Team = killer.realm, most = -1;
    for (const [r, v] of by) if (v > most) { most = v; winner = r; }
    if (winner === c.realm || winner === -1) return null;
    const win = winner as RealmId;
    const ch = w.char, p = w.player;
    let rewarded = false;
    if (p && ch && ch.realm === win && !p.dead && dist(p, d) < CROWN.near) {
      const ribbon = crownRibbon(c.realm);
      if (!ch.campaignRibbons.includes(ribbon)) ch.campaignRibbons.push(ribbon);
      w.gainRp(CROWN.rp);
      rewarded = true;
    }
    crownFell(w, win, c.realm, d, rewarded);
    const from = ch && this.heroFrom?.name === ch.name ? this.heroFrom : undefined;
    this.last = {
      campaign: this.campaign, winner: win, fallen: c.realm, secs: this.age(), taken,
      kills: ch ? ch.realmKills - (from?.kills ?? ch.realmKills) : 0,
      rp: ch ? ch.rp - (from?.rp ?? ch.rp) : 0,
      rewarded,
    };
    if (p) {
      w.log(`Realmfall: ${REALM_DEFS[win].name} takes the crown of ${REALM_DEFS[c.realm].name}! The war begins again.`, 'realm');
      if (rewarded) w.log(`You were there when the crown fell. You earned the ${REALM_DEFS[c.realm].name} crown ribbon.`, 'realm');
    }
    w.events.push({ type: 'crownTaken', realm: win, from: c.realm });
    return this.last;
  }

  /** A new campaign: every crown safe and its wardens back, the count raised, the clock started. */
  reset() {
    this.campaign++;
    this.began = this.w.t;
    this.before = 0;
    const ch = this.w.char;
    this.heroFrom = ch ? { name: ch.name, kills: ch.realmKills, rp: ch.rp } : undefined;
    for (const c of this.crowns) {
      c.exposed = false;
      c.bareSince = null;
      this.post(c);
    }
  }
}
