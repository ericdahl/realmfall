import type { CharSave } from '../game/types';
import { CLASSES, OLD_CLASS_ROLE, RACES } from '../game/data';
import { SAVE_VERSION } from '../game/world';
import { cleanChronicle } from '../game/chronicle';
import { loadChars, loadWarFile, importSave, type WarFile } from './save';
import { sfx } from './audio';

/**
 * Save transfer: pack the heroes and the war into a portable file or a copy/paste code, and read
 * them back. A code is `RF1.` followed by base64 of the gzipped JSON (or `RF0.` + plain base64
 * where the browser has no CompressionStream). A file is the same JSON, pretty-printed.
 */
export interface SaveBundle {
  game: 'realmfall';
  format: 1;
  exported: number;
  chars: CharSave[];
  war?: WarFile;
}

export function bundle(chars: CharSave[], war?: WarFile): SaveBundle {
  const b: SaveBundle = { game: 'realmfall', format: 1, exported: Date.now(), chars };
  if (war && Object.keys(war.seeds).length) b.war = war;
  return b;
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const res = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeCode(b: SaveBundle): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(b));
  if (typeof CompressionStream === 'undefined') return `RF0.${toB64(raw)}`;
  return `RF1.${toB64(await pipe(raw, new CompressionStream('gzip')))}`;
}

const NOT_A_SAVE = 'That does not look like a Realmfall save.';
const DAMAGED = 'The save is damaged or incomplete.';

/** Accepts a save code or the contents of an exported file. Throws with a message for the player. */
export async function decodeSave(text: string): Promise<SaveBundle> {
  const t = text.trim();
  let json = t;
  if (!t.startsWith('{')) {
    const m = /^RF([01])\.([A-Za-z0-9+/=\s]+)$/.exec(t);
    if (!m) throw new Error(NOT_A_SAVE);
    if (m[1] === '1' && typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read save codes. Use a save file instead.');
    try {
      let bytes: Uint8Array = Uint8Array.from(atob(m[2].replace(/\s+/g, '')), (c) => c.charCodeAt(0));
      if (m[1] === '1') bytes = await pipe(bytes, new DecompressionStream('gzip'));
      json = new TextDecoder().decode(bytes);
    } catch {
      throw new Error(DAMAGED);
    }
  }
  let data: Partial<SaveBundle>;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error(DAMAGED);
  }
  if (data?.game !== 'realmfall' || !Array.isArray(data.chars)) throw new Error(NOT_A_SAVE);
  if (data.format !== 1 || data.chars.some((c) => c?.version > SAVE_VERSION)) throw new Error('That save is from a newer version of Realmfall. Reload the page to update, then try again.');
  if (!data.chars.length) throw new Error('The save has no heroes in it.');
  if (hasMarkup(data) || !data.chars.every(isHero)) throw new Error(DAMAGED);
  return { game: 'realmfall', format: 1, exported: Number(data.exported) || 0, chars: data.chars, war: isWar(data.war) ? cleanWar(data.war) : undefined };
}

/**
 * The windows put names from a save straight into their HTML, which was safe while only the game
 * wrote saves. An imported one may come from a stranger, and nothing the game writes has these.
 */
