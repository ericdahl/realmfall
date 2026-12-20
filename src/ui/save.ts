import type { CharSave, Cull, Team } from '../game/types';
import type { CastBarStyle } from './castline';
import { PHOTO_KEYS, type PhotoKey } from './photo';
import type { Flip } from '../game/warDrift';
import { SAVE_VERSION, type World } from '../game/world';
import { bumpUid } from '../game/items';
import { isBagOrder, type BagOrder } from '../game/bagSort';
import { cleanHudLayout, type HudLayout } from './hudLayout';
import { cleanOrigin } from '../game/provenance';
import { chronicleSave, cleanChronicle, heardReports, mergeChronicles, newChronicle, type ChronicleSave } from '../game/chronicle';
import { driftSeed, driftWar } from '../game/warDrift';
import { Rng } from '../game/rng';
import { cleanBuilds } from '../game/builds';
import { cleanBestiary } from '../game/bestiary';
import { autoSpec, BUILDS, knownAbilities, LINES } from '../game/specs';
import { CLASSES, OLD_CLASS_ROLE, classFor, defaultRace } from '../game/data';
import { cleanRivals, cleanTitle, identify } from '../game/rivals';

const KEY = 'realmfall.chars';

export function loadChars(): CharSave[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as CharSave[];
    const out = list.filter((c) => c && c.version <= SAVE_VERSION && c.name);
    for (const c of out) {
      const items = [...Object.values(c.equip), ...c.bag, ...(c.party ?? []).flatMap((m) => Object.values(m.gear ?? {}))];
      for (const it of items) {
        if (!it) continue;
        bumpUid(it.uid);
        // a record from another version, or an imported file, is kept only in a shape this one can show
        if ('origin' in it) {
          const o = cleanOrigin(it.origin);
          if (o) it.origin = o;
          else delete it.origin;
        }
      }
      c.task ??= null;
      c.potions ??= { health: 0, power: 0 };
      migrateChar(c);
      // a list from another version or an imported file, in a shape this one can use
      c.builds = cleanBuilds(c.builds);
      // kept only in a shape this version can show: creatures it knows, moves it can name
      c.bestiary = cleanBestiary(c.bestiary);
      // the people the hero has met, each known for good, with tallies that can be shown
      c.rivals = cleanRivals(c.rivals);
      const title = cleanTitle(c.title);
      if (title) c.title = title;
      else delete c.title;
    }
    return out;
  } catch {
    return [];
  }
}

/** The lines of the four classes from before realm classes, in order. */
const OLD_LINES: Record<string, string[]> = {
  warden: ['blades', 'shields', 'defence'],
  ranger: ['archery', 'hunting', 'survival'],
  runecaller: ['fire', 'frost', 'storm'],
  cleric: ['restoration', 'smiting', 'enhancement'],
};

/**
 * Brings an old hero up to date, a version at a time.
 * Before 3 (version 1 had no specialization lines; version 2 had four classes shared by every
 * realm): the hero becomes its realm's class of the same role, each line's level carried to the
 * line in the same place (or the class's usual build), with a free respec.
 * Before 4: no realm abilities yet. Before 5: no companions. Before 7: no races; the hero
 * becomes its realm's medium people (Valmoran, Eldwynn or Hrothi), who look as heroes did before.
 * Before 9: hirelings had no deeds to their names. An old company is kept as it is, untitled.
 * Before 10: every task was a cull, and did not say so. A cull under way keeps its count. No
 * lookout had been surveyed.
 * Before 12: no farm had been plundered.
 * Before 13: no enemy company remembered the hero.
 * Before 14: no item had an effect of its own (`Item.effect` is optional): only the version moves on.
 * Before 15: no hero had chosen Veteran monsters.
 * Before 16: no companion carried gear or had a trait (all optional on `PartyMember`): only the version moves on.
 * Before 17: no item remembered where it was won (`Item.origin` is optional): only the version moves on.
 * Before 18: no hero had saved a build (`builds`).
 * Before 19: no hero kept a bestiary.
 * Before 20: no companion remembered anything (`PartyMember.memories` and `shared` are optional): only the version moves on.
 * Before 21: nobody in a rival company was known for who they were. Each is given the identity of
 * their place in the company, as a company that goes out now gives it, with no history yet.
 */
