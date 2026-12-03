import { describe, expect, it } from 'vitest';
import { STALK_TIME } from '../src/game/ai';
import { CLASSES, MOB_BY_ID, classFor, type Role } from '../src/game/data';
import { DUNGEONS, dungeonAt, walkable } from '../src/game/dungeon';
import type { RealmId } from '../src/game/geo';
import { BUILDS, autoSpec } from '../src/game/specs';
import type { Entity } from '../src/game/types';
import { World, angleTo, dist } from '../src/game/world';

/** A hero of `realm` with hirelings, out on open ground, and a wolf that will not die standing `ahead` metres in front, looking at the hero. */
const pull = (realm: RealmId, level = 20, roles: Role[] = ['stealther'], ahead = 2.2) => {
  const cls = classFor(realm, 'tank');
  const w = new World(70, { populate: false, headless: true });
  const ch = World.newChar('Bot', realm, cls, 70);
  ch.level = level;
  ch.specs = autoSpec(cls, level, BUILDS[cls][0]);
  ch.copper = 100000;
  ch.x = -606; ch.z = 350;
  const p = w.spawnPlayer(ch);
  p.facing = 0;
  for (const role of roles) expect(w.hire(role)).toBeNull();
  const party = w.companions().slice().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
  w.run(0.5);
  const foe = w.add(w.makeMob(MOB_BY_ID.grey_wolf, level, p.x + ahead, p.z));
  foe.maxHp *= 200; foe.hp = foe.maxHp;
  foe.dmgMul = 0.01;
  foe.facing = Math.PI;
  return { w, p, party, rogue: party[roles.indexOf('stealther')], foe };
};

/** The hero goes for the wolf, and the wolf for the hero. */
const commit = (w: World, p: Entity, foe: Entity) => {
  p.target = foe.id;
  p.attacking = true;
  w.engage(foe, p);
  foe.target = p.id;
  foe.threat.set(p.id, 1e6);
};

/** Runs until `who` swings, and says with what and from where. */
const opener = (w: World, who: Entity, foe: Entity, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 20; i++) {
    const hidden = !!who.stealthed;
    w.tick(0.05);
    each?.();
    const swing = w.events.find((ev) => ev.type === 'swing' && ev.id === who.id);
    if (swing && swing.type === 'swing') {
      const off = Math.abs(Math.atan2(Math.sin(angleTo(foe, who) - foe.facing), Math.cos(angleTo(foe, who) - foe.facing)));
      return { style: swing.style, hidden, behind: off >= 2, at: i * 0.05 };
    }
  }
  return null;
};

