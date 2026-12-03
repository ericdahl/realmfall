/**
 * Where the fishing jetties stand: a few in each realm, on the shores nearest its town, each
 * running straight out from dry land over deep water. The simulation needs them because people
 * walk out along them (`Geo.standY`); the renderer builds them where this says.
 *
 * It rolls no dice: the same land and the same things to keep clear of give the same jetties.
 */
import { JETTY, REALM_DEFS, SITES, WATER_Y, WORLD_R, roadDist, sectorOf, siteById, type Geo, type Jetty, type RealmId } from './geo';

/** How many jetties a realm has, how far apart they keep, and how far from camps and dungeon doors. */
export const JETTIES = { each: 3, apart: 130, clear: 22 };

/** A jetty from the shore near (x, z) straight out along (dx, dz), if the water there suits one. */
function jettyFrom(geo: Geo, x: number, z: number, dx: number, dz: number, realm: RealmId): Jetty | null {
  const deck = WATER_Y + JETTY.deck;
  const h = (t: number, s = 0) => geo.height(x + dx * t - dz * s, z + dz * t + dx * s);
  // walk out to where the ground drops to the deck's own height: the deck starts there, level with the bank
  let t0 = -1;
  for (let t = 0.5; t <= 16; t += 0.5) if (h(t) < deck) { t0 = t; break; }
  if (t0 < 0) return null;
  x += dx * t0; z += dz * t0;
  // a bank to step off, not a marsh: dry behind, wet within a few strides
  if (h(-4) < deck + 0.1 || h(-4) > deck + 3 || h(-4, 3.5) < deck - 0.1 || h(-4, -3.5) < deck - 0.1 || h(3.5) > WATER_Y - 0.1) return null;
  // out until the water is deep enough to float a boat, and a little further
  let deep = -1;
  for (let t = 1; t <= 12; t += 0.5) {
    if (h(t) > deck - 0.03) return null;
    if (h(t) < WATER_Y - 1.1) { deep = t; break; }
  }
  if (deep < 0) return null;
  const length = Math.min(14, Math.max(8, deep + 3));
  // open water at the end and to both sides of it
  for (const [t, s] of [[length, 0], [length + 7, 0], [length + 16, 0], [length - 2.5, 3.4], [length - 2.5, -3.4], [length - 5, 3.4], [length - 5, -3.4]]) if (h(t, s) > WATER_Y - 0.6) return null;
  return { x, z, dx, dz, length, realm };
}

/** Every realm's jetties, nearest its town first, keeping clear of roads, places and whatever `avoid` lists. */
export function planJetties(geo: Geo, avoid: { x: number; z: number }[] = []): Jetty[] {
  const out: Jetty[] = [];
  for (const realm of REALM_DEFS) {
    const town = siteById(`town${realm.id}`);
    const mine: Jetty[] = [];
    for (let r = 90; r <= 620 && mine.length < JETTIES.each; r += 14) {
      const n = Math.max(24, Math.round(r / 5));
      for (let k = 0; k < n && mine.length < JETTIES.each; k++) {
        const a = (k / n) * Math.PI * 2 + r * 0.37;
        const x = town.x + Math.cos(a) * r, z = town.z + Math.sin(a) * r;
        if (Math.hypot(x, z) > WORLD_R - 80 || sectorOf(x, z) !== realm.id) continue;
        const y = geo.height(x, z);
        if (y < WATER_Y + 0.6 || y > WATER_Y + 2.4) continue;
        if (mine.some((j) => Math.hypot(j.x - x, j.z - z) < JETTIES.apart)) continue;
        // which way is the water? the first of sixteen bearings that runs straight out into the deep
        for (let q = 0; q < 16; q++) {
          const b = (q / 16) * Math.PI * 2 + a, dx = Math.cos(b), dz = Math.sin(b);
          // a glance first: no deep water a few strides out that way, no jetty
          if (geo.height(x + dx * 15, z + dz * 15) > WATER_Y - 0.9 || geo.height(x + dx * 26, z + dz * 26) > WATER_Y - 0.6) continue;
          const j = jettyFrom(geo, x, z, dx, dz, realm.id);
          if (!j || sectorOf(j.x, j.z) !== realm.id) continue;
          const mid = { x: j.x + j.dx * j.length * 0.5, z: j.z + j.dz * j.length * 0.5 };
          if (roadDist(j.x, j.z) < 26 || roadDist(mid.x, mid.z) < 26) continue;
          if (SITES.some((s) => Math.hypot(s.x - j.x, s.z - j.z) < s.flat + 14)) continue;
          if (avoid.some((o) => Math.hypot(o.x - j.x, o.z - j.z) < JETTIES.clear)) continue;
          if (mine.some((o) => Math.hypot(o.x - j.x, o.z - j.z) < JETTIES.apart)) continue;
          mine.push(j);
          break;
        }
      }
    }
    out.push(...mine);
  }
  return out;
}
