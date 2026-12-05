// Which releases a push to master brought in, and what to tag for each.
//
//   node scripts/release-plan.mjs [--from <sha>] [--to <sha>] [--versions "0.114.0 0.105.0"]
//
// Prints one JSON object per line, oldest first: { version, target, what, latest }. The release
// workflow tags `target` as vX.Y.Z and releases it, for each line in turn.
//
// A release commit is one whose subject is "Realmfall X.Y.Z: <what>", or a PR merge whose body
// starts that way (GitHub puts the PR title there, so a PR re-released under a newer version
// after master moved on only needs retitling). Without --versions, every release commit in
// from..to is a candidate, plus the version in package.json at `to`; with --versions, those
// versions are looked for in all of to's history (for backfilling a release a run missed). A
// candidate is kept only if its version has an entry in the changelog at `to` and no tag yet:
// that leaves out the stale version on the commits of a retitled PR, and anything released
// already. Two releases can arrive in one push when one PR was stacked on another; both get
// tagged, each at its own code.
//
// The tag goes on what shipped: the last commit of the PR that brought the release commit in,
// so fixes pushed to that PR after the bump are included, but never past the next release
// commit on that PR's branch, which belongs to the next version. Without a merge, the release
// commit itself (a squash merge is one).

import { execFileSync } from 'node:child_process';

const RELEASE = /^Realmfall (\d+\.\d+\.\d+): (.*)$/;

/** `tags` stands in for the repository's own (for tests: which versions count as released). */
export function plan({ from = '', to = 'HEAD', versions = [], cwd = process.cwd(), tags = undefined } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const ok = (...args) => { try { git(...args); return true; } catch { return false; } };
  const lines = (s) => (s ? s.split('\n') : []);
  tags ??= new Set(lines(git('tag', '-l', 'v*')));
  const show = (path) => git('show', `${to}:${path}`);
  const current = JSON.parse(show('package.json')).version;
  const changelog = new Set([...show('src/changelog.ts').matchAll(/version: '(\d+\.\d+\.\d+)'/g)].map((m) => m[1]));

  /** A release commit's version and words, from its subject or, for a merge, its body's first line. */
  const read = (c) => {
    const subject = git('log', '-1', '--format=%s', c).match(RELEASE);
    if (subject) return { version: subject[1], what: subject[2], merged: false };
    if (!ok('rev-parse', '-q', '--verify', `${c}^2`)) return null;
    const body = lines(git('log', '-1', '--format=%b', c))[0]?.match(RELEASE);
    return body ? { version: body[1], what: body[2], merged: true } : null;
  };

  // the newest release commit for each version, among the commits to look at
  const found = new Map();
  const look = (range) => {
    for (const c of lines(git('log', '--format=%H', ...range))) {
      const r = read(c);
      if (r && !found.has(r.version)) found.set(r.version, { ...r, commit: c });
    }
  };
  let wanted;
  if (versions.length) {
    look([to]);
    wanted = versions;
  } else {
    look(from && ok('cat-file', '-e', `${from}^{commit}`) ? [`${from}..${to}`] : ['-1', to]);
    if (!found.has(current)) look([to]);
    wanted = [...new Set([...found.keys(), current])];
  }

  const out = [];
  for (const version of wanted) {
    const r = found.get(version) ?? (look([to]), found.get(version));
    if (!r || !changelog.has(version) || tags.has(`v${version}`)) continue;
    out.push({ version, what: r.what, target: target(r), commit: r.commit });
  }
  // oldest first: by history where one release commit follows another, else by when it was made
  const when = (c) => Number(git('log', '-1', '--format=%ct', c));
  out.sort((a, b) => a.commit === b.commit ? 0
    : ok('merge-base', '--is-ancestor', a.commit, b.commit) ? -1
    : ok('merge-base', '--is-ancestor', b.commit, a.commit) ? 1
    : when(a.commit) - when(b.commit));
  return out.map(({ version, what, target }) => ({ version, what: what.charAt(0).toUpperCase() + what.slice(1), target, latest: version === current }));

  function target(r) {
    if (r.merged) return git('rev-parse', `${r.commit}^2`);
    // the first-parent commit of `to` that brought the release commit in: a PR merge, or itself
    let head = r.commit;
    for (const c of lines(git('rev-list', '--first-parent', '--reverse', `${r.commit}..${to}`))) {
      if (!ok('merge-base', '--is-ancestor', r.commit, c)) continue;
      if (ok('rev-parse', '-q', '--verify', `${c}^2`) && ok('merge-base', '--is-ancestor', r.commit, `${c}^2`)) head = git('rev-parse', `${c}^2`);
      break;
    }
    // up that PR's branch from the release commit, stopping before the next version's release commit
    let last = git('rev-parse', r.commit);
    for (const c of lines(git('rev-list', '--reverse', '--ancestry-path', '--first-parent', `${r.commit}..${head}`))) {
      const next = git('log', '-1', '--format=%s', c).match(RELEASE);
      if (next && next[1] !== r.version) break;
      last = c;
    }
    return last;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] ?? '' : ''; };
  const versions = arg('versions').split(/[\s,]+/).filter(Boolean);
  const to = arg('to') || 'HEAD';
  const planned = plan({ from: arg('from').replace(/^0+$/, ''), to, versions });
  for (const r of planned) console.log(JSON.stringify(r));
  // as before: a new version in package.json with no release commit to tag is a mistake to see
  const current = JSON.parse(execFileSync('git', ['show', `${to}:package.json`], { encoding: 'utf8' })).version;
  const tagged = execFileSync('git', ['tag', '-l', `v${current}`], { encoding: 'utf8' }).trim();
  if (!versions.length && !tagged && !planned.some((p) => p.version === current)) {
    console.error(`::error::No commit or PR merge titled 'Realmfall ${current}: ...' found`);
    process.exit(1);
  }
}
