import { describe, expect, it } from 'vitest';
import { classFor } from '../src/game/data';
import type { RealmId } from '../src/game/geo';
import { REPORT_GAP, roughly } from '../src/game/sightings';
import type { Warband } from '../src/game/war';
import { World, dist } from '../src/game/world';

const SEED = 7;

function realm(populate: boolean) {
  const w = new World(SEED, { populate, headless: true });
  const ch = World.newChar('Scout', 0, classFor(0, 'tank'), SEED);
  ch.level = 20;
  const p = w.spawnPlayer(ch);
  p.hp = p.maxHp = 1e9;
  return { w, p };
}

/** An enemy group that stands where it is put and harms nobody. */
function group(w: World, realm: RealmId, n: number, x: number, z: number) {
  const b = w.war.spawnBand(realm, 'horde', n);
  b.members.forEach((id, i) => {
    const e = w.get(id)!;
    Object.assign(e, { x: x + (i % 5) * 2.5, z: z + Math.floor(i / 5) * 2.5, speed: 0, dmgMul: 0 });
    e.y = w.geo.standY(e.x, e.z);
  });
  return b;
}

/** Plays on a second at a time, with chat busy enough that only the limit on sightings holds them back. */
function play(w: World, seconds: number, each?: () => void) {
  for (let s = 0; s < seconds; s++) {
    w.war.sightings.heard();
    each?.();
    w.run(1);
  }
}

const about = (w: World, b: Warband) => w.war.sightings.reports.filter((r) => r.band === b.id);

/** A point out from one of the realm's own keeps, on the side away from the middle. */
function outside(w: World, realm: RealmId, by: number) {
  const k = w.war.keeps.find((k) => k.owner === realm && k.site.x ** 2 + k.site.z ** 2 > 100)!;
  const out = Math.atan2(k.site.z, k.site.x);
  return { k, x: k.site.x + Math.cos(out) * by, z: k.site.z + Math.sin(out) * by };
}

describe('sightings in realm chat', () => {
  it('a big enemy group in sight of a friendly keep is called out, roughly counted, by the keep', () => {
    const { w } = realm(false);
    const { k, x, z } = outside(w, 0, 70);
    const b = group(w, 1, 20, x, z);
    play(w, 3);
    expect(b.members.some((id) => w.spotted(0, w.get(id)!))).toBe(true);
    play(w, 60);
    const [r] = about(w, b);
    expect(r, w.war.sightings.reports.map((r) => r.text).join('\n')).toBeDefined();
    expect(r.text).toMatch(/fifteen-odd|twenty-odd|thirty-odd/);
    expect(r.text).toContain('Eldwynn');
    expect(r.text).toContain(k.site.name);
    const line = w.logs.find((l) => l.text.endsWith(r.text))!;
    expect(line.kind).toBe('chat');
    expect(line.text).toMatch(/^\[Realm\] [^:]+: /);
  }, 30000);

  it('a hidden group, or one nobody on the realm’s side can see, is never called out', () => {
    const { w } = realm(false);
    const { x, z } = outside(w, 0, 70);
    const hidden = group(w, 1, 12, x, z);
    // deep in the Eldwynn's own country, far from any Valmoran
    const away = w.war.keeps.find((k) => k.owner === 1)!.site;
    const far = group(w, 2, 12, away.x * 1.6, away.z * 1.6);
    for (let i = 0; i < 120 * 20; i++) {
      // kept in the shadows, whatever its soldiers would rather do
      for (const id of hidden.members) w.get(id)!.stealthed = true;
      if (i % 20 === 0) {
        w.war.sightings.heard();
        for (const id of far.members) {
          const e = w.get(id)!;
          if (!e.dead) expect(w.spotted(0, e), `${Math.round(e.x)}, ${Math.round(e.z)}`).toBe(false);
        }
      }
      w.tick(0.05);
    }
    // the same group in the open is seen
    for (const id of hidden.members) w.get(id)!.stealthed = false;
    expect(about(w, hidden)).toEqual([]);
    play(w, 60);
    expect(about(w, hidden).length).toBe(1);
    expect(about(w, far)).toEqual([]);
  }, 30000);

  it('comes no oftener than one in twenty to thirty seconds, the same for the same seed', () => {
    const run = () => {
      const { w } = realm(false);
      for (let i = 0; i < 5; i++) {
        const k = w.war.keeps.filter((k) => k.owner === 0)[i % 2];
        const a = Math.atan2(k.site.z, k.site.x) + (i - 2) * 0.35;
        group(w, ((i % 2) + 1) as RealmId, 4 + i * 3, k.site.x + Math.cos(a) * 70, k.site.z + Math.sin(a) * 70);
      }
      play(w, 180);
      return w.war.sightings.reports;
    };
    const reports = run();
    expect(reports.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < reports.length; i++) expect(reports[i].t - reports[i - 1].t).toBeGreaterThanOrEqual(REPORT_GAP[0]);
    expect(run()).toEqual(reports);
  }, 60000);

  it('in a war under way, never says more than the rest of the chat, and sometimes a while late', () => {
    const { w, p } = realm(true);
    const k = w.war.keeps.find((k) => k.owner === 0)!;
    Object.assign(p, { x: k.site.x, z: k.site.z });
    p.y = w.geo.standY(p.x, p.z);
    let chatter = 0;
    const heard = w.war.sightings.heard.bind(w.war.sightings);
    w.war.sightings.heard = () => { chatter++; heard(); };
    w.run(600);
    const reports = w.war.sightings.reports;
    expect(reports.length).toBeGreaterThan(2);
    expect(reports.length).toBeLessThanOrEqual(chatter);
    for (let i = 1; i < reports.length; i++) expect(reports[i].t - reports[i - 1].t).toBeGreaterThanOrEqual(REPORT_GAP[0]);
    expect(dist(p, k.site)).toBeLessThan(5);
  }, 120000);

  it('counts heads roughly', () => {
    expect(roughly(1)).toBe('a lone');
    expect(roughly(6)).toBe('half a dozen');
    expect(roughly(21)).toBe('twenty-odd');
    expect(roughly(50)).toBe('a host of');
  });
});
