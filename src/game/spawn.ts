/** Fills a new world: towns and their people, monster camps, adventurers and the realm war. */
import { formParties } from './parties';
import { REALM_DEFS, siteById, FRONTIER_R, WORLD_R, GATE_R, homeLevel, roadDist, reachesAt, REACHES_LEVELS, type RealmId } from './geo';
import { MOBS, MOB_BY_ID, NAMED, ALL_ROLES, REACHES_PACKS, REACHES_RESPAWN, REACHES_NAMED_RESPAWN, classFor, realmName, type MobDef } from './data';
import { Rng } from './rng';
import { watchpost } from './beacon';
import { populateWilds } from './frontierWilds';
import { canChampion, rollChampion } from './affixes';
import type { World } from './world';
import type { Entity, NpcRole } from './types';

/** Points round a camp, where its monsters stand and wander. */
const EDGE = [[10, 0], [-10, 0], [0, 10], [0, -10], [7, 7], [-7, 7], [7, -7], [-7, -7]];

export function populate(w: World) {
  const rng = new Rng(w.seed * 104729 + 7);
  const pack: Entity[] = [];
  for (const r of REALM_DEFS) {
    const town = siteById(`town${r.id}`);
    // townsfolk
    const roles: [NpcRole, string][] = [
      ['merchant', 'Merchant'],
      ['teleporter', 'Porter'],
      ['healer', 'Healer'],
      ['taskmaster', 'Taskmaster'],
      ['captain', 'Captain'],
    ];
    roles.forEach(([role, title], i) => {
      const a = town.facing + (i - 2) * 0.5;
      const x = town.x + Math.cos(a) * 14, z = town.z + Math.sin(a) * 14;
      const nm = `${realmName(r.id, () => rng.next())} the ${title}`;
      w.add(w.makeNpc(role, nm, r.id, x, z, a + Math.PI));
    });
    for (let i = 0; i < 4; i++) {
      const a = town.facing + Math.PI / 4 + (i * Math.PI) / 2;
      const x = town.x + Math.cos(a) * 52, z = town.z + Math.sin(a) * 52;
      const g = w.makeCombatant('guard', classFor(r.id, i % 2 ? 'archer' : 'tank'), r.id, 25, x, z, `${r.adjective} Town Guard`, 2.5, 1.8);
      g.ai.post = { x, z, facing: a };
      g.facing = a;
      w.add(g);
    }
    const gate = siteById(`gate${r.id}`);
    w.add(w.makeNpc('gatekeeper', `${realmName(r.id, () => rng.next())} the Gatekeeper`, r.id, gate.x - Math.cos(gate.facing) * 4, gate.z - Math.sin(gate.facing) * 4, gate.facing));

    // monster camps
    const camps: { x: number; z: number }[] = [];
    // keep camps off the watchpost, where a new hero fights the Captain's warning
    const post = watchpost(r.id);
    // the realm's named lord of the reaches holds one of its first few reaches camps
    let reachCamps = 0;
    const lordAt = rng.int(1, 4);
    let tries = 0;
    while (camps.length < 78 && tries++ < 6000) {
      const a = r.angle + rng.range(-1.0, 1.0);
      const rad = rng.range(FRONTIER_R + 60, WORLD_R - 130);
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (w.geo.ridge(x, z) > 0.12) continue;
      if (w.geo.height(x, z) < 0.6) continue;
      const dt = Math.hypot(x - town.x, z - town.z);
      if (dt < 85) continue;
      if (Math.hypot(x - post.x, z - post.z) < 60) continue;
      if (Math.hypot(x - gate.x, z - gate.z) < 80) continue;
      if (Math.abs(Math.hypot(x, z) - GATE_R) < 40 && dt > 300) continue;
      if (roadDist(x, z) < 10) continue;
      if (camps.some((c) => Math.hypot(c.x - x, c.z - z) < 40)) continue;
      if (w.entrances.some((en) => Math.hypot(en.x - x, en.z - z) < 30)) continue;
      const reach = reachesAt(x, z);
      // a camp's monsters stand on one side of the reaches' edge or the other
      if (EDGE.some(([dx, dz]) => reachesAt(x + dx, z + dz) !== reach)) continue;
      camps.push({ x, z });
      if (reach === r.id) {
        reachesCamp(w, rng, r.id, x, z, reachCamps++ === lordAt);
        continue;
      }
      const lvl = Math.max(1, Math.min(19, homeLevel(dt) + rng.int(-1, 1)));
      const opts = MOBS.filter((m) => m.levels[0] <= lvl && m.levels[1] >= lvl && (!m.realms || m.realms.includes(r.id)) && !m.dungeon && !m.reaches && !m.frontier && !m.isles);
      if (!opts.length) continue;
      const def: MobDef = rng.weighted(opts, (m) => (m.realms ? 2.2 : 1));
      w.camps.push({ x, z, mob: def.id, realm: r.id });
      const named = NAMED.filter((n) => n.mob === def.id && (n.realm === undefined || n.realm === r.id) && !n.reaches && !n.night && !n.frontier);
      if (named.length && rng.chance(0.07)) {
        const nmd = rng.pick(named);
        if (!w.list.some((e) => e.name === nmd.name)) {
          const m = w.makeMob(def, Math.min(21, lvl + 2), x, z, nmd.name);
          m.respawn = 600;
          w.add(m);
          continue;
        }
      }
      const n = def.social ? rng.int(2, 3) : rng.int(1, 2);
      const firstWolfCamp = !pack.length && def.id === 'grey_wolf';
      for (let i = 0; i < n; i++) {
        const mx = x + rng.range(-6, 6), mz = z + rng.range(-6, 6);
        const level = Math.max(def.levels[0], Math.min(def.levels[1], lvl + rng.int(-1, 0)));
        const ofPack = firstWolfCamp && pack.length < 2;
        // now and then a champion: rolled apart from the rest, so the world's luck stays as it was
        const affix = !ofPack && canChampion(def, level, mx, mz) ? rollChampion(w.champRng, def) : undefined;
        const m = w.makeMob(def, level, mx, mz, undefined, { affix });
        if (ofPack) pack.push(m);
        m.respawn = rng.range(45, 90);
        w.add(m);
      }
    }

    // other adventurers of the realm, out levelling: some of them together
    const advs: Entity[] = [];
    for (let i = 0; i < 9; i++) {
      const level = 1 + Math.floor((i / 9) * 18) + rng.int(0, 1);
      const cls = classFor(r.id, rng.pick(ALL_ROLES));
      const a = town.facing + rng.range(-1, 1);
      const d = 60 + (level - 1) * 27;
      const x = town.x + Math.cos(a) * d, z = town.z + Math.sin(a) * d;
      const e = w.makeCombatant('adventurer', cls, r.id, level, x, z, realmName(r.id, () => rng.next()));
      e.ai.mode = 'hunt';
      w.add(e);
      advs.push(e);
    }
    formParties(w, r.id, advs);
  }
  // the mistborn between the keeps, from their own seeded roll
  populateWilds(w);
  w.war.setup();
  if (pack.length) {
    const first = pack[0];
    // Greyjaw stands apart, giving a hero room to pull him without engaging the pack.
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6;
      const x = first.x + 25 * Math.cos(angle), z = first.z + 25 * Math.sin(angle);
      if (w.geo.ridge(x, z) > 0.12 || w.geo.height(x, z) < 0.6 || roadDist(x, z) < 6) continue;
      const greyjaw = w.list.find(e => e.name === 'Old Greyjaw') ??
        w.add(w.makeMob(first.mob!, first.level + 2, x, z, 'Old Greyjaw'));
      Object.assign(greyjaw, { x, z, y: w.geo.standY(x, z), spawn: { x, z }, respawn: 600 });
      for (const wolf of pack) wolf.greyjawPack = true;
      break;
    }
  }
}

