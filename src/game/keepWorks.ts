/**
 * Keep works: what a hero can pay for at a keep their realm holds. A stronger gate, more guards, a
 * tougher lord, a healer inside. All of it is lost when the keep falls. The hero who has paid the
 * most toward a keep is its patron. Computer realms buy nothing. No DOM.
 */

export type WorkId = 'gate' | 'barracks' | 'lord' | 'tent';

export interface KeepWorks {
  /** reinforced gate, 0 to 3 */
  gate: number;
  /** barracks, 0 to 2: one more guard post each */
  barracks: number;
  /** a veteran lord */
  lord: boolean;
  /** a healer's tent inside the walls */
  tent: boolean;
  /** copper paid toward the works, by hero name */
  paid: Record<string, number>;
}

export interface WorkDef {
  name: string;
  /** what one level does, for the dialog */
  text: string;
  /** copper for each level in turn; the number of levels is its length */
  costs: number[];
}

/**
 * Prices in copper (10 000 to the gold). A level-20 hero brings in two to three gold in half an hour
 * on the frontier, so the first level of each work is within reach in a session, and the whole set
 * (11 gold 50 silver) takes several.
 */
export const WORKS: Record<WorkId, WorkDef> = {
  gate: { name: 'Reinforced gate', text: 'The gate has a fifth more health for each level.', costs: [5_000, 15_000, 40_000] },
  barracks: { name: 'Barracks', text: 'One more guard holds the keep for each level.', costs: [10_000, 30_000] },
  lord: { name: 'Veteran lord', text: 'The lord has a quarter more health.', costs: [20_000] },
  tent: { name: "Healer's tent", text: 'A healer stands inside the keep and sees to heroes of the realm.', costs: [10_000] },
};
export const WORK_IDS = Object.keys(WORKS) as WorkId[];

/** gate health for each level of reinforcement */
export const GATE_PER_LEVEL = 0.2;
/** a veteran lord's health */
export const VETERAN_LORD = 1.25;
/**
 * Where the healer's tent stands in the yard, in keep-local metres (+u out through the gate), and
 * where its healer waits, at the open front. Clear of the donjon, the stores and every guard post.
 */
export const TENT_AT = { u: 4, v: -14.5 };
export const HEALER_AT = { u: 4, v: -12.2 };

export const emptyWorks = (): KeepWorks => ({ gate: 0, barracks: 0, lord: false, tent: false, paid: {} });

/** How many levels of a work a keep has. */
export function workLevel(k: KeepWorks, id: WorkId): number {
  return id === 'gate' ? k.gate : id === 'barracks' ? k.barracks : id === 'lord' ? +k.lord : +k.tent;
}

/** What the next level of a work costs, or null if it is complete. */
export function nextCost(k: KeepWorks, id: WorkId): number | null {
  return WORKS[id].costs[workLevel(k, id)] ?? null;
}

/** Whether anything has been bought. */
export const anyWorks = (k: KeepWorks) => k.gate > 0 || k.barracks > 0 || k.lord || k.tent;

/** The hero who has paid the most toward the keep's works (the first to pay on a tie), or null. */
export function patron(k: KeepWorks): string | null {
  let best: string | null = null, most = 0;
  for (const [name, c] of Object.entries(k.paid)) if (c > most) { most = c; best = name; }
  return best;
}

/** Works read back from a save, with anything out of range left out. */
export function cleanWorks(raw: unknown): KeepWorks {
  const out = emptyWorks();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<Record<keyof KeepWorks, unknown>>;
  const lvl = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
  out.gate = lvl(r.gate, WORKS.gate.costs.length);
  out.barracks = lvl(r.barracks, WORKS.barracks.costs.length);
  out.lord = r.lord === true;
  out.tent = r.tent === true;
  if (r.paid && typeof r.paid === 'object') {
    for (const [name, c] of Object.entries(r.paid as Record<string, unknown>)) {
      if (typeof c === 'number' && Number.isFinite(c) && c > 0) out.paid[name] = Math.round(c);
    }
  }
  return out;
}
