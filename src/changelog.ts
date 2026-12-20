/**
 * Release notes shown in game (click the version on the title screen).
 * Add an entry at the top with every version bump; tests/changelog.test.ts checks it matches package.json.
 * Write for players: what they will see, not what changed in the code.
 */
export interface Release { version: string; date: string; title: string; notes: string[] }

export const CHANGELOG: Release[] = [
  {
    version: '0.311.0',
    date: '2026-12-20',
    title: 'Light on the frontier',
    notes: [
      'Watch for firelight and brief sparks over distant battles. Larger fights light up more ground. Like the crossed swords on the map, the glow can linger after a fight ends.',
    ],
  },
  {
    version: '0.310.0',
    date: '2026-12-20',
    title: 'Look to the sky',
    notes: [
      'On rare clear nights, meteors streak across the sky or the northern lights unfurl in Hroth. On some mornings, banks of fog fill the valleys.',
      'Every so often the sun slips behind a dark disc and a golden ring lights the sky.',
    ],
  },
  {
    version: '0.309.0',
    date: '2026-12-20',
    title: 'An echo in the void',
    notes: [
      'Void spells draw in a breath as you cast. A hit lands with a hollow thump and a short echo that pulls back in. Oblivion hits deeper and echoes twice.',
    ],
  },
  {
    version: '0.308.0',
    date: '2026-12-20',
    title: 'A shaggier moss bear',
    notes: [
      'Moss grows in uneven tufts over the bear’s shoulders and back, with smaller patches on its flanks and head.',
    ],
  },
  {
    version: '0.307.0',
    date: '2026-12-20',
    title: 'Rival Expeditions',
    notes: [
      'A third Heroic challenge, Rival Expeditions, now takes its turn at the home dungeons’ doors. Take it and two small parties of heroes, one from each enemy realm, come into the dungeon after you by ways of their own: the first after forty seconds, the second a minute later. The chat tells you when each comes in, and when you are close enough to hear one you cannot see.',
      'Each party walks its own round of rooms, back and forth, and fights whoever it sees of your party or the other expedition. The dungeon’s monsters and they leave each other be, so they never clear the way for you or take the boss.',
      'Only one takes your party on at a time, never while you are fighting the dungeon’s monsters, and never in the hall you came in by or the boss’s chamber, so after a wipe you come back somewhere safe. Out of its sight for a few seconds, or led too far, it gives up and leaves you be for a while; strike it first and it fights back at once.',
      'Beaten down, a party falls back to the far end of its round and leaves the dungeon for good, and the other lets it go. They carry nothing worth having: no experience, coin, loot or realm points. The boss pays out as Heroic always does.',
      'Someone who comes to a stop in one of a few narrow dungeon doorways now walks on from it, instead of shuffling back and forth there.',
    ],
  },
  {
    version: '0.306.0',
    date: '2026-12-20',
    title: 'Faces in the rival company',
    notes: [
      'The people of an enemy realm’s named company are now each known to you for good. Whoever deals you the killing blow is remembered by name, and so is each of them who falls with your company having a hand in it, whoever strikes last. They come back with the company at the level they had, however many levels you have gained since.',
      'Someone you have met before shows a detail to know them by, such as a red plume, a scarred brow or a wolf-pelt mantle, and no two in a company alike: on their nameplate beside their company’s name, and on a line of its own in your target frame with how often each of you has had the better of the other.',
      'The Rivals section of the war map now lists each of them you have met: how often they have killed you, how often they have fallen to you, and when and where you last met. A little after the captain has had a word, one of them you have met, if they are in plain sight, says something about last time.',
      'Bring down someone who has killed you twice or more and you earn a title, Settler of Scores, shown on your character sheet. It is the only reward: no extra realm points or loot, and the company’s own streak and rewards are as they were.',
    ],
  },
  {
    version: '0.305.0',
    date: '2026-12-20',
    title: 'The practice yard',
    notes: [
      'Each town’s Captain now offers the practice yard: the Drill Hall under the barracks, with a practice target that never fights back or falls, and a wounded recruit beside it to heal.',
      'Set the target two levels below you, at your level, or two or four above; with no armour, its usual armour or twice that; taking spells as they come or shrugging off a quarter or half of their damage; and standing still, turning slowly or casting a spell every six seconds for you to break off.',
      'Start a 30-second sample to count what you do: the skills you set going, how many blows and spells landed, missed or were resisted, your damage and healing a second, the casts you broke and the skills refused for want of power or endurance. Reset puts you back on your mark, whole and rested with every cooldown over. The same moves give the same sample, so two weapons or two openings can be set side by side.',
      'It is only practice, on a copy of you, and clearly marked so. Nothing done or used there is kept: no experience, coin or loot, and your company waits upstairs. Leave by the stair, the Leave button or the Menu, and you come back as you went down, cooldowns and all.',
    ],
  },
  {
    version: '0.304.0',
    date: '2026-12-20',
    title: 'Companions remember',
    notes: [
      'Companions now remember what they went through with you: each dungeon boss brought down together, each dungeon cleared on Heroic, the first keep your realm took with them by, and ten, fifty and a hundred fights at your side against something more than an easy kill. The chat says who will remember it.',
      'The Captain’s list names each companion’s latest memories (hover for all of them), and so does the hover on their frame. A companion with three or more wears a gold rim on their badge.',
      'Come back into a dungeon with someone who remembers it, and they say so.',
      'Memories change nothing in a fight, in the loot or in the wages. Dismissing someone is for good, and they take their memories with them: the Captain now asks twice before you send away anyone who has earned a name, a trait or a memory.',
    ],
  },
  {
    version: '0.303.0',
    date: '2026-12-20',
    title: 'Adventurers travel in parties',
    notes: [
      'Some of the adventurers out levelling in each homeland now go about together: a pair in the middle country and a trio farther out. They walk side by side, and when the one leading picks a fight the others join in.',
      'After a fight a party stops to mend, at the roadside when there is a quiet spot near by. When one of them is in a bad way, the leader calls “Fall back!” and they make for town together, then rest before going on.',
      'If the leader falls, the strongest of the rest leads, and those who fell walk back out of town to find their party. One cut off from the others goes on alone. A world boss’s call still sends each of them on their own.',
      'Target one of them to see whose party they are in. No more adventurers are out than before, at the same levels, and a party leaves monsters far below it alone unless they come at it.',
    ],
  },
  {
    version: '0.302.0',
    date: '2026-12-20',
    title: 'Heroic challenges: Spiteful Dead',
    notes: [
      'A second Heroic challenge, Spiteful Dead, can now be offered at the doors of Barrowdeep, Rotheart and Hrimgard. One monster in most packs is spiteful, and its name and target frame say so.',
      'Where a spiteful monster falls, the ground around it is marked for a second and a half, then hurts whoever of the party stands in it, three times, a second apart. Step out, or finish it away from your friends. Monsters and the floor below a ledge are not hurt.',
      'Companions step out of spiteful ground on their own. A healer finishes the heal it has begun first if it can still get out in time.',
      'Spite never marks the ground at the entrance, the way out, a doorway or a narrow corridor, and no more than three patches are marked at once; when a monster falls where its spite can find no ground, the log says so.',
    ],
  },
  {
    version: '0.301.0',
    date: '2026-12-20',
    title: 'Heroic challenges: Restless Dead',
    notes: [
      'At level 20, the doors of Barrowdeep, Rotheart and Hrimgard offer a third way in: Heroic with a challenge, one more rule to take on. The door says what it is, how to beat it, and until which day it is offered. Every three days of play it may change.',
      'The first challenge is Restless Dead. One monster in most packs is restless, and its name says so. When it falls its grave heaves for four seconds: stand on it for one unbroken second, you or a companion, and it stays shut. If no one does, it climbs out at a third of its health and is worth nothing the second time.',
      'Companions go to a restless grave on their own, as they do to the Barrow King’s, unless a blow is marked over it. A healer finishes the heal it has begun first. One you have just called on for help answers you first and leaves the grave to another, and if you call on one already holding a grave, the chat says so.',
      'The challenge’s name is shown on the minimap and in the zone banner while you are inside. Loot is Heroic’s, and plain Heroic is unchanged.',
    ],
  },
  {
    version: '0.300.0',
    date: '2026-12-20',
    title: 'Call on your companions',
    notes: [
      'Three buttons under your companions’ frames ask the company for one thing: Heal (Shift+H), Interrupt (Shift+I) and Protect (Shift+P). Each says under it whom it would be for: the friend you have selected or you, or for Interrupt the casting enemy you have selected or the nearest one casting.',
      'Hover a button to see who would answer and with what, or why no one can. The one who can start soonest answers, with a skill they already have, at its usual cost. A heal, a ward or a hold already under way is never broken off for it.',
      'The chat says what happens: “Coriel will heal you with Mend.”, then the heal, or why it didn’t come, such as “Lorard’s Shield Bash is ready in 12 s.” If the healer is already mending you, that Mend is the answer. Asking again while one is on it changes nothing.',
      'Companions keep their stance and their orders, and still get out of a boss’s marked ground first. H, I, B and P still do what they always did.',
    ],
  },
  {
    version: '0.299.0',
    date: '2026-12-20',
    title: 'Read the chronicle of the war',
    notes: [
      'The war map (M) has a Chronicle tab: a short history of the war in this world, newest first, a section for each campaign. It names each keep taken, each crown that fell, and each world boss slain, with the day it happened.',
      'Where you had a part, it says so, and only what you really did: “You helped breach the gate. You were there when it fell.” The Yours filter shows only those.',
      'Keeps that changed hands while nobody was playing are written as reports heard on your return. The chronicle is kept with this world’s war and goes with it when you export and import. Starting the war afresh clears it.',
    ],
  },
  {
    version: '0.298.0',
    date: '2026-12-20',
    title: 'Keep a bestiary',
    notes: [
      'A Bestiary (N, or the new button beside Help) lists each kind of creature you have met: the region and the day you first saw it, how many you and your party have killed, and each move you have watched it make, with a short note on what to do about it.',
      'Search it by name, or show only the creatures of one region, or those you have or haven’t defeated yet. A line in the chat tells you when a new kind goes in.',
      'A creature counts as met only once you have actually seen it, close and in plain sight. A boss you have only heard of, or a lurker still hidden, stays out until it shows itself.',
      'Each hero keeps their own book, saved with them. Heroes from before this version start with an empty one.',
    ],
  },
  {
    version: '0.297.0',
    date: '2026-12-20',
    title: 'Size and arrange the HUD',
    notes: [
      'Edit HUD in the Menu lets you make the whole HUD bigger or smaller, from 80% to 150%, and drag your frame (the party comes with it), the target, the chat, the hotbar, the map and the buttons wherever you like. Frames snap to the edges, the centre and each other, and the arrow keys move one you have picked.',
      'Apply keeps the layout and Cancel or Esc leaves it as it was. If two groups end up on top of each other, the editor names them so you can drag them apart or make the HUD smaller.',
      'Reset HUD layout in the Menu puts everything back where it starts, at 100%. The layout is saved in this browser and stays on screen when the window changes size.',
    ],
  },
  {
    version: '0.296.0',
    date: '2026-12-20',
    title: 'Save your builds',
    notes: [
      'The Abilities window (K) has a new Builds section with three places. Each keeps a named set of specialization lines and the hotbar to go with them. Save current keeps what you have now, Save here writes over a place, and × forgets one.',
      'Use shows what a switch would do before it does anything: the lines that change, whether it costs a respec and how much, the points it uses and leaves, and what you learn and forget. Switch does it and Cancel doesn’t.',
      'Changing only the hotbar is free. Changing a line is a respec and costs one, once, and your free respec counts as usual. A build you can’t have right now, in a fight or without the money, changes nothing and says why.',
      'Builds are saved with your hero and go with them when you export and import. A new hero starts with their current build in the first place.',
    ],
  },
  {
    version: '0.295.0',
    date: '2026-12-20',
    title: 'Set combat, ambience and voices apart',
    notes: [
      'The Menu’s Music slider is now a Volume group of four: Music, Combat, Ambience and Voices. Each shows its level, and the ▶ beside Combat, Ambience and Voices plays a short sample at that level.',
      'Combat is blows, spells and impacts. Ambience is footsteps, wind, weather, water and the sounds of each place. Voices are war cries and creatures’ calls.',
      'Clicks, rewards and the warning of a blow on its way play whatever the sliders say, so turning combat down can’t hide a warning. Only Mute silences them.',
      'At full, everything sounds as it did. Each slider is saved with your settings and stays where you left it through Mute.',
    ],
  },
  {
    version: '0.294.0',
    date: '2026-12-20',
    title: 'Take a clean screenshot',
    notes: [
      'Press P, or choose Screenshot mode in the Menu, to hide the HUD, every window, nameplates and the target ring. Press P or Esc to bring them all back as they were.',
      'While it is on, drag and the wheel turn and zoom the camera as ever, WASD or the arrows shift the view a little way from your hero, Q and E lower or raise it, and [ and ] change the lens.',
      'The world doesn’t stop. It won’t start in a fight, and it ends by itself, saying why, if you are hit or danger comes close. The Menu can change its key to F9, F8 or `.',
    ],
  },
  {
    version: '0.293.0',
    date: '2026-12-20',
    title: 'See how long a style stays open',
    notes: [
      'After you parry, block or evade, a reactive style such as Riposte or Shield Slam gets a rim on its hotbar slot that drains as its 5 seconds run out, with the seconds left on it.',
      'In a chain such as Slash, Backhand, Executioner, the next link counts down to your next swing. With auto-attack off it waits, and its tooltip says so.',
      'Land a chain’s last link and “Chain complete!” rises over your target. A finisher that is parried, blocked or evaded doesn’t count.',
    ],
  },
  {
    version: '0.292.0',
    date: '2026-12-20',
    title: 'See the casts you break',
    notes: [
      'When you break an enemy’s cast, its bar on the target frame stays a moment where it broke, marked Interrupted with the spell’s name.',
      'An Interrupted! floater rises over the caster, the chat says whose spell you broke, and a short dry crack plays in place of the usual fizzle.',
      'Only your own interrupts get this. A blow that kills the caster ends its cast without counting as an interrupt, and a caster you can’t see is broken without a word.',
    ],
  },
  {
    version: '0.291.0',
    date: '2026-12-20',
    title: 'See how the last fight went',
    notes: [
      'The combat log has a new Last fight tab. Once a fight has been quiet for 8 seconds it shows how long it lasted, how many foes fell, and what your party dealt, took and healed in all.',
      'Under that is a row for you and, in the Party section, one for each companion: damage dealt and taken, healing and what their wards soaked, casts they broke, blows they turned, and whether they fell.',
      'Only what landed counts: overkill, overhealing and misses are left out. A ward counts for whoever raised it, and a broken cast for whoever broke it.',
      'A wipe, a release or travel ends the fight at once. While the next fight is under way, the tab says so and keeps the last one.',
    ],
  },
  {
    version: '0.290.0',
    date: '2026-12-20',
    title: 'Know before you wake a sleeper',
    notes: [
      'A hotbar skill that would hit a mesmerized enemy now shows a cracked moon and how many it would wake. Its tooltip names them.',
      'Blasts count only the sleepers inside their real circle, from you or from your target, and follow you as you move. Spells that do no harm, and sleepers you can’t see, are left out.',
      'A sleeper a bleed or burn is already waking is named apart, and the target frame says when a bleed will wake the one you have selected.',
      'Nothing asks you to confirm: the skill still goes off when you press it.',
    ],
  },
  {
    version: '0.289.0',
    date: '2026-12-20',
    title: 'Compare gear by what it changes',
    notes: [
      'Selecting a piece in your backpack, or hovering one a merchant sells, now shows what wearing it instead would change: health, power, what a 100-point blow leaves after your armour, block, parry and evade, time between attacks and what one lands, and a known skill’s damage or heal.',
      'Each line says whether it is better or worse. Special effects a piece brings, or would take off, are listed on their own.',
      'Gear you can’t wear says why instead. Looking never puts anything on.',
    ],
  },
  {
    version: '0.288.0',
    date: '2026-12-20',
    title: 'See what a skill does for your hero',
    notes: [
      'Skill tooltips now give your own numbers: what a normal hit deals or a heal restores, what a bleed, burn or heal over time does each second and in all, how long a mesmerize holds, and your cast time after haste.',
      'In the Abilities window, a skill’s tooltip also shows what the next rank in its line would change, and how many points it costs.',
      'The numbers come from the same sums the game uses. They are before the target’s armour and level, and a critical hit does half again.',
    ],
  },
  {
    version: '0.287.0',
    date: '2026-12-20',
    title: 'See heals on their way',
    notes: [
      'While someone casts a heal, the health bar it will land on shows the healing on its way as a hatched stretch past the current health, marked “+N incoming”.',
      'It shows on your own bar and your companions’, whoever is casting, and two heals on one person never run past a full bar.',
      'The mark goes the moment the heal is interrupted, cancelled or lands; your real health only moves when it lands.',
    ],
  },
  {
    version: '0.286.0',
    date: '2026-12-20',
    title: 'See what a piece does for each companion',
    notes: [
      'Pick a piece in your backpack and the Give list now shows each companion who can use it what it would change for them: health, power and stats, up or down against what they carry now.',
      'Each row says what they carry in that place, and whether it comes back to your backpack or a space comes free.',
      'Nothing moves until you press Give beside the companion you choose.',
      'With a full purse and upgrades waiting, the backpack’s Sort controls move onto a line of their own instead of running off the edge.',
    ],
  },
  {
    version: '0.285.0',
    date: '2026-12-20',
    title: 'Sort the backpack your way',
    notes: [
      'The backpack’s Sort button now asks what to put first: upgrades (as before), slot, rarity or level.',
      'Tick Auto and the backpack stays sorted that way: new loot, purchases and sales take their place as they come. It waits while your pointer is over the tiles, so nothing moves under your click.',
      'Your choice is remembered in this browser for every hero.',
    ],
  },
  {
    version: '0.284.0',
    date: '2026-12-20',
    title: 'Know when you have the angle',
    notes: [
      'Ambush, Flank Cut and the other styles that need an angle now show a small green mark on their hotbar slot the moment they will land: a chevron at your target’s back for the ones that need you behind, and at its side for the flank.',
      'Hover the slot and it says why: you are behind your target, at its side or back, or your target is busy fighting someone else.',
      'The chevron shows only when everything else is ready too. If something still stops the style, the slot keeps saying what, as before.',
    ],
  },
  {
    version: '0.283.0',
    date: '2026-12-20',
    title: 'Every prize remembers where it was won',
    notes: [
      'Gear now remembers where it came from. Hover it to read, say, “Won from the Keeper of Coals · The Cinder Vault · day 12”, with (Heroic) when it was a Heroic run.',
      'Merchant buys, task rewards and a rival captain’s spoils say so too. Superior and Artifact pieces won before this version say their story wasn’t written down.',
      'The day is the hero’s own: day 1 is the day you set out.',
      'Gear you hand a companion keeps its story: hover their party frame to read it.',
    ],
  },
  {
    version: '0.282.0',
    date: '2026-12-20',
    title: 'A bigger enemy cast bar, if you want one',
    notes: [
      'Menu → Enemy cast bar offers Large and Large, high contrast as well as the standard bar. The larger ones say whether it is a spell or a shot.',
      'Tick “Show time left on enemy casts” to see the seconds counting down on the bar.',
    ],
  },
  {
    version: '0.281.0',
    date: '2026-12-20',
    title: 'Pinned gear is safe, and says so',
    notes: [
      'A pinned item now shows a lock note in the backpack: it can’t be sold or dropped until you unpin it, though you can still wear it or give it to a companion. Its Drop button stays greyed out while it is pinned.',
      'Sell all at the merchant now tells you how many items it will sell and for how much, and how many pinned ones it keeps. The button is greyed out when there is nothing to sell.',
      'Press P on a selected backpack item to pin or unpin it.',
    ],
  },
  {
    version: '0.280.0',
    date: '2026-12-20',
    title: 'See why a skill won’t fire before you press it',
    notes: [
      'A hotbar skill that would fail now wears a small mark in its corner: arrows when your target is out of range, a crossed eye when a wall is in the way, a drop when you are short of power or endurance, and a circling arrow when a style needs you behind or beside your target.',
      'Hover the skill to read the reason and what to do about it, such as how far away your target is and how close you need to be. The mark goes as soon as the skill is ready.',
      'A spell you press while casting still waits for your cast to finish, as before.',
    ],
  },
  {
    version: '0.279.0',
    date: '2026-12-20',
    title: 'Read how tough a foe is without its colour',
    notes: [
      'Your target’s frame now names its difficulty, from Trivial to Deadly, beside a mark you can tell apart without colour: chevrons pointing down for weaker foes and up for stronger ones, a diamond for an even match, and a barred ring for a monster that gives no reward. Hover it to see what the band pays.',
      'How to play lists all seven bands with their marks and colours.',
      'Turn on Difficulty marks over monsters in the Menu to see the same mark beside each monster’s name.',
    ],
  },
  {
    version: '0.278.0',
    date: '2026-12-20',
    title: 'Meet your hero in their homeland',
    notes: [
      'Choose your realm to stand beneath Valmora’s pennants, among the falling leaves of Eldwyn or beside a torch on a snowy Hroth fjord.',
      'With reduced motion turned on in your system settings, the scene stays still until you drag to turn your hero.',
    ],
  },
  {
    version: '0.277.0',
    date: '2026-12-20',
    title: 'Try on loot and merchant gear',
    notes: [
      'Choose Try on in your backpack or at a merchant. Switch between Current and Preview to compare outfits from the same angle. Close the view to equip or buy the item.',
      'You can preview pieces above your level or budget. The comparison tells you when two items look alike or a weapon is for another class.',
    ],
  },
  {
    version: '0.276.0',
    date: '2026-12-20',
    title: 'Inspect your equipped hero from the backpack',
    notes: [
      'Open the backpack and choose Inspect hero to see your current outfit in steady light. Drag to turn, scroll to zoom or use the arrow keys. Press Escape to return to your bag.',
    ],
  },
  {
    version: '0.275.0',
    date: '2026-12-19',
    title: 'Plant the hero’s feet on hills and uneven paths',
    notes: [
      'Stop across a hillside and your hero bends the uphill knee and tilts both boots to meet the ground. Each foot lifts freely as you stride away.',
    ],
  },
  {
    version: '0.274.0',
    date: '2026-12-19',
    title: 'Strengthen Skald battlesongs with axe finishers',
    notes: [
      'As a Skald singing Iron or Hearth, land Cleave followed by Gash. Once you learn Skullsplitter, land it too. Listen for a short horn call on the next pulse.',
      'For three seconds, Iron raises damage by 11% or Hearth gives new wards worth 7% of maximum health. You can earn this once every six seconds. Stay on the same song and avoid silence until the pulse.',
    ],
  },
  {
    version: '0.273.0',
    date: '2026-12-19',
    title: 'Reward a well-timed Warden guard with a stronger Riposte',
    notes: [
      'As a Warden, press Riposte when its blue Guard cue appears just before a melee swing. Block or parry during the next 0.8 seconds and the slot turns gold.',
      'Press again within three seconds to queue one Riposte with 15% extra damage. Guard takes 12 seconds to recharge. Ordinary parries still open Riposte for five seconds.',
    ],
  },
  {
    version: '0.272.0',
    date: '2026-12-19',
    title: 'Grow shield briars on Thornguard blocks',
    notes: [
      'Block with Thorn Skin active to grow up to three briars on your shield, one per second. Watch the rim and the timer beside your health.',
      'Land Shield Bash or Shield Slam within eight seconds to spend them for 5% more damage each. If the counter misses, you keep the briars.',
    ],
  },
  {
    version: '0.271.0',
    date: '2026-12-18',
    title: 'Make Berserk grow stronger as Huskarls lose health',
    notes: [
      'Berserk now adds 18% direct melee damage at 70% health or higher, rising to 32% at 30% or lower. Each hit uses your current health, so healing tones it down.',
      'Watch the bonus beside your health bar and the deeper axe swings as you get hurt. You still lose 20% armour for 15 seconds.',
    ],
  },
  {
    version: '0.270.0',
    date: '2026-12-18',
    title: 'Give Runecarvers a place to stand',
    notes: [
      'Runecarvers who use Focus carve a blue rune underfoot for eight seconds. Start Rune Bolt or Great Rune within three metres of its centre to cast 8% faster.',
      'Focus still protects your next spell from enemy hits. Moving interrupts your cast, but you can step back into the rune to use it again.',
    ],
  },
  {
    version: '0.269.0',
    date: '2026-12-18',
    title: 'Light through the Void',
    notes: [
      'A Mistweaver’s Void Bolt or the first hit of Entropy leaves a distortion for five seconds. Watch the violet ripple and the timer on your target.',
      'Land Light Bolt or Radiant Lance on that enemy before the timer runs out for a flash of light and 12% more damage. Each Mistweaver has their own mark.',
    ],
  },
  {
    version: '0.268.0',
    date: '2026-12-18',
    title: 'Gathering fire',
    notes: [
      'A Wizard’s Fire Bolt and the first hit of Immolate leave an ember on the enemy. Watch up to three sparks circle your target. Each hit refreshes them for six seconds.',
      'Flame Ring and Starfall spend your embers on each enemy they hit for 4% more damage per ember. A resist leaves them in place.',
    ],
  },
  {
    version: '0.267.0',
    date: '2026-12-18',
    title: 'Song of the Hearth',
    notes: [
      'A Skald’s Song of the Hearth now shields you when an enemy hit drops you from above 40% health to 40% or less. Survive that hit and the ward can absorb 6% of your maximum health over the next four seconds.',
      'Listen for a short horn note and watch the ward count down on your health frame. Each ally can gain a ward once every 25 seconds.',
      'Hired Skalds who know Hearth switch from Song of Iron when the company is hurt and return to Iron once the danger passes.',
    ],
  },
  {
    version: '0.266.0',
    date: '2026-12-17',
    title: 'Catch your breath',
    notes: [
      'The Bard’s Song of Breath now cuts sprint costs by 35%. Sprint in earshot for at least three seconds and stop to regain up to 10 endurance, once every 12 seconds.',
      'A hired Bard switches to Breath as you sprint into battle and returns to Wellspring once you settle in if they know it.',
    ],
  },
  {
    version: '0.265.0',
    date: '2026-12-17',
    title: 'Hear your critical hits',
    notes: [
      'When you land a critical hit, nearby fights quiet down for a moment. Your party, incoming attacks and boss warnings stay clear.',
    ],
  },
  {
    version: '0.264.0',
    date: '2026-12-17',
    title: 'Steel, leather and bone',
    notes: [
      'Listen for a short ring on plate, a rattle of chain, a soft thump on leather and a hollow crack on bone when a melee blow lands.',
    ],
  },
  {
    version: '0.263.0',
    date: '2026-12-17',
    title: 'Traces of battle',
    notes: [
      'Fire bolts leave cooling scorch marks and frost spells scatter patches of rime. Look for fading golden lines after holy strikes and shrinking ripples where void spells hit.',
      'These traces fade after a few seconds and are safe to walk over.',
    ],
  },
  {
    version: '0.262.0',
    date: '2026-12-17',
    title: 'Spells light the way',
    notes: [
      'Watch fire and frost light up faces and stone as spells fly by. A hit lights the ground for a moment, while a resisted bolt fades away.',
      'Lightning briefly lights the scene around its target. The extra lights stay off if your browser asks for reduced motion.',
    ],
  },
  {
    version: '0.261.0',
    date: '2026-12-17',
    title: 'Hoarfrost',
    notes: [
      'Wizards and Runecarvers learn Hoarfrost at Frost 13. Stand still in the thick of a fight to send ice splinters up through nearby enemies.',
      'Watch for cracks creeping in across the ground. Step outside the inner circle to take less damage, get beyond 6 metres to escape, or hit the caster to interrupt the spell.',
    ],
  },
  {
    version: '0.260.0',
    date: '2026-12-16',
    title: 'Party formations',
    notes: [
      'Choose Close, Spread, Single file or Guard healer beside Regroup. Your companions tighten up in narrow passages and return to formation after a fight.',
      'Regroup brings everyone close until you resume fighting. Companions still dodge marked ground and heal the party.',
    ],
  },
  {
    version: '0.259.0',
    date: '2026-12-16',
    title: 'Mana Collapse',
    notes: [
      'Mistweavers who train Mana to 14 can unleash a blast around themselves. Stand close for the strongest hit and cast again while your allies hold the pack.',
      'Watch for the mist drawing inward. Step away or interrupt the caster before it bursts.',
    ],
  },
  {
    version: '0.258.0',
    date: '2026-12-15',
    title: 'Brighter starter gear',
    notes: [
      'Your first outfit shows more of its cloth colour, stitching and metal trim, in character creation and in the world.',
    ],
  },
  {
    version: '0.257.0',
    date: '2026-12-15',
    title: 'A smoother profile',
    notes: [
      'The dark line across the Minstrel’s cheek is gone when you turn your hero to the side.',
    ],
  },
  {
    version: '0.256.0',
    date: '2026-12-15',
    title: 'Instruments at the belt',
    notes: [
      'The Bard’s harp has a curved wooden arm and brass tuning pins. The Minstrel’s lute has a pear-shaped bowl, a recessed sound hole and a row of tuning pegs.',
    ],
  },
  {
    version: '0.255.0',
    date: '2026-12-15',
    title: 'A better fit for small heroes',
    notes: [
      'Thistlekin and Rimelings have slightly smaller heads to suit their short frames. You can still spot them by their long ears.',
    ],
  },
  {
    version: '0.254.0',
    date: '2026-12-15',
    title: 'Shattering ice',
    notes: [
      'Frost Lance lands with a low knock and a brittle crack, followed by the sound of ice scattering. Ice Shard has a lighter snap. Both impacts now follow the speed of the ice you see.',
    ],
  },
  {
    version: '0.253.0',
    date: '2026-12-15',
    title: 'The rush of flame',
    notes: [
      'Fire Bolt ignites with a quick rush at your hand. A heavier roar and a few crackling embers mark where it lands. Flame Ring and Starfall share the new fire sounds.',
    ],
  },
  {
    version: '0.252.0',
    date: '2026-12-15',
    title: 'A smaller horn for the Skald',
    notes: [
      'The Skald’s horn is about 15% smaller and curves smoothly from the mouthpiece to an open bell with a brass rim.',
    ],
  },
  {
    version: '0.251.0',
    date: '2026-12-14',
    title: 'Rolling thunder',
    notes: [
      'Thunderclap snaps as it leaves your hands. When it hits, a low roll of thunder fades away from the target.',
    ],
  },
  {
    version: '0.250.0',
    date: '2026-12-14',
    title: 'The camera follows you when you travel',
    notes: [
      'When a courier, a dungeon stair or a release carries you somewhere new, the camera now swings round behind your hero, looking the way they face, instead of staying pointed the way it was.',
      'Conversations fit on a narrow screen instead of running off both edges.',
    ],
  },
  {
    version: '0.249.0',
    date: '2026-12-14',
    title: 'Clearer faces in the creator',
    notes: [
      'Heroes on the creation card no longer have faint stripes across their faces and clothes, and a soft light from the front shows their eyes under brows, hair, caps and hoods.',
    ],
  },
  {
    version: '0.248.0',
    date: '2026-12-13',
    title: 'Small peoples look small in the creator',
    notes: [
      'When you make a hero, a Hearthling, Thistlekin or Rimeling now stands a little farther off on the card than the taller peoples, so you can see how short they are before you set out.',
    ],
  },
  {
    version: '0.247.0',
    date: '2026-12-13',
    title: 'Embers, ice and lightning',
    notes: [
      'Fire Bolt leaves drifting embers and Frost Lance scatters tumbling shards. Lightning fades into short forks, while violet sparks spiral inward where a void bolt lands.',
      'These spells flash once at impact, leaving the target clear as the light fades.',
    ],
  },
  {
    version: '0.246.0',
    date: '2026-12-13',
    title: 'shorter ways through the dungeons',
    notes: [
      'Where a dungeon’s passages part and meet again, your companions and the monsters now take the shorter way round instead of the one with fewer doorways.',
      'Nobody in a dungeon sees, shoots or casts past the very edge of a corner of rock any more.',
    ],
  },
  {
    version: '0.245.0',
    date: '2026-12-13',
    title: 'Melee blows land together',
    notes: [
      'When a hero lands a melee blow, the impact sound, sparks and flinch now follow the swing. A heavy overhead chop takes longer to land than a quick thrust.',
    ],
  },
  {
    version: '0.244.0',
    date: '2026-12-13',
    title: 'Troll heroes stand taller',
    notes: [
      'Troll heroes stand a head taller than a Hrothi, with broad ears and tusks that rise from the jaw. Their bare hands now match their faces, as do those of Barkborn and Rimelings.',
    ],
  },
  {
    version: '0.243.0',
    date: '2026-12-12',
    title: 'the frost troll',
    notes: [
      'Look for long arms, ragged ears and a shaggy mane on the frost trolls of Hroth. They sway on bent knees, with a long nose hanging between their tusks.',
    ],
  },
  {
    version: '0.242.0',
    date: '2026-12-12',
    title: 'trolls, ogres and giants',
    notes: [
      'Frost trolls, hill ogres, frost giants, rime jotuns and ghouls have broader shoulders, knobbly knees and curling claws. Watch their jaws drop as they wind up for a blow.',
    ],
  },
  {
    version: '0.241.0',
    date: '2026-12-12',
    title: 'take your heroes with you',
    notes: [
      'Export / Import on the title screen saves all your heroes and the war to a file or a code. Load it in another browser, on another computer or at another web address to carry on there.',
      'Imported heroes join the ones already there. The game asks before it replaces a hero you already have, or the war.',
    ],
  },
  {
    version: '0.240.0',
    date: '2026-12-12',
    title: 'new clothes for the singers',
    notes: [
      'The Minstrel wears a feathered cap and a quilted red and cream doublet. Look for gold oak leaves on the Bard’s green hood and coat, and a braided beard over the Skald’s fur collar.',
    ],
  },
  {
    version: '0.239.0',
    date: '2026-12-12',
    title: 'supply wagons',
    notes: [
      'Every four minutes each realm sends a supply wagon from its gate to one of its keeps: an ox-drawn cart with an escort of three. It stops while enemies are near and waits for its escort to deal with them.',
      'A keep a wagon reaches is supplied for five minutes: its guards come back every 10 seconds instead of 25, a broken gate is rebuilt in 45 quiet seconds instead of 90, and a standing gate is mended by a third.',
      'See your realm\'s wagon safely in, staying within 30 metres, for 120 realm points. Burn an enemy wagon for 200 realm points and coin; everyone hears when one burns.',
      'Your realm\'s wagons show as carts on the map and minimap. An enemy\'s shows only while your side can see it. The map marks a keep that has been supplied, and enemy groups out roaming go looking for wagons.',
      'The escort walks with its wagon and cannot be led away; it holds the keep\'s gate for a minute after arriving, then goes home.',
    ],
  },
  {
    version: '0.238.0',
    date: '2026-12-12',
    title: 'boiling oil',
    notes: [
      'Every keep has a winch just inside its gate. Stand by it in a keep your realm holds and press F to tip the cauldron above the gate: the ground before the gate glows for a moment, then everyone of the enemy still standing there is scalded for a quarter of their health and burns for six seconds.',
      'It takes 45 seconds to heat again, and the keep\'s guards pour it themselves when three or more attackers crowd the gate. Step out of the glow when you are the one at the gate.',
    ],
  },
  {
    version: '0.237.0',
    date: '2026-12-12',
    title: 'siege rams',
    notes: [
      'A force of eight or more storming a keep now brings a ram: a roofed trunk on wheels with an iron head, in its realm\'s colours. Its soldiers push it up to the gate and swing it every four seconds, and each blow lands hard.',
      'A ram only rolls and strikes while three of its realm stand by it. Stand by your own and you count as two: the siege line says you are pushing the ram.',
      'Defenders stop a ram by driving off its crew, or by breaking it: it is announced to the realm, and if your party had a hand in it you earn 150 realm points. Once the gate is down or the siege is over, the ram is gone after twenty seconds.',
    ],
  },
  {
    version: '0.236.0',
    date: '2026-12-12',
    title: 'world bosses',
    notes: [
      'Something old sleeps deep in each homeland: Ser Aldous the Unburied in Valmora, Grandfather Thorn in Eldwyn and Bergelmir in Hroth. Every forty minutes one wakes. Its realm hears the ground shake a minute before, and while it lives a skull marks it on the map and minimap.',
      'Each has two moves that mark the ground before they land: Ser Aldous brings his sword down along a line and rings a bell that raises the dead, Grandfather Thorn heaves the ground round him and snares heroes in briars, and Bergelmir breathes frost and brings both fists down. Step out of the mark. All three rage at a fifth of their health.',
      'The realm\'s adventurers of level 14 and up come to fight it and say so in chat, but it takes a hero with three companions and their help to bring it down. It won\'t be drawn far from its lair, and if everyone gives up it goes home and heals. If no one fights it for fifteen minutes it goes back to sleep.',
      'Do a twentieth of its damage and you share in the kill: an Artifact and a Superior piece of level 21, its copper, and at level 20, 1500 realm points. The whole realm hears when it falls.',
      'Adventurers who fall now come back out of town a minute and a half later, instead of being gone for good.',
    ],
  },
  {
    version: '0.235.0',
    date: '2026-12-12',
    title: 'Frostfang Den',
    notes: [
      'Hroth has a first dungeon for levels 7 to 11: Frostfang Den. Its door is in the snow about 240 m from Skelvik, and it is on the war map.',
      'Inside are three caves of rime wolves, storm harpies and shore crabs. Skoll One-Eye waits in a side cave and leaps on anyone who keeps their distance and stuns them. The Den Mother, a great moss bear, guards the end: wolves come to her call at 60% health, and she rages at 30%.',
      'Every homeland now has a dungeon for a hero with two companions before the big ones at level 13.',
    ],
  },
  {
    version: '0.234.0',
    date: '2026-12-12',
    title: 'Webwood Burrow',
    notes: [
      'Eldwyn has a first dungeon for levels 7 to 11: Webwood Burrow. Its door is in the woods about 240 m from Tir Aenwy, and it is on the war map.',
      'Inside are three burrows of cave spiders, bog sprites and will-o\'-wisps. Silkmother waits in the silk chamber with poison in her bite. The Bog King holds the flooded hollow and calls up wisps to guard him at 60% and again at 30% health.',
      'Like the Smugglers\' Cellars, it is built for a hero with two companions.',
    ],
  },
  {
    version: '0.233.0',
    date: '2026-12-12',
    title: 'the Smugglers\' Cellars',
    notes: [
      'Valmora has a first dungeon for levels 7 to 11: the Smugglers\' Cellars. Its door is in the hills about 240 m from Caer Lumen, and it is on the war map.',
      'Inside are three cellars of brigands, bowmen and river rats. In a side store waits Tam Half-Ear, who calls his band and fights harder once he is hurt. Mother Coin keeps the counting-room: she wards herself and calls two brigands when she is half dead.',
      'It is built for a hero with two companions. Like the bigger dungeons, it starts fresh every visit.',
      'Named casters other than the grove\'s own no longer say they call on the grove when they ward their allies.',
    ],
  },
  {
    version: '0.232.0',
    date: '2026-12-12',
    title: 'the mistborn wilds',
    notes: [
      'The frontier between the keeps is no longer empty. The mistborn, the people who hold Highcrown when the war starts, keep eighteen camps there, away from the roads: sentinels with sword and shield, archers who back away from a blade, and seers who slow you with bog bolts and ward their own. They are levels 18 to 21 and come back a few minutes after they fall.',
      'They fight any hero, companion or adventurer who comes near, but they leave the warbands alone and the warbands leave them. A warband that follows you fights them with you.',
      'At level 20 they pay realm points, and now and then drop a Fine item. Somewhere among the camps stands the Herald of the Mist, who always drops a Superior piece.',
      'Enemy stealthers already hunt heroes who fight alone out there, so watch your back.',
    ],
  },
  {
    version: '0.231.0',
    date: '2026-12-12',
    title: 'companions carry your gear and earn traits',
    notes: [
      'Select an item in your backpack and you can give it to a companion who can use it. Its health and stat bonuses are added to theirs, and a weapon better than their own raises their damage. Giving them a second piece for the same slot brings the first back to your backpack.',
      'Companions keep what you give them through deaths and reloads, and hand it all back when you dismiss them. If your backpack is too full to take it, the Captain tells you to make room first.',
      'Companions now earn up to two traits from what they live through. Steady: 30 fights in a row without falling, +5% health. Scarred: fallen 10 times, takes 5% less damage. Giantkiller: there for 3 dungeon bosses\' deaths, +8% damage to elites, lieutenants and bosses. Frontier hand: there for 2 keep captures, +5% damage to soldiers, guards and lords. Lifebinder (healers): 50 000 health healed, heals 6% stronger.',
      'Hover a companion\'s frame to see what they carry and what they have become. The Captain\'s list shows both as well.',
    ],
  },
  {
    version: '0.230.0',
    date: '2026-12-12',
    title: 'The rime jotun gets its own look',
    notes: [
      'The rime jotuns of Hroth\'s Utgard no longer look like a smaller frost giant. A jotun is hunched and leans hard forward on long, heavy arms. Plates of ice crust its shoulders, back and forearms, icicles hang from its jaw for a beard, and one of its two horns is broken short.',
      'Its hide is a darker slate than a frost giant\'s, so it stands out dark against the snow with its ice showing pale. Hrungnir Frostbrow and the jotuns in reaches packs wear the new look too.',
      'Its reach, size and fighting are unchanged.',
    ],
  },
  {
    version: '0.229.0',
    date: '2026-12-12',
    title: 'The grove warden gets its own look',
    notes: [
      'The grove wardens of Eldwyn\'s Deepwild no longer look like a pale thornback treant. A warden is a tall, thin walking tree with a crown of bare, antler-like branches, long grey lichen hanging from its arms and jaw like a beard, and a hollow in its chest holding a pale green light.',
      'The light glows, so you can pick out a warden among the trees at night and from pulling range. Oldroot the Wakeful and the wardens in reaches packs wear the new look too.',
      'Its reach, size and fighting are unchanged.',
    ],
  },
  {
    version: '0.228.0',
    date: '2026-12-12',
    title: 'Monsters you can hear before you see them',
    notes: [
      'Monsters that aren\'t fighting now make their own sounds from where they stand, so you hear a camp before you reach it: wolves growl and pant, boars snuffle, bears huff, rats squeak, spiders chitter, crabs clack their claws, skeletons rattle, ghouls rasp, wisps hum, treants creak, trolls and giants mutter, harpies screech, and brigands mutter by their fire and sometimes laugh.',
      'At night a wolf sometimes howls, and another pack on the next hill answers a moment later. A howl carries much farther than other calls.',
      'A hidden ice wraith whispers once you are within about 12 m, so a careful ear hears it before you see it.',
      'Calls are sparse, one every few seconds at most from anywhere around you. They stop as soon as a fight starts and stay quiet until five seconds after it ends. A fight\'s voices are never drowned out by them, and they echo underground.',
      'Muting sound silences them too.',
    ],
  },
  {
    version: '0.227.0',
    date: '2026-12-12',
    title: 'Rage, haste, silence and roots show on the body',
    notes: [
      'A fighter in a rage (Berserk, Arcane Surge) now gives off red heat licking up round its shoulders.',
      'Anyone hasted leaves streaks of light behind them while they run or swing.',
      'A silenced foe has a grey ring circling its throat, so you can see why it has stopped casting.',
      'A rooted foe stands in a ring pinned by four spikes, in the colour of what holds it: blue for Frost Nova, violet for Binding Rune, brown for a pinning arrow. Entangle keeps its vines.',
      'A body shows at most three marks at once, the ones that matter most first: roots, silences and stuns, then rage, wards, slows, burns and haste.',
      'Blessings and songs shared by a whole crowd don\'t mark anyone.',
    ],
  },
  {
    version: '0.226.0',
    date: '2026-12-12',
    title: 'The three crowns: a way to win the war',
    notes: [
      'Each realm\'s crown now rests at its frontier gate, kept by a Crownwarden who can\'t be harmed while the realm holds a keep.',
      'A realm that holds no keeps for three minutes has its crown exposed. Everyone is told, the Crownwarden can be fought, the Gate Wardens weaken, and the other realms send their next warbands to take it. Win a keep back and the crown is safe again.',
      'Take a crown and your realm wins the campaign: a banner and fanfare, 2,000 realm points and a crown ribbon if you were there, and a summary of how the campaign went. Then every keep goes back to its first realm, and the war begins again.',
    ],
  },
  {
    version: '0.225.0',
    date: '2026-12-12',
    title: 'Pay for a keep\'s defences',
    notes: [
      'The banner inside a keep your realm holds now offers Keep works: a reinforced gate (three levels), barracks (two levels, one more guard each), a veteran lord with a quarter more health, and a healer\'s tent with a healer who will see to your wounds.',
      'Prices run from 50 silver to 4 gold. Buttons show what each costs, and grey out what you can\'t afford or have already built.',
      'Whoever has paid the most toward a keep is its patron, named in the keep\'s dialog and on the war map. When your keep comes under attack you get a banner as well as the log line.',
      'Works are kept between visits, but everything is lost if the keep falls, and you\'ll be told if you had paid for any of it.',
    ],
  },
  {
    version: '0.224.0',
    date: '2026-12-12',
    title: 'Monsters and bosses sound like themselves',
    notes: [
      'A boss winding up its big move now sounds a rising tone that lasts exactly as long as the cast and ends on the blow, so you can time your step out of the marked ground by ear. If you break the cast, the tone cuts off with a fizzle.',
      'Monster abilities have their own sounds: a troll\'s ground slam thuds, frost breath hisses, a spider\'s bite spits, the Barrow King\'s cleave whooshes and clangs, strangling roots creak and crack, the Keeper\'s coals crackle, Sexton Mord\'s knell tolls, a dread gaze whines, a rush pounds in, and monster wards shimmer low.',
      'As before, sounds from fights across the room are quieter and panned, and muting sound silences all of them.',
    ],
  },
  {
    version: '0.223.0',
    date: '2026-12-12',
    title: 'Lightning strikes at once, and drains flow back',
    notes: [
      'Lightning, Spark and Thunderclap are now a jagged bolt that strikes the instant the cast ends, flickering a few times with a branch or two, and the crack sounds at the same moment. Thunderstrike comes down from the sky onto its target. A bolt that misses forks away and strikes the ground beside the target.',
      'When Drain Life, Soul Siphon or Unmaking hits, you see the stolen life flow from the target back to the caster as a stream of dark motes, and the caster glows as it arrives. Radiant Lance is now a straight beam of light that holds for a moment, then fades away from the caster\'s end.',
    ],
  },
  {
    version: '0.222.0',
    date: '2026-12-12',
    title: 'The great spells look their part',
    notes: [
      'The four big area spells now each have their own look. As a Wizard casts Starfall, a burning rock falls through the sky and lands as the cast ends. It strikes in a white-hot flash, with a ring of fire, flying embers and scorched ground that fades over six seconds.',
      'Hailstorm drops a scatter of ice shards across its area, each landing in a puff of frost, and leaves a pale rime for a few seconds. While Dawnstrike is cast, a thread of light stands over the target. It then opens into a column of light with rays running out over the ground.',
      'While Great Rune is cast, a ring of runes draws itself round the target, then flares and breaks upward in shards. If one of these casts is interrupted, its build-up dies away and nothing lands. Far-off casts, and crowds of them in a siege, still use the simpler burst.',
    ],
  },
  {
    version: '0.221.0',
    date: '2026-12-12',
    title: 'Your gear shows on your hero',
    notes: [
      'What you wear now shows on your hero, piece by piece. Plain starter gear looks a little dull and faded. Gear from level 6 looks as your costume always has. From level 11 each piece adds a band of your realm\'s colour: the brow of your helm, your belt, your cuffs, your knees and the tops of your boots. From level 16 metal armour is brighter and smoother, and leather and cloth take a deeper dye.',
      'A Superior piece catches a thin edge of blue light. An Artifact glows with a slow, faint violet pulse. An Artifact weapon glows along its head or blade, and its swings leave a violet-tinged arc.',
      'Changing one piece changes only that part of your body. The hero on the creation screen wears the plain starter look you will start with.',
    ],
  },
  {
    version: '0.220.0',
    date: '2026-12-12',
    title: 'Sounds for rewards',
    notes: [
      'Loot sounds like what it is. A common item drops into your backpack with a soft thump. A Fine one adds a bright note, a Superior one two rising notes, and an Artifact three, with a shimmer as the music steps back. When several items drop at once you hear one sound, the best of them.',
      'A draught clinks. An item lost to a full backpack sounds like a problem. Finishing a task has a short "done", and the Taskmaster\'s pay comes with a stamp and coins. Learning a new ability gives a quick sparkle.',
      'Each new realm level now plays four notes on your realm\'s instrument: the lute for Valmora, the harp for Eldwyn and the horn for Hroth. A new realm rank plays the fuller phrase with a drum. A new realm level also gets a line in the log, since it brings a realm ability point. Mute sound silences all of it.',
    ],
  },
  {
    version: '0.219.0',
    date: '2026-12-12',
    title: 'Screen shake',
    notes: [
      'The view now gives a short, small shake at the moments that deserve one. It shakes when you take a heavy or critical hit, when a boss\'s or lieutenant\'s marked ground lands close to you, when a keep gate breaks nearby and when a charging monster rushes past you. Your own critical hits give a slight jolt. Ordinary blows and other people\'s fights don\'t shake anything.',
      'Turn it off with Screen shake in the Menu, and it stays off. If your system asks for reduced motion, it starts off.',
    ],
  },
  {
    version: '0.218.0',
    date: '2026-12-11',
    title: 'Heroic dungeons',
    notes: [
      'At level 20, each home dungeon\'s door offers a second way in: Heroic. The halls are the same, but every monster is five levels higher, levels 18 to 23, and tougher. Every pack has one more monster, and the lieutenants and the boss use their big moves more often and fly into a rage sooner. Bring three companions, and get out of the marked ground.',
      'The loot is worth it. The boss drops three Artifacts, and often its own named item. Each lieutenant drops an Artifact, and pack elites drop Fine or better far more often. Nothing drops above level 22, so you can wear all of it. The zone banner and the minimap read "(Heroic)". The Cinder Vault has no Heroic.',
    ],
  },
  {
    version: '0.217.0',
    date: '2026-12-11',
    title: 'Monsters of the night',
    notes: [
      'Night is a different place now. From an hour after sunset to an hour before sunrise, two monsters rise at every ruin in the homelands: skeletons and wights in Valmora, spriggans and wisps in Eldwyn, ice crawlers and wraiths in Hroth. They sink away at dawn, unless you are still fighting them. Out in your homeland, you are told when night falls.',
      'Wolves are bold after dark and spot you from farther off. Even young wolves come for you. Boars, bears, rats and crabs sleep, and won\'t stir unless you wake them. Brigand swordsmen are drowsy, so a stealther can slip past a camp, but their bowmen keep watch.',
      'On one night in two, each realm has a named monster walking at one of its ruins: the Lantern Widow in Valmora, Pale Jenny in Eldwyn and the Rimewalker in Hroth. Each drops a Superior item or better. Anything that only walks by night is worth 10% more experience.',
    ],
  },
  {
    version: '0.216.0',
    date: '2026-12-11',
    title: 'The rime shardling',
    notes: [
      'A new creature of ice drifts through Hroth, levels 6 to 12: the rime shardling. When it dies it breaks into two half-sized shards, each with 40% of its health and a little over half its damage. The shards don\'t break again.',
      'Area damage deals with the pieces fastest, or hold one shard still while you finish the other. Between them, the shardling and its two shards are worth what one monster of its level is. Its target frame reads "Splitter: breaks in two when it dies".',
    ],
  },
  {
    version: '0.215.0',
    date: '2026-12-11',
    title: 'The trapdoor spider',
    notes: [
      'A new spider lies in wait in every realm, levels 8 to 14: the trapdoor spider. It waits buried, showing only as a low mound of earth, and bursts out when you come within six metres.',
      'Its first bite does double damage and roots you for two seconds, so let your tank take it. If you keep it out of reach for eight seconds, by running or by rooting it, it digs into the ground, heals, and comes up right beside you.',
      'Its target frame reads "Burrower: its first bite roots; don\'t kite it".',
    ],
  },
  {
    version: '0.214.0',
    date: '2026-12-11',
    title: 'The bone piper',
    notes: [
      'A new caster haunts Valmora\'s graveyards, levels 11 to 17: the bone piper. Every 12 seconds it stops for three seconds to play a skeleton up out of the ground beside it, two at most.',
      'Hit it while it plays and the tune is spoiled, so no skeleton rises. Kill the piper and its skeletons fall apart with it. The skeletons it raises are worth nothing on their own.',
      'Its target frame reads "Summoner: raises skeletons; interrupt it".',
    ],
  },
  {
    version: '0.213.0',
    date: '2026-12-11',
    title: 'The brigand shieldman',
    notes: [
      'A new outlaw joins the brigand camps of every realm, levels 7 to 13: the brigand shieldman. It blocks most blows and arrows that come at it from the front.',
      'Get beside or behind it, stun it (a stunned shieldman blocks nothing), or use spells. Its target frame reads "Shielded: blocks from the front". A brigand chief\'s call brings shieldmen too.',
    ],
  },
  {
    version: '0.212.0',
    date: '2026-12-11',
    title: 'Champion monsters',
    notes: [
      'Champions now turn up in the homeland camps from level 5: about one ordinary monster in seventeen is bigger, much tougher, and has one trick you have to answer. It stands in a coloured ring so you can spot it before you pull, and its name and target frame tell you the trick.',
      'Frenzied ones swing 30% faster. Warded ones fight behind a ward that comes back 20 seconds after you break it. Venomous ones poison with every hit. Thorned ones hurt whoever strikes them in melee.',
      'Swift ones run 30% faster and never flee. Howling ones call their whole camp at half health unless you interrupt them. Mending ones heal whenever you stop hitting them for four seconds.',
      'A champion always drops a Fine or Superior item and is worth two and a half times the experience. It counts for the Taskmaster\'s tasks like any other of its kind.',
    ],
  },
  {
    version: '0.211.0',
    date: '2026-12-11',
    title: 'Veteran monsters',
    notes: [
      'A new switch for each hero: Veteran monsters. Tick it when you make a hero, or later in the Menu while you are in your home town and out of a fight.',
      'With it on, monsters hit 30% harder and take a third less damage from you and your companions. They notice you from farther off and call their friends from farther away, and dungeon bosses use their moves more often.',
      'They pay for it: 25% more experience and copper from monsters, and ordinary monsters drop items more often.',
      'Soldiers, guards, keeps and other heroes fight just as before, so the war is unchanged. A skull beside your name, on screen and on the title screen\'s list of heroes, shows the switch is on.',
    ],
  },
  {
    version: '0.210.0',
    date: '2026-12-11',
    title: 'Named items',
    notes: [
      'Ten named items to hunt, each with one effect that changes how a fight goes. Each drops from one monster only, and is an Artifact made for your class (a Wizard\'s Greyjaw\'s Fang is a staff).',
      'Greyjaw\'s Fang (Old Greyjaw): melee hits sometimes open a bleeding wound. Varric\'s Oath (Ser Varric the Forsworn): a ward rises when a blow would bring you below 20% health, once every 2 minutes. Oldroot\'s Bark (Oldroot the Wakeful): 5% of melee damage you take goes back to the attacker. Hrungnir\'s Tread (Hrungnir Frostbrow): your first hit on a fresh enemy deals 25% more.',
      'The Barrow King\'s Greaves: 8% more damage after standing still for 2 seconds. Rotheart Sap-gloves: heals you cast and receive are 8% stronger. Hrimthurs\' Rime: hits slow the target for 3 seconds. The Regent\'s Tithe: each kill gives back 4% of your health and power.',
      'The Pale Seer\'s Veil: the first spell that would hit you is resisted, once every 45 seconds. Coalheart (Keeper of Coals): after one of your casts is interrupted, your next cast within 6 seconds is 40% faster.',
      'A boss drops its item about a third of the time, a lieutenant or named monster a quarter of the time. Named items show their effect in gold, carry a gold star in your backpack, and are never sold by "Sell everything that isn\'t an upgrade".',
    ],
  },
  {
    version: '0.209.0',
    date: '2026-12-11',
    title: 'A rival that remembers you',
    notes: [
      'The enemy companies remember you. If the Iron Wolves of Hroth kill you, they are still out there tomorrow, the same captain and the same fighters, and they will come looking for you again.',
      'Each company now has a captain, shown as "Captain of the Iron Wolves". The first time the captain comes near you on an outing, they have a word with you by name, and what they say depends on how it has gone between you.',
      'Every time a company kills you it goes out bolder: 4% more health and 3% more damage for each kill in a row, up to five.',
      'Breaking a company pays 500 realm points plus 150 for every kill in its streak, and the captain leaves a Superior item, or an Artifact if they had killed you three or more times running. Then the streak starts again.',
      'The war map shows your record against each rival: how often they have killed you, and how often you have broken them.',
    ],
  },
  {
    version: '0.208.0',
    date: '2026-12-11',
    title: 'Orders for the realm',
    notes: [
      'Realm rank now gives you a say in the war. The war map (M) has an Orders section, usable out on the frontier or at your realm\'s gate.',
      'Rank 3, Call a muster: pick a keep your realm doesn\'t hold, and the next two warbands or hordes your realm sends out go for it. Ready again after 5 minutes.',
      'Rank 5, Sound the recall: pick a keep your realm holds, and every band within 450 metres that is after a keep turns back to defend it, then goes back to its own plans once it\'s quiet. Ready again after 5 minutes.',
      'Rank 7, Summon the company: your realm\'s elite company comes to you and stays close for three minutes. If it isn\'t out, it sets out from the gate. Ready again after 10 minutes.',
      'An order you can\'t give yet is greyed out and says why, and the time left before you can give it again counts down on it. A soldier calls each order out in realm chat.',
    ],
  },
  {
    version: '0.207.0',
    date: '2026-12-11',
    title: 'Keeps worth holding',
    notes: [
      'Every keep now gives something to the realm that holds it. The war map (M) shows each keep\'s perk and lists the ones your realm has.',
      'Dun Harrow: the Merchant sells 10% cheaper. Brightwatch: your realm sees enemies 30% farther on the minimap. Caer Moss: you get up from death with 85% health and power instead of 60%.',
      'Thornhold: the gates of every keep its holder rebuilds have a quarter more health. Jarnfell: its holder\'s warbands and hordes march out with one more soldier. Wolfmark: 10% more realm points from kills.',
      'Thornhold and Jarnfell work for every realm, so the enemy gets them too when it holds them. Highcrown still opens the Cinder Vault stair.',
      'When your realm takes or loses one, realm chat says what it means: "Wolfmark is ours: 10% more realm points from kills." or "Wolfmark is lost, and its hunters with it."',
    ],
  },
  {
    version: '0.206.0',
    date: '2026-12-11',
    title: 'The war remembers',
    notes: [
      'The keeps stay as you left them. Take Wolfmark tonight and it is still yours tomorrow, unless someone has taken it back in the meantime.',
      'The war goes on while you are away. For every twenty minutes you are gone, one keep changes hands, up to twelve. The realms that hold least are the hungriest, and each goes first for the keep nearest its own gate.',
      'When you come back, realm chat tells you what happened ("While you were away: Hroth took Wolfmark from Valmora.") and a banner says how many keeps changed hands.',
      'The war belongs to the world, not to one hero: all your heroes share it, and each ?seed= world has its own.',
      'Menu → Start the war afresh puts every keep back with the realm that first held it.',
    ],
  },
  {
    version: '0.205.0',
    date: '2026-12-10',
    title: 'Voices',
    notes: [
      'Fighters have voices. Warbands shout a war cry as they storm a keep, rally with a call when they press on, and cry out when they fall back.',
      'Heroes and soldiers grunt with effort on a heavy blow, cry out when they are badly hurt and give a last cry when they fall. You hear your own hero too.',
      'Men, women, Hroth brutes and the small folk each sound different, and every character keeps the same voice all game.',
      'Monsters have their own: wolves yelp, bears, boars and the dead roar, spiders, rats and harpies shriek, trolls bellow, and treants and giants rumble. A boss roars when it speaks and when it flies into a rage.',
      'Voices come from where the speaker stands and carry only so far. Never more than two speak at once, so a big battle stays readable. Mute sound silences them like everything else.',
    ],
  },
  {
    version: '0.204.0',
    date: '2026-12-10',
    title: 'The sound of war',
    notes: [
      'You can hear the war before you see it. Fighting on the frontier and keeps under attack carry up to about 600 metres, as a din of steel, shouts and war drums.',
      'A skirmish far off is a faint murmur. A big battle or a siege is a roar, louder and clearer the closer you get, and it comes from the direction of the fight, so you can follow it.',
      'As you reach the fight, the din fades and you hear the actual blows around you instead.',
      'A keep gate breaking can be heard a long way off, as a dull boom that arrives a moment late, the farther away the later.',
      'Mute sound silences it like everything else.',
    ],
  },
  {
    version: '0.203.0',
    date: '2026-12-10',
    title: 'Music',
    notes: [
      'Realmfall has music. It follows where you are: each realm\'s towns by day and by night, the wilds, the frontier, the dungeons, a keep under siege, and a boss fight.',
      'Each realm has its own sound: Valmora bright and lilting, Eldwyn airy, Hroth low and dark.',
      'When a fight starts, drums and a driving bass come in on the beat, and they leave a few seconds after the last blow. A boss has its own theme from the moment it is pulled, and so does a keep being fought for around you.',
      'Short phrases mark a new level, a boss defeated and your death. The music steps back while a keep\'s capture fanfare plays.',
      'Menu has a Music slider, saved with your other settings. Slide it to nothing to turn the music off. Mute sound silences it too.',
    ],
  },
  {
    version: '0.202.0',
    date: '2026-12-10',
    title: 'Keeps under fire',
    notes: [
      'A keep gate now shows the beating it takes. It cracks after its first quarter is gone, splits with a plank torn out at half, and buckles with boards missing and its bar sagging at the last quarter.',
      'A broken gate is a shattered frame, with splintered stubs at the hinges and its planks lying in the gateway.',
      'A keep under heavy attack catches fire. Flames take hold on the gatehouse first, then along the walls, and at the worst on a tower roof, with sparks rising from each.',
      'A skirmish at the gate is not enough to set a keep alight. The fires die down over most of a minute after the fighting stops.',
      'At night the burning walls light the keep and anyone fighting under them.',
    ],
  },
  {
    version: '0.201.0',
    date: '2026-12-10',
    title: 'Blows that land',
    notes: [
      'Heroes and monsters now react to the blows they take. A hit makes them recoil away from whoever struck, harder for a heavy hit or a critical one.',
      'A shield bash, a shield slam, a pounce, a rush, a ground slam or a charging beast shoves its target back a step, and it stumbles before it recovers.',
      'A blocked blow makes the defender brace behind the shield, and a parry turns them with the blade.',
      'Someone stunned sways on their feet under the stars for as long as the stun lasts.',
      'A heavy killing blow throws the body back before it falls.',
      'These are only drawn. Nobody is actually moved, so positioning in a fight works exactly as before.',
    ],
  },
  {
    version: '0.200.0',
    date: '2026-12-10',
    title: 'Thorns, lights and mirrors',
    notes: [
      'Mother Thistle sings to the briars. A ring creeps after up to four of you, and whoever it catches is held fast in a thorn briar and can’t cast for 12 seconds, however hard they are hit. Cut the briar down to free them, the healer first. She no longer roots people with strangling vines at random.',
      'The Gloamwing flickers and draws on up to three of the wisps round it, and a light marks each one it is feeding on. When it finishes it heals for every one still alight and comes back where the last one is. Put the wisps out first, and mind their burst when they go. It now splits off wisps once, at half health, instead of twice.',
      'At two-thirds and one-third health the Pale Seer splits into three and begins a long prophecy of killing frost that chills and slows everyone near her. Only the real Seer casts. Her images shatter at a single blow, and one blow on her breaks the prophecy off. You lose your target when she splits, so look for the one casting. She no longer calls ice wraiths or freezes people with Dread.',
      'Your hired companions answer these too: they cut the healer free first, then the rest, put out the wisps the Gloamwing is feeding on, and go straight for the real Pale Seer.',
      'Every boss in the three home dungeons and the vault below now has a move of its own to watch for.',
    ],
  },
  {
    version: '0.199.0',
    date: '2026-12-10',
    title: 'The barrow wakes',
    notes: [
      'Sexton Mord now tolls the barrow bell. While he holds the rope, a mark glows under every body lying near him, and beside him where the chapel’s own dead lie under the floor. When the bell tolls, the bodies get up again at half health and skeletons climb out of the floor. Hitting him won’t stop it: stun him or silence him before it rings.',
      'Lady Ashgrave fixes her dead stare on one of you, usually not the one holding her, and a ring follows them about while she does. Get out of her sight before it ends, round a corner or well away from her, or dread holds you for four seconds. She no longer freezes people with Dread at random.',
      'At 60% and 30% health, four graves heave round the Barrow King. Stand on one to hold it shut; a skeleton climbs out of each grave left alone. This replaces the guard he used to call to his side.',
      'Your hired companions answer these as well: one caught in Lady Ashgrave’s stare runs out of her sight, those with a stun or a silence use it on the bell-ringer, and all but your tank go and stand on a grave.',
    ],
  },
  {
    version: '0.198.0',
    date: '2026-12-10',
    title: 'Mind the ground',
    notes: [
      'Five bosses now have a signature move you can see coming. The ground they aim at glows and fills while they wind up, then the blow lands on whoever is still standing in it. Step out in time and it misses.',
      'The Keeper of Coals hurls burning coals at up to three of you (four once badly hurt), and the ground stays alight for a few seconds afterwards. The Ash Sentinel raises its blade for a long overhead blow that splits the floor in a line and stuns. Hrimthurs breathes a cone of freezing frost that slows.',
      'The Rotheart heaves its roots up all round it and holds fast whoever they catch. Skadi’s Hound howls, marks one of you, often not the one holding its attention, and charges down the line. The lane follows its prey until the last moment.',
      'Bosses use their moves more often once below half health. Your hired companions step out of the marked ground, as they do for the Forge Regent’s furnace.',
      'The Rotheart’s roots and Hrimthurs’ frost breath no longer strike without warning: they are these moves now.',
    ],
  },
  {
    version: '0.197.0',
    date: '2026-12-10',
    title: 'Monsters that think',
    notes: [
      'Brigand bowmen back away when you close to melee, calling “Keep back!”, and shoot again from range. They only manage a few steps a fight: chase them down, or root or slow them, and they stand.',
      'Monster casters look after their side before they attack. Grave callers mend a badly hurt ally, and mistcallers cast a mist ward on their own that soaks up blows. Watch for the cast and break it with a hit.',
      'A badly wounded wolf or wild boar howls or squeals for its kin, then runs to the nearest one and brings it back into the fight. Hit it while it calls and it fights on alone.',
      'A brigand chief you pull shouts “To me! Take them!” and the brigands camped near him come running. Interrupt the shout to fight him alone.',
      'The combat log no longer says an outlaw “attack you” or “shoot you”: it now reads “attacks” and “shoots”.',
    ],
  },
  {
    version: '0.196.0',
    date: '2026-12-10',
    title: 'Outlaws in their own clothes',
    notes: [
      'Outlaws and cultists no longer all look alike. Brigands hide their faces behind a scarf under a deep hood, and their bowmen carry a quiver of arrows on their backs. A brigand chief wears a fur mantle over the shoulders.',
      'Fallen knights carry a shield, and their cloaks hang in rags. Mistcallers go masked in tattered robes, and grave callers carry a lantern at the hip that burns in their own colour.',
      'Oathbreakers in the outer reaches were the last monsters still built from blocks. They are now armoured knights with spiked pauldrons and a torn cloak.',
    ],
  },
  {
    version: '0.195.0',
    date: '2026-12-08',
    title: 'Sightings',
    notes: [
      'Realm chat now calls out enemy groups that your realm’s soldiers, guards and keeps have seen, the way players do in a war: “twenty-odd Eldwynn crossing toward Wolfmark from the south.” Heads are counted roughly, places are named by the nearest keep, and a group on the move is said to be heading somewhere.',
      'Sightings are a lead, not a map. Some come in a minute late, some miscount, and no one calls out what they could not see, so hidden enemies and groups that keep out of sight go unreported. Big groups, and those near you or near your realm’s keeps, are called out first, and never more than one every 20 to 30 seconds.',
      'Keeps no longer see hidden enemies: a stealther creeping past the walls stays off your minimap until someone sees through the shadows.',
    ],
  },
  {
    version: '0.194.0',
    date: '2026-12-08',
    title: 'Only what you can see',
    notes: [
      'The minimap no longer shows every enemy for 180 m around you. An enemy only appears while you, someone from your realm near it, or a keep your realm holds can see it: within about 90 m by day, less at night, in the rain and in the morning mist, and not hidden behind a hill. Scouting and keeping out of sight now matter, and an ambush or a flank can take you by surprise.',
      'When you lose sight of an enemy, a red cross marks where it was last seen and fades away over 20 seconds. A group lost together leaves one cross.',
      'Your own realm’s people, monsters and townsfolk show on the minimap as before.',
    ],
  },
  {
    version: '0.193.0',
    date: '2026-12-08',
    title: 'Farm defences',
    notes: [
      'From level 5 to 20, the Taskmaster sometimes warns that brigands are on their way to your homeland’s farmstead. Take the defence and you have a few minutes to get there; a red house marks it on the map and minimap, and the task tracker counts down.',
      'Once you reach the farm, the family runs for the barn and the raiders come up the road in waves, two or three of them, with a short breather between. Swordsmen first, then bowmen with them.',
      'Beat every wave and the farm is safe: the Taskmaster pays more than for a cull, and sometimes a Fine item. Come too late, fall, or leave the farm to them, and it is plundered: its sails hang still and its flock is gone for twenty minutes of play.',
    ],
  },
  {
    version: '0.192.0',
    date: '2026-12-08',
    title: 'Relic recoveries',
    notes: [
      'From level 5, the Taskmaster sometimes asks you to recover a relic from one of your homeland’s ruins: a knight’s reliquary from an old Valmoran chapel, a moonstone torc from a fallen Eldwyn colonnade, a jarl’s arm-ring from the feet of a Hroth colossus.',
      'Go to the ruin, find the spot marked by a gold diamond on the map and minimap, and press F to search. It takes a few seconds of standing still, away from any fight.',
      'When you find the relic, two of the ruin’s guardians rise to take it back: skeletons and wights in Valmora, spriggans and wisps in Eldwyn, ice crawlers and wraiths in Hroth. Beat them both and the relic is yours. Die or walk away and they sink back into the stones with it, and you must search again.',
      'A recovery pays a little more than a cull, and sometimes a Fine item as well.',
    ],
  },
  {
    version: '0.191.0',
    date: '2026-12-08',
    title: 'Bounties',
    notes: [
      'From level 5, the Taskmaster sometimes has a bounty as well as a cull: a price on one named monster of your homeland near your level, with word of where it was last seen. It might be Old Greyjaw, Black Hesk or, at level 20, a lord of the outer reaches.',
      'A bounty pays half as much again as a cull in experience and twice as much copper, and a Fine item on top. It counts only if you or your companions bring the monster down.',
      'An orange ring on the map and minimap marks where the monster was last seen. It is somewhere in that ring, not at its middle. The task tracker names it and how far off the ring is.',
      'Six new named monsters roam the homelands: Crooked Ned and the Gnawing Widow in Valmora, Old Mossback and Briarback in Eldwyn, and Clackjaw and Skrieka the Shrill in Hroth.',
    ],
  },
  {
    version: '0.190.0',
    date: '2026-12-08',
    title: 'The outer reaches',
    notes: [
      'The wild far flanks of every homeland are now its outer reaches: the Oathless Marches in Valmora, the Deepwild in Eldwyn and Utgard in Hroth. They are shaded on the map (M), and their name comes up as you cross into them.',
      'Every camp in the reaches is an elite pack of level 19 to 21. One elite is a fair fight for a careful hero at level 20; a whole pack wants companions.',
      'Three new monsters live only there. Oathbreakers are fallen Valmoran knights with a sweeping cleave. Grove wardens, Eldwyn’s pale treants, ward their packmates against harm from afar; hit a warden while it casts to break the spell. Rime jotuns are Hroth’s lesser frost giants, with a freezing breath.',
      'Each realm’s reaches have a named lord who comes back only after a long while. Ser Varric the Forsworn calls the oathbreakers of nearby camps to him once he is hurt, so fight him apart from them. Oldroot the Wakeful shelters its whole grove at once. Hrungnir Frostbrow stamps, drops a shoulder and charges: step aside. Each always drops a Superior item, and now and then an Artifact as well.',
      'Elites in the reaches drop Fine or Superior items far more often than other monsters outside a dungeon.',
      'At level 20, the experience you would have earned from a monster now comes to you as realm points.',
    ],
  },
  {
    version: '0.189.0',
    date: '2026-12-08',
    title: 'Groups that know when to run',
    notes: [
      'Groups on the frontier now size up a fight before they join it. They count how many enemies are left, how hurt they are and how tough they are. A horde will fight anything. An elite group takes on up to half again its own strength. A warband marching on a keep stops and waits while a much bigger force goes past.',
      'Groups can break. When a group has lost enough of its people and is still outnumbered, it falls back to its nearest keep or its gate. Hordes break early and elite groups late. Whoever is out in front, or rooted, stunned or asleep, is left behind to fight on. Once a broken group has rested it goes out again. An elite group sends two of its own after anyone who runs.',
      'Roaming groups now head for the fighting: keeps under attack, and fights their own realm is in. While a realm besieges a keep, one of its roaming groups waits on the road from the defenders’ gate to catch their reinforcements. Small leftover groups join a bigger one of their realm going the same way, and a horde takes in everyone it passes.',
      'Each realm’s elite group is now a company that keeps coming back: the same name and the same people each time it goes out. If it kills you, your realm chat says so, and it comes looking for you again. Wiping it out is announced to everyone and worth 500 realm points to you if you helped.',
      'The war has a daily rhythm. Hordes gather in the evening, and stealthers and pairs go out at night. A realm holding fewer keeps than the others sends out more soldiers to win them back. Your realm’s groups on the war map now also say when they are falling back or watching a road.',
    ],
  },
  {
    version: '0.188.0',
    date: '2026-12-08',
    title: 'Fanfares for the fallen keeps',
    notes: [
      'When a keep falls, the realm that took it now sounds a fanfare on its own instruments. Valmora has rising brass over a snare roll and a timpani stroke, with a lute on the last note. Eldwyn has two horns over a rolling harp, ending on a held chord. Hroth has a deep war horn over a marching drum, ending in a war shout.',
      'You can tell from the sound what happened. When your realm takes a keep, its fanfare rings out. When your realm loses one, you hear the enemy fanfare quiet and far off, then a lament from your own realm: Valmora’s bell, Eldwyn’s falling harp or Hroth’s sinking horn. Other realms’ captures sound far away.',
      'Captures also sound near or far. At the walls you hear the full fanfare, and from across the map a quieter, duller call that you can still hear.',
      'A gate breaking now sounds like splintering timber, then the gate falling, then the attackers’ shout as they pour in.',
    ],
  },
  {
    version: '0.187.0',
    date: '2026-12-08',
    title: 'Swords on the war map',
    notes: [
      'The war map (M) now shows fighting out in the open frontier, not only at the keeps. Crossed swords mark roughly where a fight is, small, medium or large by how many are in it, so you have somewhere to head.',
      'The map hears of fights late and in broad strokes. Its marks change only every half minute to a minute, show where a fight was to within about sixty paces, never say who is fighting or how many, and fade a minute or two after the fighting stops. When you get there, it may be over.',
    ],
  },
  {
    version: '0.186.0',
    date: '2026-12-06',
    title: 'All sorts on the frontier',
    notes: [
      'The realms no longer send out only warbands of six to nine. You will also meet hordes of up to twenty lower-level soldiers who swarm the keeps but react slowly and spread their blows, and elite groups of eight level-20 fighters who put your healer to sleep and then all strike the same target.',
      'Not everyone goes for the keeps. Elite groups and pairs roam the frontier looking for fights they can win and leave bigger groups alone. Lone stealthers hunt heroes who are on their own. Small bands of ambushers lie hidden beside the roads.',
      'Each elite group fights under its own company name, such as the Ashen Vow or the Iron Wolves, shown over its members’ heads and on your target.',
      'The war map lists your realm’s groups by kind or company, and says what each is doing: roaming, lying in wait or marching on a keep. Your realm’s soldiers say so too when you talk to them, and in realm chat when they set out.',
    ],
  },
  {
    version: '0.185.0',
    date: '2026-12-05',
    title: 'Solid stone',
    notes: ['You can no longer walk through the ruins in the wild or the farms’ windmills and barns. Step into a broken tower through its breach, a chapel by its west door and a barn by its open doors, and walk between the columns of a colonnade or the piers of an aqueduct. Monsters and your companions go round them, or in by the same way, to reach you.'],
  },
  {
    version: '0.184.0',
    date: '2026-12-04',
    title: 'Summits and saddles',
    notes: ['The mountain ranges no longer top out at one even height. Sharp peaks climb well above the old crest, with ridges running down from them, and the low saddles between them stay as they were. Every valley, pass, road, town and keep is just where it was, and so is every tree, rock and camp you can walk to.'],
  },
  {
    version: '0.183.0',
    date: '2026-12-04',
    title: 'Hirelings who know their trade',
    notes: [
      'Hired healers now learn their ward. From level 20 a Cleric or Druid throws Shield of Faith, and a Seer Fate’s Ward, over a friend who is nearly down, before renewing and mending them.',
      'Every hireling of a role now comes with the same skills, however many times you hire one and after you reload. A hired Warden always knows Challenge, and a hired Wizard leads with Storm: Lightning and Stillness.',
    ],
  },
  {
    version: '0.182.0',
    date: '2026-12-04',
    title: 'Fire underground',
    notes: [
      'The torches, braziers and candles of Barrowdeep and the Cinder Vault now burn: their flames lick, lean and stretch, each out of step with the next, where before they stood frozen.',
      'Torches and braziers throw sparks that climb, drift and go out.',
    ],
  },
  {
    version: '0.181.0',
    date: '2026-12-04',
    title: 'Sun through the trees',
    notes: [
      'In the woods the sun now comes down past the crowns in slanting shafts of light, with the dust of the wood drifting lit inside them.',
      'They are long and warm when the sun is low, thin and near upright at noon, and thickest in the mist of early morning.',
      'There are none at night or in the rain, and none from a tree standing alone in a field.',
    ],
  },
  {
    version: '0.180.0',
    date: '2026-12-04',
    title: 'Mountain walls',
    notes: [
      'The mountain walls no longer look like a pale crumpled sheet. Snow has slid off their steep faces, which now stand as dark rock, and lies only on the ledges, in the gullies and along the crests.',
      'High ground is clearer from across a valley: the haze keeps to the low land, so a far range shows its faces and its white cap above the mist at its foot.',
      'The same holds close to: walk up to a snowy cliff and you find rock where it is steep and snow where it can lie.',
    ],
  },
  {
    version: '0.179.0',
    date: '2026-12-04',
    title: 'Hot springs',
    notes: [
      'Hroth has hot springs: a handful of small pools of milky blue-green water that never freeze, each inside a pale crust of mineral.',
      'Round each one the snow has melted back to dark wet earth, and the ground it keeps warm is thick with grass.',
      'Steam stands over every spring and leans away on the wind, thicker in the cold of the night, so you can pick one out from across the tundra.',
    ],
  },
  {
    version: '0.178.0',
    date: '2026-12-04',
    title: 'Spindrift',
    notes: [
      'The wind now lifts the snow. Over open snow, thin veils of it stream along the ground in gusts, crossing your path and washing round your boots before the gust passes.',
      'Where the ground falls away downwind, the crest of a ridge smokes with blown snow.',
      'You will meet it on the snow patches of Hroth and on the high snowfields of every land; none blows under trees.',
    ],
  },
  {
    version: '0.177.0',
    date: '2026-12-04',
    title: 'Ferns in the shade',
    notes: [
      'Ferns have been redrawn: arching, feathered fronds in a deeper green, in place of the bright zigzag leaves that stood all over the frontier camps.',
      'They now grow in beds on the floor of a wood, thick under one stand of trees and absent from the next, and leave the open meadow to the grass and flowers.',
    ],
  },
  {
    version: '0.176.0',
    date: '2026-12-04',
    title: 'Moths and shooting stars',
    notes: [
      'After dark, moths circle the lanterns, torches and campfires: a few pale flecks looping in close to the glass and swinging out again. They keep away in the rain, and there are none in the cold of Hroth.',
      'Watch the night sky and now and then a shooting star crosses it, gone in a moment.',
    ],
  },
  {
    version: '0.175.0',
    date: '2026-12-04',
    title: 'Trees with their roots in the ground',
    notes: [
      'Every tree stands on roots now. Walk up to an oak and its foot spreads into buttresses that run out and down into the ground, each one different; a great oak has the heaviest, a birch and a spruce slighter ones. A trunk used to end in a plain round flare.',
      'Bark is ridged: long plates with dark furrows between them and light along their edges, in place of a few thin dark lines.',
      'Moss grows low on one side of a trunk and along the backs of its roots, and an oak carries the stub of a limb or two it lost long ago.',
    ],
  },
  {
    version: '0.174.0',
    date: '2026-12-04',
    title: 'Names on the map',
    notes: ['Walk up to a ruin to learn its name and earn discovery experience. A broken column marks the place on your map from then on. Hover over the mark to read its name.'],
  },
  {
    version: '0.173.0',
    date: '2026-12-04',
    title: 'Mud where the boars wallow',
    notes: [
      'Where boars and river rats lair there is a proper wallow now: a pool of standing water, wet dark mud round it, a lip of earth they have pushed up, and trodden ground running out into the grass or snow. It used to be a flat brown shape lying on the ground.',
      "The shore crabs' hollows are wet sand round a tide pool.",
    ],
  },
  {
    version: '0.172.0',
    date: '2026-12-04',
    title: 'A window through the trees',
    notes: [
      'A tree between the camera and your hero no longer hides them. The part of it in the way opens like a window, so you can always see where you are, and closes again as you move on. The tree keeps its shadow.',
      'With your back against a spruce the screen used to fill with boughs; now nothing of a tree is drawn right against the lens.',
    ],
  },
  {
    version: '0.171.0',
    date: '2026-12-04',
    title: 'Tracks in the snow',
    notes: [
      "Walk across Hroth's snow and you leave a trail of footprints behind you, left and right, that fills in and fades after a minute or so.",
      'So does everyone near you: your hirelings, soldiers, townsfolk and beasts, with bigger prints for bigger feet. Fresh tracks tell you which way something went.',
      "The wet sand and mud at the water's edge takes prints in every realm; they close up sooner there.",
    ],
  },
  {
    version: '0.170.0',
    date: '2026-12-04',
    title: 'Heather on the moors',
    notes: [
      "Hroth's open ground is moorland now. Heather grows thick in wide swathes over dark peat, green close to and purple with bloom from a little way off; one lies just west of Skelvik.",
      'Between the moors the dry grass stands in taller tussocks, and one in five is white with frost.',
      'A heather plant is a ragged cushion bristling with flowering sprigs, where it used to be a flat green pad with a few pink spikes.',
    ],
  },
  {
    version: '0.169.0',
    date: '2026-12-04',
    title: 'A camera that minds the walls',
    notes: [
      "The camera stays on your hero's side of keep walls, towers, houses and the stones in the town squares. With your back to a wall it used to pass through and look at you from inside the building; now it comes in close and backs away again when there is room.",
      "New heroes, and heroes arriving in their town, stand a little further out from the middle of the square, so the first thing you see is the town and not the back of its fountain or, in Tir Aenwy, the inside of the moot stone.",
    ],
  },
  {
    version: '0.168.0',
    date: '2026-12-04',
    title: 'Lighter forests',
    notes: [
      'The game draws the same picture in a third fewer steps: the woods toward the horizon and the roads are each drawn at once instead of piece by piece. It should run more smoothly on laptops and older graphics cards. Nothing looks different.',
    ],
  },
  {
    version: '0.167.0',
    date: '2026-12-04',
    title: 'Smoke over the camps',
    notes: [
      'The camps beside the roads show from further off. By day a thread of grey smoke climbs from the ashes of each fire and leans with the wind; at night sparks fly up off the flames.',
      "The beds of Hroth's lakes are no longer patched with snow: the low drifts stop at the waterline.",
    ],
  },
  {
    version: '0.166.0',
    date: '2026-12-04',
    title: 'Lantern light on the hills',
    notes: [
      'A lantern, lamp or fire on sloping ground now lights the hillside round it. Before, the pool of light was cut off in a straight line wherever the ground rose: at lanterns on climbing roads, farm lamps, dungeon entrances and camp fires.',
    ],
  },
  {
    version: '0.165.0',
    date: '2026-12-04',
    title: 'Icefalls',
    notes: [
      'In Hroth the waterfalls have frozen where they fell: curtains of blue-white ice down the cliffs, swollen into columns and hung with icicles, with a heap of ice where each meets the lake.',
      'They stand still and silent, with no foam and no mist. The falls of Valmora, Eldwyn and the frontier run as before.',
    ],
  },
  {
    version: '0.164.0',
    date: '2026-12-04',
    title: 'Camps by the road',
    notes: [
      'Travellers have pitched camp beside the roads, in each realm and out on the frontier: a tent in the faded colours of the realm, a lean-to over packs and a bedroll, a log to sit on, a stack of firewood and a pot hung over the fire.',
      'By day the fire is out. At night it burns, lights the ground about it and shows from far down the road.',
    ],
  },
  {
    version: '0.163.0',
    date: '2026-12-04',
    title: 'Ducks on the water',
    notes: [
      'There are ducks on the lakes of Valmora, Eldwyn and the frontier: small rafts of them near the bank, green-headed drakes and brown hens, paddling about and tipping tail-up to feed.',
      'Walk up quietly and they let you watch. Run at them and they patter across the water, take off together and come down on another part of the same lake.',
    ],
  },
  {
    version: '0.162.0',
    date: '2026-12-04',
    title: 'Rock underfoot',
    notes: [
      'Rock you stand on or beside no longer breaks into blurred, stair-stepped blocks. Within a few strides a cliff or a rock shelf now shows the fine cracks between its thin beds, as it always did from further off.',
    ],
  },
  {
    version: '0.161.0',
    date: '2026-12-04',
    title: 'Falling water',
    notes: [
      'There are waterfalls now. Where a mountain drops straight into a lake or the sea, meltwater comes down the face: a thread where it seeps out of the rock, a broad white ribbon by the time it reaches the water.',
      'At the foot it breaks in a fan of foam among wet rocks and throws up mist that drifts off on the wind. You can pick one out from the far shore, by day or under the moon.',
      'Walk up to one and you will hear it: a low roar from a way off, and the rush of the water itself when you stand beside it.',
    ],
  },
  {
    version: '0.160.0',
    date: '2026-12-04',
    title: 'Rock that looks like rock',
    notes: [
      'The great boulders at a wolf’s den, a bear’s cave or an eagle’s eyrie used to be smooth-sided balls. They are now broken stone: broad flat faces where the frost has split them, sharp edges between, each one a different shape.',
      'The same goes for the bigger loose stones lying about dungeon doors, ruins, stone circles and burnt farmsteads.',
    ],
  },
  {
    version: '0.159.0',
    date: '2026-12-04',
    title: 'Smoke over the keeps',
    notes: [
      'You can now see the war from the hills. A keep that is being fought for sends up smoke from its gate wall: a grey-brown column that climbs high over the battlements and leans with the wind, plain to see from the next valley.',
      'While the fighting lasts there is fire at the gate: embers rising along the foot of the wall and, after dark, a red glow in the gateway and on the wall-walk that marks the keep out from far off.',
      'When the fighting stops the smoke thins from the top down and is gone in a couple of minutes. A keep that has fallen smokes black for two minutes after, so you can tell a lost keep from a held one at a glance.',
    ],
  },
  {
    version: '0.158.0',
    date: '2026-12-04',
    title: 'Things to find',
    notes: [
      'There is more out in the wild worth walking to. On the lake shores lie the wrecks of old ships, cast up and heeled over on the strand: planking gone from the side in the air, ribs standing bare, the mast snapped and fallen across the bank with loose planks strewn round it. Two in each realm.',
      'On hilltops stand rings of tall stones round a flat altar, a few of them long fallen. Valmora’s are pale and bare, Eldwyn’s are mossed on their north faces, and Hroth’s are cut with runes and carry snow. Each realm has one, and two more stand in the frontier.',
      'In the frontier, where the war has passed through, are farmsteads that did not survive it: broken walls blackened toward the top, a chimney still standing over its hearth, and charred rafters fallen in on the floor.',
      'Trees and reeds keep clear of all of them, so each can be seen from a good way off.',
    ],
  },
  {
    version: '0.157.0',
    date: '2026-12-04',
    title: 'Fish on the rise',
    notes: ['Watch a lake on a fair day. A small splash sends rings across the water, and sometimes a silver-green fish breaks the surface before diving back in.'],
  },
  {
    version: '0.156.0',
    date: '2026-12-04',
    title: 'Deer at the wood’s edge',
    notes: [
      'The country between the towns is no longer empty of anything that is not trying to kill you. Small herds of deer graze where open ground meets the woods: a stag with his antlers, his hinds, and now and then a fawn. In Hroth’s snow they are pale reindeer.',
      'Deer are shy. Walk toward a herd and every head comes up and turns to watch you. Come closer and they are gone, bounding off together to settle a long bowshot away. Leave them be and in time they drift back to where they were.',
      'Hares sit in the meadows, brown in the green realms and white in the north. One will sit up to look at you and hold still until you are nearly on it, then dash off jinking from side to side and freeze again.',
      'They are only there to be seen: they cannot be fought, they are in nobody’s way, and they keep off the roads and out of the towns.',
    ],
  },
  {
    version: '0.155.0',
    date: '2026-12-04',
    title: 'Wards, stars and embers',
    notes: [
      'What a spell leaves on someone now shows on them, friend or foe, so you can read a fight from where you stand and not only from the target frame.',
      'A ward wraps whoever carries it in a faint shell: violet for Rune Ward, Mana Ward and Fate’s Ward, gold for Shield of Faith, green for Shimmer. The shell flares each time it soaks a blow and is gone the moment it is used up.',
      'Three stars wheel round the head of anyone stunned, for as long as the stun lasts.',
      'Embers rise off whoever is burning and dark wisps off those the void is eating. Green drops fall from the poisoned and red ones from the bleeding.',
      'A broken ring closes again and again on the feet of anyone slowed: blue for frost, brown for a hamstring or a crippling arrow, green for briars and poison.',
    ],
  },
  {
    version: '0.154.0',
    date: '2026-12-04',
    title: 'Blows you can read',
    notes: [
      'Abilities that go off at once used to make a sound and nothing more. Now you can see them. A Shield Bash or a Slam lands in a burst of stars at the head of whoever took it.',
      'A Taunt, a War Cry, a Howl or any other shout throws rings of sound forward from the mouth, red for a taunt.',
      'Shadowstep leaves a dark streak from where you were to where you are, with a puff of smoke where you went out of sight. A Pounce or a Rush leaves a pale one, and stars where it lands.',
      'Sweeping Blow, Whirling Axe and Fan of Knives cut a ring round you at the waist, out to their reach.',
      'Sword, axe and dagger styles cut a wider arc than a plain blow, coloured by what they leave: red for a wound that bleeds, blue for one that slows, gold for one that stuns, white for an opener or a finisher.',
      'Second Wind, Ignore Pain, Raging Power and Purge rise round you in twinkles of their own colour. The dust a blow raises is fainter than it was.',
    ],
  },
  {
    version: '0.153.0',
    date: '2026-12-04',
    title: 'Spells with a shape',
    notes: [
      'Spells no longer fly as plain balls. Each school of magic has a bolt of its own: holy power goes as a turning star, the void as a dark orb with a bright rim, nature as a thorn winding a green trail, raw energy as a crackling orb, light as a white lance. Every bolt draws a trail behind it and bursts where it lands, and one that misses goes out in a grey puff.',
      'Area spells light the ground they are cast on. A torn front of light races out over the grass, following the slope instead of hovering above it, and leaves its mark for a moment: scorched earth after fire, rime after frost, a dark stain after the void. Flames rise from fire, shards of ice fly out and fall, holy light climbs, spores swirl, lightning skitters, and the void draws everything in before it throws it up.',
      'Blessings and small heals settle as soft twinkles winding up round you, with a ring opening at your feet, in place of square specks.',
      'A new level is a real pillar of light: a streaked column that shoots up and thins, a ring racing out across the ground, and motes climbing it.',
      'Arrows have heads and fletching and point the way they fly. While you cast a spell, motes of its colour are drawn in to your hand.',
    ],
  },
  {
    version: '0.152.0',
    date: '2026-12-03',
    title: 'Cleaner cliffs',
    notes: [
      'Mountain faces no longer look as if they had been painted in camouflage. The dark round blotches that covered any cliff leaning back from the vertical are gone: water staining now hangs down the rock in streaks, in runs where the water finds its way over.',
      'Seen from the valley floor, the blocks a cliff is broken into are shaded as worn facets rather than outlined in thin pencil lines. Close to, the cracks and beds are as sharp as before.',
      'The two greys of bare rock now shade into each other instead of meeting at a hard edge.',
    ],
  },
  {
    version: '0.151.0',
    date: '2026-12-03',
    title: 'Ruins in the wild',
    notes: [
      'Someone lived here before the three realms. Out in the wild, off the roads, you will now come on what they left: a watchtower broken open with its stair still winding up inside, a chapel with no roof and its east window standing, a run of aqueduct arches with the last one fallen, and a colonnade on its steps with one column lying in drums in the grass.',
      'In Hroth and out in the frontier a colossus lies where it was thrown down: the feet still on the plinth, the trunk beside it, and the helmed head rolled clear and looking at the sky.',
      'Each land has weathered its ruins its own way: moss and ivy in Valmora, thick green growth in Eldwyn, snow and icicles in Hroth, bare dry stone in the frontier. There are five in each land and they stand in the same places for everyone.',
      'The trees keep off the ground a ruin stands on, so each one sits in a small clearing you can see from a way off.',
    ],
  },
  {
    version: '0.150.0',
    date: '2026-12-03',
    title: 'Scouting work',
    notes: [
      'The Taskmaster has a second kind of work for heroes of levels 3 to 10: scouting. Take the survey and you are sent down the gate road to a named lookout, told which way it lies, about how far, and which shoulder of the road its stake stands on.',
      'The stake is a tall pole flying your realm’s pennon. Stand by it, press F and keep still for three seconds with nobody fighting you. Take a step or a blow and you must look again. Then carry your report home for half the pay of a cull, with no killing asked of you.',
      'Your task tracker counts down the distance, the stake shows on the minimap when you are near, and the war map (M) rings the stretch of road to search.',
      'Each lookout is wanted once, and the far ones only when you are fit to reach them: five surveys in all between levels 3 and 10. You still carry one task at a time, and can give a survey up at the Taskmaster like any other.',
    ],
  },
  {
    version: '0.149.0',
    date: '2026-12-03',
    title: 'A name earned',
    notes: [
      'Your hirelings can now earn a name. Bring down the Barrow King, the Rotheart or Hrimthurs, and every companion who was in the fight, on their feet or not, is called after it from then on: “of Barrowdeep”, “of the Hollow” or “of Hrimgard”.',
      'The name shows beside theirs in the Captain’s company list and under it in the world. Each hireling keeps the first one they earn, through reloads and whoever else comes and goes. A companion who was not there earns nothing, and neither does anyone for a lieutenant.',
      'It is an honour and nothing more: wages, loot, experience and the fighting are as they were.',
    ],
  },
  {
    version: '0.148.0',
    date: '2026-12-03',
    title: 'Out of the shadows',
    notes: [
      'A hired Cutthroat, Shade or Nightwolf now earns its fee. When you go for an enemy, your stealther slips into the shadows, works round behind it and opens with Ambush. A recruit too green for Ambush opens with a Stab, and one that is seen coming chokes with a Garrote instead.',
      'It gives the flank about three seconds. If the enemy keeps turning, stands with a wall at its back, or lands a blow first, your stealther goes straight in and fights in the open.',
      'An enemy you have only selected is left alone, and calling the company back still brings the stealther with it.',
    ],
  },
  {
    version: '0.147.0',
    date: '2026-12-03',
    title: 'A healer you can count on',
    notes: [
      'A hired healer now looks to your company first. When you or one of your hirelings falls below two fifths of your health, the healer heals whoever of you is worst off before anyone else, and no longer spends that moment on a passing guard or soldier.',
      'They will break off a spell at the enemy to do it, if they have a heal ready.',
      'Someone they cannot reach (fallen, out of sight round a corner, too far away) no longer holds up someone they can. Guards and soldiers fighting beside you are still healed once your company is safe.',
    ],
  },
  {
    version: '0.146.0',
    date: '2026-12-03',
    title: 'Paths and gardens',
    notes: [
      'The towns look lived in. A path is worn from every door to the square: bare trodden earth in Valmora with flat stones at the doorstep, stepping stones through the grass in Eldwyn, and boards laid over the mud outside a Hroth longhouse.',
      'Most houses keep a kitchen garden round the back, dug in rows: cabbages, leeks, pumpkins, sunflowers and beans up their poles behind a wattle fence in Valmora; herbs and flowers edged with mossy stones in Eldwyn, with a bee skep beside the bed; kale and turnips behind a low stone wall in Hroth. Here and there a spade is left standing, or a scarecrow in somebody’s old coat.',
    ],
  },
  {
    version: '0.145.0',
    date: '2026-12-03',
    title: 'The flocks',
    notes: [
      'The farms keep animals. A flock grazes loose on the meadow by each realm’s farm: ewes with their heads down, a ram, lambs, a few lying up. Valmora’s sheep are white with black faces, Eldwyn’s small and brown, and Hroth keeps dark shaggy goats with swept-back horns.',
      'They are shy. Walk up and heads lift; run at them and the flock bursts apart, then drifts back to its grazing once you have gone.',
      'Hens peck about each farmyard and scuttle out from under your feet.',
    ],
  },
  {
    version: '0.144.0',
    date: '2026-12-03',
    title: 'The town squares',
    notes: [
      'Valmora’s squares are laid in flagstones: courses of pale stone running across the square, long flags and short, with fine joints, a corner knocked off here and a cracked flag there. Before, the floor was a web of dark lines.',
      'In every realm each paving stone has its own tint: some cooler, some warmer, a few stained with iron. Hroth’s slate has a hairline of snow in its cracks where it had broad white bands.',
      'A name over someone’s head no longer swells to fill the screen when they stand between you and the camera.',
    ],
  },
  {
    version: '0.143.0',
    date: '2026-12-03',
    title: 'Battlefields and farms',
    notes: [
      'The keeps look fought over. The turf round every keep is trodden to mud along the foot of the walls, before the gate and along the besiegers’ line, with water standing in it, where meadow in flower used to grow up to the stone.',
      'The siege has left its gear behind: a row of mantlets facing the wall and stuck with the defenders’ arrows, a roofed ram abandoned short of the gate with a wheel off, scaling ladders still up against the walls and one broken on the ground, and out on a flank the charred frame of a trebuchet on burnt earth, its shot piled beside it.',
      'Arrows stand in the ground in flights where they fell short, fletched in all three realms’ colours. Shields lie in the mud, each realm’s its own shape; spears are driven in, some with a pennon still on them.',
      'Each besieger’s standard still stands where it was planted, its cloth in ribbons. Fires have left black rings and ash.',
      'Off to one side of each keep is a row of graves, each with what was his at its head: a sword, a helm on a spear, a shield, or two laths and a rag of his colours.',
      'Each realm has a farm beside its fields, with a windmill whose sails turn in the same wind the meadows lean from. Valmora’s is a whitewashed tower with a gallery and a red tiled cap; Eldwyn’s a boarded smock mill under thatch, with six sails; Hroth’s a post mill up on its trestle, its sails shuttered with board and snow on its roof.',
      'By each mill stands a barn with its doors open, hayricks, a cart, sacks of meal and a woodpile, on a yard trodden bare. After dark the mill’s windows are lit and a lantern burns over its door.',
    ],
  },
  {
    version: '0.142.0',
    date: '2026-12-03',
    title: 'The king’s procession',
    notes: ['In Barrowdeep’s north crypt, three figures cross a carved lintel. Touch their likenesses in order to see who rises when the king calls. You can recall the vision throughout your visit.'],
  },
  {
    version: '0.141.0',
    date: '2026-12-03',
    title: 'Greyjaw calls the pack',
    notes: ['When Old Greyjaw is wounded, he plants his paws, lifts his muzzle and howls. Interrupt his call or watch for living wolves running in from his camp.'],
  },
  {
    version: '0.140.0',
    date: '2026-12-03',
    title: 'The waterside',
    notes: [
      'The lakes are lived on. Each realm has fishing jetties on the shores near its town: a plank deck on piles out over deep water, a lantern at the end that is lit after dark, and on the bank a rack of fish drying, baskets, and an old boat turned over on trestles.',
      'You can walk out along a jetty and stand at the end of it, where before you would have waded.',
      'A rowing boat is moored at each jetty and rides the water, painted in its realm’s fashion.',
      'Lily pads float in the shallows of Valmora and Eldwyn, some in flower: white in Valmora, rose in Eldwyn. Hroth’s shallows carry plates of ice.',
      'Rocks break the surface near the shore in every realm.',
    ],
  },
  {
    version: '0.139.0',
    date: '2026-12-03',
    title: 'The roads',
    notes: [
      'The war roads are roads now. The tracks from each gate to its keeps and on to Highcrown have wheel ruts, a grassy crown and worn shoulders like the road from town, where they used to be a smear of bare earth.',
      'Fingerposts stand where roads part: outside each town, gate and keep, and on the way in to Highcrown. Each arm points at a place and has its name carved on it.',
      'Milestones mark the way, each realm’s in its own make: Valmora’s dressed and banded in the realm’s colour, Eldwyn’s a leaning mossed stone with a ring cut in it, Hroth’s a slab on end under snow.',
      'Lanterns line the road from each town to its gate, and after dark they light it.',
      'Where a road runs between two waters, posts and rails now fence both sides of the causeway.',
      'The war has left its mark: a cart that went no further lies beside the war roads, and sharpened stakes are driven in before the keeps.',
    ],
  },
  {
    version: '0.138.0',
    date: '2026-12-03',
    title: 'Lairs',
    notes: [
      'Monsters no longer stand about in an empty field. Every camp in the three realms is now a place: brigands keep a fire with lean-tos round it and a red rag on a pole; wolves den under leaning boulders among gnawed bones; headstones lean round a cairn where the dead walk; webs hang between dead trunks; a ring of toadstools grows round an old stump; a harpy’s nest sits on a stack of rock; wraiths haunt a ring of ice; boars wallow in churned mud.',
      'You can tell what lives there before you see it. Mistcallers burn a violet fire inside a ring of marked stones. Ogres keep a bigger fire, with a haunch on the spit and bones all round. Bears and trolls den under bigger rock, and the dens of rime wolves and trolls are fenced with ice.',
      'Campfires burn day and night. After dark they light the ground round them and show from a long way off, and the toadstools of sprites and wisps glow.',
      'Trees and long grass stand back from each camp.',
    ],
  },
  {
    version: '0.137.0',
    date: '2026-12-03',
    title: 'Light the beacon',
    notes: [
      'The watchpost on each gate road is a watchpost now. The grey post with a cone on top is a round drystone tower with an iron fire basket laid ready with logs, a ladder up its lee side, a woodpile, and the realm’s pennant on a pole. Hroth’s stands in drifted snow and Eldwyn’s is mossed.',
      'Lighting it is worth the walk. Flames stand a man’s height over the basket and lick and sway, sparks go up through them, and a column of smoke climbs and leans away on the wind, lit from below by the fire. After dark the blaze shows a long way down the road.',
    ],
  },
  {
    version: '0.136.0',
    date: '2026-12-03',
    title: 'The realm gates',
    notes: [
      'The three realm gates are rebuilt. The ring of grey slabs is now a ring of standing stones, each a different height and lean, with a mark cut into its inner face that glows in the realm’s colour, kerbstones between them, and a ring of light let into the paving.',
      'Each realm raised its own arch. Valmora’s masons turned a round one in dressed stone with a marked keystone. Eldwyn’s is pointed, on rough pillars the roots have climbed, under moss. Hroth stood two great stones on end and laid a third across them, under snow and hung with icicles.',
      'The way through is no longer a flat spinning disc. A veil fills the arch, turning slowly inward, bright at its rim, and you can see the country beyond through it. After dark it lights the stones and the paving around it.',
      'The Gatekeeper now stands before the arch, between its two fires, rather than behind it.',
      'The great stones at the dungeon doors lost the faint stripes that ran across some of their faces.',
    ],
  },
  {
    version: '0.135.0',
    date: '2026-12-03',
    title: 'Doors to the deep',
    notes: [
      'Every dungeon has a proper way in. Where two grey posts and a black square stood, a passage of great stones now runs back into a mound that rises out of the ground, with a kerb of stones round its foot, taller stones flanking the door, an avenue of standing stones leading up to it and a fire burning either side.',
      'Each is built of its own place. Barrowdeep is a turfed barrow with marks still glowing on its lintel. Rotheart Hollow is bound in roots that meet over the door, mossed over and ringed with glowing caps. Hrimgard Deep is a mouth of blue ice hung with icicles, under drifted snow. The stairs to the Cinder Vault are black, iron-bound masonry in a heap of clinker, some of it still alight.',
      'Look down a passage and the dungeon’s own light comes up the stair. The fires at the doors flicker, and burn day and night.',
      'Trees and long grass stand back from the mounds and the avenues.',
    ],
  },
  {
    version: '0.134.0',
    date: '2026-12-03',
    title: 'New trees and farmland',
    notes: [
      'Willows grow by the water: wide, pale trees whose leaves hang in curtains almost to the grass, wherever a lake or river is a few strides away.',
      'Valmora plants poplars. Tall, narrow rows line the road from Caer Lumen to its gate and stand as windbreaks across the meadows, so the realm can be told from a hilltop.',
      'Two orchards beside Caer Lumen are in pink and white blossom, and a blossoming tree turns up here and there in Valmora\'s woods.',
      'The frontier\'s maples have turned: about a third of its broadleaf trees are red or gold among the green oaks and the pines.',
      'Each realm farms outside its town. A few fenced fields lie on the gentle ground nearby: wheat for Valmora, flax in blue flower for Eldwyn, hay for Hroth.',
      'Half the fields stand, the crop in rows taller than any meadow, with a scarecrow in the realm\'s colour. Half are cut to stubble, with the sheaves stood up in stooks to dry. Fields show from a hilltop and on the map as patches of their colour.',
      'Every tree that stood before stands where it did, but for the few cleared to make the fields.',
    ],
  },
  {
    version: '0.133.0',
    date: '2026-12-03',
    title: 'Leaves on the far trees',
    notes: [
      'Distant oaks, birches and bushes keep their leaves. Far trees used to turn into plain faceted lumps; now each is a dark mass with big sprays of the same leaves standing off it, shaded as softly as the trees beside you, so a far wood looks like the near one and the change between them is hard to find.',
      'Distant pines have needles at their edges: fronds reach past each tier of boughs, in snow where the tree carries it.',
      'A meadow no longer goes flat where its grass blades stop. Past them the ground keeps the light and dark of tufts and hollows out to the far hills.',
      'Trees toward the horizon, where each is only a few dots high, are drawn as a plain trunk and crown in the same colours. The game has about a third less to draw in every frame, which shows most on a machine without a strong graphics card.',
    ],
  },
  {
    version: '0.132.0',
    date: '2026-12-03',
    title: 'After the rain',
    notes: [
      'Rain leaves water standing. While the ground is wet, the paving of a square and the ruts of a road hold puddles that mirror the sky when you look along them. They dry as the ground does.',
      'Rain pocks rivers, lakes and the sea with spreading rings near you.',
      'The heaviest showers bring thunder. The cloud flickers, softly, and the thunder follows: a crack and a roll when the strike is near, a long far rumble when it is not. Mute sound silences it.',
      'When a shower clears by day and the sun is not too high, a rainbow stands opposite the sun for as long as the ground stays wet.',
      'Mist gathers on the low ground before dawn and burns off as the sun climbs.',
    ],
  },
  {
    version: '0.131.0',
    date: '2026-12-03',
    title: 'Weather, woods and footfalls',
    notes: [
      'It rains in Valmora and Eldwyn. Every so often the cloud closes over, the light goes flat and grey, the far hills draw in and rain comes down on the wind for a few minutes before it clears. The ground darkens with wet and stays dark a while. You can hear it. Hroth keeps its snow. Birds roost and butterflies shelter while it rains.',
      'On a fair day the air carries something: leaves come turning down where the trees stand thick, and seed fluff drifts across the open meadows.',
      'Distant trees stand in their own shade. Beyond the reach of the sharp shadows near you, every tree, bush and boulder now pools shade on the ground where the sun would throw it, so a far wood sits on the land and is dark beneath.',
      'A wood has a floor of its own. Where the trees stand thick the ground is darker: last year\'s leaves in Valmora and Eldwyn, needles in Hroth. Grass thins out there, flowers are few and ferns take over. Fallen trunks and old stumps lie in the thick of the woods, mossy on top.',
      'You can hear what you walk on. Grass brushes, a road thuds, the paving of a square and the flags of a dungeon knock short and hard, snow in Hroth packs down soft underfoot, and the shallows splash. The steps keep time with the ground you cover, and landing from a jump has its own heavier step.',
      'On a machine that struggles to draw the world, the picture now gets a little softer instead of slower, and sharpens again when there is time to spare. Menu → Lower sharpness when slow turns this off.',
    ],
  },
  {
    version: '0.130.0',
    date: '2026-12-03',
    title: 'Leave the root alone',
    notes: ['Select a rooted enemy and choose Leave rooted target beneath the company frames. A golden knot marks the foe your hires will spare, even when choosing where to cast an area spell.'],
  },
  {
    version: '0.129.0',
    date: '2026-12-03',
    title: 'Call the company back',
    notes: ['Choose Regroup beneath the companion frames to call your hires back behind you. They can still heal as enemies pursue. Choose Resume fighting when you are ready to turn on the pack.'],
  },
  {
    version: '0.125.0',
    date: '2026-12-03',
    title: 'Blows that land',
    notes: [
      'A hit that lands near you throws a burst of sparks from the struck body, coloured by the kind of damage: warm for steel, orange for fire, pale blue for cold, violet for the void. A critical hit throws more, farther, with a flash.',
      'A melee swing cuts a pale arc in the air. Bows and spells do not.',
      'Feet leave a trace. You and those near you kick up dust on roads and bare earth, powder on snow and spray in the shallows.',
    ],
  },
  {
    version: '0.124.0',
    date: '2026-12-03',
    title: 'The land breathes',
    notes: [
      'Cloud shadows drift across the land with the wind, darkening the ground, the grass and the trees as they pass. They are faint under the moon.',
      'Grass parts round you as you walk through it and springs back behind you. It does the same for the people and creatures near you.',
      'On a clear night in the Hroth homeland the northern lights play over the mountains: green at the hem, rising to violet. From the other realms they show as a low glow toward the north.',
    ],
  },
  {
    version: '0.123.0',
    date: '2026-12-03',
    title: 'Far mountains',
    notes: [
      'The far distance has depth. Haze now lies in the valleys and thins with height, so distant ranges keep their snow and the shape of their ridges while their feet fade into the horizon, where before everything far away was one flat pale band.',
      'Dungeons are as dark as they were.',
    ],
  },
  {
    version: '0.122.0',
    date: '2026-12-03',
    title: 'Life in the air',
    notes: [
      'Smoke rises from the chimneys of Valmoran houses, from under the caps of Eldwyn roundhouses and from a new louvre on the ridge of every Hroth longhouse, and leans away on the wind.',
      'Birds wheel over every town and keep by day, beating a few strokes and then gliding. They roost at night.',
      'Butterflies wander the meadows by day, and fireflies blink over them after dark.',
      'Snow falls in the Hroth homeland and on high ground everywhere. It comes and goes with the weather rather than falling all the time.',
    ],
  },
  {
    version: '0.121.0',
    date: '2026-12-03',
    title: 'The last blows',
    notes: ['After defeat, the Release screen shows up to three recent hits, who dealt them and which blow finished the fight.'],
  },
  {
    version: '0.120.0',
    date: '2026-12-03',
    title: 'Mountains without stripes',
    notes: [
      'From a distance the mountain walls no longer look painted in even light and dark bands. Each bed of rock changes shade along its length and its ledges come and go, so a far face reads as one weathered mass and the bedding only shows as you walk up to it.',
    ],
  },
  {
    version: '0.119.0',
    date: '2026-12-03',
    title: 'Keeps worth taking',
    notes: [
      'The keeps are built of stone that has stood in the weather. Every block is its own size and shade, the joints between them catch the light, rain has streaked the walls below the parapets, and damp and moss creep up from the ground on the side the sun never reaches.',
      'Walls stand on a sloped footing, with buttresses, arrow loops and a parapet carried out over the wall on a row of corbels, with a wall-walk behind it.',
      'Corner towers splay at the foot and end in a corbelled, crenellated head under a tall slate roof. The gatehouse is two towers and a chamber over the gate under one fighting platform.',
      'The donjon is dressed stone with a door up two steps, buttresses up its corners, a parapet all round, a turret at each corner and a hipped slate roof.',
      'Roofs are slated in the colour of whoever holds the keep, and still change when it falls.',
      'The yards are lived in: a timber stair to the wall-walk, a lean-to with the garrison\'s stores under it, firewood, a handcart and two straw butts to shoot at.',
    ],
  },
  {
    version: '0.118.0',
    date: '2026-12-03',
    title: 'Crags',
    notes: [
      'The mountains are rock now, not a striped wall. Their faces stand out in buttresses with gullies between them, so one side of each catches the sun and the other falls into shade, and the light moves across them through the day.',
      'The rock lies in beds that are broken and thrown out of line from one buttress to the next, jointed into blocks, with ledges where a harder bed stands proud. Rain has streaked the steepest faces.',
      'Snow lies in the gullies and along the ledges before it covers the heights, so the snowline is ragged and follows the shape of the mountain.',
      'Nothing grows out of a cliff any more. Oaks, birches and bushes keep to ground they could root in and stop where the meadows do; pines hold on to steep hillsides but not to rock faces. Trees everywhere else stand where they stood.',
      'Boulders are cleaved, weathered stone with lichen on them, each one different, in place of smooth grey lumps.',
    ],
  },
  {
    version: '0.117.0',
    date: '2026-12-03',
    title: 'The heart of the square',
    notes: [
      'Caer Lumen has a fountain in the middle of its square: an eight-sided stone basin of moving water, an upper bowl that spills into it from four lips, and a gilded lamp over all that glows after dark.',
      'Tir Aenwy keeps a round of turf in its paving, where a tall stone carved with a triple spiral stands in a ring of lesser stones, a spring rising at its foot. The carving shines faintly at night.',
      'Skelvik gathers round a long fire in a ring of stones, under a rune stone painted red and two carved prow posts, with split logs to sit on. After dark the fire burns and lights the square.',
      'Every town has a well with a windlass, a bucket and a cover in the fashion of its realm. You walk round the well and the heart of the square, not through them.',
      'Market stalls are trestle tables under striped canopies, laid out with bread and garden stuff, bolts of dyed cloth, or jugs and bowls, with barrels, crates and sacks heaped at one end.',
      'Households leave things outside: woodpiles, barrels, benches, haycocks and handcarts in Caer Lumen, baskets and drying herbs in Tir Aenwy, racks of split fish in Skelvik.',
    ],
  },
  {
    version: '0.116.0',
    date: '2026-12-03',
    title: 'Roofs and walls',
    notes: [
      'Caer Lumen\'s houses are roofed in clay tiles, course over course, each tile its own red, with a line of capping tiles along the ridge. The roofs now overhang the gable walls, so you can see the plaster and the king post under them.',
      'Skelvik\'s longhouses wear dark wooden shingles with snow lodged between the courses, and their walls and gables are upright boards with grain and knots.',
      'Plaster and daub walls are limewashed: mottled, rain-streaked, cracked here and there, with the odd patch fallen away. Each house has its own shade of wash and its own batch of tiles or shingles.',
      'Plinths, chimneys, gate pillars and standing stones are rough grey stone with lichen on it, and beams and posts have a weathered grain.',
    ],
  },
  {
    version: '0.115.0',
    date: '2026-12-03',
    title: 'Meadows',
    notes: [
      'Grass is turf now, not paper spikes: short blades close over the ground with longer ones arching out of them, dark at the root and bright at the tip, and they light up when the sun is beyond them.',
      'More grows in it. Seeding stalks stand above the sward, broad leaves lie low, ferns fill the floor of Eldwyn\'s woods, and Hroth\'s tundra is tawny grass and dark cushions of purple heather.',
      'Flowers have petals: daisies, poppies and nodding bellflowers, growing in drifts of one colour rather than sprinkled evenly.',
      'Reeds and bulrushes stand in beds along lake shores and river banks.',
      'Wind crosses a meadow in gusts you can watch coming: the grass leans and pales as each one passes.',
    ],
  },
  {
    version: '0.114.0',
    date: '2026-12-03',
    title: 'Water that holds the sky',
    notes: [
      'Lakes, rivers and the sea mirror the sky above them: blue at noon, rose and gold at dusk, and the same clouds you see overhead drift across the water. Near a bank the water shows the bank\'s dark instead.',
      'A low sun lays a broken path of gold across the water toward you, and the moon lays a silver one. Walk along the shore and it follows.',
      'A slow swell rolls with the wind, with chop over it and fine ripples close by. Looking straight down you see into the shallows; looking out across the water you see the sky on it.',
      'The waterline creeps up the strand and slides back, leaving a thin broken line of foam.',
    ],
  },
  {
    version: '0.113.0',
    date: '2026-12-03',
    title: 'Ground underfoot',
    notes: [
      'Town squares and realm gates are paved in each realm\'s stone: broad pale flags in Caer Lumen, small mossy cobbles in Tir Aenwy, dark slate with snow in the cracks in Skelvik. The paving breaks up into single stones where it meets the grass.',
      'Mountains and cliffs are layered rock: beds of warm and cool stone run level across a face, with ledges, cracks and snow lying on them. You can pick out the great beds from across a valley.',
      'Keep yards, strands and worn tracks are packed earth scattered with pebbles. Snow lies in soft drifts and glitters close by. One kind of ground now meets the next along a ragged edge instead of a blur.',
    ],
  },
  {
    version: '0.112.0',
    date: '2026-12-02',
    title: 'Lights after dark',
    notes: [
      'Towns are lit at night. Candles burn behind the windows of Caer Lumen, hearths glow through the doorways of Tir Aenwy and Skelvik, and lanterns hang from the market stalls.',
      'Each realm has its own street lamps: glazed iron lanterns in Valmora, a seed of green-gold light on a bent bough in Eldwyn, baskets of fire on poles in Hroth. They stand along the road out and now round the square too, and each throws a pool of light that falls on whoever walks through it.',
      'Braziers burn either side of every keep gate and realm gate, and there is candlelight in the tower slits and the donjon, so you can find a keep in the dark.',
      'Lamps are lit as the sun goes down and put out after sunrise. Moonlit nights are a little brighter, enough to tell friend from foe.',
    ],
  },
  {
    version: '0.111.0',
    date: '2026-12-02',
    title: 'A painted sky',
    notes: [
      'Clouds are soft heaps that drift on the wind, bright where the sun catches them and shaded underneath, with thin streaks high above. They crowd toward the horizon and fade into its haze.',
      'Sunrise and sunset set the horizon alight: gold and rose toward the sun, violet overhead, clouds lit from below, and long shadows across the ground. The sun has a soft halo.',
      'By night a gibbous moon rises with grey seas on its face and a ring of light, silvering the clouds near it. The stars twinkle in different sizes and colours along a pale river of light, and come out only once the sun is well down.',
    ],
  },
  {
    version: '0.110.0',
    date: '2026-12-02',
    title: 'Trees with limbs and leaves',
    notes: [
      'Oaks, great oaks and birches now grow from a flared trunk into spreading limbs, and their crowns are made of leaves: sky shows through the edges, the sun catches the top, and the shade underneath is dappled.',
      'Pines and snow pines carry whorls of drooping needle boughs, snow lying along the branches in Hroth.',
      'Leaves tremble in the wind. Every kind of tree comes in several shapes, so a wood no longer repeats one outline. Distant trees are unchanged.',
    ],
  },
  {
    version: '0.109.0',
    date: '2026-12-02',
    title: 'Two blades for Skelvik',
    notes: ['Huskarls can buy a long greatsword and a bearded greataxe in Skelvik. Cut diagonally with the sword or lift the axe for a slower, heavier overhead blow.'],
  },
  {
    version: '0.108.0',
    date: '2026-12-02',
    title: 'Tuskarr charges',
    notes: ['Tuskarr the Bristled no longer just bites. It backs off, paws the ground and lowers its head, then charges in a straight line. Step aside once its head drops and it thunders past, then stands winded with its flank open: no dodging, no biting back, and every blow lands harder. Stand in its path and it gores you. Ordinary boars fight as before.'],
  },
  {
    version: '0.107.0',
    date: '2026-12-02',
    title: 'Ride with a warband',
    notes: ['Select a friendly triangle or choose a warband from the war map list to see its orders and strength. Track it on your minimap to meet its soldiers in the field.'],
  },
  {
    version: '0.105.0',
    date: '2026-12-02',
    title: 'Hear when a cast falls through',
    notes: ['A failed spell fizzles with a falling note. A spoiled bow draw ends with the soft flutter of a slack string.'],
  },
  {
    version: '0.104.0',
    date: '2026-12-02',
    title: 'The Valmoran halberd',
    notes: ['Wardens can buy a Footman’s Halberd at the Valmoran merchant. Stow your shield, take the haft in both hands and bring its hooked steel blade down in a sweeping blow.'],
  },
  {
    version: '0.103.0',
    date: '2026-12-02',
    title: 'Campaign ribbons',
    notes: ['Help your realm capture a keep to earn its ribbon. Open the Realm window to see which of the seven keeps your hero has taken across campaigns.'],
  },
  {
    version: '0.102.0',
    date: '2026-12-02',
    title: 'Siege objectives',
    notes: ['Near a contested keep, your tracker shows the gate’s health and whether to break or hold it. After a breach it follows the lord until the fight ends.'],
  },
  {
    version: '0.101.0',
    date: '2026-12-02',
    title: 'The Eldwyn ash spear',
    notes: ['Thornguards can buy a leaf-bladed Ash Spear from the Eldwyn merchant. Keep your shield raised and thrust from a step beyond sword range.'],
  },
  {
    version: '0.100.0',
    date: '2026-12-02',
    title: 'Lutes, harps and horns',
    notes: [
      'Singers carry their instruments: a lute at the Minstrel’s hip, a lap harp at the Bard’s and a war horn at the Skald’s. Striking up a song plays a few notes on it, a different instrument for each realm.',
      'A mesmerized fighter has z’s drifting up beside its head, so you can pick out a sleeper across a fight. A lullaby landing and a sleeper waking each have their own sound, and so does a note that breaks a spell.',
      'When you are mesmerized yourself, the edges of the screen close in, a line says how long is left and that any damage will wake you, and the hotbar dims except for what still works.',
      'Help (F1) explains mesmerize and songs.',
    ],
  },
  {
    version: '0.98.0',
    date: '2026-12-02',
    title: 'Songs for the road',
    notes: [
      'Each realm has a sixth calling, a singer: the Minstrel of Valmora, the Bard of Eldwyn and the Skald of Hroth. Create one on the title screen, or hire one from the Captain.',
      'A song stays on until you press it again, one at a time, and reaches every realm-mate within 25 m: your companions, a warband you command, soldiers and other heroes. Every singer starts with a travel song that makes the company 20% faster on foot, rising to 48% with its line. It drops off whoever is fighting and comes back six seconds later. Other songs restore endurance or power, and the Skald’s Song of Iron adds damage.',
      'Speed no longer adds up: the fastest of sprinting, a travel song, Fleet Foot and Charge applies.',
      'The Bard sings one enemy or a whole pack to sleep, heals a little, and has no weapon line. The Minstrel has a sword, an instant lullaby every 30 seconds, and a tune that makes an enemy forget whom it was fighting. The Skald fights with an axe, shouts from range, and wakes every mesmerized friend near it at once.',
      'All three can stop a spell or a bow draw with a sour note or a shout, and can wake a mesmerized realm-mate.',
      'Warbands now sometimes march with a singer, so they may arrive sooner than you expect.',
    ],
  },
  {
    version: '0.97.0',
    date: '2026-12-02',
    title: 'Find the Captain',
    notes: ['A gold pennant on the minimap points new recruits toward their home Captain. When you reach the officer, press F to hear the first mission.'],
  },
  {
    version: '0.96.0',
    date: '2026-12-02',
    title: 'Mesmerize',
    notes: [
      'Casters can put an enemy to sleep. Stillness (Wizard, Storm 6), Mistsleep (Mistweaver, Mana 6) and Nightmare (Runecarver, Darkness 7) take three seconds to cast and leave the target unable to move or act for 20 seconds, up to 30 as the line rises. Any damage at all wakes it, a bleed or a poison included, and afterwards it can’t be mesmerized again for a minute.',
      'A mesmerized enemy says so under its name. Your companions and a warband you command leave it alone and hold their area attacks near it until you strike it yourself. A hired caster will put one of a pack of three or more to sleep on its own.',
      'Dungeon elites sleep half as long. Lieutenants, bosses, named monsters and keep lords can’t be mesmerized, and an enemy above your level may resist.',
      'Enemy casters will do it to you and your side. Healers learn Awaken (Restoration 6) to wake a realm-mate, and a hired healer wakes you. The Purge realm ability works while mesmerized, Determination shortens it, and enemies leave a mesmerized hero asleep while anyone else is standing.',
    ],
  },
  {
    version: '0.95.0',
    date: '2026-12-02',
    title: 'Reach and grip',
    notes: [
      'Weapon tooltips and the character sheet show how far your weapon reaches and how you hold it, and comparing two weapons shows the difference in reach.',
      'Realm weapons are on their way to the weapon merchants: a spear for the Thornguard, a halberd for the Warden, and a greatsword or greataxe for the Huskarl. The spear reaches further and keeps the shield. The others take both hands and hit about 15% harder, but leave no shield for blocking, Shield Bash or Shield Slam.',
    ],
  },
  {
    version: '0.92.0',
    date: '2026-12-02',
    title: 'Snow on the pine boughs',
    notes: ['Pine branches spread in uneven layers above the forest paths. On snowy ridges, pale snow rests on each bough with dark needles showing beneath its tips.'],
  },
  {
    version: '0.91.0',
    date: '2026-12-01',
    title: 'The Regent opens the furnace',
    notes: ['Embers rise and the floor seams glow before the Forge Regent blasts one half of its chamber. Cross to cool stone, then strike while the furnace cools. Your companions will try to dodge with you.'],
  },
  {
    version: '0.90.0',
    date: '2026-12-01',
    title: 'Inside the Rotheart',
    notes: ['The guardian of Rotheart Hollow bears leaves on one bough and splintered wood on the other. When it enrages, the roots draw apart and the amber heartwood glows inside its trunk.'],
  },
  {
    version: '0.89.0',
    date: '2026-12-01',
    title: 'Stonework on the frontier',
    notes: ['Look for the arched gate between the realm banners as you approach a keep. Courses of stone, buttressed walls and crenellated corner towers mark the way in.'],
  },
  {
    version: '0.88.0',
    date: '2026-12-01',
    title: 'Spot your companions in a crowd',
    notes: ['Hired companions wear a key, crescent or three bars on their upper backs. Look for the matching badge beside a name in your party frame.'],
  },
  {
    version: '0.87.0',
    date: '2026-12-01',
    title: 'Recognize the Captain and Taskmaster',
    notes: ['Look for the command sash and rolled dispatch case to hire companions. The Taskmaster carries a pale ledger and two tally sticks for monster contracts.'],
  },
  {
    version: '0.86.0',
    date: '2026-12-01',
    title: 'A woven shoulder mantle for the Seer',
    notes: ['Overlapping wool panels fall across the Seer’s shoulders. A pale woven band turns down one side of the stepped hem, visible from behind the crook and shield.'],
  },
  {
    version: '0.85.0',
    date: '2026-12-01',
    title: 'A closer fit for the Thornguard’s mail collar',
    notes: ['The Thornguard’s mail collar rests on the shoulders as the helmet turns. It fits a Thistlekin’s narrow frame while leaving room for their broad face.'],
  },
  {
    version: '0.84.0',
    date: '2026-12-01',
    title: 'Hear who took the keep',
    notes: [
      'When a keep falls, the victor has a short call. Valmora is three even brass notes. Eldwyn is two rising woodwind notes. Hroth is one low horn that falls.',
      'A gate breaking is still the crash it was. The call only plays when the keep changes hands, and it stays quiet enough that a fight next to you can still be heard.',
    ],
  },
  {
    version: '0.83.0',
    date: '2026-12-01',
    title: 'Pin gear the merchant should keep',
    notes: [
      'Select something in your backpack and pin it. A gold pin marks that exact piece, and it stays pinned when you sort, equip it, or come back later.',
      'The merchant’s sell-everything leaves pinned items in the bag. A pinned item has to be unpinned before it can be sold on its own, and dropping one asks you first.',
    ],
  },
  {
    version: '0.82.0',
    date: '2026-12-01',
    title: 'Frost armour for Hroth’s ice crawlers',
    notes: ['Look for three overlapping frost plates and a pair of ice spurs when an ice crawler comes skittering across the snow.'],
  },
  {
    version: '0.81.0',
    date: '2026-11-30',
    title: 'Entangle takes root',
    notes: ['Two thorny stems curl around the feet of a foe caught by Entangle. Watch them spring apart when the foe is free to move again.'],
  },
  {
    version: '0.80.0',
    date: '2026-11-30',
    title: 'Keep gates splinter under siege',
    notes: ['Watch the wooden crossbrace break loose as a keep gate takes damage. When one leaf buckles inward, the gate is close to falling.'],
  },
  {
    version: '0.79.0',
    date: '2026-11-30',
    title: 'Reed thatch in Tir Aenwy',
    notes: ['Look up from a roundhouse doorway in Tir Aenwy to see the bundles of reeds running down the roof and their uneven ends hanging over the eaves.'],
  },
  {
    version: '0.78.0',
    date: '2026-11-30',
    title: 'Keep your draughts at full health or power',
    notes: [
      'Pressing G at full health or V at full power now tells you that you are already full. You keep the draught and can still drink it as soon as you need it.',
    ],
  },
  {
    version: '0.77.0',
    date: '2026-11-30',
    title: 'The next ability on each line',
    notes: [
      'Each specialization line now names the next ability it will unlock, and the rank it unlocks at. Blades at 1 reads “Next: Backhand at 4”.',
      'Rest the pointer on that line, or move to it with the keyboard, and it tells you what the ability does and how many points the ranks up to it cost. It also says whether you are waiting on a higher level, still short of points, or ready to train.',
      'A finished line says it has no further ability. Training and respeccing update the line straight away, and looking at it never spends a point.',
    ],
  },
  {
    version: '0.76.0',
    date: '2026-11-30',
    title: 'The creator fits the screen',
    notes: [
      'On a 1280×800 screen, the hero creator now shows your name and the Enter button as soon as it opens. You no longer have to scroll to start.',
      'Choosing another realm, people or calling keeps that button on screen. A shorter window can still scroll down to it.',
    ],
  },
  {
    version: '0.75.0',
    date: '2026-11-30',
    title: 'The watchpost is on the road',
    notes: [
      'The watchpost brazier now stands beside the gate road, close enough to deliver the Captain’s warning without leaving it.',
      'The distance keeps falling as you walk toward it, in every realm.',
    ],
  },
  {
    version: '0.74.0',
    date: '2026-11-30',
    title: 'Shallows and ripples',
    notes: [
      'Lakes and fjords now show their depth. Water over a sandy shelf is a clear, warm green, and it darkens to deep blue as the bottom falls away.',
      'A thin, broken line of foam follows every shoreline. Two slow sets of ripples cross the surface and catch the sun, and they soften at dusk.',
    ],
  },
  {
    version: '0.73.0',
    date: '2026-11-30',
    title: 'Longhouses of Skelvik',
    notes: [
      'Skelvik’s halls are no longer dark boxes. Each longhouse stands on a stone footing, with plank walls framed into bays by posts, a steep thatched roof with thick eaves, and carved bargeboards that cross above each end of the ridge.',
      'The door at the front gable is framed and sheltered by a lean-to porch. Some halls have round shields hanging on their walls, and others have a woodpile stacked against the side.',
    ],
  },
  {
    version: '0.72.0',
    date: '2026-11-30',
    title: 'Roundhouses of Tir Aenwy',
    notes: [
      'Eldwyn’s roundhouses are no longer plain grey drums. Each stands on a low stone plinth, with bent timber ribs and woven wattle bands round its walls, a thick, uneven skirt of thatch under a second course, and a smoke vent at the top.',
      'Every roundhouse has a framed doorway with an arched lintel facing the square, and some have a small thatched porch.',
    ],
  },
  {
    version: '0.71.0',
    date: '2026-11-30',
    title: 'Wheel ruts on the roads',
    notes: [
      'The roads out of each town are now worn by cart wheels: two dark ruts in packed earth, a strip of grass down the middle, and dusty edges that fade into the fields. They follow the road from the town square out to the realm’s gate, round each bend.',
    ],
  },
  {
    version: '0.70.0',
    date: '2026-11-30',
    title: 'A clear view at the gate',
    notes: [
      'Travelling to your realm’s gate through the Porter no longer leaves the camera wedged between the gate’s great standing stones, which filled both sides of the view with grey slabs. You now arrive just beyond the ring of stones, facing out toward the frontier, with the camera behind you.',
      'Whenever you arrive somewhere new at once (by the Porter, through a dungeon door, or back from the dead), the camera now starts behind you.',
    ],
  },
  {
    version: '0.69.0',
    date: '2026-11-30',
    title: 'Volley rains arrows',
    notes: [
      'Volley now looks like what it does. Instead of a ring spreading on the ground, a handful of arrows come down at a slant from your side of the field, landing one after another across the whole area. Each one kicks up a puff of dust and stands in the ground for a moment before fading.',
      'The arrows land where you loosed them, on hillsides and dungeon floors alike, even if your target has since moved on. However many enemies the volley catches, it is one shower.',
    ],
  },
  {
    version: '0.68.0',
    date: '2026-11-30',
    title: 'Heals you can read',
    notes: [
      'Mend now shows as two thin ribbons of light that rise from the feet of whoever you heal, round either side, and meet in front of their chest. Greater Mend sweeps a broader arc. They follow the one you heal as they move, and the same ribbons rise round you when you heal yourself.',
      'Renew unfurls a small leaf by the shoulder of whoever receives it, and the leaf pulses once each time Renew heals them. A tick that heals nothing shows nothing.',
      'Potions, life-draining spells and other healing keep their green sparkle, and heals far from you stay quiet so they don’t draw your eye.',
    ],
  },
  {
    version: '0.67.0',
    date: '2026-11-30',
    title: 'Fire Bolt and Frost Lance',
    notes: [
      'You can now tell a Wizard’s first two spells apart at a glance. Fire Bolt gathers into a hot, flickering coal in the hand, flies trailing a short tail of embers, and throws a low ring of sparks where it lands.',
      'Frost Lance grows into a long three-sided shard of ice in the hand, flies point-first with a thin straight wake, and breaks into splinters of ice on a hit.',
      'A spell that is resisted fades away in flight instead of striking. An interrupted cast only loses what was gathering in the hand.',
    ],
  },
  {
    version: '0.66.0',
    date: '2026-11-30',
    title: 'A tidier war map',
    notes: [
      'Names on the war map no longer pile on top of each other. Around Valmora, the realm’s name, Caer Lumen, the Lumen Gate, the dungeon doors and the nearby keeps can each be read: a name that would cover another, or a marker, moves above, beside or a little further from its marker.',
      'Dungeon door names on the map now have the same dark outline as the other names, so they read against the land.',
    ],
  },
  {
    version: '0.65.0',
    date: '2026-11-30',
    title: 'Doors and shutters in Caer Lumen',
    notes: [
      'The houses round Caer Lumen’s square now look lived in. Each has a front door under a projecting lintel, facing the square, and windows with a pair of shutters, on the front and both sides.',
      'Dark timbers frame the plaster: posts at the corners, a rail round the middle, and a beam and king post across the gable. Some houses have a flower box under a window or a small window up in the gable, so no two neighbours look quite alike.',
    ],
  },
  {
    version: '0.64.0',
    date: '2026-11-30',
    title: 'The next realm level',
    notes: [
      'The character sheet now names the next realm level, the same step Realm Abilities already shows. A new recruit reads “next realm level at 40 RP”, not 400.',
      'Partway through a rank it points at the next level in that rank. On the last rank it stops promising another one.',
    ],
  },
  {
    version: '0.63.0',
    date: '2026-11-30',
    title: 'Grass across the meadow',
    notes: ['Grass and patches of wildflowers now reach about ninety metres across open fields. As you approach, the wider clumps give way to individual blades.'],
  },
  {
    version: '0.62.0',
    date: '2026-11-30',
    title: 'A cast on the target',
    notes: [
      'An enemy you have selected now shows the spell or bow draw they are in the middle of, just under their health. The bar fills until it lands, so you can time an interrupt.',
      'A spell is marked with a star and a drawn bow with a bow. You only see it while you can see that enemy. It goes away when the cast finishes or is interrupted, when they die, when you lose sight of them, or when you pick someone else. Your own cast bar still shows at the same time.',
    ],
  },
  {
    version: '0.61.0',
    date: '2026-11-30',
    title: 'No more block people',
    notes: [
      'The old figures built from blocks are gone. On the creation screen the hero you pick is shown in their own armour and robes, never as a stack of blocks first. Every hero is fetched as the game starts, so they are usually ready by the time you click.',
      'Out in the realms, soldiers, guards, travellers and outlaws look the same far off as up close. They no longer turn from blocks into their real selves as you walk towards them, and beasts and monsters no longer start out as blocks either.',
    ],
  },
  {
    version: '0.60.0',
    date: '2026-11-30',
    title: 'Who the heal is for',
    notes: [
      'A companion’s frame now shows the spell or shot they are in the middle of, and who it will land on. A heal reads “Mend → You”, or a companion’s name, with a thin bar that fills until it lands.',
      'An attack names the enemy when you can see them. Someone already hidden stays hidden. The line goes away when the cast finishes, is interrupted, or that companion falls or leaves. An instant ability does not grow a bar.',
    ],
  },
  {
    version: '0.59.0',
    date: '2026-11-30',
    title: 'A spark on the shield, a glint on the blade',
    notes: [
      'A blocked blow throws a short fan of warm sparks off the shield. They are gone in a moment.',
      'A parry flashes two narrow silver strokes, crossed on the weapon, and they fade just as fast.',
      'You see them when you block or parry, and when someone stops your attack. An evade, a miss and an ordinary hit look as they did.',
    ],
  },
  {
    version: '0.57.1',
    date: '2026-11-30',
    title: 'Dismissing one companion leaves the others',
    notes: [
      'At the Captain, dismissing one companion no longer sends the rest of your company away and brings them back. The others keep their health, power, blessings, and who they were fighting.',
      'A companion who is down stays down. If you had the one who left selected, that selection clears. The open place in the company can be filled straight away.',
    ],
  },
  {
    version: '0.57.0',
    date: '2026-11-30',
    title: 'Realm standards',
    notes: [
      'Each realm has its own device. Valmora flies a tower with three battlements, Eldwyn a branching oak, and Hroth a mountain split by a cleft. A neutral keep, Highcrown among them, flies a hollow diamond.',
      'The same device is on the shield when you choose a realm, on the banners and flag of a keep, and on that keep’s marker on the war map. A keep under attack still shows crossed swords beside its name.',
    ],
  },
  {
    version: '0.56.0',
    date: '2026-11-30',
    title: 'Maps in the dungeon’s colours',
    notes: [
      'Underground, the minimap takes on the dungeon’s own colours: warm stone in Barrowdeep, earth and moss in Rotheart Hollow, blue ice in Hrimgard Deep, and dark basalt in the Cinder Vault. A lighter rim marks the walls round what you have explored.',
      'A dot in the dungeon’s glow marks the way out on the minimap.',
    ],
  },
  {
    version: '0.55.0',
    date: '2026-11-30',
    title: 'Where the bosses wait',
    notes: [
      'Each boss now waits in a chamber you will remember, and its centrepiece shines through the dark from the doorway.',
      'The Barrow King sits his throne on a stepped dais between two fire bowls, with burial urns either side and a tomb broken open beside him.',
      'At the heart of Rotheart Hollow, roots wrench up into the roof round a split trunk, and its heartwood glows gold within.',
      'In Hrimgard Deep the frost giant sleeps on a bed of packed ice under a fur, beside a frozen hoard of gold, with a great frost crystal at its head and icicles the size of spears overhead.',
      'The Forge Regent stands before his furnace, its mouth roaring, its chimney rising through the rock, and a great anvil in front of it.',
    ],
  },
  {
    version: '0.54.1',
    date: '2026-11-30',
    title: 'Whole hit points',
    notes: [
      'Heals that top you up to full no longer report long fractions such as "heals you for 6.396000000000015 hit points". They show whole hit points, in the log and in the green numbers over your head.',
    ],
  },
  {
    version: '0.54.0',
    date: '2026-11-30',
    title: 'Solid stone',
    notes: [
      'Pillars, sarcophagi, anvils, braziers, crystal clusters and root stumps in the dungeons are now solid. You, your companions and the monsters walk round them instead of through them.',
      'A pillar blocks sight. Step behind one and archers and casters lose their shot, so you can pull a pack round a pillar to bring it to you. Low furniture such as a sarcophagus or an anvil can still be seen and shot over.',
      'The furniture now stands against the walls, out of doorways and clear of where monsters wait. The great halls have an inlaid slab in place of their altar, so the middle of the room is open for the fight.',
      'The glow on the Bag button that marks a waiting upgrade now goes out the moment you put the upgrade on.',
    ],
  },
  {
    version: '0.53.0',
    date: '2026-11-29',
    title: 'No stall at the door',
    notes: [
      'Going into a dungeon for the first time no longer makes the game stutter. It is made ready while you walk up to its door, so you step straight in.',
      'Dungeons you have left no longer use any of your computer’s effort while you are above ground.',
    ],
  },
  {
    version: '0.52.0',
    date: '2026-11-29',
    title: 'Into the unknown',
    notes: [
      'Dungeons keep their secrets until you find them. The minimap now shows only the rooms you have seen on this visit, with short passages marking the ways on. Each visit starts unexplored again.',
      'Rooms you have not seen yet lie under dark rock, along with whatever waits in them. The rock melts away the moment you see into a room, from its doorway or down a corridor.',
      'The game starts a little faster: a dungeon’s stone and ice are only prepared once you come near its door.',
    ],
  },
  {
    version: '0.51.0',
    date: '2026-11-29',
    title: 'A closer view underground',
    notes: [
      'In a dungeon the camera stays closer and lower, so you see the room you are in and the passages leading off it, but not the whole dungeon at once. Your usual view comes back as soon as you climb out.',
      'Stone no longer hides your hero. Any wall, pillar or rock between the camera and you dissolves around your hero while it is in the way.',
      'The dark comes in closer underground: rooms past the next one fade into blackness until you go further in.',
    ],
  },
  {
    version: '0.50.0',
    date: '2026-11-29',
    title: 'The sound of battle',
    notes: [
      'Every blow now tells you how it went by ear. A hit lands with a heavy thud, a crit cracks harder, a miss whooshes through empty air, an evade ends in a quick swish as the target slips aside, a parry rings out steel on steel, and a block lands with a deep wooden thunk on the shield. Daggers, swords and maces each sound different, and so do claws and fangs.',
      'Spells build while you cast, with a roar for fire, an icy shimmer for cold, a buzzing crackle for lightning and runes, a rising choir for holy and light, a dark drone for void, and rustling for nature. Each then goes off with its own blast and lands with its own impact. Area spells such as Starfall and Hailstorm boom across the field. A cast that is interrupted fizzles out.',
      'Heals sound like heals: a warm chord that blooms with rising chimes, bigger for Greater Mend, and a sweeping harp for Sanctuary. Heal-over-time spells chime softly with each tick, and you hear it when someone else heals you.',
      'Bows creak as you draw, twang when you loose, and the arrow thwacks home or whistles past. Instant abilities, buffs, wards, war cries and stealth make sounds too, where before many were silent, and so does a kill, a breached keep gate and your own death.',
      'Nearby fights you are not in can be heard more quietly, from the left or right depending on where they are.',
    ],
  },
  {
    version: '0.49.0',
    date: '2026-11-29',
    title: 'Three dungeons, three layouts',
    notes: [
      'Barrowdeep, Rotheart Hollow and Hrimgard Deep no longer share one floor plan. Each has its own layout, and each has more than one way forward and corners to explore.',
      'Barrowdeep runs down a long processional with burial crypts on either side, then round a loop of corridors past the ossuary. The king waits beyond an antechamber, out of sight until you turn the last corner.',
      'Rotheart Hollow twists through crooked root passages. A grotto lies off the first glade, and a fork lets you take the high way or the low way round to Mother Thistle.',
      'Hrimgard Deep is wide caverns joined by narrow crevasses, with a side cave to explore and a long way round past a frozen chamber.',
      'Companions and monsters take corners and doorways more cleanly instead of scraping along the walls.',
    ],
  },
  {
    version: '0.48.0',
    date: '2026-11-29',
    title: 'A typed name stays with your hero',
    notes: [
      'Type a name while creating a hero and it stays when you change realm, people or calling. The hero in the preview and the hero you enter the game with both wear that name.',
      'Leave the suggested name alone and it still changes to suit the realm you pick. The dice still offer another name. Clear the name and it stays blank, and you cannot enter until you choose one.',
    ],
  },
  {
    version: '0.47.0',
    date: '2026-11-29',
    title: 'Dungeons by torchlight',
    notes: [
      'Every dungeon has been rebuilt to look the part. Rooms and corridors are now cut into dark rock that fades into blackness, so from above you see the lit halls and passages and nothing else.',
      'Floors and walls have real surfaces: worn flagstones and stone blocks in Barrowdeep, earth, roots and moss in Rotheart Hollow, cracked blue ice in Hrimgard Deep, and dark basalt with glowing seams in the Cinder Vault. Corners and the foot of each wall fall into shadow.',
      'Light now comes from the dungeon itself. Flickering torches on carved pillars, glowing mushrooms, ice crystals, braziers and lava pools light the stone around them, and your party carries a little light of its own.',
      'Each dungeon is dressed for its story: sarcophagi, bones, candles, banners and a red runner in the barrow; roots, vines and fallen logs in the hollow; icicles, crystals and snow drifts in the ice caves; anvils, chains and lava in the forge. Doorways have frames, and the way out is a glowing arch at the top of a short stair.',
      'Dust, spores, snow or embers drift in the air, and the doors in the world have a proper stone arch with braziers either side.',
    ],
  },
  {
    version: '0.46.0',
    date: '2026-11-29',
    title: 'Skeletons, barrow wights and ghouls',
    notes: [
      'Skeletons, barrow wights and ghouls are no longer stacks of blocks. Skeletons are bare bones, ribs, skull and all, in hip rags with a notched sword and glowing eyes; barrow wights wear a nasal helm, a breastplate, pauldrons and a tattered cloak over their bones; ghouls are gaunt and hunched, with long clawed arms and pointed ears.',
      'The undead shamble when they walk, cut overhead with their swords, and collapse in a heap when they fall.',
    ],
  },
  {
    version: '0.45.0',
    date: '2026-11-29',
    title: 'Trolls, ogres and frost giants',
    notes: [
      'Frost trolls, hill ogres and frost giants are no longer stacks of blocks. Each has a sculpted body of its own: the troll hunched and long-armed with tusks, pointed ears and a shaggy mane; the ogre pot-bellied with a small head and a spiked club; the giant tall and broad with a great beard and a fur mantle.',
      'They breathe and look about, lumber when they walk, roar as they bring a fist or club down overhead, and topple onto their backs when they die.',
    ],
  },
  {
    version: '0.44.0',
    date: '2026-11-29',
    title: 'Treants and spriggans',
    notes: [
      'Thornback treants and spriggans, The Rotheart and Mother Thistle among them, are no longer stacks of blocks. They are walking trees: a gnarled bark trunk on two root legs, branch arms with twig fingers and leaves, a leafy crown, thorns down the back and two glowing eyes in a knotted face. They lumber and sway, raise both arms and slam them down, and topple like felled trees.',
    ],
  },
  {
    version: '0.43.0',
    date: '2026-11-29',
    title: 'The storm harpy',
    notes: [
      'Storm harpies are no longer brown balls. Each is a bird-woman with a pale face, a hooked beak and a swept crest, broad feathered wings, a fanned tail and taloned legs. They hover on slow wingbeats, fling their wings wide and shriek as they cast, and crash down when they die.',
    ],
  },
  {
    version: '0.42.0',
    date: '2026-11-29',
    title: 'The ice wraith',
    notes: [
      'Ice wraiths, and the Pale Seer with them, are no longer glowing balls. Each is a hooded spectre in a pale, half see-through robe that trails off into ragged mist, with cold eyes burning in the dark of its hood and long claws in its sleeves. They drift and sway, rake forward with both claws, and fold to the ground when they die.',
    ],
  },
  {
    version: '0.41.0',
    date: '2026-11-29',
    title: 'The bog sprite',
    notes: [
      'Bog sprites are no longer glowing balls. Each is a small glowing fae with big dark eyes, long pointed ears and a leafy crest, hovering on four see-through dragonfly wings. They lean into flight, throw their spells from an outstretched hand, and drop to the ground when they die.',
    ],
  },
  {
    version: '0.40.0',
    date: '2026-11-29',
    title: 'The will-o’-wisp',
    notes: [
      'Will-o’-wisps are no longer glowing balls. Each is a teardrop of cold, see-through flame around a bright core, trailing three wisps of light, with motes circling it. They bob and flicker, lean into their drift, flare forward to strike and gutter out when they die.',
      'Monsters can now glow in their own colours.',
    ],
  },
  {
    version: '0.39.0',
    date: '2026-11-29',
    title: 'The shore crab',
    notes: [
      'Shore crabs are no longer built from blocks. They wear a wide ridged shell, peer out from eyes on stalks, scuttle on eight legs, raise both pincers and snap them shut to attack, and flip onto their backs when they die.',
    ],
  },
  {
    version: '0.38.0',
    date: '2026-11-29',
    title: 'Cave spiders and ice crawlers',
    notes: [
      'Cave spiders and ice crawlers are no longer built from blocks. They have a broad abdomen marked with warning chevrons, eight glossy eyes and curved fangs, walk on eight jointed legs in a rippling gait, rear up to bite and curl their legs in when they die.',
    ],
  },
  {
    version: '0.37.0',
    date: '2026-11-29',
    title: 'The river rat',
    notes: [
      'River rats are no longer built from blocks. They hunch, sniff the air with twitching whiskers, scurry in quick bounds with their long pink tails trailing, and lunge to bite.',
    ],
  },
  {
    version: '0.36.0',
    date: '2026-11-29',
    title: 'The moss bear',
    notes: [
      'Moss bears are no longer built from blocks. They carry a shoulder hump furred with moss, walk on broad flat paws with pale claws, sway as they amble, rear back before a heavy swipe and topple when they fall.',
    ],
  },
  {
    version: '0.35.0',
    date: '2026-11-29',
    title: 'Sculpted outlaws and cultists',
    notes: [
      'Brigands, brigand bowmen and their chiefs, mistcallers, grave callers and fallen knights now wear sculpted armour and robes like the realms’ own soldiers. The casters go robed and hooded, and the armoured ones gleam like plate.',
    ],
  },
  {
    version: '0.34.0',
    date: '2026-11-29',
    title: 'Everyone in sculpted armour',
    notes: [
      'Soldiers, guards, companions, rival heroes and townsfolk near you now wear the same sculpted armour and robes as your own hero, in their class’s colours and their people’s build. Farther away they are drawn more simply, to keep big battles smooth.',
      'Keep lords wear their crowns.',
    ],
  },
  {
    version: '0.33.0',
    date: '2026-11-29',
    title: 'Smoother animation',
    notes: [
      'Heroes, wolves and boars no longer freeze for a moment each time a run, stride or idle loop comes round, and swings, bites and falls start the instant they happen, not a frame later.',
    ],
  },
  {
    version: '0.32.0',
    date: '2026-11-29',
    title: 'Spell queuing',
    notes: [
      'Press your next spell or shot while you are still casting and it goes off the moment the current one finishes, so you no longer have to keep pressing the key. Its button pulses blue while it waits.',
      'Pressing another ability swaps what is waiting, and pressing the waiting one again takes it back. Moving, being interrupted or being stunned drops it.',
    ],
  },
  {
    version: '0.30.0',
    date: '2026-11-29',
    title: 'A better backpack',
    notes: [
      'The backpack is now a grid of 30 slots with an icon for every weapon and piece of armour, edged in its rarity’s colour and marked with its level.',
      'What you wear sits along the top. Click an item to see it side by side with what you wear in that slot, and double-click to put it on.',
      'Upgrades carry a green arrow, and the Bag button glows while one is waiting. Wear upgrades puts on the best of them in one go.',
      'Sort puts upgrades first, then everything else by slot, best first. Gear you are too low a level for is greyed out.',
      'The backpack updates as you pick up loot, and dropping a Superior or Artifact item asks first.',
    ],
  },
  {
    version: '0.29.0',
    date: '2026-11-29',
    title: 'See your hero before you begin',
    notes: [
      'The hero creation screen now shows your hero as you choose: their realm’s colours, their people’s size and features, and their calling’s armour and weapon. Drag the figure to turn it around.',
      'Each people in the picker now carries a line of its lore.',
      'Your hero’s skin and hair now follow their name, so they look the same every time you play, and just as they did when you made them.',
    ],
  },
  {
    version: '0.28.0',
    date: '2026-11-29',
    title: 'The peoples of the realms',
    notes: [
      'Choose your people when you make a hero. Each realm has three: Valmora’s stout Hearthlings, Valmorans and giant-blooded Ironborn; Eldwyn’s knee-high Thistlekin, slender Eldwynn and mossy Barkborn; and Hroth’s wiry Rimelings, Hrothi and hulking, tusked Trolls.',
      'Your people shift your starting stats a little (a Troll is stronger and tougher but clumsier, a Thistlekin quick and clever but frail), and any of them can take up any of their realm’s classes. The picker shows which callings suit each people best.',
      'Small folk stand half as tall as a Troll, but every people has the same reach and is just as easy to hit.',
      'Soldiers, guards, townsfolk and companions now come from all three peoples too, so the war looks a lot less uniform.',
      'Heroes you already have become Valmorans, Eldwynn or Hrothi, and look as they did before.',
    ],
  },
  {
    version: '0.27.0',
    date: '2026-11-29',
    title: 'Eldwyn’s Shade',
    notes: ['The Shade wears a lichen-grey hood, a violet tunic and a tarnished moon clasp. A slim, leaf-pointed knife catches the light when he strikes.'],
  },
  {
    version: '0.26.0',
    date: '2026-11-29',
    title: 'Hroth’s Seer',
    notes: ['The Seer wears a madder apron dress and a storm-grey mantle. A bronze-capped antler mace and a shield painted in concentric bands accompany her augury.'],
  },
  {
    version: '0.25.0',
    date: '2026-11-29',
    title: 'Hroth’s Nightwolf',
    notes: ['The Nightwolf wears a charcoal fur hood, a midnight-blue tunic and a silver fang clasp. Her broad-backed seax has a broken-back point.'],
  },
  {
    version: '0.24.0',
    date: '2026-11-29',
    title: 'Hroth’s Runecarver',
    notes: ['The Runecarver wears a storm-blue mantle and tablets across his chest. A rune-cut standing stone caps his bound staff.'],
  },
  {
    version: '0.23.0',
    date: '2026-11-29',
    title: 'Eldwyn’s Ranger',
    notes: ['The Ranger wears a sage hood and an owl-patterned shoulder wrap. Her recurved elm bow draws an arrow from a fern-green quiver.'],
  },
  {
    version: '0.22.0',
    date: '2026-11-29',
    title: 'Eldwyn’s Thornguard',
    notes: ['The Thornguard wears a green split tabard and overlapping bronze scales. A leaf-shaped blade and a shield painted with briars complete her armour.'],
  },
  {
    version: '0.21.0',
    date: '2026-11-29',
    title: 'Valmora’s Cutthroat',
    notes: ['Valmora’s alley fighter wears an oxblood cap and a riveted doublet. A narrow rondel dagger clears the arm when he strikes.'],
  },
  {
    version: '0.20.0',
    date: '2026-11-29',
    title: 'Eldwyn’s Druid',
    notes: ['The Druid wears an ochre hide cape and rowan at her belt. Her walking staff forks around a cluster of red berries.'],
  },
  {
    version: '0.19.0',
    date: '2026-11-29',
    title: 'Valmora’s Wizard',
    notes: ['The Wizard wears a crimson gown embroidered with star charts. A brass armillary sphere crowns the scholar’s staff.'],
  },
  {
    version: '0.18.0',
    date: '2026-11-29',
    title: 'Hroth’s Huskarl',
    notes: ['The Huskarl wears a nasal helm and a blue shoulder cloak over riveted armour. A bearded axe and a round painted shield follow him into the fjord.'],
  },
  {
    version: '0.17.0',
    date: '2026-11-29',
    title: 'Valmora’s Yeoman',
    notes: ['The Yeoman wears a red and indigo livery jack and a feathered bycocket. A tall self bow and a sheaf of arrows mark the Marcher longbowman.'],
  },
  {
    version: '0.16.0',
    date: '2026-11-29',
    title: "Valmora’s Cleric",
    notes: ["The Cleric wears a sun-stitched ivory surcoat over dark mail and carries a flanged mace and a painted sun shield."],
  },
  {
    version: '0.15.0',
    date: '2026-11-29',
    title: "Hroth’s Hunter",
    notes: ["The Hunter wears a wolf pelt over a russet tunic and carries a short ash bow. A hide quiver and feathered arrows sit across his back."],
  },
  {
    version: '0.14.0',
    date: '2026-11-29',
    title: 'Eldwyn’s Mistweaver',
    notes: [
      'The player’s Mistweaver wears a layered green mantle and a long robe embroidered with a branching tree. A forked ash staff holds a bound quartz stone.',
    ],
  },
  {
    version: '0.13.0',
    date: '2026-11-29',
    title: 'Valmora’s Keep Warden',
    notes: [
      'The player’s Valmoran Warden wears a closed iron visor and a weathered red coat over mail. The gate is stitched across the chest and back, and painted on the shield.',
    ],
  },
  {
    version: '0.12.0',
    date: '2026-11-28',
    title: 'Sounds of the realms',
    notes: [
      'Quiet background sound now follows your travels: warm tones in town, rustling meadows and forests, cold wind in Hroth and a low drone on the frontier.',
      'Each dungeon has its own atmosphere, from the deep hum of Barrowdeep to the icy tones of Hrimgard Deep and the rumble of the Cinder Vault. Sounds fade gently as you move between places.',
      'Menu → Mute sound silences both ambience and effects. Background sound goes quiet when you switch tabs or return to the title screen.',
    ],
  },
  {
    version: '0.11.0',
    date: '2026-11-28',
    title: 'Grass, wildflowers and wind',
    notes: [
      'The fields are alive: grass grows thick around you, dotted with wildflowers in Valmora and Eldwyn and thinning to frosted tufts on Hroth’s tundra. Roads, plazas, beaches, rock and snow stay bare.',
      'Trees, bushes and grass sway in the wind. Oaks have branches and fuller, shaded crowns; birches have marked bark; pines droop at the edges, and in the snow they carry it on their boughs. Rocks are rougher and mossy on top.',
      'The ground itself has grain up close, with patches of clover, darker and lighter grass and worn earth.',
    ],
  },
  {
    version: '0.10.1',
    date: '2026-11-28',
    title: 'A finer hero',
    notes: [
      'Your hero has been re-sculpted with smooth, rounded shapes instead of blocks: a face with eyes, brows, a nose and a mouth, hair in locks, fists with fingers, and a chest, shoulders, arms and calves with some shape to them.',
      'Armour has more to it: domed shoulder plates, a collar, leather bracers, knee guards, a belt with a pouch and a hemmed tabard. Cloaks, robes and hoods hang in folds, and cloth, leather and metal have a grain to them. Some heroes now wear a beard.',
    ],
  },
  {
    version: '0.10.0',
    date: '2026-11-28',
    title: 'A new look for your hero',
    notes: [
      'Your hero has a new, fully animated body: shaped armour in your realm’s colours with shoulder guards and a tabard, boots, a face, and hair under hats and crowns. Every class wears its own gear: plate and capes for tanks, robes with hats or hoods for casters, hoods for archers and stealthers, and the sword, axe, mace, dagger, staff, bow or shield your class fights with.',
      'Your hero runs with a proper stride (and backs up with one), swings weapons overhead, raises both hands to cast, draws the bow to the cheek before loosing, and falls when slain. You can swing or cast while running.',
      'Other heroes, soldiers and townsfolk keep their old look for now.',
    ],
  },
  {
    version: '0.9.3',
    date: '2026-11-28',
    title: 'Browner boars',
    notes: [
      'Wild boars have a warmer brown coat with brown legs and mane, so they no longer look black in the shade.',
    ],
  },
  {
    version: '0.9.2',
    date: '2026-11-28',
    title: 'Wild boars',
    notes: [
      'Wild boars have been rebuilt: a deep, bristled body with a shaggy mane, a long snout, curved tusks and cloven hooves. They root at the ground while they wait, trot on short legs and drop their heads to gore you when they charge. Tuskarr the Bristled got the same treatment.',
    ],
  },
  {
    version: '0.9.1',
    date: '2026-11-28',
    title: 'Wolves of the realms',
    notes: [
      'Wolves now have pointed ears, a thick winter ruff and a brush tail. Watch their paws as they trot and their jaws as they lunge for a bite. Young, grey, rime and dire wolves each wear their own coat.',
    ],
  },
  {
    version: '0.9.0',
    date: '2026-11-28',
    title: 'The Cinder Vault',
    notes: [
      'Claim Highcrown to open the stair beside your frontier gate. All three stairs descend to the same forge, where the Keeper of Coals, the Ash Sentinel and the Forge Regent guard their spoils.',
      'If Highcrown falls while you are below, you can still climb out. The new owners send a patrol down the stair and on toward the forge. Watch the war map before committing to the next room.',
    ],
  },
  {
    version: '0.8.1',
    date: '2026-11-28',
    title: 'Space to face',
    notes: [
      'Space now turns you to face your target and stops auto-run, like /face. Stop mid-kite, tap Space and start casting.',
      'Jump has moved to J.',
      'Num Lock now toggles auto-run. R still works too, for keyboards without Num Lock.',
    ],
  },
  {
    version: '0.8.0',
    date: '2026-11-28',
    title: 'The Captain’s warning',
    notes: [
      'Speak to the Captain to carry a warning to your realm’s watchpost. Pick a companion or bring your own company. Keep the wounded runner alive, light the beacon and watch the reserves arrive.',
    ],
  },
  {
    version: '0.7.0',
    date: '2026-11-28',
    title: 'Dungeons, companions and new monsters',
    notes: [
      'Each realm has a dungeon for a group of four, levels 13 to 18: Barrowdeep, an old king’s barrow under Valmora’s downs; Rotheart Hollow, a grove gone sour beneath Eldwyn’s wood; and Hrimgard Deep, the ice caves under Hroth’s glacier. Their doors are on the war map.',
      'Inside: packs of elite monsters that come together, two lieutenants, and a boss with a script. The Barrow King calls up his dead, the Rotheart roots the whole party and sheds wisps, and Hrimthurs breathes frost and cracks open the walls. Bosses always drop two artifacts named for them. Every visit starts fresh; die inside and you wake at the dungeon’s door.',
      'The new Captain in every town hires companions: up to three, your level and realm, any of the five roles. They follow you, fight what you fight, hold monsters off the others if they are tanks, heal and bless the party if they are healers, and get back up once a fight is over. Click a companion’s frame under yours to target them. They take a tenth of the coin you find, and a fuller party earns a little less experience per kill.',
      'Twelve new monsters, each with a trick: skeletons that get back up once, will-o’-wisps that burst when they die, ice wraiths you cannot see until they are close, grave callers who mend their friends, hill ogres who rush you, brigand chiefs who fly into a rage, plus shore crabs, storm harpies, ghouls, spriggans, ice crawlers and frost giants.',
      'Your heroes keep everything; their company starts empty.',
    ],
  },
  {
    version: '0.6.0',
    date: '2026-11-28',
    title: 'Realm abilities',
    notes: [
      'Realm points now buy something. Each realm rank has ten realm levels (shown as 3L4), and every realm level gives a realm ability point.',
      'Spend them in the new Realm window (L, or the Realm button, which glows when you can buy). Passives come in five levels: Toughness, Augmented Strength, Constitution, Dexterity or Acuity, Mastery of Arms, Mastery of Magery, Mastery of Healing, Determination (stuns, roots and snares wear off sooner), Avoidance of Magic, Dodger and Long Wind.',
      'Actives go on your hotbar: Purge breaks every stun, root, snare and poison and works while stunned; Ignore Pain heals 40% of your health; Charge makes you fast and unstoppable for 15 seconds; Raging Power refills your power.',
      'You can respec your realm abilities for copper. The K key now opens only the Abilities window; L opens the Realm window.',
      'Your existing heroes keep the realm points they have earned and can spend them right away.',
    ],
  },
  {
    version: '0.5.1',
    date: '2026-11-27',
    title: 'Valmora wears red, Hroth wears blue',
    notes: ['Valmora’s colour is now red and Hroth’s is blue, on banners, tabards, keeps, the map and the title screen. Eldwyn stays green.'],
  },
  {
    version: '0.5.0',
    date: '2026-11-27',
    title: 'Stealth',
    notes: [
      'A fifth class for every realm, the stealther: the Cutthroat of Valmora, the Shade of Eldwyn and the Nightwolf of Hroth. All three fight with daggers and the Shadows line; the Cutthroat adds poisons, the Shade the night’s tricks, the Nightwolf savagery.',
      'Stealth (out of combat) hides you. Enemies only see you once they are close: about three and a half metres at your level, farther if they out-level your Shadows line, and farther still for other stealthers and keep guards. You move more slowly while hidden, less so as Shadows rises.',
      'Attacking, casting or being hurt brings you out of hiding. Open with Ambush from behind or Garrote to stun; Shadowstep puts you behind a target without giving you away, and Vanish hides you even mid-fight and makes your pursuers lose you.',
      'Hidden enemies vanish from view, from the minimap and from targeting until you see them. You and hidden realm-mates show as shadows.',
      'Other heroes and warbands now include stealthers, who sneak up and open from hiding.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-11-27',
    title: 'A class for every realm',
    notes: [
      'Each realm now has its own four classes. Valmora: Warden, Yeoman, Wizard and Cleric. Eldwyn: Thornguard, Ranger, Mistweaver and Druid. Hroth: Huskarl, Hunter, Runecarver and Seer.',
      'Classes of the same role share some lines and differ in others. The Thornguard grows Thorn Skin and roots with briars; the Huskarl fights with an axe, Berserk and War Cry; the Ranger dazzles with glamour; the Mistweaver drains life through the void; the Runecarver binds with runes and drinks life through the dark; the Druid stings with swarms; the Seer calls lightning and hastes its realm-mates.',
      'About forty new abilities, with new effects: thorns that hurt whoever hits you, dazzles that make enemies miss, haste, and spells that heal you for part of the damage they do.',
      'Soldiers, guards and keep lords fight as their own realm’s classes, so the frontier sees each realm fight differently.',
      'Your heroes become their realm’s class of the same role (a Runecaller of Hroth is now a Runecarver, a Ranger of Valmora a Yeoman). Line levels carry over to the line in the same place, and every hero gets a free respec.',
    ],
  },
  {
    version: '0.3.1',
    date: '2026-11-27',
    title: 'A tidier endurance bar',
    notes: ['The endurance bar shows just the percentage, without the word Endurance.'],
  },
  {
    version: '0.3.0',
    date: '2026-11-27',
    title: 'Specialization lines',
    notes: [
      'Every class now has three specialization lines. Warden: Blades, Shields and Defence. Ranger: Archery, Hunting and Survival. Runecaller: Fire, Frost and Storm. Cleric: Restoration, Smiting and Enhancement.',
      'Each level gives you specialization points (one and a half times the level). Spend them in the Abilities window (K): raising a line from n to n+1 costs n+1 points, and no line can go above your level. The Abilities button glows when you have points to spend.',
      'A line unlocks its abilities as it rises and makes them stronger: spells and heals are as strong as their line, Blades and Archery raise weapon damage, and Shields, Defence and Survival raise block, parry and evade. You can’t max everything, so choose.',
      'Eighteen new abilities, among them Sweeping Blow, Shield Slam, Bulwark, Stand Fast, Pinning Shot, Barbed Arrow, Piercing Shot, Field Dressing, Immolate, Ice Shard, Frost Nova, Hailstorm, Holy Fire, Ward of Faith and Shield of Faith.',
      'Respec from the Abilities window: free up to level 5, then it costs copper. Heroes made before this version start with their class’s usual build and one free respec.',
      'Soldiers, guards and other heroes have builds of their own, so two Runecallers in a warband may fight quite differently.',
    ],
  },
  {
    version: '0.2.1',
    date: '2026-11-27',
    title: 'A green endurance bar',
    notes: [
      'The endurance bar under your power bar is now green and labelled, so you can see how much you have left for sprinting and styles.',
      'Hover over your health, power and endurance bars to see which is which.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-11-27',
    title: 'New keys, a frame-rate readout and release notes',
    notes: [
      'A and D now strafe, Q and E turn. The arrow keys still turn.',
      'X switches sprint on and off; holding Shift still sprints. Sprint stops by itself when you run out of endurance.',
      'Add ?fps to the address, or tick Show frame rate in the Menu, to see frames per second, frame times, draw calls and triangles.',
      'Click the version number on the title screen (or Release notes in the Menu) to read what changed.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-11-27',
    title: 'First playable',
    notes: [
      'Three realms, Valmora, Eldwyn and Hroth, each with a town, a home region and a gate onto the shared frontier.',
      'Four classes: Warden, Ranger, Runecaller and Cleric, with styles, cast interrupts and con-coloured enemies.',
      'Level 1 to 20 in monster camps that grow tougher away from town, with named monsters, loot, a merchant and kill tasks.',
      'AI warbands from every realm besiege and capture seven frontier keeps. Fight alongside them, or talk to a soldier and lead the whole warband.',
      'War map, minimap, day and night, and heroes that save to this browser.',
    ],
  },
];

export function changelogHtml(): string {
  return CHANGELOG.map((r) => `<section class="rel"><h4>${r.version} · ${r.title}</h4><small>${r.date}</small><ul>${r.notes.map((n) => `<li>${n}</li>`).join('')}</ul></section>`).join('');
}
