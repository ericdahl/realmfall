import { raceBody, raceHeight } from './render/race';
import { previewIsles, ISLE_POINTS } from './game/isles';
import './style.css';
import { World, dist } from './game/world';
import { heroPours } from './game/siege';
import { knownRival, markOf } from './game/rivals';
import type { CharSave, Entity } from './game/types';
import { ABILITIES, ALL_ROLES, CON_BANDS, CON_HEX, conColor, CLASSES, MAX_LEVEL, OLD_CLASS_ROLE, classFor, RACES, defaultRace, type ClassId, type RaceId, type Role } from './game/data';
import { REALM_DEFS, KEEPS, type RealmId } from './game/geo';
import { makeItem, SLOTS } from './game/items';
import { Rng } from './game/rng';
import { autoSpec, BUILDS, knownAbilities } from './game/specs';
import { Renderer } from './render/scene';
import { Controls } from './ui/controls';
import { Hud } from './ui/hud';
import { Panels } from './ui/panels';
import { Title } from './ui/title';
import { Practice, backFrom, practiceCopy, tripOf, type Trip } from './game/practice';
import { saveChar, loadChars, loadSettings, saveSettings, loadWar, saveWar, forgetWar, resumeWar, warRecord } from './ui/save';
import type { Flip } from './game/warDrift';
import { HudEditor } from './ui/hudEdit';
import { cleanHudLayout, DEFAULT_HUD } from './ui/hudLayout';
import { resetCombatMix, setDistantBattle, setMuted, setAmbience, setAudioHidden, setFalls, setMusic, setMusicVolume, setGroupVolume, setRain, unlockAudio, sfx, SOUND_GROUPS, type SoundGroup } from './ui/audio';
import { SILENT, farMix, fightsOf } from './ui/distantBattle';
import { pickMusic, situation } from './ui/musicPlan';
import { playEvents, setListener } from './ui/sounds';
import { Governor } from './render/governor';
import { Footsteps } from './ui/footsteps';
import { TRIAL_DUNGEONS, dungeonAt, openTrials } from './game/dungeon';
import { ambienceAt } from './ui/ambience';
import { reportHero } from './ui/usage';
import { PhotoMode } from './ui/photo';

const params = new URLSearchParams(location.search);
const seed = +(params.get('seed') ?? 7);
const app = document.getElementById('app')!;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const loading = document.getElementById('loading')!;
/**
 * ?practice=<hero id>: the practice yard (src/game/practice.ts), a page of its own on a copy of that
 * hero in an empty world. It never saves anything: not the hero, not the war.
 */
const practiceId = params.get('practice');
/** Where a practice trip notes how the hero went down, for the page they come back to. */
const TRIP_KEY = 'realmfall.practiceTrip';
/** This page with other parameters: the ones that start a game are dropped, the rest (seed, sharpness, frame rate) kept. */
function pageWith(set: Record<string, string>) {
  const q = new URLSearchParams(location.search);
  for (const k of ['autostart', 'class', 'realm', 'race', 'level', 'at', 'trial', 'party', 'isles', 'ferry', 'practice', 'play']) q.delete(k);
  q.set('seed', String(seed));
  for (const [k, v] of Object.entries(set)) q.set(k, v);
  return `${location.pathname}?${q.toString().replace(/=(?=&|$)/g, '')}`;
}