function hasMarkup(v: unknown): boolean {
  if (typeof v === 'string') return /[<>"&`]/.test(v);
  if (v && typeof v === 'object') return Object.entries(v).some(([k, x]) => hasMarkup(k) || hasMarkup(x));
  return false;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const NUMBERS = ['version', 'level', 'xp', 'copper', 'rp', 'x', 'z', 'kills', 'realmKills', 'deaths', 'created', 'played'] as const;

/** Enough of a hero to list, migrate and play. Fields that later versions added are left to `migrateChar`. */
function isHero(c: CharSave): boolean {
  return isObj(c) && typeof c.id === 'string' && !!c.id && typeof c.name === 'string' && !!c.name
    && NUMBERS.every((k) => Number.isFinite(c[k]))
    && [0, 1, 2].includes(c.realm)
    && Object.hasOwn(c.version < 3 ? { ...CLASSES, ...OLD_CLASS_ROLE } : CLASSES, c.cls)
    && (c.version < 7 || Object.hasOwn(RACES, c.race))
    && (c.version < 3 || isObj(c.specs))
    && isObj(c.equip) && Array.isArray(c.bag) && c.bag.every(isObj) && Array.isArray(c.hotbar)
    && (c.version < 5 || Array.isArray(c.party));
}

function isWar(w: unknown): w is WarFile {
  return isObj(w) && (w.version === 1 || w.version === 2) && isObj(w.seeds)
    && Object.values(w.seeds).every((s) => isObj(s) && isObj(s.owners) && Number.isFinite(s.savedAt));
}

/** A war file's chronicles as the game can trust them (the rest of each war is checked as it loads). */
function cleanWar(w: WarFile): WarFile {
  const seeds = Object.fromEntries(Object.entries(w.seeds).map(([k, s]) => [k, s.chronicle === undefined ? s : { ...s, chronicle: cleanChronicle(s.chronicle) }]));
  return { version: w.version, seeds };
}

function downloadFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A window for moving heroes to another browser or address. `onImported` runs as soon as a save is stored. */
export function showTransfer(parent: HTMLElement, onImported: () => void) {
  document.getElementById('transfer')?.remove();
  const chars = loadChars();
  const el = document.createElement('div');
  el.id = 'transfer';
  el.innerHTML = `<div class="notes-box" role="dialog" aria-label="Export and import"><header><h3>Export and import</h3><button class="x" title="Close">×</button></header><div class="body">
    <p>Heroes live in this browser, at this web address. Take them with you as a file or a code.</p>
    ${chars.length ? `<h4>Export ${chars.length === 1 ? 'your hero' : `all ${chars.length} heroes`} and the war</h4>
    <div class="xrow"><button data-file>Download file</button><button data-copy>Copy code</button></div>` : ''}
    <h4>Import</h4>
    <div class="xrow"><button data-load>Load file</button><button data-paste>Import code</button></div>
    <p><small>Your other heroes are kept.</small></p>
    <textarea rows="4" spellcheck="false" aria-label="Save code" placeholder="Paste a save code here"></textarea>
    <p class="status" role="status"></p>
    <input type="file" accept=".json,application/json,text/plain" hidden></div></div>`;
  const $ = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const code = $<HTMLTextAreaElement>('textarea');
  const file = $<HTMLInputElement>('input');
  const say = (msg: string, bad = false) => {
    $('.status').textContent = msg;
    $('.status').classList.toggle('bad', bad);
  };

  const close = () => { el.remove(); window.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  $('.x').addEventListener('click', close);

  const read = async (text: string) => {
    try {
      const save = await decodeSave(text);
      const clash = save.chars.filter((c) => chars.some((x) => x.id === c.id));
      if (clash.length && !confirm(`Replace ${clash.map((c) => c.name).join(', ')} here with the imported version?`)) return;
      // With no heroes here yet, the war here is nobody's.
      const war = save.war && (!chars.length || confirm('Replace the war here with the imported one? Cancel keeps the war here and still imports the heroes.')) ? save.war : undefined;
      importSave(save.chars, war);
      onImported();
    } catch (e) {
      say(e instanceof Error ? e.message : String(e), true);
    }
  };

  el.querySelector('[data-file]')?.addEventListener('click', () => {
    sfx.click();
    downloadFile(`realmfall-save-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(bundle(chars, loadWarFile()), null, 1));
    say('Save file downloaded.');
  });
  el.querySelector('[data-copy]')?.addEventListener('click', async () => {
    sfx.click();
    code.value = await encodeCode(bundle(chars, loadWarFile()));
    code.select();
    try {
      await navigator.clipboard.writeText(code.value);
      say('Save code copied.');
    } catch {
      say('Copy the code from the box above.');
    }
  });
  $('[data-load]').addEventListener('click', () => { sfx.click(); file.click(); });
  $('[data-paste]').addEventListener('click', () => { sfx.click(); void read(code.value); });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (f) await read(await f.text());
    file.value = '';
  });
  parent.appendChild(el);
}
