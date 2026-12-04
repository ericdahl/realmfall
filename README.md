# Realmfall

A single-player realm-war RPG in 3D, in the browser. Pick one of three realms, level a hero in its homeland, then go out to the frontier, where the realms' AI warbands fight over seven keeps whether you're there or not. Three.js renders a procedural world with original animated GLB models for the player's hero, wolves and wild boars.

## Play

```sh
npm install
npm run dev        # http://localhost:5173
```

Play it online at <https://ericdahl.github.io/realmfall/>, published to GitHub Pages from `master`. `npm run build` writes the same static site to `dist/`. Desktop browsers with a keyboard and mouse are the target.

Every released version is still playable, exactly as it was released, at `/vX.Y.Z/` (such as <https://ericdahl.github.io/realmfall/v0.2.0/>), all listed with their notes at <https://ericdahl.github.io/realmfall/versions/>. An old version keeps its own heroes, apart from the current game's. `scripts/archive.mjs` builds them on each deploy (and with `--prs`, each open PR) from each `vX.Y.Z` tag's own source and lockfile, caching the builds so only new tags are built, and prefixes each one's localStorage keys with `realmfall@vX.Y.Z:`. Every open pull request from a branch of this repo is playable too, as a beta at `https://ericdahl.github.io/realmfall/pr/<number>/`, listed under **Betas** on the versions page with its own heroes: `.github/workflows/beta.yml` asks for a new Pages deploy whenever a PR is opened, pushed to, retitled or closed, and the beta goes away once the PR is merged or closed. PRs from forks never get a beta, since building one runs its code. To try it locally after `npm run build`: `node --experimental-strip-types scripts/archive.mjs`, then `npx vite preview --outDir dist`.

URL options: `?seed=N` builds a different world (default 7), `?fps` shows the frame rate, frame time, draw calls and triangles (also under Menu → Show frame rate), and `?autostart&class=<class>&realm=0|1|2&level=N` skips the title screen with a fresh hero (any class id, such as `warden` or `runecarver`; with `realm`, that realm's class of the same role).

## Controls

| | |
|---|---|
| Move | `W` `S` forward/back, `A` `D` strafe, `Q` `E` turn, `Space` face your target, `J` jump, `X` sprint on/off (or hold `Shift`), `Num Lock` or `R` auto-run |
| Camera | Right-drag turns you with the camera (then `Q`/`E` strafe too), left-drag looks around, both buttons run, wheel zooms |
| Target | Click, `Tab` for the nearest enemy, `Esc` to clear |
| Fight | `1`–`0` hotbar, `Z` or right-click an enemy to auto-attack, `G` healing draught, `V` power draught |
| Talk / use | `F` (NPCs, soldiers of your realm, and the banner inside a keep your realm holds) |
| Windows | `C` character, `I` backpack, `K` abilities and specialization (drag abilities to the hotbar), `L` realm abilities, `M` war map, `F1` help |

## The game

**Realms.** Valmora (meadows and stone, red), Eldwyn (deep forest, green) and Hroth (snow and fjords, blue) each have a town, a home region walled off from the others by mountains, and a gate fortress onto the shared frontier in the middle.

**Classes.** Each realm has its own six classes, one for each role:

| Role | Valmora | Eldwyn | Hroth |
|---|---|---|---|
| Tank (plate, shield, styles that chain) | Warden: Blades, Shields, Defence | Thornguard: Blades, Shields, Briar (thorns, roots) | Huskarl: Axes, Shields, Fury (Berserk, War Cry) |
| Archer (long draws any hit ruins) | Yeoman: Archery, Hunting, Survival | Ranger: Archery, Hunting, Glamour (dazzles, illusions) | Hunter: Archery, Hunting, Survival |
| Caster (hits hardest, mesmerizes, interrupted by any blow) | Wizard: Fire, Frost, Storm | Mistweaver: Light, Void (drains), Mana | Runecarver: Runes, Frost, Darkness (drains, dread) |
| Healer (heals, wakes the mesmerized, a stun, damage at range) | Cleric: Restoration, Smiting, Enhancement | Druid: Restoration, Nature, Enhancement | Seer: Restoration, Storm, Augury (haste, foresight) |
| Stealther (hides, opens from behind, daggers) | Cutthroat: Daggers, Shadows, Poisons | Shade: Daggers, Shadows, Night (blind, veils) | Nightwolf: Daggers, Shadows, Savagery (frenzy, pounce) |
| Singer (songs for the company, lullabies, wakes and interrupts) | Minstrel: Blades, Ballads, Guile (sour notes, amnesia) | Bard: Songs, Lullaby, Mending | Skald: Axes, Battlesongs, Warcries (shouts) |

**Specialization.** Each class has the three lines above. Each level brings 1.5 × that level in points; raising a line from n to n+1 costs n+1, and no line goes above your level. A line unlocks its abilities and sets their strength, so a level 20 hero can max one line and take another to 14, or spread out. Respec in the same window.

**Mesmerize.** Every caster learns one long hold in the line that has its root: Stillness (Wizard, Storm 6), Mistsleep (Mistweaver, Mana 6) and Nightmare (Runecarver, Darkness 7). A three-second cast leaves the target unable to move or act for 20 seconds, rising to 30 as the line does, and **any damage at all wakes it**, a bleed or a poison included. When it ends, however it ends, the target can’t be mesmerized again for a minute. Dungeon elites sleep half as long; lieutenants, bosses, named monsters and keep lords never do, and a target above your level may resist. A mesmerized enemy says so under its name and has z’s drifting up beside its head; a mesmerized hero sees the edges of the screen close in and a line saying how long is left. Companions and a warband you command leave it alone and hold their area attacks near it until you strike it yourself. Enemy casters do the same to you and yours: a healer’s Awaken (Restoration 6) wakes a realm-mate, the Purge realm ability works while mesmerized, Determination shortens it, and enemies leave a mesmerized hero asleep while anyone else is standing.

**Songs.** A song is a toggle: while it plays, the singer and every realm-mate within 25 m (companions, a warband you command, soldiers and other heroes) keep what it gives, and it fades a few seconds after it stops or you walk out of earshot. One song at a time; a stun or a mesmerize silences it. Striking one up plays a few notes on the realm’s instrument (lute, harp, or horn and drum), which the singer carries at the hip. Every song class has a **travel song** at level 1: 20% faster on foot, rising to 48% with its line. It drops off anyone who deals or takes damage and comes back six seconds later, and it doesn't add to sprinting, Fleet Foot or Charge: the fastest one applies. The other songs restore endurance or power, or add damage (the Skald's Song of Iron). The three classes differ in how they put enemies to sleep. The Bard has the long cast lullaby and Slumber Chorus for a whole pack, a little healing, and no weapon line. The Minstrel has an instant Sleeping Air on a 30-second recast, a sword, and Forgotten Face, which makes an enemy forget whom it was fighting. The Skald fights with an axe, has only the short Dirge around itself, and instead shouts spells down and wakes every friend in earshot at once.

**Stealth.** Stealthers can hide out of combat. A hidden enemy is invisible, off the minimap and untargetable until you come within its detect range: about 3.5 m at equal level, more if you out-level its Shadows line, and more again for other stealthers and keep guards. Attacking, casting or being hurt brings a stealther out; Ambush (from behind) and Garrote (a stun) only work from hiding, and Vanish hides even mid-fight.

**Realm abilities.** Realm points come from killing enemy soldiers, guards and lords, and from being near when your realm takes a keep. Each of the ten realm ranks has ten realm levels (shown as 3L4), and every realm level is a point to spend in the Realm window (`L`): passives in five levels (Toughness, Augmented stats, Mastery of Arms, Magery or Healing, Determination, Avoidance of Magic, Dodger, Long Wind) and actives for the hotbar (Purge, Ignore Pain, Charge, Raging Power).

**Dungeons and companions.** Each realm has a dungeon, levels 13–18, built for a group of four: Barrowdeep (Valmora's crypt), Rotheart Hollow (Eldwyn's sunken grove) and Hrimgard Deep (Hroth's ice caves). Their doors are marked on the war map. Each has packs of elite monsters that come as one, two lieutenants and a boss that calls adds and enrages; every visit starts fresh. The Captain in town hires up to three companions of your level and realm, any role: they follow you, fight what you fight, tank, heal and buff, get back up after a fight, and take a tenth of the coin.

**The Captain’s warning.** Ask the Captain in town for an optional first mission. Pick a companion, follow the gate road to the stone brazier and press F. Protect the wounded signal runner while the tinder is prepared, then press F again to light the beacon and bring the reserves up the road. If the runner falls, regroup at the brazier to retry.

**Levelling (1–20).** Monster camps get tougher the farther they are from town, and every monster's name is coloured by how it compares to you (grey, green, blue, yellow, orange, red, purple). Wolves call their packmates, brigands fight in gangs, bog sprites and mistcallers cast, trolls and treants slam, skeletons get back up, wisps burst, ice wraiths lurk unseen, grave callers mend their friends, ogres rush you, brigand chiefs fly into a rage, a few named monsters roam with better loot, and you can die. The Taskmaster pays for culling monsters and, from levels 3 to 10, for surveying the lookouts along the gate road (find the stake, stand still by it for three seconds, come back alive), the Merchant sells potions and gear of your level, and loot drops with up to three bonuses. Other heroes of your realm level in the same fields and chatter in region chat.

**The frontier.** Each realm sends warbands of six to nine soldiers out of its gate every minute or so. They pick a keep, gather outside it, batter down its gate and kill its lord to take it. A keep has a lord, a garrison that refills while it's quiet, and a gate that rebuilds itself; if a realm's keep is attacked, nearby warbands of that realm come to defend it. Keeps change hands on their own (a 20-minute headless run sees several captures). You can fight alongside your realm's warbands for realm points and realm rank, or talk to a soldier and **take command of the whole warband**: it follows you and attacks what you attack. Releasing in the frontier sends you to the nearest keep your realm holds, and the banner inside any keep your realm holds lets you travel between them.

**The Cinder Vault (16–20).** Highcrown opens a stair beside the owning realm’s frontier gate. Each realm’s stair leads to the same forge. Take the side passage for the Keeper of Coals, or press on past the Ash Sentinel to the Forge Regent. If Highcrown changes hands inside a run, the new owners can send a three-person patrol after you. Your group can finish the fight or return to the entrance and climb out with its loot. Falling in the vault returns you to your own stair outside.

Background ambience changes between towns, the three homelands, the frontier and each dungeon theme. It starts after your first click or key press, fades between locations, and goes quiet when the tab is hidden or you return to the title. Menu → **Mute sound** controls both ambience and effects. Your own footsteps tell grass, earth, stone, snow and water apart (`src/ui/footsteps.ts` decides when a foot lands and on what; `sfx.step` in `src/ui/audio.ts` is the sound). All audio is synthesized; the editable soundscape profiles and synthesis live in `src/ui/ambience.ts`.

Heroes save to the browser's local storage every ten seconds. The keeps don't: each visit starts the war fresh.

## Development

```sh
npm test           # Vitest: the realm war runs 20 minutes headless; combat and progression rules
npm run e2e        # Playwright smoke test: create a hero, travel to the frontier, open the map
npm run typecheck
```

Release notes live in `src/changelog.ts` and show in game (click the version on the title screen, or Menu → Release notes). With each version bump, add an entry at the top; `tests/changelog.test.ts` fails if it doesn't match `package.json`.

On a machine where Playwright's own browser isn't installed, point `PW_CHROMIUM` at a Chromium binary.

| Path | What |
|---|---|
| `src/game/` | The simulation, with no DOM: `geo.ts` (the map), `data.ts` (classes, races, abilities, monsters, curves), `specs.ts` (specialization lines, points, builds for computer heroes), `world.ts` (entities, movement, combat, rewards), `ai.ts` (monsters, soldiers, guards, adventurers, companions), `dungeon.ts` (dungeon rooms, routing and sight), `war.ts` (keeps, warbands, the war director), `spawn.ts` (populating a new world), `jetties.ts` (where the fishing jetties stand, so people can walk out on them), `survey.ts` (the Taskmaster's scouting contract: the lookouts on each gate road and the three still seconds at a stake) |
| `src/render/` | Three.js: terrain and its painted map, with paving, snow, packed earth and jointed, gullied rock whose relief is lit laid over it by the ground shader (`terrain.ts`, textures painted in `groundTex.ts`: fitted cobbles and slate, and Valmora's flags laid in courses), grass, flowers and reeds planted round the camera by biome and shoreline and leaned over by passing gusts (`grass.ts` plants them, `plants.ts` shapes them), trees with limbs and leaf sprays near the camera and, beyond, cheap instanced shapes that keep a few big sprays of the same leaves, and past 300 m a trunk and crown of two dozen triangles, all of a patch's baked into one mesh (`trees.ts` grows them: pines, oaks, birches, willows, poplars, blossom and maples; `leafTex.ts` paints their leaves and bark; `props.ts` plants them, each kind where it belongs, with Valmora's poplar rows and orchards), shade pooled under trees beyond the reach of the sun's shadow map, draped on the terrain's height grid by a vertex shader (`shade.ts`), a darker leaf-litter floor where the trees stand thick (`woods.ts`) with fallen logs and stumps on it (`deadwood.ts`), fenced fields of wheat, flax and hay outside each town, standing with a scarecrow or cut and stooked (`fields.ts` lays them out and builds what stands in them; the ground and the grass take their crop from it), keeps of coursed, weathered masonry laid by a shader (`keeps.ts` builds the stonework, `masonry.ts` courses it), houses, whose tiles, shingles, slates, limewash, boards and stone are painted in `surfaceTex.ts` and laid on by world position so nothing needs UVs (`surfaces.ts`), the fountain, moot stones and long fire at the heart of each square, wells, market stalls and what households leave outside, each built as a kit about its own foot and set down into the town's shared meshes (`furniture.ts`, from shapes in `shapes.ts`), procedural character rigs (merged per limb to keep draw calls down), race proportions and features for both sculpted and block-built people (`race.ts`), dungeon interiors cut from a grid of their rooms with torchlight that follows the hero (`dungeons.ts`), their doors outside, each a stone passage into a mound built of its dungeon's own stuff (`doorways.ts`), the realm gates, each a ring of marked standing stones round an arch of its realm's own make with a moving veil in it (`gates.ts`), the watchpost on each gate road, a drystone tower whose fire, sparks and smoke start when the hero lights it (`beacons.ts`), a lair at every monster camp by what lives there, built as the camera comes near, with trees and grass cleared round it (`lairs.ts`), the roadside, planned from the roads alone: milestones, fingerposts carved with the names they point to, causeway rails, carts and stakes (`wayside.ts`), the waterside: a jetty where the simulation plans one (`game/jetties.ts`, so people can walk out on it), a boat riding at each, lily pads, ice floes and rocks in the shallows (`waterside.ts`), what the war has left round the keeps: trodden mud (`churn.ts` says where; the terrain, the grass and the mud laid over them all ask it), mantlets, a ram, scaling ladders, a burnt engine, arrows, shields, standards and graves, each keep's built when the camera first comes near (`battlefield.ts`), a farmstead beside each realm's fields: a windmill of the realm's own build whose sails turn, a barn, ricks and a trodden yard that the trees and the grass keep out of (`farms.ts`), with a flock grazing round it that scatters when the hero runs at it, and hens in the yard (`flocks.ts`: two instanced meshes a herd, moved only near the camera), deer herds at the edge of the woods and hares in the open that look up at the hero and bolt from him (`wildlife.ts`: four draws for all of them), ducks in rafts on the lakes that paddle, up-end to feed and fly to other water when the hero runs at them (`waterfowl.ts`: three draws, and only the rafts near the camera), travellers' camps beside the roads with a tent in the realm's faded colours, a lean-to, a pot over the fire and a fire that burns at night, with a thread of smoke over it by day and sparks after dark (`roadCamps.ts`: one draw for the camps and two for their smoke and sparks, lit by the night lights), a path worn from every town door to its square and kitchen gardens dug behind the houses (`lanes.ts`: the worn earth painted on the ground, the rows and fences one mesh a town), the pennoned stake of a scouting contract (`stakes.ts`), ruins standing in the wild of every land, placed by the world's seed on level ground that the trees keep off: broken towers, roofless chapels, aqueduct arches, colonnades and a fallen colossus (`ruins.ts`), shipwrecks on the lake shores, stone circles on hilltops and burnt farmsteads in the frontier, one mesh each (`finds.ts`), waterfalls where a cliff drops into a lake or the sea, found from the shape of the land: white water down the face, foam and mist at its foot, and a roar close by; in Hroth they stand frozen instead, curtains of ice in columns hung with icicles, still and silent (`waterfalls.ts`: four draws for all of them), and procedural stone, ice and earth textures baked in a worker (`dungeonTexGen.ts`), a sky painted by one shader with clouds, sun, moon and stars (`sky.ts`), water that mirrors that sky and its clouds with a swell and a sun or moon path, all worked out in its own shader with no second render of the scene (`buildWater` in `terrain.ts`), lamps, lit windows and braziers after dark, with a few real lights that follow the hero from flame to flame (`nightLights.ts`), haze that lies in the valleys and thins with height, swapped in for three's fog so every material takes it (`haze.ts`), hit sparks, swing arcs and what feet kick up, thrown from one pool of motes (`impact.ts`), the footprints walkers leave in snow and on the wet strand (`tracks.ts`), spell bolts shaped by their school, area bursts laid on the ground, blessings, the level-up pillar and arrows, each a function of how far through it is (`spellFx.ts`), the flourishes of instant abilities: a bash's stars, a shout's rings, a leap's streak, a sweep, smoke where a rogue vanished, and tinted arcs for sword styles (`abilityFx.ts`), what a spell leaves on its victim: ward shells, stars round a stunned head, embers and drips, and rings at slowed feet, three draws for everyone (`statusFx.ts`), hearth smoke, wheeling birds, butterflies, fireflies, snowfall, rain, falling leaves and drifting seeds, each one draw that the graphics card animates (`life.ts`), smoke and fire over a keep that is being fought for or has just fallen, told by the war's own clock and seen from 900 m (`siegeSmoke.ts`: two draws, none while all is quiet), with rain showers, thunderstorms, rainbows and dawn mist scheduled on the world's clock (`weather.ts`), day and night, effects, nameplates that grow far off and shrink close to the camera (`plates.ts`), and a governor that draws fewer pixels when frames come slowly (`governor.ts`) |
| `src/ui/` | DOM HUD, windows, title screen, controls, a camera that stays on the hero's side of walls, towers and houses (`sight.ts` asks the simulation what is solid and how tall), canvas-drawn icons, synthesized sound, saves |

The simulation runs at a fixed 20 ticks a second, and `World.run(seconds)` runs it as fast as it can, which is how the tests play out the war.

### Model artwork

Player models use Blender source in `art/` and original costume atlases in `art/textures/`. Profiles in each script fit the front, back and side views to a skinned mesh. Equipment attaches to the appropriate bones. The humanoid rig in `art/lib/humanoid.py` animates the legs and upper body separately, so a character can attack or cast while running.

| Player model | Blender source | Game asset |
| --- | --- | --- |
| Valmora’s Warden | `art/keep_warden.py` | `src/assets/keep-warden.glb` |
| Eldwyn’s Mistweaver | `art/mistweaver.py` | `src/assets/mistweaver.glb` |
| Hroth’s Hunter | `art/hunter.py` | `src/assets/hunter.glb` |
| Valmora’s Cleric | `art/cleric.py` | `src/assets/cleric.glb` |
| Valmora’s Yeoman | `art/yeoman.py` | `src/assets/yeoman.glb` |
| Hroth’s Huskarl | `art/huskarl.py` | `src/assets/huskarl.glb` |
| Valmora’s Wizard | `art/wizard.py` | `src/assets/wizard.glb` |
| Eldwyn’s Druid | `art/druid.py` | `src/assets/druid.glb` |
| Valmora’s Cutthroat | `art/cutthroat.py` | `src/assets/cutthroat.glb` |
| Eldwyn’s Thornguard | `art/thornguard.py` | `src/assets/thornguard.glb` |
| Eldwyn’s Ranger | `art/ranger.py` | `src/assets/ranger.glb` |
| Hroth’s Runecarver | `art/runecarver.py` | `src/assets/runecarver.glb` |
| Hroth’s Nightwolf | `art/nightwolf.py` | `src/assets/nightwolf.glb` |
| Hroth’s Seer | `art/seer.py` | `src/assets/seer.glb` |
| Eldwyn’s Shade | `art/shade.py` | `src/assets/shade.glb` |

`art/hero.py` exports the shared humanoid model, `src/assets/hero.glb`, with toggleable gear and realm dyes.

Creature models: `art/wolf.py` makes `timber-wolf.glb`, `art/boar.py` `wild-boar.glb`, `art/bear.py` `moss-bear.glb`, `art/rat.py` `river-rat.glb` `art/spider.py` `cave-spider.glb` and `art/ice_crawler.py` `ice-crawler.glb` (both share the rig and clips in `art/lib/arachnid.py`), `art/crab.py` `shore-crab.glb` `art/wisp.py` `will-o-wisp.glb` `art/sprite.py` `bog-sprite.glb` `art/wraith.py` `ice-wraith.glb` `art/harpy.py` `storm-harpy.glb` `art/treant.py` `treant.glb` (the treant and the spriggan), `art/rotheart.py` `rotheart.glb` (the split-trunk boss, with the same root legs and slam rig), and `art/troll.py`, `art/ogre.py` and `art/giant.py` `frost-troll.glb`, `hill-ogre.glb` and `frost-giant.glb`, which share the hulking body in `art/lib/brute.py` (as does `art/ghoul.py`, `ghoul.glb`), and `art/skeleton.py` and `art/wight.py` `skeleton.glb` and `barrow-wight.glb`, from the armed skeleton in `art/lib/bones.py`. Newer creature scripts share the builder in `art/lib/beast.py`. `src/render/creatures.ts` maps a monster's `variant` to its model. Characters and creatures use the procedural rigs in `src/render/models.ts` while their model loads or if it fails to load. Edit the relevant script, then export with Blender 4.3.2 from the repository root:

```sh
blender -b --factory-startup --python-exit-code 1 -P art/boar.py
```

Commit the script and its updated GLB together. The game and its ordinary builds use the checked-in GLBs. The **Check art assets** CI job rebuilds every script with Debian 13’s `4.3.2+dfsg-2` Blender package and compares each export with the committed file byte for byte. Blender's official 4.3.2 build is fine for previewing changes, but its exports differ by a few bytes.

If that exact Blender is unavailable, push the script change to your PR. In the **Check art assets** run for that commit, download the **rebuilt-art** artifact, copy its GLBs into `src/assets/` and commit them. CI publishes the files before comparing them, so a run that reports a mismatch still provides the exact exports.
