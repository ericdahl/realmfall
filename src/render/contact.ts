import type { Entity, GameEvent } from '../game/types';

type Damage = Extract<GameEvent, { type: 'dmg' }>;

// Contact poses in the fitted rigs, in Blender frames at 24 fps. fromZero moves frame 1 to t=0.
// Swing and Thrust reach forward, Sweep and DiagonalCut cross the body, OverheadChop comes down last.
const frames = new Map([['Swing', 9], ['Thrust', 8], ['Sweep', 9.5], ['DiagonalCut', 8.5], ['OverheadChop', 18]]);

export function contactTime(clip: string) {
  const frame = frames.get(clip);
  return frame === undefined ? undefined : (frame - 1) / 24;
}

interface Swing {
  target: Entity;
  remaining: number;
  hit?: Damage;
  killing?: boolean;
  /** the last link of a chain: it lands with a small flourish */
  finisher?: boolean;
  sound?: () => void;
}

/**
 * Only the presentation waits for contact. A new swing replaces that actor's old animation.
 * Keep the original target even if the attacker changes selection while winding up.
 */
export class MeleeContacts {
  private swings = new Map<number, Swing>();

  start(id: number, target: Entity, seconds: number, finisher = false) {
    this.swings.set(id, { target, remaining: seconds, ...(finisher ? { finisher } : {}) });
  }

  match(ev: Damage) {
    const swing = this.swings.get(ev.src);
    if (!swing || swing.hit || swing.target.id !== ev.id || ev.school !== 'melee') return false;
    if (ev.result !== 'hit' || ev.amount <= 0) {
      this.swings.delete(ev.src);
      return false;
    }
    swing.hit = ev;
    swing.killing = swing.target.dead;
    return true;
  }

  /** Audio joins the same pending hit after distance, priority and special sounds have been resolved. */
  onContact(ev: Damage, sound: () => void) {
    const swing = this.swings.get(ev.src);
    if (swing?.hit !== ev) return;
    swing.sound = sound;
    return swing.remaining;
  }

  drop(id: number) {
    this.swings.delete(id);
    for (const [src, swing] of this.swings) if (swing.target.id === id) this.swings.delete(src);
  }

  clear() { this.swings.clear(); }

  /** `land` gets each hit at its contact, and whether it finished a chain (only ever a hit: a defended finisher never lands). */
  update(dt: number, land: (ev: Damage, finisher: boolean) => void) {
    for (const [id, swing] of this.swings) {
      swing.remaining -= dt;
      if (swing.remaining > 1e-6) continue;
      this.swings.delete(id);
      if (!swing.hit || swing.target.dead !== swing.killing) continue;
      land(swing.hit, !!swing.finisher);
      swing.sound?.();
    }
  }
}