describe('a hired stealther stalks the pull', () => {
  it('in each realm, hides when the hero commits, comes round behind and opens with Ambush', () => {
    for (const realm of [0, 1, 2] as const) {
      const { w, p, rogue, foe } = pull(realm), name = CLASSES[rogue.cls!].name;
      expect(CLASSES[rogue.cls!].arch).toBe('stealther');
      expect(rogue.abilities).toContain('ambush');
      commit(w, p, foe);
      w.tick(0.05);
      expect(rogue.stealthed, name).toBe(true);
      expect(rogue.ai.stalk?.id, name).toBe(foe.id);
      expect(rogue.ai.stalk!.until - w.t, name).toBeGreaterThan(STALK_TIME);
      expect(rogue.ai.stalk!.until - w.t, name).toBeLessThan(STALK_TIME + 3);
      const hp = foe.hp;
      const first = opener(w, rogue, foe, 8);
      expect(first, name).toMatchObject({ style: 'ambush', hidden: true, behind: true });
      // the wolf was the hero's the whole time, and the blow told
      expect(foe.target, name).toBe(p.id);
      expect(foe.hp, name).toBeLessThan(hp);
      expect(rogue.stealthed, name).toBe(false);
      // and from there it is an ordinary fight: no slipping away again mid-fight
      w.run(4);
      expect(rogue.stealthed, name).toBe(false);
      expect(rogue.target, name).toBe(foe.id);
      expect(dist(rogue, foe), name).toBeLessThan(4);
    }
    expect(STALK_TIME).toBe(3);
  });

  it('a recruit too green for Ambush opens from hiding with what it knows', () => {
    const green = pull(0, 1);
    expect(green.rogue.abilities).toContain('stealth');
    expect(green.rogue.abilities).not.toContain('ambush');
    commit(green.w, green.p, green.foe);
    expect(opener(green.w, green.rogue, green.foe, 8)).toMatchObject({ style: 'stab', hidden: true });
    // one who knows Garrote but is seen coming chokes instead of stabbing in the back
    const seen = pull(0, 20);
    expect(seen.rogue.abilities).toContain('garrote');
    commit(seen.w, seen.p, seen.foe);
    seen.w.tick(0.05);
    expect(seen.rogue.stealthed).toBe(true);
    const turned = opener(seen.w, seen.rogue, seen.foe, 8, () => { seen.foe.target = seen.rogue.id; seen.foe.facing = angleTo(seen.foe, seen.rogue); });
    expect(turned).toMatchObject({ style: 'garrote', hidden: true, behind: false });
  });

  it('gives up the flank inside its time: an enemy that keeps turning, a wall at its back, a blow that finds the rogue', () => {
    // the wolf turns to face the rogue however it circles, without going for it
    const spin = pull(0);
    commit(spin.w, spin.p, spin.foe);
    spin.w.tick(0.05);
    const until = spin.rogue.ai.stalk!.until;
    const t0 = spin.w.t;
    const first = opener(spin.w, spin.rogue, spin.foe, 10, () => { spin.foe.facing = angleTo(spin.foe, spin.rogue); });
    expect(first).toMatchObject({ hidden: true, behind: false });
    expect(first!.style).not.toBe('ambush');
    // it waited its time out and no longer: the walk to arm's length, then the swing
    expect(t0 + first!.at).toBeGreaterThan(until - 0.11);
    expect(t0 + first!.at).toBeLessThan(until + 2.5);

    // a wolf with its back to a dungeon wall: nowhere to stand behind it
    const wall = pull(0);
    const d = DUNGEONS[0];
    expect(wall.w.enterDungeon(d.id)).toBeNull();
    wall.w.gatherParty(false);
    const { p, rogue, foe } = wall;
    // walk the wolf back from the hero until the wall is just behind it
    let spot: { x: number; z: number; facing: number } | null = null;
    for (let a = 0; a < 16 && !spot; a++) for (let r = 2; r < 14 && !spot; r += 0.25) {
      const cs = Math.cos(a * 0.3927), sn = Math.sin(a * 0.3927), x = p.x + cs * r, z = p.z + sn * r;
      if (!walkable(d, x, z, foe.radius)) break;
      if (!walkable(d, x + cs * 1.9, z + sn * 1.9, rogue.radius) && !walkable(d, x + cs * 1.2, z + sn * 1.2, rogue.radius)) spot = { x, z, facing: a * 0.3927 + Math.PI };
    }
    expect(spot).not.toBeNull();
    foe.x = spot!.x; foe.z = spot!.z; foe.facing = spot!.facing;
    foe.speed = 0;
    commit(wall.w, p, foe);
    const began = wall.w.t;
    const blocked = opener(wall.w, rogue, foe, 10, () => {
      foe.facing = spot!.facing;
      // never through the wall
      expect(dungeonAt(rogue.x, rogue.z)).toBe(d);
      expect(walkable(d, rogue.x, rogue.z, rogue.radius * 0.5)).toBe(true);
    });
    expect(blocked).not.toBeNull();
    expect(blocked!.style).not.toBe('ambush');
    expect(wall.w.t - began).toBeLessThan(STALK_TIME + 4);

    // caught on the way round: out of the shadows, and it fights in the open
    const hit = pull(0);
    commit(hit.w, hit.p, hit.foe);
    hit.w.tick(0.05);
    expect(hit.rogue.stealthed).toBe(true);
    hit.w.damage(hit.rogue, hit.foe, 5, 'melee', false, 'hit');
    expect(hit.rogue.stealthed).toBe(false);
    const open = opener(hit.w, hit.rogue, hit.foe, STALK_TIME + 2);
    expect(open).toMatchObject({ hidden: false });
    expect(hit.rogue.stealthed).toBe(false);
  });

  it('leaves alone what the hero is only looking at, and comes back when the prey dies on the way', () => {
    const look = pull(0, 20, ['stealther'], 22);
    look.p.target = look.foe.id;
    look.foe.ai.mode = 'idle';
    for (let i = 0; i < 20 * 5; i++) {
      look.w.tick(0.05);
      expect(look.rogue.stealthed ?? false).toBe(false);
      expect(look.rogue.target).toBeNull();
    }
    expect(look.foe.hp).toBe(look.foe.maxHp);
    expect(look.foe.target).toBeNull();
    expect(dist(look.rogue, look.p)).toBeLessThan(6);
    // nor, the moment after a fight, something the hero has only turned to look at
    look.p.lastCombat = look.w.t;
    look.w.tick(0.05);
    expect(look.rogue.stealthed ?? false).toBe(false);

    const dies = pull(0, 20, ['stealther'], 9);
    dies.p.x = dies.foe.x - 2.2;
    commit(dies.w, dies.p, dies.foe);
    dies.w.run(0.6);
    expect(dies.rogue.stealthed).toBe(true);
    dies.w.kill(dies.foe, dies.p);
    dies.p.attacking = false;
    dies.w.run(0.2);
    expect(dies.rogue.stealthed).toBe(false);
    expect(dies.rogue.ai.stalk).toBeUndefined();
    expect(dies.rogue.target).toBeNull();
    dies.w.run(4);
    expect(dist(dies.rogue, dies.p)).toBeLessThan(6);

    // called back while creeping up: the recall wins
    const back = pull(0, 20, ['stealther'], 9);
    back.p.x = back.foe.x - 2.2;
    commit(back.w, back.p, back.foe);
    back.w.run(0.3);
    expect(back.rogue.ai.stalk).toBeDefined();
    back.w.setRegroup(true);
    back.w.run(0.2);
    expect(back.rogue.ai.stalk).toBeUndefined();
    expect(back.rogue.attacking).toBe(false);
    expect(back.rogue.target).toBeNull();
  });

  it('the rest of the company fights as it did', () => {
    const run = (roles: Role[]) => {
      const c = pull(0, 20, roles);
      commit(c.w, c.p, c.foe);
      const swings: string[] = [];
      for (let i = 0; i < 20 * 6; i++) {
        c.w.tick(0.05);
        for (const ev of c.w.events) if ((ev.type === 'swing' || ev.type === 'castStart') && ev.id !== c.p.id && ev.id !== c.foe.id) {
          const who = c.party.find((m) => m.id === ev.id);
          if (who && CLASSES[who.cls!].arch !== 'stealther') swings.push(`${(i * 0.05).toFixed(2)} ${CLASSES[who.cls!].arch} ${ev.type}`);
        }
      }
      return { swings, c };
    };
    const withRogue = run(['tank', 'archer', 'stealther']);
    expect(withRogue.swings.some((s) => s.includes('tank swing'))).toBe(true);
    expect(withRogue.swings.some((s) => s.includes('archer'))).toBe(true);
    for (const m of withRogue.c.party) if (CLASSES[m.cls!].arch !== 'stealther') {
      expect(m.stealthed ?? false).toBe(false);
      expect(m.ai.stalk).toBeUndefined();
      expect(m.target).toBe(withRogue.c.foe.id);
    }
  });
});