export function migrateChar(c: CharSave) {
  if (c.version >= SAVE_VERSION) return;
  if (c.version < 3) {
    const oldCls = c.cls as string;
    const role = OLD_CLASS_ROLE[oldCls] ?? CLASSES[c.cls]?.arch ?? 'tank';
    c.cls = classFor(c.realm, role);
    if (c.specs && OLD_LINES[oldCls]) {
      const old = c.specs;
      c.specs = Object.fromEntries(LINES[c.cls].map((l, i) => [l.id, old[OLD_LINES[oldCls][i]] ?? 1]));
    } else c.specs = autoSpec(c.cls, c.level, BUILDS[c.cls][0]);
    c.freeRespec = true;
    const known = knownAbilities(c.cls, c.specs);
    c.hotbar = c.hotbar.map((a) => (a && known.includes(a) ? a : null));
    for (const a of known) {
      const free = c.hotbar.indexOf(null);
      if (free >= 0 && !c.hotbar.includes(a)) c.hotbar[free] = a;
    }
  }
  if (c.version < 4) c.ras = {};
  if (c.version < 5) c.party = [];
  if (c.version < 6) c.beacon = 'available';
  if (c.version < 7) c.race = defaultRace(c.realm);
  if (c.version < 8) c.campaignRibbons = [];
  if (c.version < 10) {
    if (c.task) c.task = { ...(c.task as Cull), kind: 'cull' };
    c.surveyed = [];
  }
  if (c.version < 11) c.found = [];
  if (c.version < 12) c.farmQuiet = 0;
  if (c.version < 13) c.rivals = [];
  // (before 14: nothing to change)
  if (c.version < 15) c.veteran = false;
  // (before 16 and 17: nothing to change)
  if (c.version < 18) c.builds = [];
  if (c.version < 19) c.bestiary = {};
  // (before 20: nothing to change)
  if (c.version < 21) for (const r of c.rivals ?? []) identify(r.realm, r.company, r.roster);
  c.version = SAVE_VERSION;
}

