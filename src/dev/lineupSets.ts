import { CLASSES, CLASS_IDS, MOB_BY_ID, RACES, RACE_IDS, classesOf, classFor, defaultRace, racesOf,
  type ClassId, type RaceId, type RaceSize, type Role } from '../game/data';
import { REALMS, REALM_DEFS, type RealmId } from '../game/geo';
import type { Entity, NpcRole } from '../game/types';
import { FOLK } from '../render/hero';

export type Subject = Pick<Entity, 'name' | 'kind' | 'realm' | 'cls' | 'race' | 'role' | 'mob' | 'scale'>;

function hero(cls: ClassId, race = defaultRace(CLASSES[cls].realm)): Subject {
  return { name: `${RACES[race].name} ${CLASSES[cls].name}`, kind: 'player', cls, race, realm: CLASSES[cls].realm, scale: 1 };
}

function monster(id: string, scale?: number): Subject {
  if (!Object.hasOwn(MOB_BY_ID, id)) throw new Error(`Unknown monster "${id}"`);
  const mob = MOB_BY_ID[id];
  return { name: mob.name, kind: 'mob', realm: -1, mob, scale: scale ?? mob.scale };
}

const roster = (realm: RealmId, race?: RaceId) => classesOf(realm).map(cls => hero(cls, race));
const monsters = (...ids: string[]) => ids.map(id => monster(id));
const brutes = ['troll', 'ogre', 'frost_giant', 'rime_jotun'];

function compare(size: RaceSize) {
  return REALMS.flatMap(realm => {
    const cls = classFor(realm, 'tank');
    const race = racesOf(realm).find(id => RACES[id].size === size)!;
    return [hero(cls), hero(cls, race)];
  });
}

// Match World.makeNpc, holding race constant so only the trade changes.
const trades: Record<NpcRole, Role> = {
  merchant: 'archer', healer: 'healer', teleporter: 'caster', gatekeeper: 'caster', captain: 'tank', taskmaster: 'tank',
};

function town(realm: RealmId): Subject[] {
  return (Object.keys(trades) as NpcRole[]).map(role => ({
    ...hero(classFor(realm, trades[role])), kind: 'npc', role, name: role,
  }));
}

const sets: Record<string, (realm: RealmId) => Subject[]> = {
  trolls: () => [hero('huskarl', 'rimeling'), hero('huskarl'), ...roster(2, 'troll')],
  troll1: () => [hero('huskarl'), hero('huskarl', 'troll'), monster('troll')],
  large: () => compare('large'),
  small: () => compare('small'),
  val: () => roster(0),
  eld: () => roster(1),
  hro: () => roster(2),
  singers: () => [hero('minstrel'), hero('warden'), hero('bard'), hero('ranger'), hero('skald'), hero('huskarl')],
  lords: () => [
    { ...hero('warden'), kind: 'guard', name: 'Guard' },
    ...REALMS.map(realm => ({
      ...hero(classFor(realm, 'tank')), kind: 'lord' as const, name: `${REALM_DEFS[realm].adjective} lord`, scale: 1.25,
    })),
  ],
  town,
  folk: () => monsters(...FOLK),
  brutes: () => [hero('huskarl'), ...monsters(...brutes)],
  brutes1: () => [...brutes, 'ghoul'].map(id => monster(id, 1)),
  undead: () => monsters('ghoul', 'skeleton', 'wight', 'ice_wraith', 'grave_caller', 'bone_piper'),
  beasts: () => monsters('grey_wolf', 'boar', 'bear', 'rat', 'spider', 'shore_crab'),
  forest: () => monsters('treant', 'spriggan', 'briar', 'grove_warden', 'sprite', 'wisp'),
};

function parseHero(value: string) {
  const [className, raceName, extra] = value.split('.');
  const cls = CLASS_IDS.find(id => id === className);
  const race = RACE_IDS.find(id => id === raceName);
  if (!cls || !race || extra !== undefined) throw new Error(`Expected class.race, got "${value}"`);
  return hero(cls, race);
}

export function lineup(query: URLSearchParams): Subject[] {
  const heroes = query.get('hero'), mobs = query.get('mob');
  if (heroes !== null) return heroes.split(',').map(parseHero);
  if (mobs !== null) return monsters(...mobs.split(','));
  const set = query.get('set') ?? 'brutes';
  if (!Object.hasOwn(sets, set)) throw new Error(`Unknown set "${set}". Choose from ${Object.keys(sets).join(', ')}`);
  const realm = REALMS.find(id => String(id) === (query.get('realm') ?? '0'));
  if (realm === undefined) throw new Error('Expected realm 0, 1 or 2');
  return sets[set](realm);
}
