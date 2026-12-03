import { describe, it, expect } from 'vitest';
import { World, SAVE_VERSION } from '../src/game/world';
import { FRONTIER_R, WATER_Y, roadDist, siteById, type RealmId } from '../src/game/geo';
import { alongGateRoad } from '../src/game/beacon';
import { MOB_BY_ID, RUN_SPEED, classFor } from '../src/game/data';
import { SURVEY_AREA, SURVEY_LEVELS, SURVEY_REACH, SURVEY_TIME, SurveyMission, compass, surveyPay } from '../src/game/survey';
import { migrateChar } from '../src/ui/save';
import type { CharSave, Cull, Survey } from '../src/game/types';

const DT = 1 / 20;

function hero(realm: RealmId, level: number, seed = 7) {
  const w = new World(seed, { populate: false, headless: true });
  const ch = World.newChar('Scout', realm, classFor(realm, 'healer'), seed);
  ch.level = level;
  w.spawnPlayer(ch);
  return { w, ch, p: w.player! };
}

/** Walks the hero to a point by the keys, as a player would; returns the seconds it took. */
function walk(w: World, to: { x: number; z: number }, stopAt = 1.5, limit = 180) {
  const p = w.player!, t0 = w.t;
  while (Math.hypot(to.x - p.x, to.z - p.z) > stopAt && w.t - t0 < limit) {
    const d = Math.hypot(to.x - p.x, to.z - p.z);
    w.input.mx = (to.x - p.x) / d;
    w.input.mz = (to.z - p.z) / d;
    w.tick(DT);
  }
  w.input.mx = w.input.mz = 0;
  w.tick(DT);
  return w.t - t0;
}

/** Out along the gate road, a stretch at a time, and off it to the stake at the end. */
function walkOut(w: World, realm: RealmId, t: Survey) {
  let secs = 0;
  for (let m = 20; m < t.metres + 40; m += 20) {
    const r = alongGateRoad(realm, m);
    if (Math.hypot(r.x - t.x, r.z - t.z) < 22) break;
    secs += walk(w, r, 3);
  }
  return secs + walk(w, t, 1.5);
}

const look = (w: World, secs = SURVEY_TIME + 0.2) => { for (let i = 0; i < secs / DT; i++) w.tick(DT); };
const said = (w: World, re: RegExp) => w.logs.filter((l) => re.test(l.text)).length;

