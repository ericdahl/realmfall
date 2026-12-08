// Builds every released version (each vX.Y.Z tag) into <out>/vX.Y.Z/, optionally every open
// pull request into <out>/pr/N/ as a playable beta, and a list of them all at <out>/versions/.
//
//   node --experimental-strip-types scripts/archive.mjs [--out dist] [--cache .archive-cache] [--jobs 4] [--prs]
//
// Each tag or PR is built from its own source and lockfile, so a tag plays exactly as it
// was released. Raw builds are kept in the cache directory by commit: a tag never moves, so
// it is built once; a PR is rebuilt when new commits are pushed to it. Copying a build into
// <out> adds a small script to its index.html that gives it its own saves (see SHIM) and a
// banner saying which version it is, and moves its models to <out>/models/, where builds that
// share a model share one copy of it (scripts/share-models.mjs).
//
// --prs asks `gh` for the open pull requests (GH_TOKEN must be set in CI). Only PRs from
// branches of this repository are built, never from forks: building runs the branch's code.
// A PR that fails to build is left out with a warning; a tag that fails stops the deploy.

import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MODELS, shareModels, treeBytes } from './share-models.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = resolve(opt('out', 'dist'));
const CACHE = resolve(opt('cache', '.archive-cache'));
const JOBS = Number(opt('jobs', Math.min(4, cpus().length)));
const ROOT = resolve(import.meta.dirname, '..');
const id = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).name; // e.g. hellforge
const GAME = id[0].toUpperCase() + id.slice(1);

const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** What to build: `name` is the cache directory, `path` where it's served under <out>. */
const targets = git('tag', '-l', 'v*', '--sort=-v:refname')
  .split('\n')
  .filter((t) => /^v\d+\.\d+\.\d+$/.test(t))
  .map((tag) => ({ name: tag, path: tag, ref: tag, commit: git('rev-parse', `${tag}^{commit}`), required: true }));
if (!targets.length) throw new Error('No vX.Y.Z tags found (is this a shallow clone? fetch with --tags)');
const latestTag = targets[0].name;

