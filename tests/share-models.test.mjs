import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MODELS, shareModels, treeBytes } from '../scripts/share-models.mjs';

/** A built game at <out>/<path>: its page, its script, and its models by built name. */
function build(out, path, models, extra = '') {
  const assets = join(out, path, 'assets');
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(out, path, 'index.html'), '<html><head></head><body><script src="./assets/index-a1.js"></script></body></html>');
  const loads = Object.keys(models).map((name, i) => `m${i}=new URL(\`${name}\`,import.meta.url).href`);
  writeFileSync(join(assets, 'index-a1.js'), `var ${loads.join(',')};${extra}`);
  for (const [name, bytes] of Object.entries(models)) writeFileSync(join(assets, name), bytes);
}

const script = (out, path) => readFileSync(join(out, path, 'assets', 'index-a1.js'), 'utf8');
/** Where a build's script now loads a model from, resolved as the browser would. */
const loads = (out, path) =>
  [...script(out, path).matchAll(/new URL\(`([^`]+)`,import\.meta\.url\)/g)].map((m) => new URL(m[1], `https://x.test/${path}/assets/index-a1.js`).pathname);

describe('sharing archived models', () => {
  it('keeps identical models once, by their bytes, and points each build at them', () => {
    const out = mkdtempSync(join(tmpdir(), 'share-models-'));
    const hero = Buffer.alloc(5000, 1), wolf = Buffer.alloc(3000, 2), wolf2 = Buffer.alloc(3000, 3);
    build(out, 'v0.1.0', { 'hero-AAA.glb': hero, 'wolf-BBB.glb': wolf });
    // the same hero under another built name, and a wolf whose name matches but whose bytes don't
    build(out, 'v0.2.0', { 'hero-CCC.glb': hero, 'wolf-BBB.glb': wolf2 });
    build(out, 'pr/12', { 'hero-AAA.glb': hero });
    const before = treeBytes(out);

    const a = shareModels(out, 'v0.1.0'), b = shareModels(out, 'v0.2.0'), c = shareModels(out, 'pr/12');
    expect([a.models, b.models, c.models]).toEqual([2, 2, 1]);
    expect(a.added).toBe(8000);
    expect(b.added).toBe(3000);
    expect(c.added).toBe(0);
    expect([...a.kept, ...b.kept, ...c.kept]).toEqual([]);
    expect(readdirSync(join(out, MODELS))).toHaveLength(3);
    // a second and third hero are saved; the scripts grow by a little for the longer paths
    expect(a.bytes + b.bytes + c.bytes - (a.added + b.added + c.added)).toBe(5000 * 2);
    expect(before - treeBytes(out)).toBeGreaterThan(5000 * 2 - 500);

    // each build's own copies are gone, and every URL leads to the right bytes
    for (const path of ['v0.1.0', 'v0.2.0', 'pr/12']) expect(readdirSync(join(out, path, 'assets')).filter((f) => f.endsWith('.glb'))).toEqual([]);
    const at = (p) => readFileSync(join(out, p));
    expect(loads(out, 'v0.1.0').map(at)).toEqual([hero, wolf]);
    expect(loads(out, 'v0.2.0').map(at)).toEqual([hero, wolf2]);
    expect(loads(out, 'pr/12').map(at)).toEqual([hero]);
    expect(loads(out, 'v0.1.0')[0]).toBe(loads(out, 'pr/12')[0]);
    expect(loads(out, 'v0.1.0')[0]).toMatch(new RegExp(`^/${MODELS}/[0-9a-f]{32}\\.glb$`));
  });

  it('leaves in place a model the build names some other way', () => {
    const out = mkdtempSync(join(tmpdir(), 'share-models-'));
    build(out, 'v0.3.0', { 'hero-AAA.glb': Buffer.alloc(100, 1), 'odd-DDD.glb': Buffer.alloc(100, 4) }, 'fetch("./assets/hero-AAA.glb");');
    // a model no script loads the usual way stays as it is
    writeFileSync(join(out, 'v0.3.0', 'assets', 'loose-EEE.glb'), Buffer.alloc(50, 5));
    const r = shareModels(out, 'v0.3.0');
    expect(r.kept.sort()).toEqual(['hero-AAA.glb', 'loose-EEE.glb']);
    expect(existsSync(join(out, 'v0.3.0', 'assets', 'hero-AAA.glb'))).toBe(true);
    expect(existsSync(join(out, 'v0.3.0', 'assets', 'loose-EEE.glb'))).toBe(true);
    expect(existsSync(join(out, 'v0.3.0', 'assets', 'odd-DDD.glb'))).toBe(false);
    expect(script(out, 'v0.3.0')).toContain('fetch("./assets/hero-AAA.glb")');
  });

  it('does nothing to a build with no models', () => {
    const out = mkdtempSync(join(tmpdir(), 'share-models-'));
    mkdirSync(join(out, 'v0.0.1'));
    writeFileSync(join(out, 'v0.0.1', 'index.html'), '<html></html>');
    expect(shareModels(out, 'v0.0.1')).toEqual({ models: 0, bytes: 0, added: 0, kept: [] });
    expect(existsSync(join(out, MODELS))).toBe(false);
  });
});
