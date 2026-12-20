import type { ClassId } from './data';
import type { Entity, PartyMember } from './types';

/**
 * The record of the party's last fight: what each of them did in it, from the same numbers the
 * fight itself used (after armour, wards and crits; overkill and overheal left out). It is not
 * saved, and only the fight under way and the last one to end are kept.
 */

/** Seconds of game time without a blow given or taken by the party before a fight is over. */
export const FIGHT_QUIET = 8;
/** A move this far in one step is travel (a teleport, a portal, a release), and ends the fight. */
const TRAVEL_JUMP = 40;
/** The hero, three companions and a few hires who left or were replaced during one long fight. */
const MAX_ROWS = 10;

export interface FightRow {
  /** the hero, or the hire: the same member through revives (new bodies) and changes of slot */
  who: 'hero' | PartyMember;
  name: string;
  cls: ClassId;
  /** health taken off enemies, a killing blow counting only what the enemy had left */
  dealt: number;
  /** the part of `dealt` that came back off thorns or bark */
  reflected: number;
  /** health lost */
  taken: number;
  /** health restored, to anyone; what would have gone past full is not counted */
  healed: number;
  /** damage soaked by wards this member raised, on anyone */
  warded: number;
  /** blows a ward of theirs soaked that would have killed, and with it on did not */
  saves: number;
  /** enemy casts this member broke off */
  interrupts: number;
  /** blows turned by a block, a parry or an evade (a count, not damage prevented) */
  turned: number;
  /** times they fell */
  fell: number;
  /** dismissed during the fight: the row stays as it was */
  left: boolean;
}

export type FightEnd = 'quiet' | 'wipe' | 'travel' | 'release';

export interface Fight {
  start: number;
  /** the last blow given or taken by the party */
  last: number;
  /** game time it ended, once over */
  end?: number;
  how?: FightEnd;
  rows: FightRow[];
  /** enemies the party hurt that died */
  defeated: number;
  /** health the party lost to a wound whose maker has gone (a bleed from a foe already removed) */
  unknown: number;
}

/** What the record needs from the world. */
export interface FightWorld {
  t: number;
  player: Entity | null;
  char: { party: PartyMember[] } | null;
  companions(): Entity[];
}

const blank = (who: FightRow['who'], name: string, cls: ClassId): FightRow => ({
  who, name, cls, dealt: 0, reflected: 0, taken: 0, healed: 0, warded: 0, saves: 0, interrupts: 0, turned: 0, fell: 0, left: false,
});

export class FightLog {
  /** the fight under way, if any */
  current: Fight | null = null;
  /** the last fight to end */
  last: Fight | null = null;
  /** goes up whenever `last` is replaced, so a view knows when to redraw */
  version = 0;
  private at: { x: number; z: number } | null = null;

  constructor(private w: FightWorld) {}

  /** The hero or a companion following them: which member of the party, if any, this body is. */
  member(e: Entity | undefined | null): FightRow['who'] | null {
    const p = this.w.player;
    if (!e || !p) return null;
    if (e === p) return 'hero';
    if (e.kind !== 'companion' || e.leader !== p.id || e.slot == null) return null;
    return this.w.char?.party[e.slot] ?? null;
  }

  /** Someone the party fights: not one of them, nor of their realm, nor a townsperson. */
  private foe(e: Entity) {
    const p = this.w.player;
    return !!p && e.realm !== p.realm && e.kind !== 'npc' && !this.member(e);
  }

  private row(who: FightRow['who'], e?: Entity): FightRow | null {
    const f = this.current;
    if (!f) return null;
    let r = f.rows.find((x) => x.who === who);
    if (r) return r;
    if (f.rows.length >= MAX_ROWS) return null;
    const p = this.w.player!;
    r = who === 'hero' ? blank('hero', p.name, p.cls!) : blank(who, who.name, (e?.cls ?? p.cls)!);
    f.rows.push(r);
    return r;
  }

