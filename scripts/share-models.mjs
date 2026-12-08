// Every archived build carries its own copy of every model, though most of them are the same
// bytes release after release: in December 2026, 5,500 model files came to 2.3 GB, of which
// 19 MB was distinct, and pushed the Pages site past GitHub's 1 GB limit. When a build is
// packaged into the site, shareModels moves each model to <out>/models/<hash>.glb, named by a
// hash of its bytes so that identical models are kept once, and points the build's script at
// it. The builds themselves are not rebuilt: only the copy in the site changes.
//
// A built game loads a model as `new URL(`name-abc123.glb`, import.meta.url)` from a script in
// its assets/ folder, so the rewritten URL climbs from there to the site's root. A model named
// anywhere else (in another form, or in a stylesheet or the page) is left where it is.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The shared folder at the site's root. */
export const MODELS = 'models';

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Shares the models of the build at <out>/<path>/ (e.g. `v0.120.0` or `pr/366`). Returns how
 * many models it had and their bytes, how many bytes it added to the shared folder (none for a
 * model already there), and the models it left in place.
 */
export function shareModels(out, path) {
  const assets = join(out, path, 'assets');
  const result = { models: 0, bytes: 0, added: 0, kept: [] };
  if (!existsSync(assets)) return result;
  const up = '../'.repeat(path.split('/').length + 1);
  const files = readdirSync(assets);
  const scripts = files.filter((f) => f.endsWith('.js')).map((f) => ({ file: join(assets, f), src: readFileSync(join(assets, f), 'utf8'), changed: false }));
  const others = [join(out, path, 'index.html'), ...files.filter((f) => f.endsWith('.css')).map((f) => join(assets, f))]
    .filter((f) => existsSync(f))
    .map((f) => readFileSync(f, 'utf8'));
  for (const name of files.filter((f) => f.endsWith('.glb'))) {
    const file = join(assets, name);
    const bytes = readFileSync(file);
    result.models++;
    result.bytes += bytes.length;
    const shared = `${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}.glb`;
    const ref = new RegExp(`(URL\\(\\s*)([\`'"])${reEsc(name)}\\2(\\s*,\\s*import\\.meta\\.url\\s*\\))`, 'g');
    let hits = 0;
    for (const s of scripts) {
      s.src = s.src.replace(ref, (_, open, q, close) => {
        hits++;
        s.changed = true;
        return `${open}${q}${up}${MODELS}/${shared}${q}${close}`;
      });
    }
    if (!hits) {
      result.kept.push(name);
      continue;
    }
    const dest = join(out, MODELS, shared);
    if (!existsSync(dest)) {
      mkdirSync(join(out, MODELS), { recursive: true });
      writeFileSync(dest, bytes);
      result.added += bytes.length;
    } else if (statSync(dest).size !== bytes.length) throw new Error(`${dest} is not the same model as ${file}`);
    // still named some other way: the shared copy serves the rewritten URLs, and this one the rest
    if (scripts.some((s) => s.src.includes(name)) || others.some((o) => o.includes(name))) result.kept.push(name);
    else rmSync(file);
  }
  for (const s of scripts) if (s.changed) writeFileSync(s.file, s.src);
  return result;
}

/** Bytes of every file under dir. */
export function treeBytes(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? treeBytes(p) : statSync(p).size;
  }
  return n;
}
