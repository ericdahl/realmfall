/**
 * Saved builds: up to three a hero, each a name, the levels of the hero's specialization lines and
 * the ten places on the hotbar, empty ones included. Never health, power, cooldowns, realm
 * abilities or gear. Putting one up is planned in full first (`planBuild`) and only then done, so a
 * build that can't be had changes nothing: no copper, no points, no bar.
 *
 * A build with the same lines as now only moves the bar, and is free. One that changes a line is a
 * respec: it costs the respec's fee, or the hero's free respec if there is one, exactly once.
 */
import { ABILITIES } from './data';
import { raActives } from './realm';
import { LINES, baseSpecs, knownAbilities, pointsAt, respecCost, spent, type Specs } from './specs';
import type { CharSave } from './types';
import { moneyText } from './world';

export const MAX_BUILDS = 3;
export const BUILD_NAME_MAX = 24;
const BAR = 10;

export interface Build {
  name: string;
  /** every line's level, as it was saved */
  specs: Specs;
  /** the ten hotbar places, `null` for an empty one */
  hotbar: (string | null)[];
}

/** A name as the player typed it, made safe to keep and show: no control characters or markup, one line, not too long. */
export function cleanBuildName(raw: unknown, slot: number): string {
  const s = typeof raw === 'string'
    ? raw.replace(/[\u0000-\u001f\u007f<>&"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, BUILD_NAME_MAX).trim()
    : '';
  return s || `Build ${slot + 1}`;
}

/** The hero's lines and bar as they are now, under `name`. */
export function snapshotBuild(ch: CharSave, name: unknown, slot: number): Build {
  const hotbar = Array.from({ length: BAR }, (_, i) => ch.hotbar[i] ?? null);
  return { name: cleanBuildName(name, slot), specs: { ...baseSpecs(ch.cls), ...ch.specs }, hotbar };
}

/**
 * A saved list as it came from storage or a file, in a shape this version can use: at most three
 * places, each a build or `null`. A place whose build is damaged past reading is emptied; what is
 * left is checked again, against the hero, when it is put up.
 */
export function cleanBuilds(raw: unknown): (Build | null)[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_BUILDS).map((b, slot) => {
    if (!b || typeof b !== 'object') return null;
    const { name, specs, hotbar } = b as Partial<Build>;
    if (!specs || typeof specs !== 'object' || Array.isArray(specs) || !Array.isArray(hotbar)) return null;
    const lines: Specs = {};
    for (const [k, v] of Object.entries(specs)) if (typeof v === 'number') lines[k] = v;
    const bar = Array.from({ length: BAR }, (_, i) => (typeof hotbar[i] === 'string' ? hotbar[i] as string : null));
    return { name: cleanBuildName(name, slot), specs: lines, hotbar: bar };
  });
}

export interface BuildPlan {
  /** why it can't be put up, or null if it can */
  refusal: string | null;
  /** the lines it puts up, every line of the class given */
  specs: Specs;
  /** lines whose level changes */
  changes: { line: string; from: number; to: number }[];
  /** whether any line changes: a respec */
  respec: boolean;
  /** what it costs in copper: 0 for the bar alone, or with the free respec */
  cost: number;
  /** whether it spends the hero's free respec */
  usesFree: boolean;
  /** points the build spends, of the points the hero has at this level */
  points: number;
  total: number;
  /** abilities the switch teaches, and takes away */
  learn: string[];
  forget: string[];
  /** the bar it puts up */
  hotbar: (string | null)[];
  /** abilities on the saved bar the hero won't have after the switch: their places are left empty */
  dropped: string[];
}

/**
 * What putting up build `b` would do, checked against the hero as they are: whether it can be had
 * and, if not, why. `fighting` and `casting` are the hero's state now; no switch in either.
 */
export function planBuild(ch: CharSave, b: Build, state: { fighting: boolean; casting: boolean }): BuildPlan {
  const total = pointsAt(ch.level);
  const plan: BuildPlan = {
    refusal: null, specs: {}, changes: [], respec: false, cost: 0, usesFree: false, points: 0, total,
    learn: [], forget: [], hotbar: [], dropped: [],
  };
  const no = (why: string) => { plan.refusal = why; return plan; };
  const lines = LINES[ch.cls];
  const stale = Object.keys(b.specs).filter((k) => !lines.some((l) => l.id === k));
  if (stale.length) return no(`${b.name} was saved with lines your class no longer has. Save it again.`);
  const specs: Specs = baseSpecs(ch.cls);
  for (const l of lines) {
    const v = b.specs[l.id] ?? specs[l.id] ?? 1;
    if (!Number.isInteger(v) || v < 1) return no(`${b.name} is damaged: ${l.name} has no proper level. Save it again.`);
    if (v > ch.level) return no(`${b.name} has ${l.name} at ${v}, above your level.`);
    specs[l.id] = v;
  }
  plan.specs = specs;
  plan.points = spent(specs);
  if (plan.points > total) return no(`${b.name} needs ${plan.points} points; you have ${total}.`);
  const gone = b.hotbar.find((a) => a !== null && !ABILITIES[a]);
  if (gone) return no(`${b.name} has an ability on its bar that is no longer in the game. Save it again.`);

  for (const l of lines) {
    const from = ch.specs[l.id] ?? 1, to = specs[l.id];
    if (from !== to) plan.changes.push({ line: l.name, from, to });
  }
  plan.respec = plan.changes.length > 0;
  if (plan.respec) {
    plan.usesFree = !!ch.freeRespec;
    plan.cost = plan.usesFree ? 0 : respecCost(ch.level);
  }

  const before = [...knownAbilities(ch.cls, ch.specs), ...raActives(ch.ras)];
  const after = [...knownAbilities(ch.cls, specs), ...raActives(ch.ras)];
  plan.learn = after.filter((a) => !before.includes(a));
  plan.forget = before.filter((a) => !after.includes(a));
  // the saved bar, place for place: an ability the hero won't have is left off, and one already up is not put up twice
  plan.hotbar = Array.from({ length: BAR }, (_, i) => b.hotbar[i] ?? null).map((a, i, bar) => {
    if (a === null) return null;
    if (!after.includes(a)) { if (!plan.dropped.includes(a)) plan.dropped.push(a); return null; }
    return bar.indexOf(a) === i ? a : null;
  });

  // the moment, then the money: the plan above is shown either way, so the player sees what it would do
  if (state.casting) return no('Not while you are casting.');
  if (state.fighting) return no('Not in the middle of a fight.');
  if (ch.copper < plan.cost) return no(`Changing your lines is a respec, which costs ${moneyText(plan.cost)}. You have ${moneyText(ch.copper)}.`);
  return plan;
}