const prs = [];
if (args.includes('--prs') || opt('prs-json')) {
  // --prs-json <file> reads the list from a file instead of gh, for trying this out locally.
  const list = JSON.parse(
    opt('prs-json')
      ? readFileSync(opt('prs-json'), 'utf8')
      : execFileSync('gh', ['pr', 'list', '--state', 'open', '--limit', '100', '--json', 'number,title,url,headRefOid,isCrossRepository,isDraft'], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
  );
  for (const pr of list.filter((p) => !p.isCrossRepository).sort((a, b) => b.number - a.number)) {
    try {
      git('fetch', '--quiet', '--no-tags', 'origin', `refs/pull/${pr.number}/head`);
      const commit = git('rev-parse', 'FETCH_HEAD');
      const t = { name: `pr-${pr.number}`, path: `pr/${pr.number}`, ref: `PR #${pr.number}`, commit, required: false, pr };
      prs.push(t);
      targets.push(t);
    } catch (e) {
      console.warn(`PR #${pr.number}: could not fetch, skipped\n${e.message}`);
    }
  }
}

function run(cmd, a, cwd) {
  return new Promise((ok, fail) => {
    const p = spawn(cmd, a, {
      cwd,
      env: { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1', CI: '1', GH_TOKEN: '', GITHUB_TOKEN: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    p.stdout.on('data', (d) => (log += d));
    p.stderr.on('data', (d) => (log += d));
    p.on('close', (code) => (code === 0 ? ok(log) : fail(new Error(`${cmd} ${a.join(' ')} failed in ${cwd}:\n${log}`))));
  });
}

/** Builds one target into the cache, unless it is already there for the same commit. */
async function build(t) {
  const dir = join(CACHE, t.name);
  const meta = join(dir, '.archive.json');
  if (existsSync(meta) && JSON.parse(readFileSync(meta, 'utf8')).commit === t.commit) return 'cached';

  const src = join(tmpdir(), `${id}-archive-${t.name}`);
  rmSync(src, { recursive: true, force: true });
  git('worktree', 'prune');
  git('worktree', 'add', '--detach', '--force', src, t.commit);
  try {
    await run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', '--loglevel=error'], src);
    // Its own `vite build`, with its own vite.config.ts. (Its `npm run build` also runs
    // `tsc --noEmit`, which only checks types and changes nothing in the output.)
    rmSync(dir, { recursive: true, force: true });
    await run('npx', ['vite', 'build', '--outDir', dir, '--emptyOutDir', '--logLevel', 'warn'], src);
    writeFileSync(meta, JSON.stringify({ name: t.name, commit: t.commit, built: new Date().toISOString() }));
    return 'built';
  } finally {
    git('worktree', 'remove', '--force', src);
  }
}

// Runs in an archived build before the game does. Every save key gets a prefix, so each
// version or PR starts with its own heroes and can never read or overwrite the current
// game's saves (old code doesn't know newer save formats). The games only use
// localStorage.getItem and setItem; removeItem is covered too in case.
const SHIM = (prefix, bannerHtml) => `<script>
(function () {
  var P = ${JSON.stringify(prefix)};
  try {
    var L = window.localStorage, S = Storage.prototype, g = S.getItem, s = S.setItem, r = S.removeItem;
    S.getItem = function (k) { return g.call(this, this === L ? P + k : k); };
    S.setItem = function (k, v) { return s.call(this, this === L ? P + k : k, v); };
    S.removeItem = function (k) { return r.call(this, this === L ? P + k : k); };
  } catch (e) {}
  addEventListener('DOMContentLoaded', function () {
    try { if (sessionStorage.getItem(P + 'banner') === 'off') return; } catch (e) {}
    var b = document.createElement('div');
    b.id = 'archive-banner';
    b.innerHTML = ${JSON.stringify(bannerHtml)} + ' <button aria-label="Hide">×</button>';
    b.querySelector('button').onclick = function () {
      b.remove();
      try { sessionStorage.setItem(P + 'banner', 'off'); } catch (e) {}
    };
    document.body.appendChild(b);
  });
})();
</script>
<style>
#archive-banner { position: fixed; top: max(4px, env(safe-area-inset-top)); left: 50%; transform: translateX(-50%); z-index: 2147483647;
  max-width: calc(100vw - 16px); box-sizing: border-box; padding: 3px 4px 3px 10px; border-radius: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  background: rgba(20, 12, 8, 0.85); border: 1px solid #6a4a28; color: #d8c8a8; font: 12px/18px system-ui, sans-serif; }
#archive-banner a { color: #e8b860; }
#archive-banner button { margin-left: 4px; padding: 0 6px; border: 0; background: none; color: #d8c8a8; font: inherit; font-size: 15px; cursor: pointer; }
</style>`;

function install(t) {
  const dest = join(OUT, t.path);
  const up = '../'.repeat(t.path.split('/').length);
  const links = `<a href="${up}">Play the latest</a> · <a href="${up}versions/">All versions</a>`;
  let banner, title;
  if (t.pr) {
    banner = `${GAME} beta: <a href="${esc(t.pr.url)}">PR #${t.pr.number}</a> ${esc(t.pr.title)}, with its own saves · ${links}`;
    title = `${GAME} PR #${t.pr.number}`;
  } else {
    const what = t.name === latestTag ? 'the current version, with saves apart from the main game' : 'an old version, with its own saves';
    banner = `${GAME} ${t.name} · ${what} · ${links}`;
    title = `${GAME} ${t.name}`;
  }
  rmSync(dest, { recursive: true, force: true });
  cpSync(join(CACHE, t.name), dest, { recursive: true, filter: (f) => !f.endsWith('.archive.json') });
  const index = join(dest, 'index.html');
  const html = readFileSync(index, 'utf8')
    .replace('<head>', () => `<head>\n${SHIM(`${id}@${t.name}:`, banner)}\n<meta name="robots" content="noindex" />`)
    .replace(/<title>[^<]*<\/title>/, () => `<title>${esc(title)}</title>`);
  writeFileSync(index, html);
  return shareModels(OUT, t.path);
}

async function versionsPage(built) {
  const { CHANGELOG } = await import('../src/changelog.ts');
  const notes = new Map(CHANGELOG.map((c) => [`v${c.version}`, c]));
  const betas = prs
    .filter((t) => built.has(t))
    .map((t) => `<li><a href="../${t.path}/">PR #${t.pr.number}</a> ${esc(t.pr.title)}${t.pr.isDraft ? ' <span class="note">(draft)</span>' : ''} · <a class="note" href="${esc(t.pr.url)}">on GitHub</a></li>`);
  const beta = betas.length
    ? `<h2>Betas</h2>\n<p class="note">Open pull requests, not released yet. Each keeps its own heroes and is updated when the pull request is.</p>\n<ul>${betas.join('\n')}</ul>\n<h2>Releases</h2>`
    : '';
  const rows = targets
    .filter((t) => !t.pr)
    .map(({ name: tag }) => {
      const c = notes.get(tag);
      const date = c?.date ?? git('log', '-1', '--format=%cs', tag);
      const list = c ? `<ul>${c.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : '';
      const title = c?.title ? ` ${esc(c.title)}` : '';
      const now = tag === latestTag ? ' <span class="now">current</span>' : '';
      return `<section><h3><a href="../${tag}/">${tag}</a>${title}${now} <time>${date}</time></h3>${list}</section>`;
    })
    .join('\n');
  mkdirSync(join(OUT, 'versions'), { recursive: true });
  writeFileSync(
    join(OUT, 'versions', 'index.html'),
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${GAME} versions</title>
<link rel="icon" href="../icon.svg" type="image/svg+xml" />
<style>
  body { margin: 0 auto; max-width: 760px; padding: 16px; background: #0a0604; color: #d8c8a8; font: 15px/1.5 system-ui, sans-serif; }
  h1 { color: #e8b860; font-size: 22px; }
  h2 { margin: 28px 0 4px; color: #e8b860; font-size: 18px; }
  h3 { margin: 24px 0 4px; font-size: 17px; }
  a { color: #e8b860; }
  time, .note { color: #9a8a6a; font-size: 13px; font-weight: normal; }
  .now { padding: 1px 6px; border-radius: 8px; background: #6a4a28; color: #f4e4c4; font-size: 12px; font-weight: normal; }
  ul { margin: 4px 0; padding-left: 20px; }
  li { margin: 2px 0; }
</style>
</head>
<body>
<h1>${GAME} versions</h1>
<p><a href="../">Play the latest version</a>. Every release below is playable as it was released. <span class="note">Each old version keeps its own heroes, separate from the current game's.</span></p>
${beta}
${rows}
</body>
</html>
`,
  );
}

mkdirSync(CACHE, { recursive: true });
// Drop cached builds of PRs that are no longer open.
for (const d of readdirSync(CACHE)) if (d.startsWith('pr-') && !prs.some((t) => t.name === d)) rmSync(join(CACHE, d), { recursive: true, force: true });

const queue = [...targets];
const built = new Set();
const failed = [];
await Promise.all(
  Array.from({ length: JOBS }, async () => {
    for (let t; (t = queue.shift()); ) {
      const start = Date.now();
      try {
        const how = await build(t);
        built.add(t);
        console.log(`${t.ref}: ${how}${how === 'built' ? ` in ${Math.round((Date.now() - start) / 1000)}s` : ''}`);
      } catch (e) {
        if (t.required) failed.push(t.ref);
        console.error(`${t.ref}: FAILED${t.required ? '' : ' (left out)'}\n${e.message}`);
        if (!t.required) console.log(`::warning::${t.ref} did not build, so it has no beta`);
      }
    }
  }),
);
if (failed.length) {
  console.error(`Could not build ${failed.join(', ')}`);
  process.exit(1);
}
rmSync(join(OUT, MODELS), { recursive: true, force: true });
const models = { models: 0, bytes: 0, added: 0 };
for (const t of targets) {
  if (!built.has(t)) continue;
  const m = install(t);
  models.models += m.models;
  models.bytes += m.bytes;
  models.added += m.added;
  for (const name of m.kept) console.log(`::warning::${t.ref}: ${name} is not loaded the usual way, so it keeps its own copy`);
}
await versionsPage(built);
console.log(`Archived ${targets.length - prs.length} versions and ${prs.filter((t) => built.has(t)).length} betas into ${OUT}`);

// How big the site is. GitHub Pages publishes sites of up to 1 GB: warn well before that.
const LIMIT = 1e9, WARN_AT = 0.75 * LIMIT;
const published = treeBytes(OUT);
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const lines = [
  `Published site: ${mb(published)} (GitHub Pages allows ${mb(LIMIT)})`,
  `Archived models: ${models.models} files, ${mb(models.bytes)}, kept once each in /${MODELS}/ as ${mb(models.added)}, saving ${mb(models.bytes - models.added)}`,
];
for (const l of lines) console.log(l);
if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### Pages archive\n\n${lines.map((l) => `- ${l}`).join('\n')}\n`, { flag: 'a' });
if (published > WARN_AT) console.log(`::warning::The Pages site is ${mb(published)}, ${Math.round((published / LIMIT) * 100)}% of GitHub Pages' ${mb(LIMIT)} limit`);
