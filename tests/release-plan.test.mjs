import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { plan } from '../scripts/release-plan.mjs';

/** A scratch repository with a master branch, package.json and a changelog. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'release-plan-'));
  let clock = 1_700_000_000;
  const git = (...args) => execFileSync('git', args, {
    cwd: dir, encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_DATE: `${clock} +0000`, GIT_COMMITTER_DATE: `${clock++} +0000`, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
  }).trim();
  git('init', '-q', '-b', 'master');
  const shipped = [];
  /** A commit; with a version, a release commit that bumps package.json and the changelog. */
  const commit = (subject, version, body = '') => {
    if (version) {
      shipped.push(version);
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ version }));
      mkdirSync(join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'src/changelog.ts'), shipped.map((v) => `  { version: '${v}' },`).reverse().join('\n'));
    } else writeFileSync(join(dir, `f${clock}`), subject);
    git('add', '-A');
    git('commit', '-q', '-m', subject, ...(body ? ['-m', body] : []));
    return git('rev-parse', 'HEAD');
  };
  const run = (opts = {}) => plan({ cwd: dir, ...opts });
  return { dir, git, commit, run, done: () => rmSync(dir, { recursive: true, force: true }) };
}

describe('release plan', () => {
  it('a squash-merged release is tagged at its own commit; a released version is left alone', () => {
    const r = repo();
    const base = r.commit('Realmfall 0.1.0: first', '0.1.0');
    r.git('tag', 'v0.1.0');
    const rel = r.commit('Realmfall 0.2.0: grow trees (#5)', '0.2.0');
    expect(r.run({ from: base })).toEqual([{ version: '0.2.0', what: 'Grow trees (#5)', target: rel, latest: true }]);
    r.git('tag', 'v0.2.0');
    expect(r.run({ from: base })).toEqual([]);
    r.done();
  });

  it('a merged PR is tagged at its last commit, so fixes after the bump ship', () => {
    const r = repo();
    const base = r.commit('Realmfall 0.1.0: first', '0.1.0');
    r.git('tag', 'v0.1.0');
    r.git('checkout', '-q', '-b', 'pr');
    r.commit('Realmfall 0.2.0: rivers', '0.2.0');
    const fix = r.commit('Fix the ford');
    r.git('checkout', '-q', 'master');
    r.commit('unrelated docs');
    r.git('merge', '-q', '--no-ff', 'pr', '-m', 'Merge pull request #7', '-m', 'Realmfall 0.2.0: rivers');
    expect(r.run({ from: base })).toEqual([{ version: '0.2.0', what: 'Rivers', target: fix, latest: true }]);
    r.done();
  });

  it('a PR stacked on another brings two releases in one push: both are tagged, each at its own code', () => {
    const r = repo();
    const base = r.commit('Realmfall 0.1.0: first', '0.1.0');
    r.git('tag', 'v0.1.0');
    r.git('checkout', '-q', '-b', 'water');
    r.commit('Realmfall 0.2.0: let water mirror the sky', '0.2.0');
    const waterFix = r.commit('Calm the shallows');
    r.git('checkout', '-q', '-b', 'meadows');
    r.commit('Realmfall 0.3.0: grow meadows', '0.3.0');
    const meadowFix = r.commit('Thin the reeds');
    r.git('checkout', '-q', 'master');
    r.git('merge', '-q', '--no-ff', 'meadows', '-m', 'Merge pull request #201', '-m', 'Realmfall 0.3.0: grow meadows');
    expect(r.run({ from: base })).toEqual([
      { version: '0.2.0', what: 'Let water mirror the sky', target: waterFix, latest: false },
      { version: '0.3.0', what: 'Grow meadows', target: meadowFix, latest: true },
    ]);
    r.done();
  });

  it('a PR retitled to a newer version releases only that one, at the PR’s head', () => {
    const r = repo();
    const base = r.commit('Realmfall 0.1.0: first', '0.1.0');
    r.git('tag', 'v0.1.0');
    r.git('checkout', '-q', '-b', 'pr');
    // its commits still say 0.2.0, but master moved on and the files were bumped to 0.3.0
    r.commit('Realmfall 0.2.0: hear failed spells');
    const head = r.commit('Take 0.3.0', '0.3.0');
    r.git('checkout', '-q', 'master');
    r.git('merge', '-q', '--no-ff', 'pr', '-m', 'Merge pull request #176', '-m', 'Realmfall 0.3.0: hear failed spells');
    expect(r.run({ from: base })).toEqual([{ version: '0.3.0', what: 'Hear failed spells', target: head, latest: true }]);
    r.done();
  });

  it('a manual run backfills a release a run missed, without touching the latest mark', () => {
    const r = repo();
    r.commit('Realmfall 0.1.0: first', '0.1.0');
    r.git('tag', 'v0.1.0');
    const missed = r.commit('Realmfall 0.2.0: hear failed spells (#176)', '0.2.0');
    r.commit('Realmfall 0.3.0: track warbands (#187)', '0.3.0');
    r.git('tag', 'v0.3.0');
    expect(r.run({ versions: ['0.2.0', '0.3.0', '0.9.9'] })).toEqual([{ version: '0.2.0', what: 'Hear failed spells (#176)', target: missed, latest: false }]);
    r.done();
  });

  it('on this repository’s history, 0.114.0 and 0.115.0 from PR #201’s push are tagged at their own commits', () => {
    const git = (...args) => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return null; } };
    const merge = '621bb31a6472753b26c5ea17ef707e400426e07b';
    if (git('cat-file', '-e', `${merge}^{commit}`) === null || git('rev-parse', '-q', '--verify', `${merge}^1`) === null) return; // a shallow checkout
    // as that push found it: neither version released yet
    const got = plan({ from: `${merge}^1`, to: merge, tags: new Set(['v0.113.0']) }) ;
    expect(got.map((p) => p.version)).toEqual(['0.114.0', '0.115.0']);
    const v114 = got.find((p) => p.version === '0.114.0');
    expect(v114).toBeDefined();
    // at the water commit or a fix after it, never at the meadows release
    expect(git('merge-base', '--is-ancestor', '56cd0c1', v114.target)).not.toBeNull();
    expect(git('merge-base', '--is-ancestor', '29aafc1', v114.target)).toBeNull();
    expect(got.at(-1)?.version).toBe('0.115.0');
  });
});
