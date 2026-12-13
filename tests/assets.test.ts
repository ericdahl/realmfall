import { describe, expect, it } from 'vitest';
import { BOSSES, MOBS } from '../src/game/data';
import { CREATURES } from '../src/render/creatures';
import { FOLK, GEAR } from '../src/render/hero';

const models = import.meta.glob<string>('../src/assets/*.glb', { query: '?inline', import: 'default', eager: true });
const scripts = import.meta.glob<string>('../art/*.py', { query: '?raw', import: 'default', eager: true });
const fileOf = (path: string) => path.split('/').pop()!.split('?')[0];
const heroClips = ['Aim', 'Cast', 'Die', 'Idle', 'Run', 'Shoot', 'Swing'];

/** A GLB's size and its JSON chunk: scenes, materials, skins and animations. */
function gltf(file: string) {
  const inline = Object.entries(models).find(([path]) => fileOf(path) === file)?.[1];
  if (!inline) throw new Error(`No model ${file} in src/assets`);
  const bytes = Uint8Array.from(atob(inline.split(',')[1]), (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  expect(view.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
  return { size: bytes.length, json };
}

describe('creature models', () => {
  for (const [variant, def] of Object.entries(CREATURES)) {
    it(`${variant} has the clips and dyeable materials the renderer uses`, () => {
      const { json } = gltf(fileOf(def.url));
      expect(json.animations.map((a: { name: string }) => a.name).sort()).toEqual(variant === 'wolf' ? ['Bite', 'Fall', 'Howl', 'Idle', 'Stride'] : ['Bite', 'Fall', 'Idle', 'Stride']);
      const materials = json.materials.map((m: { name: string }) => m.name);
      for (const name of Object.keys(def.tints)) expect(materials).toContain(name);
      expect(json.skins).toHaveLength(1);
      expect([...MOBS, ...Object.values(BOSSES)].some((m) => m.variant === variant)).toBe(true);
    });
  }

  it('the Rotheart has a separate heartwood surface and two roots that can open', () => {
    const { json } = gltf('rotheart.glb');
    const joints = json.skins[0].joints.map((i: number) => json.nodes[i].name);
    expect(joints).toEqual(expect.arrayContaining(['LeftLip', 'RightLip', 'Jaw', 'LegNear0']));
    expect(json.materials.map((m: { name: string }) => m.name)).toContain('Heartwood');
    expect(BOSSES.the_rotheart.variant).toBe('rotheart');
    for (const id of ['spriggan', 'treant']) expect(MOBS.find(m => m.id === id)?.variant).toBe('treant');
  });

  it('the grove warden has its own model, with a glowing hollow and the walking trees\' rig', () => {
    const { json } = gltf('grove-warden.glb');
    const joints = json.skins[0].joints.map((i: number) => json.nodes[i].name);
    expect(joints).toEqual(expect.arrayContaining(['Body', 'Chest', 'Head', 'Jaw', 'ArmNear', 'LegNear0', 'LegFar1']));
    expect(json.materials.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(['Bark', 'Leaf', 'Eyes', 'Ward']));
    expect(CREATURES.grove_warden.glow).toMatchObject({ Ward: expect.any(Number), Eyes: expect.any(Number) });
    expect(MOBS.find((m) => m.id === 'grove_warden')?.variant).toBe('grove_warden');
  });

  for (const variant of ['troll', 'ogre', 'giant', 'rime_jotun', 'ghoul']) {
    it(`${variant} keeps the brute rig and materials under 800 kB`, () => {
      const { size, json } = gltf(fileOf(CREATURES[variant].url));
      expect(size).toBeLessThan(800_000);
      const joints = json.skins[0].joints.map((i: number) => json.nodes[i].name);
      expect(joints).toEqual(expect.arrayContaining([
        'Body', 'Chest', 'Head', 'Jaw', 'ArmNear0', 'ArmNear1', 'ArmFar0', 'ArmFar1',
        'LegNear0', 'LegNear1', 'LegFar0', 'LegFar1',
      ]));
      expect(json.materials.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(['Skin', 'Cloth', 'Markings']));
    });
  }

  it('the rime jotun has its own model: the brute body with ice, icicles and horns of its own', () => {
    const { json } = gltf('rime-jotun.glb');
    const joints = json.skins[0].joints.map((i: number) => json.nodes[i].name);
    expect(joints).toEqual(expect.arrayContaining(['Body', 'Chest', 'Head', 'Jaw', 'LegNear0', 'ArmFar1']));
    expect(json.materials.map((m: { name: string }) => m.name)).toEqual(expect.arrayContaining(['Skin', 'Cloth', 'Ice']));
    expect(MOBS.find((m) => m.id === 'rime_jotun')?.variant).toBe('rime_jotun');
    // the frost giant keeps its own
    expect(MOBS.find((m) => m.id === 'frost_giant')?.variant).toBe('giant');
  });

  it('every humanoid monster has a sculpted body, and folk wear costume pieces the hero model carries', () => {
    const sculpted = new Set(Object.keys(CREATURES));
    for (const m of MOBS.filter((m) => m.shape === 'humanoid')) {
      expect(FOLK.has(m.id) || (m.variant !== undefined && sculpted.has(m.variant)), m.id).toBe(true);
    }
    for (const id of FOLK) {
      const wear = MOBS.find((m) => m.id === id)?.look?.wear ?? [];
      expect(wear.length, id).toBeGreaterThan(0);
      for (const piece of wear) expect(GEAR as readonly string[]).toContain(piece);
    }
  });

  it('the hero has every clip and piece of gear the renderer uses', () => {
    const { json } = gltf('hero.glb');
    expect(json.animations.map((a: { name: string }) => a.name).sort()).toEqual(heroClips);
    const nodes = json.nodes.map((n: { name: string }) => n.name);
    for (const name of [...GEAR, 'Body', 'Hips', 'Hand_R', 'UpperArm_R']) expect(nodes).toContain(name);
    const materials = json.materials.map((m: { name: string }) => m.name);
    for (const name of ['Armor', 'ArmorDark', 'Trim', 'Skin', 'Hair', 'Hood', 'Hat', 'Cape', 'Gem']) expect(materials).toContain(name);
    expect(json.skins).toHaveLength(1);
  });

  it('the Keep Warden has separate skinned armour and bone-mounted equipment', () => {
    const { json } = gltf('keep-warden.glb');
    expect(json.animations.map((a: { name: string }) => a.name).sort()).toEqual([...heroClips, 'PolearmGuard', 'Sweep'].sort());
    const node = (name: string) => json.nodes.find((n: { name: string }) => n.name === name);
    for (const name of ['Body', 'Harness', 'Tabard']) expect(node(name).skin).toEqual(expect.any(Number));
    for (const [name, parent] of [['Sallet', 'Head'], ['Sword', 'Hand_R'], ['Halberd', 'Hand_R'], ['Shield', 'Forearm_L']]) {
      expect(node(parent).children.map((i: number) => json.nodes[i].name)).toContain(name);
    }
  });

  it('the Mistweaver has a skinned robe and a staff attached to the casting hand', () => {
    const { json } = gltf('mistweaver.glb');
    const node = (name: string) => json.nodes.find((n: { name: string }) => n.name === name);
    expect(json.animations.map((a: { name: string }) => a.name).sort()).toEqual(heroClips);
    for (const name of ['Robe', 'Mantle', 'Body']) expect(node(name).skin).toEqual(expect.any(Number));
    expect(node('Hand_R').children).toContain(json.nodes.indexOf(node('Staff')));
    expect(node('Head').children).toContain(json.nodes.indexOf(node('PilgrimHood')));
  });

  it.each([
    ['hunter', 'WoolCap', 'Hand_L', 'Bow'],
    ['cleric', 'LinenCoif', 'Hand_R', 'Mace'],
    ['yeoman', 'FeatheredBycocket', 'Hand_L', 'Bow'],
    ['huskarl', 'NasalHelm', 'Hand_R', 'Axe'],
    ['wizard', 'ScholarsCap', 'Hand_R', 'Staff'],
    ['druid', 'BraidedHead', 'Hand_R', 'Staff'],
    ['cutthroat', 'NightCap', 'Hand_R', 'Dagger'],
    ['thornguard', 'KettleHelm', 'Hand_R', 'Sword'],
    ['ranger', 'SageHood', 'Hand_L', 'Bow'],
    ['runecarver', 'FeltCap', 'Hand_R', 'Staff'],
    ['nightwolf', 'WolfCowl', 'Hand_R', 'Dagger'],
    ['seer', 'WovenHeadwrap', 'Hand_R', 'Mace'],
    ['shade', 'LichenHood', 'Hand_R', 'Dagger'],
    ['minstrel', 'FeatheredCap', 'Hand_R', 'Sword'],
    ['bard', 'OakLeafHood', 'Hand_R', 'Staff'],
    ['skald', 'BraidedBeard', 'Hand_R', 'Axe'],
  ])('%s has its headgear, weapon attachment and animation clips', (model, head, joint, gear) => {
    const { json } = gltf(`${model}.glb`);
    const nodes = json.nodes as { name: string; children?: number[] }[];
    const index = (name: string) => nodes.findIndex(node => node.name === name);
    expect(nodes[index('Head')].children).toContain(index(head));
    expect(nodes[index(joint)].children).toContain(index(gear));
    const clips = [...heroClips];
    if (model === 'thornguard') clips.push('Thrust');
    if (model === 'huskarl') {
      clips.push('HeavyGuard', 'DiagonalCut', 'OverheadChop');
      for (const weapon of ['Greatsword', 'Greataxe']) expect(nodes[index(joint)].children).toContain(index(weapon));
    }
    if (model === 'thornguard') expect(nodes[index(joint)].children).toContain(index('Spear'));
    expect(json.animations.map((clip: { name: string }) => clip.name).sort()).toEqual(clips.sort());
  });

  it('every model in src/assets is built by a script in art/ and stays small', () => {
    const built = Object.entries(scripts).map(([path, source]) => source.match(/'src\/assets\/([\w-]+\.glb)'/)?.[1] ?? `${fileOf(path)} builds nothing`);
    expect(Object.keys(models).map(fileOf).sort()).toEqual(built.sort());
    // The hero GLB carries every hero's gear and the humanoid monsters' costumes; creatures come in packs.
    const budgets: Record<string, number> = { 'hero.glb': 1_600_000, 'wild-boar.glb': 400_000, 'timber-wolf.glb': 400_000 };
    for (const file of built) expect(gltf(file).size, file).toBeLessThan(budgets[file] ?? 800_000);
  });
});