describe('the Taskmaster’s scouting contract', () => {
  it('leads down the gate road to a stake that can be reached, in every realm, without leaving the homeland', () => {
    for (const seed of [7, 11]) {
      for (const realm of [0, 1, 2] as RealmId[]) {
        const { w, ch, p } = hero(realm, 6, seed);
        const town = siteById(`town${realm}`);
        const spots = w.survey.lookouts(realm);
        expect(spots).toHaveLength(5);
        expect(new Set(spots.map((l) => l.name)).size).toBe(5);
        for (const l of spots) {
          // dry, by the road, in the homeland proper: not the frontier and not the gate's approach
          expect(w.geo.height(l.x, l.z)).toBeGreaterThan(WATER_Y + 0.3);
          expect(roadDist(l.x, l.z)).toBeLessThan(8);
          expect(roadDist(l.x, l.z)).toBeGreaterThan(2);
          expect(Math.hypot(l.x, l.z)).toBeGreaterThan(FRONTIER_R + 100);
          const zone = w.geo.zoneAt(l.x, l.z);
          expect(zone.kind).toBe('home');
          expect(zone.name).not.toMatch(/Approach/);
          expect(zone.level).toBeLessThanOrEqual(SURVEY_LEVELS[1] + 1);
        }
        // further out each time
        for (let i = 1; i < spots.length; i++) expect(spots[i].along).toBeGreaterThan(spots[i - 1].along);

        // one contract, walked: the clue's heading and paces, and the map's ring, hold the stake
        const t = w.offerSurvey()!;
        expect(t).toBeTruthy();
        w.acceptTask(t);
        expect(t.heading).toBe(compass(t.x - town.x, t.z - town.z));
        const onRoad = alongGateRoad(realm, t.metres);
        expect(Math.hypot(onRoad.x - t.x, onRoad.z - t.z)).toBeLessThan(SURVEY_AREA / 2);
        const clue = SurveyMission.clue(t, realm);
        expect(clue).toContain(t.place);
        expect(clue).toContain(t.heading);
        expect(clue).toContain(`${t.side} shoulder`);
        // which shoulder: to the left of someone walking out is to the left of the road's direction
        const off = (t.x - onRoad.x) * onRoad.dz - (t.z - onRoad.z) * onRoad.dx;
        expect(off > 0 ? 'left' : 'right').toBe(t.side);

        let nearestCentre = 1e9;
        const out = (() => {
          const p0 = { x: p.x, z: p.z };
          const secs = walkOut(w, realm, t);
          nearestCentre = Math.min(nearestCentre, Math.hypot(p.x, p.z));
          expect(Math.hypot(p0.x - p.x, p0.z - p.z)).toBeGreaterThan(80);
          return secs;
        })();
        expect(Math.hypot(p.x - t.x, p.z - t.z)).toBeLessThanOrEqual(SURVEY_REACH);
        expect(nearestCentre).toBeGreaterThan(FRONTIER_R + 100);
        expect(w.survey.prompt()).toMatch(/Survey/);
        expect(w.survey.interact()).toBe(true);
        look(w);
        expect(t.seen).toBe(true);
        // and home again
        const back = walk(w, town, 20);
        expect(Math.hypot(p.x - town.x, p.z - town.z)).toBeLessThanOrEqual(20);
        const purse = ch.copper;
        w.completeTask();
        expect(ch.copper).toBe(purse + t.copper);
        expect(ch.task).toBeNull();
        // an outing, not an expedition: under two minutes on foot at a level-6 hero's lookout
        expect(out + back + SURVEY_TIME).toBeLessThan(120);
        expect(out).toBeGreaterThan(t.metres / RUN_SPEED * 0.8);
      }
    }
  });

  it('is offered from level 3 to level 10, further out as the hero grows, and the same for the same hero', () => {
    for (const realm of [0, 1, 2] as RealmId[]) {
      expect(hero(realm, 2).w.offerSurvey()).toBeNull();
      expect(hero(realm, 11).w.offerSurvey()).toBeNull();
      const green = hero(realm, 3).w.offerSurvey()!, seasoned = hero(realm, 10).w.offerSurvey()!;
      expect(green.metres).toBeLessThan(seasoned.metres);
      expect(green.metres).toBeLessThanOrEqual(130);
      expect(hero(realm, 7).w.offerSurvey()).toEqual(hero(realm, 7).w.offerSurvey());
    }
    // other heroes, other lookouts: the kills behind a hero pick between the two furthest they are fit for
    const places = new Set<string>();
    for (let kills = 0; kills < 12; kills++) {
      const { w, ch } = hero(0, 8);
      ch.kills = kills;
      places.add(w.offerSurvey()!.place);
    }
    expect(places.size).toBe(2);
  });

  it('pays half a cull of the same level', () => {
    for (let lv = SURVEY_LEVELS[0]; lv <= SURVEY_LEVELS[1]; lv++) {
      const { w } = hero(0, lv);
      const survey = w.offerSurvey()!, cull = w.offerTask()!;
      expect(survey.copper * 2).toBe(cull.copper);
      // a cull's experience goes by its five to eight kills: the survey's is half the middle of that
      const perKill = cull.xp / cull.need;
      expect(survey.xp).toBeGreaterThanOrEqual(Math.floor(perKill * 5 / 2));
      expect(survey.xp).toBeLessThanOrEqual(Math.ceil(perKill * 8 / 2));
      expect(surveyPay(lv)).toEqual({ xp: survey.xp, copper: survey.copper });
    }
  });

  it('wants three still, quiet seconds at the stake: a step or a blow spoils the look and it can be begun again', () => {
    const { w, ch, p } = hero(0, 5);
    const t = w.offerSurvey()!;
    w.acceptTask(t);
    // nowhere near: F is not the survey's
    expect(w.survey.prompt()).toBe('');
    expect(w.survey.interact()).toBe(false);
    p.x = t.x + 1.2; p.z = t.z;
    expect(w.survey.prompt()).toBe('Survey the country from the stake');

    // a step
    expect(w.survey.interact()).toBe(true);
    look(w, 1.5);
    expect(w.survey.progress()).toBeGreaterThan(0.4);
    expect(w.survey.prompt()).toMatch(/Looking/);
    w.input.mx = 1;
    look(w, 0.2);
    w.input.mx = 0;
    expect(w.survey.progress()).toBeNull();
    expect(said(w, /You moved/)).toBe(1);
    look(w);
    expect(t.seen).toBe(false);

    // a blow
    p.x = t.x + 1.2; p.z = t.z;
    expect(w.survey.interact()).toBe(true);
    look(w, 2);
    const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 3, p.x + 2, p.z));
    w.damage(p, wolf, 1, 'melee', false, 'hit');
    look(w, 0.1);
    expect(w.survey.progress()).toBeNull();
    expect(said(w, /fight spoils/)).toBe(1);
    // nor can it be begun with the fight still on
    expect(w.survey.interact()).toBe(true);
    expect(w.survey.progress()).toBeNull();
    expect(said(w, /middle of a fight/)).toBe(1);
    w.remove(wolf);
    look(w, 6);
    expect(t.seen).toBe(false);

    // and done properly
    p.x = t.x + 1.2; p.z = t.z;
    p.hp = p.maxHp;
    expect(w.survey.interact()).toBe(true);
    look(w, SURVEY_TIME - 0.3);
    expect(t.seen).toBe(false);
    look(w, 0.5);
    expect(t.seen).toBe(true);
    expect(said(w, /lie of the land/)).toBe(1);
    // the stake has nothing more to give
    expect(w.survey.prompt()).toBe('');
    expect(w.survey.interact()).toBe(false);
    look(w);
    expect(said(w, /lie of the land/)).toBe(1);

    // what was seen survives a reload, and is paid for once
    const saved = JSON.parse(JSON.stringify(w.dump())) as CharSave;
    const next = new World(7, { populate: false, headless: true });
    next.spawnPlayer(saved);
    const again = next.char!;
    expect(again.task).toEqual({ ...t, seen: true });
    expect(next.taskDone()).toBe(true);
    const purse = again.copper, xp = again.xp, lv = again.level;
    next.completeTask();
    expect(again.copper).toBe(purse + t.copper);
    expect(again.level > lv || again.xp > xp).toBe(true);
    next.completeTask();
    expect(again.copper).toBe(purse + t.copper);
    expect(again.task).toBeNull();
    expect(ch.task).not.toBeNull(); // (the first world's copy is its own)
    // the Taskmaster has that lookout's report now, and wants another, or nothing
    expect(again.surveyed).toEqual([t.place]);
    expect(next.offerSurvey()?.place).not.toBe(t.place);
  });

  it('wants each lookout once: five contracts in a hero’s life, the far ones only when they are fit for them', () => {
    const { w, ch, p } = hero(2, 3);
    const done: string[] = [];
    const take = () => {
      const t = w.offerSurvey();
      if (!t) return false;
      w.acceptTask(t);
      p.x = t.x; p.z = t.z + 1;
      p.lastCombat = -99;
      w.survey.interact();
      look(w);
      w.completeTask();
      done.push(t.place);
      return true;
    };
    // a level-3 hero is fit for the nearest only
    expect(take()).toBe(true);
    expect(take()).toBe(false);
    ch.level = 6;
    while (take());
    expect(done.length).toBeGreaterThan(1);
    expect(done.length).toBeLessThan(5);
    ch.level = 10;
    while (take());
    expect(done).toHaveLength(5);
    expect(new Set(done).size).toBe(5);
    expect(ch.surveyed.slice().sort()).toEqual(w.survey.lookouts(2).map((l) => l.name).sort());
    expect(w.offerSurvey()).toBeNull();
    // an old hero starts with none of them seen
    const old = World.newChar('Old', 2, classFor(2, 'tank'), 7);
    old.version = 9;
    Reflect.deleteProperty(old, 'surveyed');
    migrateChar(old);
    expect(old.surveyed).toEqual([]);
  });

  it('can be given up, which frees the hero for other work and pays nothing', () => {
    const { w, ch, p } = hero(1, 4);
    const t = w.offerSurvey()!;
    w.acceptTask(t);
    p.x = t.x; p.z = t.z + 1;
    w.survey.interact();
    look(w, 1);
    const purse = ch.copper;
    w.abandonTask();
    expect(ch.task).toBeNull();
    expect(ch.copper).toBe(purse);
    look(w);
    expect(t.seen).toBe(false);
    expect(w.survey.prompt()).toBe('');
    // a cull can be taken in its place, and the survey taken up afresh after that
    const cull = w.offerTask()!;
    w.acceptTask(cull);
    expect(ch.task).toBe(cull);
    expect(w.survey.task()).toBeNull();
    w.completeTask();
    expect(ch.task).toBe(cull); // not done: nothing paid
    w.abandonTask();
    expect(w.offerSurvey()).toEqual(t);
  });

  it('leaves an old hero’s half-finished cull as it was', () => {
    const old = World.newChar('Old', 0, classFor(0, 'tank'), 7) as CharSave;
    old.level = 4;
    old.version = 9;
    old.task = { mob: 'grey_wolf', mobName: 'grey wolf', need: 6, have: 4, xp: 300, copper: 220, zone: 'Lumen Fields' } as unknown as Cull;
    migrateChar(old);
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.task).toEqual({ kind: 'cull', mob: 'grey_wolf', mobName: 'grey wolf', need: 6, have: 4, xp: 300, copper: 220, zone: 'Lumen Fields' });
    const w = new World(7, { populate: false, headless: true });
    w.spawnPlayer(old);
    const p = w.player!;
    expect(w.taskDone()).toBe(false);
    for (let i = 0; i < 2; i++) {
      const wolf = w.add(w.makeMob(MOB_BY_ID.grey_wolf, 4, p.x + 2, p.z));
      w.damage(wolf, p, wolf.hp + 1, 'melee', false, 'hit');
    }
    expect((old.task as Cull).have).toBe(6);
    expect(w.taskDone()).toBe(true);
    const purse = old.copper;
    w.completeTask();
    expect(old.copper).toBe(purse + 220);
    expect(old.task).toBeNull();
    // a hero with no task at all comes through as one
    const idle = World.newChar('Idle', 2, classFor(2, 'tank'), 7);
    idle.version = 8;
    migrateChar(idle);
    expect(idle.task).toBeNull();
  });
});