export function saveChar(c: CharSave) {
  try {
    const list = loadChars().filter((x) => x.id !== c.id);
    list.unshift(c);
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

export function deleteChar(id: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(loadChars().filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}

/**
 * The war, kept between visits: who held each keep when the page was last open, per world seed.
 * It belongs to the browser and the world, not to any one hero. `flips` are captures from an
 * absence that no hero has been told about yet.
 */
const WAR_KEY = 'realmfall.war';
/** `works`: what heroes paid for at each keep (by site id), with the realm that held it then. */
/** `campaign`: how many times a crown has fallen; `campaignStart`: when the one under way began (ms). */
/** `chronicle`: the war's history and each hero's part in it (chronicle.ts); a save from before it had none. */
export interface WarSave { owners: Record<string, Team>; savedAt: number; flips: Flip[]; works: Record<string, { owner: Team; works: unknown }>; campaign?: number; campaignStart?: number; chronicle?: ChronicleSave }
/** Version 2 added keep works; a version 1 record loads with none. */
export interface WarFile { version: 1 | 2; seeds: Record<string, WarSave> }

function readWar(): WarFile {
  const f = JSON.parse(localStorage.getItem(WAR_KEY) ?? 'null') as WarFile | null;
  return f && (f.version === 1 || f.version === 2) && f.seeds && typeof f.seeds === 'object' ? f : { version: 2, seeds: {} };
}

/** Every world's war, for an export. */
export function loadWarFile(): WarFile | undefined {
  try {
    return readWar();
  } catch {
    return undefined;
  }
}

/**
 * Stores heroes from another browser beside the ones here, replacing any with the same id, and the
 * war for each world seed that came with them. Throws, changing nothing, when they do not fit.
 */
export function importSave(chars: CharSave[], war?: WarFile) {
  const before = localStorage.getItem(KEY);
  const ids = new Set(chars.map((c) => c.id));
  try {
    localStorage.setItem(KEY, JSON.stringify([...chars, ...loadChars().filter((c) => !ids.has(c.id))]));
    if (war) localStorage.setItem(WAR_KEY, JSON.stringify({ version: 2, seeds: mergeSeeds(loadWarFile()?.seeds ?? {}, war.seeds) }));
  } catch {
    if (before === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, before);
    throw new Error('This browser has no room for the save, or blocks the game from storing it.');
  }
}

/**
 * The wars here with the imported ones over them, world by world. An imported world's keeps and
 * history replace this browser's, but heroes who stay here keep their own parts in its chronicle.
 */
function mergeSeeds(here: Record<string, WarSave>, came: Record<string, WarSave>): Record<string, WarSave> {
  const out = { ...here };
  for (const [seed, s] of Object.entries(came)) {
    out[seed] = here[seed]?.chronicle || s.chronicle ? { ...s, chronicle: mergeChronicles(here[seed]?.chronicle, s.chronicle) } : s;
  }
  return out;
}

export function loadWar(seed: number): WarSave | null {
  try {
    const f = readWar();
    const s = f.seeds[seed];
    if (!s || typeof s.owners !== 'object' || typeof s.savedAt !== 'number') return null;
    const works = f.version >= 2 && s.works && typeof s.works === 'object' ? s.works : {};
    const out: WarSave = { owners: s.owners, savedAt: s.savedAt, flips: Array.isArray(s.flips) ? s.flips : [], works };
    if (typeof s.campaign === 'number' && Number.isFinite(s.campaign) && s.campaign >= 0) out.campaign = Math.floor(s.campaign);
    if (typeof s.campaignStart === 'number' && Number.isFinite(s.campaignStart)) out.campaignStart = s.campaignStart;
    if (s.chronicle !== undefined) out.chronicle = cleanChronicle(s.chronicle);
    return out;
  } catch {
    return null;
  }
}

/**
 * Brings a fresh world up to the war this browser last saved for it: the keeps as they were, moved on
 * a little for the time away (warDrift.ts), what heroes paid for there, the campaign and how long it
 * has run, and the chronicle with the absence's captures in it as reports. They are keyed by the
 * save they drifted from, so the same absence is never told twice; a save from before the chronicle
 * starts one with the captures it has still to tell. Returns the captures no hero has heard of yet.
 */
export function resumeWar(world: World, saved: WarSave, now: number): Flip[] {
  const away = (now - saved.savedAt) / 60000;
  const { owners, flips } = driftWar(saved.owners, away, new Rng(driftSeed(world.seed, saved.savedAt)));
  world.war.restore(owners);
  world.war.restoreWorks(saved.works);
  world.war.crowns.campaign = saved.campaign ?? 0;
  if (saved.campaignStart !== undefined) world.war.crowns.before = Math.max(0, (now - saved.campaignStart) / 1000);
  world.chronicle = newChronicle(saved.chronicle);
  if (!saved.chronicle) heardReports(world, saved.flips, 'untold');
  heardReports(world, flips, String(saved.savedAt));
  return [...saved.flips, ...flips].slice(-40);
}

/** The war as it stands, to save; `news` is what no hero has heard of yet. */
export function warRecord(world: World, news: Flip[], now: number): WarSave {
  return {
    owners: world.war.snapshot(), savedAt: now, flips: news, works: world.war.worksSnapshot(),
    campaign: world.war.crowns.campaign, campaignStart: now - world.war.crowns.age() * 1000, chronicle: chronicleSave(world.chronicle),
  };
}

export function saveWar(seed: number, save: WarSave) {
  try {
    const f = readWar();
    // a version 1 file's other seeds have no works, which reads the same in version 2
    f.version = 2;
    f.seeds[seed] = save;
    localStorage.setItem(WAR_KEY, JSON.stringify(f));
  } catch {
    /* storage full or blocked: the war starts fresh next time */
  }
}

export function forgetWar(seed: number) {
  try {
    const f = readWar();
    delete f.seeds[seed];
    localStorage.setItem(WAR_KEY, JSON.stringify(f));
  } catch {
    /* ignore */
  }
}

const SET_KEY = 'realmfall.settings';
/** Screen shake starts off for someone whose browser asks for reduced motion. */
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const DEFAULT_SETTINGS: Settings = { muted: false, shadows: true, fps: false, adapt: true, music: 0.6, combat: 1, ambience: 1, voices: 1, shake: true, conMarks: false, castBar: 'standard', castTime: false, bagOrder: 'upgrades', autoSort: false, photoKey: 'KeyP', hud: { scale: 1, offsets: {} } };
/** The volume sliders, each 0 to 1. */
const VOLUMES = ['music', 'combat', 'ambience', 'voices'] as const;
/**
 * `music` is the music's own volume, 0 to 1, and `combat`, `ambience` and `voices` the other sliders' (see `SoundGroup`):
 * at 1, the mix as it was before they could be set. `conMarks` draws each monster's difficulty mark beside its name overhead.
 * `castBar` is how the target frame draws an enemy's cast, and `castTime` adds the seconds it has left.
 * `bagOrder` is what the backpack's Sort does, and `autoSort` sorts it that way whenever its contents change.
 * `photoKey` is the key that puts screenshot mode on and off.
 * `hud` is the HUD's size and where each of its groups was moved to (hudLayout.ts).
 * They belong to the player at this browser, not to a hero, and travel with no save.
 */
export interface Settings { muted: boolean; shadows: boolean; fps: boolean; adapt: boolean; music: number; combat: number; ambience: number; voices: number; shake: boolean; conMarks: boolean; castBar: CastBarStyle; castTime: boolean; bagOrder: BagOrder; autoSort: boolean; photoKey: PhotoKey; hud: HudLayout }
const CAST_BARS: readonly CastBarStyle[] = ['standard', 'large', 'contrast'];
export function loadSettings(): Settings {
  try {
    const s: Settings = { ...DEFAULT_SETTINGS, shake: !reducedMotion(), ...JSON.parse(localStorage.getItem(SET_KEY) ?? '{}') };
    // a layout this version doesn't know falls back to the compact bar
    if (!CAST_BARS.includes(s.castBar)) s.castBar = 'standard';
    // a volume that is missing or no number is the default; one out of range is held to it
    for (const k of VOLUMES) s[k] = typeof s[k] === 'number' && Number.isFinite(s[k]) ? Math.max(0, Math.min(1, s[k])) : DEFAULT_SETTINGS[k];
    // an order this version doesn't know sorts upgrades first, as the button always did
    if (!isBagOrder(s.bagOrder)) s.bagOrder = 'upgrades';
    s.autoSort = s.autoSort === true;
    // and a key this version can't put screenshot mode on goes back to P
    if (!PHOTO_KEYS.includes(s.photoKey)) s.photoKey = 'KeyP';
    // a layout this version can't read starts the HUD where it always was
    s.hud = cleanHudLayout(s.hud);
    return s;
  } catch {
    return { ...DEFAULT_SETTINGS, shake: !reducedMotion(), hud: cleanHudLayout(null) };
  }
}
export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SET_KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