/**
 * A camp in a homeland's outer reaches: a pack of two or three elites at levels 19 to 21, or, at
 * `lord`, the realm's named monster of the reaches alone.
 */
function reachesCamp(w: World, rng: Rng, realm: RealmId, x: number, z: number, lord: boolean) {
  const [lo, hi] = REACHES_LEVELS;
  const named = lord ? NAMED.find((n) => n.reaches && n.realm === realm) : undefined;
  if (named) {
    w.camps.push({ x, z, mob: named.mob, realm });
    const m = w.makeMob(MOB_BY_ID[named.mob], hi, x, z, named.name);
    m.respawn = REACHES_NAMED_RESPAWN;
    w.add(m);
    return;
  }
  const pack = rng.pick(REACHES_PACKS[realm]);
  w.camps.push({ x, z, mob: pack[0], realm });
  const lvl = rng.int(lo, hi);
  pack.forEach((id, i) => {
    const a = (i / pack.length) * Math.PI * 2 + rng.range(-0.4, 0.4);
    const m = w.makeMob(MOB_BY_ID[id], Math.max(lo, Math.min(hi, lvl - (i ? rng.int(0, 1) : 0))), x + Math.cos(a) * 4, z + Math.sin(a) * 4, undefined, { rank: 'elite' });
    m.respawn = rng.range(...REACHES_RESPAWN);
    w.add(m);
  });
}