  /** The party has come to blows: a new fight starts, or the one under way goes on. */
  private engage() {
    const t = this.w.t;
    if (!this.current) {
      this.current = { start: t, last: t, rows: [], defeated: 0, unknown: 0 };
      this.row('hero');
      for (const c of this.w.companions()) { const m = this.member(c); if (m) this.row(m, c); }
    }
    this.current.last = t;
  }

  /** A blow that landed, after wards: `before` is the health it was taken from. */
  hit(d: Entity, a: Entity, amount: number, before: number, reflected = false) {
    const dm = this.member(d), am = this.member(a);
    const lost = Math.min(amount, Math.max(0, before));
    if (am && !dm && this.foe(d)) {
      this.engage();
      const r = this.row(am, a);
      if (r) {
        r.dealt += lost;
        if (reflected) r.reflected += lost;
      }
    } else if (dm && !am) {
      // a wound from someone the hero cannot see is still a wound; one from no one left is noted as such
      if (a !== d && !this.foe(a) && !this.current) return;
      this.engage();
      const r = this.row(dm, d);
      if (r) r.taken += lost;
      if (a === d) this.current!.unknown += lost;
    }
  }

  /** A ward soaked part or all of a blow. `lethal`: the blow would have killed, and with the ward did not. */
  ward(d: Entity, src: Entity | undefined, soaked: number, lethal: boolean) {
    const dm = this.member(d);
    if (!dm) return;
    this.engage();
    const r = src ? this.member(src) : null;
    const row = r ? this.row(r, src) : null;
    if (!row) return;
    row.warded += soaked;
    if (lethal) row.saves++;
  }

  /** A blow missed, or was blocked, parried, evaded or resisted. */
  avoid(d: Entity, a: Entity, res: string) {
    const dm = this.member(d), am = this.member(a);
    if (!(dm && !am && this.foe(a)) && !(am && !dm && this.foe(d))) return;
    this.engage();
    if (dm && (res === 'block' || res === 'parry' || res === 'evade')) {
      const r = this.row(dm, d);
      if (r) r.turned++;
    }
  }

  /** Health restored (`real`, nothing past full), counted while a fight is on. */
  heal(src: Entity, real: number) {
    if (!this.current || real <= 0) return;
    const m = this.member(src);
    const r = m ? this.row(m, src) : null;
    if (r) r.healed += real;
  }

  /** A cast was broken off by someone: credit only when a member broke an enemy's. */
  interrupt(by: Entity, e: Entity) {
    const m = this.member(by);
    if (!m || this.member(e) || !this.foe(e)) return;
    this.engage();
    const r = this.row(m, by);
    if (r) r.interrupts++;
  }

  /** Someone died: an enemy the party hurt counts as defeated; a member's fall is noted. */
  died(d: Entity, partyHurt: boolean) {
    const f = this.current;
    const dm = this.member(d);
    if (dm) {
      if (!f) return;
      const r = this.row(dm, d);
      if (r) r.fell++;
      const p = this.w.player!;
      if (p.dead && this.w.companions().every((c) => c.dead)) this.close('wipe');
      return;
    }
    if (f && partyHurt && this.foe(d)) f.defeated++;
  }

  /** A hire leaves the company: their row stays, marked. */
  dismissed(m: PartyMember) {
    const r = this.current?.rows.find((x) => x.who === m);
    if (r) r.left = true;
  }

  close(how: FightEnd) {
    const f = this.current;
    if (!f) return;
    f.end = how === 'quiet' ? f.last : this.w.t;
    f.how = how;
    this.last = f;
    this.current = null;
    this.version++;
  }

  /** Each step: a fight ends after quiet seconds, or when the hero travels. */
  update() {
    const p = this.w.player;
    if (!p) { this.at = null; return; }
    if (this.current && this.at && Math.hypot(p.x - this.at.x, p.z - this.at.z) > TRAVEL_JUMP) this.close('travel');
    this.at = { x: p.x, z: p.z };
    if (this.current && this.w.t - this.current.last >= FIGHT_QUIET) this.close('quiet');
  }
}