function boot() {
  // ?ferry opens the Shattered Isles and their ferries before launch (isles.ts, ferry.ts), for any
  // hero on the title screen; ?isles does the same and lands an autostarted party there
  if (!practiceId && (params.has('ferry') || params.has('isles'))) previewIsles();
  // a practice page's world is empty but for the yard: no war to load, run or save
  const world = new World(seed, practiceId ? { populate: false } : {});
  // The keeps as this browser last left them, moved on a little by the time it was away.
  const savedWar = practiceId ? null : loadWar(seed);
  let warNews: Flip[] = savedWar ? resumeWar(world, savedWar, Date.now()) : [];
  let warReset = false;
  const keepWar = () => { if (!warReset && !practiceId) saveWar(seed, warRecord(world, warNews, Date.now())); };
  if (savedWar) keepWar();
  if (!practiceId) world.run(25); // let the first warbands march out
  world.logs.length = 0;
  const renderer = new Renderer(canvas, world);
  const hud = new Hud(app, world, renderer);
  const panels = new Panels(app, world, renderer, hud);
  const title = new Title(app);
  const settings = loadSettings();
  panels.settings = settings;
  hud.castBar = { style: settings.castBar, time: settings.castTime };
  setMuted(settings.muted);
  setMusicVolume(settings.music);
  for (const g of SOUND_GROUPS) setGroupVolume(g, settings[g]);
  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);
  const audioVisibility = () => setAudioHidden(document.hidden);
  document.addEventListener('visibilitychange', audioVisibility);
  audioVisibility();
  const applyShadows = () => {
    renderer.renderer.shadowMap.enabled = settings.shadows;
    renderer.scene.traverse((o) => {
      const m = (o as unknown as { material?: { needsUpdate: boolean } }).material;
      if (m && 'needsUpdate' in m) m.needsUpdate = true;
    });
  };
  applyShadows();
  renderer.shakeOn = settings.shake;
  // Frame rate readout: ?fps in the URL, or Menu → Show frame rate.
  const fpsEl = document.createElement('div');
  fpsEl.id = 'fps';
  app.appendChild(fpsEl);
  if (params.has('fps')) settings.fps = true;
  const showFps = () => { fpsEl.style.display = settings.fps ? 'block' : 'none'; };
  showFps();
  const fpsStats = { frames: 0, time: 0, worst: 0 };
  // On a slow machine the picture is drawn with fewer pixels to keep it moving. ?sharp=<share>
  // pins it instead (?sharp=1 for full sharpness whatever the frame rate, as for screenshots).
  const governor = new Governor();
  const pinned = params.has('sharp') ? Math.min(1, Math.max(0.2, +(params.get('sharp') || 1) || 1)) : null;
  if (pinned !== null) renderer.setSharpness(pinned);
  let drawn: number | undefined;
  document.addEventListener('visibilitychange', () => { drawn = undefined; });
  // Edit HUD, from the Menu: the game plays on, but takes no input until the editor closes
  let hudEditor: HudEditor | null = null;
  hud.setLayout(settings.hud);
  panels.onHud = (what) => {
    if (what === 'reset') {
      hudEditor?.cancel();
      settings.hud = cleanHudLayout(DEFAULT_HUD);
      hud.setLayout(settings.hud);
      saveSettings(settings);
      return;
    }
    if (hudEditor || !playing || !world.player || world.player.dead) return;
    for (const id of ['char', 'bag', 'abilities', 'realm', 'map', 'dialog', 'help', 'menu'] as const) panels.close(id);
    controls.enabled = false;
    hud.editing = true;
    hudEditor = new HudEditor(hud.root, settings.hud, (layout) => {
      hudEditor = null;
      hud.editing = false;
      controls.enabled = playing;
      if (layout) {
        settings.hud = layout;
        saveSettings(settings);
      }
      hud.setLayout(settings.hud);
    });
  };
  panels.onSettings = (k, v) => {
    if (k === 'adapt' && pinned === null) { governor.reset(); renderer.setSharpness(1); }
    if (k === 'fps') showFps();
    if (k === 'muted') setMuted(v as boolean);
    if (k === 'music') setMusicVolume(v as number);
    if ((SOUND_GROUPS as readonly string[]).includes(k)) setGroupVolume(k as SoundGroup, v as number);
    if (k === 'shadows') applyShadows();
    if (k === 'shake') renderer.shakeOn = v as boolean;
    if (k === 'castBar' || k === 'castTime') hud.castBar = { style: settings.castBar, time: settings.castTime };
    saveSettings(settings);
  };

  renderer.onThunder = (near) => sfx.thunder(near);
  renderer.plateInfo = (e: Entity) => {
    const info = plateOf(e);
    // a sleeper says so over its head, so nobody wakes it by mistake
    return e.effects.some((f) => f.type === 'mez') ? { ...info, sub: '<Mesmerized>' } : info;
  };
  const plateOf = (e: Entity) => {
    const p = world.player;
    if (!p) return { text: e.name, color: '#fff', show: e.kind !== 'mob' };
    if (e.kind === 'mob') {
      const con = conColor(p.level, e.level);
      return { text: e.name, sub: e.rank === 'boss' ? '<Boss>' : e.rank === 'mini' ? '<Lieutenant>' : e.rank === 'elite' ? '<Elite>' : undefined, color: CON_HEX[con], mark: settings.conMarks ? CON_BANDS[con].mark : undefined, show: true };
    }
    if (e.kind === 'npc') return { text: e.name.split(' the ')[0], sub: `<${e.name.split(' the ')[1] ?? ''}>`, color: '#a6e3a1', show: true };
    if (e.realm === p.realm) return { text: e.name, sub: e.kind === 'soldier' ? `<${e.title ?? `${REALM_DEFS[e.realm as number].name} Warband`}>` : e.kind === 'companion' ? `<${e.title}>` : undefined, color: e.kind === 'companion' ? '#a6f0a0' : '#8fd7ff', show: true };
    const realmName = e.realm === -1 ? 'Mistborn' : REALM_DEFS[e.realm as number].name;
    // an elite group's soldiers wear their company's name, so you learn whom you are up against
    // and someone of it the hero has met before, by what marks them out
    const known = knownRival(world.char?.rivals, e);
    const sub = (e.kind === 'soldier' || e.expedition != null) && e.title ? `<${e.title}${known ? ` · ${markOf(known.id!)}` : ''}>` : e.kind === 'soldier' || e.kind === 'adventurer' ? `<${realmName} ${e.cls ? CLASSES[e.cls].name : ''}>` : undefined;
    return { text: e.name, sub, color: '#ff6b5a', show: true };
  };
  renderer.targetColor = (e: Entity) => {
    const p = world.player!;
    if (e.realm === p.realm) return '#5fd068';
    return CON_HEX[conColor(p.level, e.level)];
  };

  let playing = false;
  const cycle: number[] = [];
  const nextTarget = () => {
    const p = world.player!;
    const cands: Entity[] = [];
    world.near(p.x, p.z, 45, (o) => { if (world.hostile(p, o) && world.canSee(p, o) && o.kind !== 'door') cands.push(o); });
    if (!cands.length) {
      // a keep gate if that's all there is
      world.near(p.x, p.z, 25, (o) => { if (world.hostile(p, o)) cands.push(o); });
    }
    if (!cands.length) return;
    // prefer what's in front, then near
    const score = (o: Entity) => {
      const a = Math.abs(Math.atan2(Math.sin(Math.atan2(o.z - p.z, o.x - p.x) - p.facing), Math.cos(Math.atan2(o.z - p.z, o.x - p.x) - p.facing)));
      return dist(p, o) * (a < 1 ? 1 : 2.5);
    };
    cands.sort((a, b) => score(a) - score(b));
    const fresh = cands.find((c) => !cycle.includes(c.id)) ?? cands[0];
    if (!cands.some((c) => !cycle.includes(c.id))) cycle.length = 0;
    cycle.push(fresh.id);
    if (cycle.length > 8) cycle.shift();
    p.target = fresh.id;
  };

  const useSlot = (i: number) => {
    const p = world.player, ch = world.char;
    if (!p || !ch) return;
    if (i === 10) return world.drink('health');
    if (i === 11) return world.drink('power');
    const id = ch.hotbar[i];
    if (!id) return;
    const ab = ABILITIES[id];
    if ((ab.target === 'enemy' || ab.target === 'enemyAoe') && !(world.get(p.target) && world.hostile(p, world.get(p.target)!))) nextTarget();
    if (world.useAbility(p, id)) sfx.error();
  };
  hud.onSlot = useSlot;

  const interact = () => {
    if (world.tombRelief.touch()) return;
    if (world.beacon.prompt()) { world.beacon.interact(); return; }
    if (world.survey.interact()) return;
    if (world.relic.interact()) return;
    const it = world.interactable();
    if (it && 'winch' in it) heroPours(world, it.winch);
    else if (it) panels.talk(it);
  };

  // (made just below, once there are controls to frame the shot with)
  let photo: PhotoMode | undefined;
  const controls = new Controls(canvas, world, {
    onClick: (x, y, button) => {
      if (!playing || photo?.active) return;
      const p = world.player!;
      const id = renderer.pick(x, y);
      if (id == null) return;
      const e = world.get(id)!;
      if (!world.canSee(p, e)) return;
      p.target = id;
      if (button === 2) {
        if (e.kind === 'npc' && e.realm === p.realm && dist(p, e) < 8) panels.talk(e);
        else if (world.hostile(p, e) && !p.attacking) world.toggleAttack();
      }
    },
    onKey: (code, ev) => {
      if (!playing) return false;
      // screenshot mode: Escape or its key leaves, the movement keys frame the shot, nothing else acts
      if (photo?.active) return photo.onKey(code);
      // (Shift+P asks a companion for protection, so the plain key alone is the camera's)
      if (code === settings.photoKey && !ev.shiftKey && !ev.repeat) { photo?.toggle(); return true; }
      const p = world.player!;
      if (/^Digit\d$/.test(code)) {
        const n = +code.slice(5);
        useSlot(n === 0 ? 9 : n - 1);
        return true;
      }
      switch (code) {
        case 'KeyG': useSlot(10); return true;
        case 'KeyV': useSlot(11); return true;
        case 'Tab': nextTarget(); return true;
        case 'Escape':
          if (panels.closeTop()) return true;
          if (p.target != null) { p.target = null; p.attacking = false; return true; }
          panels.show('menu');
          return true;
        case 'KeyF': interact(); return true;
        case 'KeyC': panels.toggle('char'); return true;
        case 'KeyI': if (ev.shiftKey) { world.ask('interrupt'); return true; } panels.toggle('bag'); return true;
        case 'KeyB': panels.toggle('bag'); return true;
        case 'KeyK': panels.toggle('abilities'); return true;
        case 'KeyL': panels.toggle('realm'); return true;
        case 'KeyM': panels.toggle('map'); return true;
        case 'KeyN': panels.toggle('beasts'); return true;
        // Shift with H, I or P asks the company for a heal, an interrupt or protection
        case 'KeyH': if (ev.shiftKey) { world.ask('heal'); return true; } panels.toggle('help'); return true;
        case 'KeyP': if (ev.shiftKey) { world.ask('protect'); return true; } return false;
        case 'F1': panels.toggle('help'); return true;
        case 'KeyZ': world.toggleAttack(); return true;
        case 'KeyR': case 'NumLock': controls.autorun = !controls.autorun; return true;
        case 'KeyT': if (ev.shiftKey) { p.target = p.id; return true; } return false;
      }
      return false;
    },
  });
  photo = new PhotoMode(world, controls, renderer.camera, (clean) => { renderer.clean = clean; },
    (text, error) => world.log(text, error ? 'error' : 'system'), () => settings.photoKey);
  panels.onPhoto = () => photo!.toggle();
  hud.onButton = (b) => {
    if (b === 'char' || b === 'bag' || b === 'abilities' || b === 'realm' || b === 'map' || b === 'beasts' || b === 'help' || b === 'menu') panels.toggle(b);
  };

  const start = (c: CharSave) => {
    title.hide();
    world.spawnPlayer(c);
    hud.trackedBand = undefined;
    world.logs.length = 0;
    hud.root.style.display = 'block';
    controls.snapBehind();
    controls.enabled = true;
    playing = true;
    reportHero(c);
    // a copy of the hero down in the practice yard: no welcome, no news, and never saved
    if (practiceId) return;
    const town = REALM_DEFS[c.realm];
    hud.say(`Welcome to ${town.name}, ${c.name}. Press F1 for help.`, 'system');
    if (world.beacon.invitesRecruit()) hud.say('The Captain in town needs a runner for the watchpost. Speak to the Captain with F.', 'realm');
    hud.banner(world.zoneAt(c.x, c.z).name);
    // what the war did while nobody was here, told once, to the first hero in
    if (warNews.length) {
      const news = warNews;
      warNews = [];
      keepWar();
      const who = (t: number) => (t === -1 ? 'the mistborn' : REALM_DEFS[t].name);
      for (const f of news.slice(0, 5)) {
        const keep = KEEPS.find((k) => k.id === f.keep)?.name ?? 'a keep';
        hud.say(`While you were away: ${who(f.to)} took ${keep} from ${who(f.from)}.`, 'realm');
      }
      if (news.length > 5) hud.say(`…and ${news.length - 5} more.`, 'realm');
      setTimeout(() => hud.banner(`${news.length} ${news.length === 1 ? 'keep' : 'keeps'} changed hands while you were away`), 4200);
    }
    saveChar(c);
  };
  const quit = () => {
    if (practiceId) return leavePractice();
    if (!world.char) return;
    photo!.exit();
    saveChar(world.dump());
    const p = world.player!;
    world.clearInstance();
    world.remove(p);
    renderer.clearSwings();
    resetCombatMix();
    world.player = null;
    world.char = null;
    playing = false;
    setAmbience(null);
    setMusic(null);
    setDistantBattle(SILENT);
    setRain(0);
    setFalls(0);
    hud.root.style.display = 'none';
    for (const id of [...panels.open]) panels.close(id);
    title.show();
  };
  panels.onQuit = quit;
  title.onPlay = start;

  let imported = false;
  const keepAll = () => {
    if (imported || practiceId) return;
    if (world.char) saveChar(world.dump());
    keepWar();
  };
  setInterval(keepAll, 10000);
  window.addEventListener('beforeunload', keepAll);
  // This page's world is the one from before the import, and must not be saved over it on the way out.
  title.onImported = () => {
    imported = true;
    location.reload();
  };
  panels.onResetWar = () => {
    if (practiceId) return world.log('The war is upstairs: leave the practice yard first.', 'error');
    if (!confirm('Start the war afresh? Every keep goes back to the realm that first held it.')) return;
    warReset = true;
    forgetWar(seed);
    location.reload();
  };

  // Down to the practice yard: the hero and the war are saved as they are, with how the hero stood
  // (health, power, cooldowns), and a practice page opens on a copy of them.
  const goPractice = () => {
    const p = world.player, ch = world.char;
    if (!p || !ch || p.dead || world.t - p.lastCombat < 7) return;
    keepAll();
    imported = true; // this page is done with: nothing more is saved from it on the way out
    try { sessionStorage.setItem(TRIP_KEY, JSON.stringify(tripOf(world, Date.now()))); } catch { /* back up whole, then */ }
    location.assign(pageWith({ practice: ch.id }));
  };
  // Back up to the real hero, as they went down.
  const leavePractice = () => location.replace(pageWith({ play: practiceId! }));
  panels.onPractice = goPractice;
  panels.onLeavePractice = leavePractice;
  /** The way back from practice: what the save does not keep, as the hero went down. */
  const comeBack = () => {
    let trip: Trip | null = null;
    try {
      trip = JSON.parse(sessionStorage.getItem(TRIP_KEY) ?? 'null') as Trip | null;
      sessionStorage.removeItem(TRIP_KEY);
    } catch { /* nothing noted */ }
    if (trip) backFrom(world, trip, Date.now());
  };

  const resize = () => { renderer.resize(window.innerWidth, window.innerHeight); hud.relayout(); };
  window.addEventListener('resize', resize);
  resize();

  // title camera slowly circles Highcrown
  let orbit = 0;
  const focus = { x: 0, y: 0, z: 0 };
  // RAF timestamps can precede the end of scene setup on a slow first frame.
  let last: number | undefined;
  let zoneName = '';
  let musicLook = 0;
  const footsteps = new Footsteps();
  // A frame counts for at most a tenth of a second, so on a machine that cannot keep up the game
  // slows down rather than jumping. A browser driven by a test draws the world in software at a
  // frame or two a second, which at that rate ran the world at an eighth of its speed, and every
  // spec that waits for a walk, a cast or a fight waited eight times as long. There the world is
  // topped up to the wall clock instead (a second a frame at most): only the simulation, the
  // picture still moves a tenth of a second a frame.
  //
  // And there the picture is drawn once in a while rather than as fast as it will go: a frame
  // takes most of a second, and drawing them back to back leaves the page no time to answer the
  // test, so every click and every question waited for a frame to finish. The scene itself is
  // still brought up to date every frame (what is where, what is shown); only the drawing waits.
  const driven = navigator.webdriver === true;
  const DRIVEN_STEP = 1, DRIVEN_DRAW_MS = 1500;
  let drewAt = -Infinity;
  const frame = (now: number) => {
    const real = Math.min(DRIVEN_STEP, (now - (last ?? now)) / 1000);
    const dt = Math.min(0.1, real);
    last = now;
    if (pinned === null && settings.adapt && drawn !== undefined && governor.frame(now - drawn)) renderer.setSharpness(governor.scale);
    drawn = now;
    controls.update(dt);
    world.step(dt);
    if (playing) photo!.update(dt);
    // (see DRIVEN_STEP: under a test the world keeps up with the clock though the picture cannot)
    if (driven && real > dt) world.run(real - dt);
    const events = world.events.splice(0);
    if (events.some((e) => e.type === 'capture')) keepWar();
    if (events.some((e) => e.type === 'crownTaken')) {
      // a new campaign: what happened while nobody was here belongs to the old one
      warNews = [];
      keepWar();
      if (playing && world.war.crowns.last) setTimeout(() => world.war.crowns.last && panels.showCampaign(world.war.crowns.last), 2500);
    }
    renderer.handle(events);
    const p = world.player;
    if (playing && p) {
      hud.handle(events);
      setListener(controls.yaw);
      playEvents(world, events, renderer.contacts);
      if (world.char && events.some((e) => e.type === 'levelup')) reportHero(world.char);
      const step = footsteps.update(p, world.geo);
      if (step) sfx.step(step.tread, step.variant, step.foot, step.landing, !!dungeonAt(p.x, p.z));
      focus.x += (p.x - focus.x) * Math.min(1, dt * 30);
      focus.z += (p.z - focus.z) * Math.min(1, dt * 30);
      focus.y = p.y + 0.5 + 1.2 * raceHeight(raceBody(p)); // eye level for a troll or a thistlekin
      // after a jump (travel, a dungeon door, a respawn) the camera starts behind the hero
      if (Math.abs(focus.x - p.x) > 20 || Math.abs(focus.z - p.z) > 20) { focus.x = p.x; focus.z = p.z; controls.snapBehind(); }
      controls.place(renderer.camera, focus.x, focus.y, focus.z);
      renderer.focus.set(p.x, p.y, p.z);
      renderer.hidePlayer = controls.distance < 3;
      const zone = world.zoneAt(p.x, p.z);
      setAmbience(ambienceAt(zone, p.x, p.z));
      // the music follows where the hero is and what is happening, looked at a few times a second
      if ((musicLook -= dt) <= 0) {
        musicLook = 0.25;
        const s = situation(world);
        setMusic(s && pickMusic(s));
        // and the war, heard from afar
        setDistantBattle(dungeonAt(p.x, p.z) ? SILENT : farMix(fightsOf(world), p.x, p.z, controls.yaw));
      }
      setRain(dungeonAt(p.x, p.z) ? 0 : renderer.rain);
      setFalls(dungeonAt(p.x, p.z) ? 0 : renderer.waterfalls.near(p.x, p.z));
      const z = zone.name;
      if (z !== zoneName) {
        if (zoneName && !events.some(e => e.type === 'discover')) hud.banner(z);
        zoneName = z;
        hud.say(`You have entered ${z}.`, 'system');
      }
    } else {
      orbit += dt * 0.04;
      const k = KEEPS[6];
      const cx = k.x + Math.cos(orbit) * 95, cz = k.z + Math.sin(orbit) * 95;
      renderer.camera.position.set(cx, world.geo.height(cx, cz) + 38, cz);
      renderer.camera.lookAt(k.x, world.geo.height(k.x, k.z) + 6, k.z);
      renderer.focus.set(k.x, 0, k.z);
      world.logs.length = 0;
    }
    const draw = !driven || performance.now() - drewAt >= DRIVEN_DRAW_MS;
    renderer.render(dt, draw);
    if (draw) drewAt = performance.now();
    if (settings.fps) {
      const ms = now - (frame as unknown as { prev?: number }).prev!;
      (frame as unknown as { prev?: number }).prev = now;
      if (ms > 0 && ms < 1000) {
        fpsStats.frames++;
        fpsStats.time += ms;
        fpsStats.worst = Math.max(fpsStats.worst, ms);
      }
      if (fpsStats.time >= 500) {
        const info = renderer.renderer.info.render;
        const fps = (fpsStats.frames * 1000) / fpsStats.time;
        fpsEl.textContent = `${fps.toFixed(0)} fps · ${(fpsStats.time / fpsStats.frames).toFixed(1)} ms (worst ${fpsStats.worst.toFixed(0)}) · ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}k tris`;
        fpsEl.style.color = fps >= 50 ? '#7dff9a' : fps >= 30 ? '#ffd84a' : '#ff7b6b';
        fpsStats.frames = fpsStats.time = fpsStats.worst = 0;
      }
    }
    if (playing) {
      // death's Release button must be in reach: the editor steps aside, as Cancel
      if (hudEditor && world.player?.dead) hudEditor.cancel();
      hud.update(dt);
      // the windows refresh twice a second of real time, however slow the frames
      panels.update(real);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  loading.style.display = 'none';

  const game = { world, renderer, controls, hud, panels, title, start, quit, useSlot, photo };
  (window as unknown as { game: typeof game }).game = game;

  const heroId = practiceId ?? params.get('play');
  const chosen = heroId ? loadChars().find((c) => c.id === heroId) : undefined;
  if (practiceId) {
    // nothing to practise with: back to the game
    if (!chosen) return location.replace(pageWith({}));
    start(practiceCopy(chosen));
    const pr = new Practice(world);
    world.practice = pr;
    pr.enter();
    hud.banner('The Drill Hall · Practice');
    practiceTag(app, () => panels.show('practice'), leavePractice);
    panels.show('practice');
  } else if (chosen) {
    // ?play=<hero id>: straight back into the game as that hero (on the way back from practice)
    start(chosen);
    comeBack();
    // a reload from here is an ordinary one, and a hero chosen later on the title screen stays chosen
    history.replaceState(null, '', pageWith({}));
  } else if (params.has('autostart')) {
    // a class from any realm, or an old shared class name; ?realm= picks that realm's class of the same role
    const asked = params.get('class') ?? 'warden';
    const known = CLASSES[asked as ClassId];
    const realm = (params.has('realm') ? +params.get('realm')! : known?.realm ?? 0) as RealmId;
    const cls = classFor(realm, known?.arch ?? OLD_CLASS_ROLE[asked] ?? 'tank');
    // ?race= picks one of the realm's peoples; otherwise the realm's medium one
    const askedRace = params.get('race') as RaceId | null;
    const race = askedRace && RACES[askedRace]?.realm === realm ? askedRace : defaultRace(realm);
    const c = World.newChar('Tester', realm, cls, seed, race);
    const lvl = Math.min(MAX_LEVEL, +(params.get('level') ?? 1));
    if (lvl > 1) {
      c.level = lvl;
      const r = new Rng(5);
      for (const s of SLOTS) c.equip[s] = makeItem(r, cls, lvl, { slot: s, rarity: 1 });
      c.specs = autoSpec(cls, lvl, BUILDS[cls][0]);
      knownAbilities(cls, c.specs).forEach((a, i) => { if (i < 10) c.hotbar[i] = a; });
    }
    start(c);
    if (params.get('at') === 'frontier') {
      const opt = world.travelOptions().find((o) => o.label.includes('Frontier'));
      if (opt) { world.player!.x = opt.x; world.player!.z = opt.z; }
    }
    if (params.has('trial')) {
      // a developer's trial plan (TRIAL_DUNGEONS in src/game/dungeon.ts), entered with a party:
      // ?autostart&trial=trial_loops&party=tank,healer,caster (the default)
      openTrials();
      const ch = world.char!;
      for (const role of (params.get('party') ?? 'tank,healer,caster').split(',')) {
        if (!ALL_ROLES.includes(role as Role)) continue;
        ch.copper += World.hireCost(ch.level);
        world.hire(role as Role);
      }
      world.enterDungeon(params.get('trial') || TRIAL_DUNGEONS[0].id);
    }
    if (params.has('isles') || params.has('ferry')) {
      // ?autostart&isles&level=20&party=tank,healer,caster: the party wades ashore at the landing;
      // with ?ferry instead it stands on its realm's ferry jetty, ready to board
      const ch = world.char!;
      for (const role of (params.get('party') ?? 'tank,healer,caster').split(',')) {
        if (!ALL_ROLES.includes(role as Role)) continue;
        ch.copper += World.hireCost(ch.level);
        world.hire(role as Role);
      }
    }
    if (params.has('ferry') && !params.has('isles')) {
      const f = world.ferries[world.char!.realm];
      world.teleport(f.x, f.z, 'the ferry', f.jetty ? Math.atan2(f.jetty.dz, f.jetty.dx) : f.home.facing + Math.PI);
    }
    if (params.has('isles')) {
      const at = params.get('isles');
      world.toIsles();
      // ?isles=<point id> starts at that point of the plan instead
      if (at) {
        const pt = ISLE_POINTS.find((q) => q.id === at);
        if (pt) world.teleport(pt.x, pt.z, pt.name);
      }
    }
  } else title.show();
}

/** The practice yard's label, always in view: what this is, and the ways to set it up and to leave. */
function practiceTag(host: HTMLElement, setup: () => void, leave: () => void) {
  const el = document.createElement('div');
  el.id = 'practice-tag';
  el.innerHTML = '<b>Practice</b><span>The Drill Hall · nothing done here is kept</span><button data-t="setup">Targets</button><button data-t="leave">Leave</button>';
  el.querySelector('[data-t="setup"]')!.addEventListener('click', setup);
  el.querySelector('[data-t="leave"]')!.addEventListener('click', leave);
  host.appendChild(el);
}

requestAnimationFrame(() => setTimeout(boot, 30));
