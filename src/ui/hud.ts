/** The in-game HUD: unit frames, hotbar, combat log, minimap, floating combat text. */
import { FORMATIONS, type Formation } from '../game/formation';
import { memberOf, TRAITS } from '../game/companionGear';
import { MEMORY, listText, memoriesOf, memoryText } from '../game/memories';
import { carriedHtml } from './history';
import { knownLine, knownRival, ledgerLine } from '../game/rivals';
import type { UseBlock, World } from '../game/world';
import { affixLine } from '../game/affixes';
import { mobTrait } from '../game/behaviours';
import { partyLine } from '../game/parties';
import { nightTrait } from '../game/night';
import { nm, cap, plural } from '../game/world';
import { oilWait } from '../game/siege';
import { BOUNTY_AREA, bountyTask, bountyTracker } from '../game/bounty';
import { awakeBoss } from '../game/worldBoss';
import { awakeIsleBoss } from '../game/isleBoss';
import type { Entity, GameEvent, LogKind, RivalMember, Team } from '../game/types';
import { ABILITIES, abilityDescription, berserkBonus, CLASSES, TRAVEL_SONG_DELAY, RACES, type ClassId, CON_BANDS, CON_HEX, conColor, type ConColor, xpToNext, MAX_LEVEL, realmRank, RANK_TITLES, REALM_RANKS } from '../game/data';
import { REALM_DEFS, KEEPS } from '../game/geo';
import { FERRY_LEVELS } from '../game/ferry';
import { ferryMark, isleMarks, type MarkKind } from '../game/mapMarks';
import { drawGround, readout, toChart } from './mapFrame';
import { inIsles } from '../game/isles';
import type { Renderer } from '../render/scene';
import { companyBadge } from '../render/companyBadge';
import { iconUrl } from './icons';
import { sfx } from './audio';
import { formatMoney } from '../game/items';
import { drawShield } from '../render/heraldry';
import { LINES, freePoints, lineOf } from '../game/specs';
import { dungeonAt, startOf, type Theme } from '../game/dungeon';
import { THEMES } from '../render/dungeons';
import { REALM_ABILITIES, RA_BY_ID, raFree, raBlocked, realmLevelText, type RaId } from '../game/realm';
import { castBarText, companionCastLine, incomingSegment, targetCastReadout, type CastBarStyle } from './castline';
import { estimateHtml, seconds, tipEstimate, type TipContext } from './estimateTip';
import { incomingHeal } from '../game/incoming';
import { angleCue, angleText, blockHint, finishesChain, hotbarProbe, MARKED, pressTarget, slotBlock, styleWindow, windowText, type StyleWindow } from '../game/ready';
import { sleepersSeen, wakeForecast, wakeText, wakingWound, type WakeForecast } from '../game/mezWake';
import { conSvg, conTitle } from './con';
import { Spotter, isEnemy } from '../game/spotting';
import { ASK_KINDS, ASK_NEWS, askPlan, type AskKind, type AskPlan } from '../game/asks';
import { applyHudLayout, placeParty } from './hudEdit';
import { DEFAULT_HUD, type HudLayout } from './hudLayout';
import { fightViewHtml } from './fightView';

const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector(sel) as T;

/** The party's three calls for help: the button's word, the shortcut, and how the tooltip and screen readers put it. */
const ASKS: Record<AskKind, { label: string; key: string; ask: string }> = {
  heal: { label: 'Heal', key: 'Shift+H', ask: 'Ask for a heal' },
  interrupt: { label: 'Interrupt', key: 'Shift+I', ask: 'Ask for an interrupt' },
  protect: { label: 'Protect', key: 'Shift+P', ask: 'Ask for protection' },
};

interface Floater { el: HTMLElement; id: number; t: number; dx: number }
interface LogEntry { text: string; kind: LogKind; seq: number }

const LOG_COLORS: Record<LogKind, string> = {
  'hit-out': '#f3e6c4', 'hit-in': '#ff7b6b', miss: '#a9a091', spell: '#9fd0ff', heal: '#7dff9a', xp: '#e8c766', loot: '#d8c48f',
  system: '#e8e2d0', realm: '#ff9f4a', chat: '#7fd0ff', say: '#ffffff', error: '#ff9b8b', death: '#ff5a4a',
};

export class Hud {
  root: HTMLElement;
  private w: World;
  private r: Renderer;
  private floaters: Floater[] = [];
  private log: LogEntry[] = [];
  private logEl: HTMLElement;
  private logFilter: 'all' | 'combat' | 'chat' | 'fight' = 'all';
  /** the Last fight view: what it last showed, and whether its Party section is open */
  private fightShown = '';
  private partyOpen = false;
  private slots: HTMLElement[] = [];
  private lastSlow = 0;
  private minimap: HTMLCanvasElement;
  readonly spotter = new Spotter();
  trackedBand?: number;
  mapZoom = 1;
  /** The HUD's size and where its groups were moved, from Edit HUD; the editor applies its own as it goes. */
  layout: HudLayout = DEFAULT_HUD;
  /** while the editor is open it places the HUD itself */
  editing = false;
  /** seconds until the layout is put back in place: a group's size changes (a companion joins, a target shows) */
  private layoutIn = 0;
  onSlot: (i: number) => void = () => {};
  onButton: (name: string) => void = () => {};
  private bannerTimer = 0;

  constructor(parent: HTMLElement, w: World, r: Renderer) {
    this.w = w;
    this.r = r;
    const root = document.createElement('div');
    root.id = 'hud';
    root.innerHTML = `
      <div class="frame" id="pframe">
        <div class="fname"><span class="lvl"></span><span class="nm"></span></div>
        <div class="sub"></div>
        <div class="bar hp" title="Health"><i></i><em class="inc"></em><span></span></div>
        <div class="bar pw" title="Power"><i></i><span></span></div>
        <div class="bar en" title="Endurance: sprinting and styles use it"><i></i><span></span></div>
        <div class="buffs"></div>
      </div>
      <div id="party"></div>
      <div class="frame" id="tframe">
        <div class="fname"><span class="lvl"></span><span class="nm"></span></div>
        <div class="sub"><span class="con" role="img" hidden></span><span class="st"></span></div>
        <div class="known" hidden></div>
        <div class="bar hp"><i></i><span></span></div>
        <div class="tcast">
          <i></i>
          <span>
            <svg class="mark spell" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0.6 L10.3 5.7 L15.4 8 L10.3 10.3 L8 15.4 L5.7 10.3 L0.6 8 L5.7 5.7 Z" /></svg>
            <svg class="mark bow" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 1.4 C12.6 3.4 12.6 12.6 5 14.6 M5 1.4 L5 14.6" /></svg>
            <em></em>
          </span>
          <b class="left" aria-hidden="true"></b>
        </div>
        <div class="buffs"></div>
      </div>
      <div id="castbar"><i></i><span></span></div>
      <div id="bottom">
        <div id="hotbar"></div>
        <div id="xp"><i></i><b></b><span></span></div>
      </div>
      <div id="log"><div class="tabs"><button data-f="all" class="on">All</button><button data-f="combat">Combat</button><button data-f="chat">Chat</button><button data-f="fight" title="What each of the party did in the last fight">Last fight</button></div><div class="lines"></div></div>
      <div id="mm">
        <canvas width="200" height="200"></canvas>
        <div class="captain-guide" hidden><i aria-hidden="true"></i><span>Captain · first mission</span></div>
        <div class="zone"></div>
        <div class="coords"></div>
        <div class="band-distance" hidden></div>
        <div class="mmbtns">
          <button data-b="zoomin" title="Zoom in">+</button><button data-b="zoomout" title="Zoom out">−</button>
        </div>
      </div>
      <div id="menubar">
        <button data-b="char" title="Character (C)">Character</button>
        <button data-b="bag" title="Backpack (I)">Bag</button>
        <button data-b="abilities" title="Abilities (K)">Abilities</button>
        <button data-b="realm" title="Realm abilities (L)">Realm</button>
        <button data-b="map" title="War map (M)">Map</button>
        <button data-b="beasts" title="Bestiary (N)">Bestiary</button>
        <button data-b="help" title="Help (F1)">Help</button>
        <button data-b="menu" title="Menu (Esc)">Menu</button>
      </div>
      <div id="money"></div>
      <div id="prompt"></div>
      <div id="banner"></div>
      <div id="death"><h2>You have died.</h2><ol class="last-hits" aria-label="Last incoming hits"></ol><p></p><button>Release</button></div>
      <div id="floaters"></div>
      <div id="tip"></div>
      <div id="task"></div>
    `;
    parent.appendChild(root);
    this.root = root;
    this.logEl = $(root, '#log .lines');
    this.minimap = $<HTMLCanvasElement>(root, '#mm canvas');
    const hb = $(root, '#hotbar');
    for (let i = 0; i < 12; i++) {
      const s = document.createElement('div');
      s.className = 'slot';
      s.innerHTML = `<img alt=""><div class="cd"></div><b>${i < 10 ? (i + 1) % 10 : i === 10 ? 'G' : 'V'}</b><span class="n"></span><i class="why" aria-hidden="true"></i><i class="rim" aria-hidden="true"></i><i class="wake" aria-hidden="true"></i>`;
      if (i === 10) s.classList.add('potion');
      if (i === 11) s.classList.add('potion');
      s.addEventListener('click', () => this.onSlot(i));
      s.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (i < 10 && w.char) w.char.hotbar[i] = null;
      });
      s.addEventListener('dragover', (e) => { if (i < 10) e.preventDefault(); });
      s.addEventListener('drop', (e) => {
        e.preventDefault();
        const ab = e.dataTransfer?.getData('text/ability');
        const from = e.dataTransfer?.getData('text/slot');
        const ch = w.char;
        if (!ch || i >= 10) return;
        if (from) {
          const f = +from;
          [ch.hotbar[f], ch.hotbar[i]] = [ch.hotbar[i], ch.hotbar[f]];
        } else if (ab) {
          const prev = ch.hotbar.indexOf(ab);
          if (prev >= 0) ch.hotbar[prev] = ch.hotbar[i];
          ch.hotbar[i] = ab;
        }
      });
      s.draggable = i < 10;
      s.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/slot', String(i)));
      s.addEventListener('mouseenter', () => { this.tipSlot = i; this.slotTip(i, s); });
      s.addEventListener('mouseleave', () => { this.tipSlot = -1; this.tip(null); });
      hb.appendChild(s);
      this.slots.push(s);
    }
    root.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((b) => b.addEventListener('click', () => {
      sfx.click();
      if (b.dataset.b === 'zoomin') this.mapZoom = Math.min(3, this.mapZoom * 1.4);
      else if (b.dataset.b === 'zoomout') this.mapZoom = Math.max(0.5, this.mapZoom / 1.4);
      else this.onButton(b.dataset.b!);
    }));
    root.querySelectorAll<HTMLButtonElement>('#log .tabs button').forEach((b) => b.addEventListener('click', () => {
      this.logFilter = b.dataset.f as Hud['logFilter'];
      root.querySelectorAll('#log .tabs button').forEach((x) => x.classList.toggle('on', x === b));
      this.logEl.classList.toggle('fightview', this.logFilter === 'fight');
      this.renderLog(true);
    }));
    // the Party section stays as the player left it when the view redraws (toggle does not bubble)
    this.logEl.addEventListener('toggle', (e) => {
      const d = e.target as HTMLDetailsElement;
      if (d.classList?.contains('party')) this.partyOpen = d.open;
    }, true);
    $(root, '#death button').addEventListener('click', () => this.w.release());
    $(root, '#pframe').addEventListener('click', () => { if (w.player) w.player.target = w.player.id; });
  }

  tip(html: string | null, anchor?: HTMLElement) {
    const t = $(this.root, '#tip');
    if (!html) {
      t.style.display = 'none';
      return;
    }
    t.innerHTML = html;
    t.style.display = 'block';
    if (anchor) {
      const r = anchor.getBoundingClientRect();
      const tw = t.offsetWidth, th = t.offsetHeight;
      t.style.left = `${Math.max(6, Math.min(window.innerWidth - tw - 6, r.left + r.width / 2 - tw / 2))}px`;
      t.style.top = `${r.top - th - 8 < 6 ? r.bottom + 8 : r.top - th - 8}px`;
    }
  }

  private slotTip(i: number, el: HTMLElement) {
    const ch = this.w.char;
    if (!ch) return;
    if (i === 10) return this.tip(`<b>Healing Draught</b><br>Restores 45% of your life. 25 s cooldown.<br><i>Key: G</i>`, el);
    if (i === 11) return this.tip(`<b>Draught of Clarity</b><br>Restores 45% of your power. 25 s cooldown.<br><i>Key: V</i>`, el);
    const id = ch.hotbar[i];
    if (!id) return this.tip(`<i>Empty. Drag an ability here from the Abilities window (K).</i>`, el);
    const why = this.why[i];
    const kind = el.querySelector<HTMLElement>('.why')?.dataset.k ?? '';
    const box = why ? `<div class="whytip${kind ? ` ${kind}` : ''}">${kind ? WHY_ICON[kind as keyof typeof WHY_ICON] : ''}<span>${why}</span></div>` : '';
    const open = this.opened[i] ? `<div class="whytip window">${WINDOW_ICON}<span>${this.opened[i]}</span></div>` : '';
    const wake = this.wakeWhy[i];
    const warn = wake ? `<div class="whytip wake">${SLEEP_BROKEN}<span>${wake}</span></div>` : '';
    this.tip(open + box + warn + abilityTip(id, this.w.char?.cls, { w: this.w, e: this.w.player! }), el);
  }

  /** The hotbar slot under the pointer, whose tooltip follows its reason as that changes. */
  private tipSlot = -1;
  /** Each slot's reason it can't be used now, as the tooltip and screen readers give it. */
  private why: string[] = [];
  /** Each slot's open window (a reactive style's seconds left, a chain's next swing), as its tooltip says it. */
  private opened: string[] = [];
  /** the target of the hero's last swing, if it was a chain's last link, until that swing's result is in */
  private finishing: number | null = null;
  /** Each slot's warning that it would wake someone mesmerized, as the tooltip and screen readers give it. */
  private wakeWhy: string[] = [];
  /** The mesmerized enemies in sight, looked for a few times a second; each slot measures its own reach against them. */
  private sleepers: Entity[] = [];
  private sleepersAt = -Infinity;

  /**
   * Mark a slot with why it can't fire: a glyph for what moving or waiting puts right, and the
   * reason in its tooltip. A positional style that would land now wears a chevron there instead.
   */
  private slotWhy(i: number, s: HTMLElement, id: string | null, block: UseBlock | null) {
    const p = this.w.player!;
    const cue = id ? angleCue(id, block) : null;
    const mark = cue ?? (block && MARKED.has(block.kind) ? block.kind : '');
    const glyph = $(s, '.why');
    if (glyph.dataset.k !== mark) {
      glyph.dataset.k = mark;
      glyph.className = `why${mark ? ` ${mark}` : ''}`;
      glyph.innerHTML = mark ? WHY_ICON[mark as keyof typeof WHY_ICON] : '';
    }
    // a cooldown has its own count on the slot, and a cast in progress is waited out
    const text = id && cue ? angleText(this.w, p, id, cue)
      : id && block && block.kind !== 'cooldown' && block.kind !== 'busy' ? `${block.text} ${blockHint(this.w, p, id, block)}`.trim() : '';
    if (this.why[i] === text) return;
    this.why[i] = text;
    this.slotLabel(i, s, id);
  }

  /** Mark a slot whose hit would wake someone mesmerized, with how many; its tooltip names them. Never stops the press. */
  private slotWake(i: number, s: HTMLElement, id: string | null, forecast: WakeForecast | null) {
    const n = forecast?.wake.length ?? 0;
    const badge = $(s, '.wake');
    if (badge.dataset.n !== String(n)) {
      badge.dataset.n = String(n);
      badge.innerHTML = n ? `${SLEEP_BROKEN}<span>${n}</span>` : '';
      badge.classList.toggle('on', n > 0);
    }
    const text = id && forecast ? wakeText(forecast) : '';
    if (this.wakeWhy[i] === text) return;
    this.wakeWhy[i] = text;
    this.slotLabel(i, s, id);
  }

  /**
   * What a screen reader hears for a slot: its name, that a moment has opened it (without the ticking
   * seconds), why it can't fire, and whom it would wake.
   */
  private slotLabel(i: number, s: HTMLElement, id: string | null) {
    const bits = [this.opened[i] ? 'open now' : '', this.why[i], this.wakeWhy[i]].filter(Boolean).map((b) => (/[.!?]$/.test(b) ? b : `${b}.`));
    if (id) s.setAttribute('aria-label', bits.length ? `${ABILITIES[id].name}: ${bits.join(' ')}` : ABILITIES[id].name);
    else s.removeAttribute('aria-label');
    if (this.tipSlot === i) this.slotTip(i, s);
  }

  /**
   * A reactive style's draining rim and seconds left, or a chain link's count to the next swing, on
   * its slot, with what it means in the tooltip. Nothing for a style no moment has opened.
   */
  private slotWindow(i: number, s: HTMLElement, id: string | null, win: StyleWindow | null, cooling: boolean) {
    const n = $(s, '.n');
    s.classList.toggle('window', win?.kind === 'reactive');
    s.classList.toggle('chained', win?.kind === 'chain');
    if (win?.kind === 'reactive') {
      s.style.setProperty('--left', Math.max(0, Math.min(1, win.left / win.total)).toFixed(3));
      if (!cooling) n.textContent = win.left.toFixed(1);
    } else if (win?.kind === 'chain' && win.swingIn != null && !cooling) n.textContent = win.swingIn.toFixed(1);
    const text = id && win ? windowText(ABILITIES[id], win) : '';
    if (this.opened[i] === text) return;
    const was = !!this.opened[i];
    this.opened[i] = text;
    if (was !== !!text) this.slotLabel(i, s, id);
    if (this.tipSlot === i) this.slotTip(i, s);
  }

  private seq = 0;
  say(text: string, kind: LogKind = 'system') {
    this.log.push({ text, kind, seq: ++this.seq });
    this.renderLog(false);
  }

  banner(text: string, color = '#f3e6c4', seconds = 4) {
    const b = $(this.root, '#banner');
    b.textContent = text;
    b.style.color = color;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    this.bannerTimer = seconds;
  }

  handle(events: GameEvent[]) {
    const w = this.w;
    const p = w.player;
    if (!p) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'swing':
          if (ev.id === p.id) this.finishing = finishesChain(ev.style) ? ev.target : null;
          break;
        case 'dmg': {
          const mine = ev.src === p.id, onMe = ev.id === p.id;
          // the swing that ends a chain: a word over the target only if it landed
          if (mine && this.finishing === ev.id) {
            if (ev.result === 'hit' && ev.amount > 0) this.float(ev.id, 'Chain complete!', 'finish');
            this.finishing = null;
          }
          const tgt = ev.id === p.target;
          if (!mine && !onMe && !tgt) break;
          if (ev.result === 'hit') {
            this.float(ev.id, `${ev.amount}${ev.crit ? '!' : ''}`, onMe ? 'in' : mine ? (ev.crit ? 'crit' : 'out') : 'other');
          } else this.float(ev.id, ev.result, 'miss');
          break;
        }
        case 'breath':
          if (ev.id === p.id && ev.amount > 0) this.float(p.id, `+${Math.ceil(ev.amount)} endurance`, 'breath');
          break;
        case 'castEnd': {
          // a cast the hero broke: once over the caster, and on the target frame if it was the target's
          if (ev.ok || ev.by !== p.id || ev.id === p.id) break;
          const e = w.get(ev.id), ab = ABILITIES[ev.ab];
          if (!e || !ab || !w.canSee(p, e)) break;
          this.float(ev.id, 'Interrupted!', 'interrupt');
          if (ev.id === p.target) {
            const progress = this.shownCast?.id === ev.id && this.shownCast.ab === ev.ab ? this.shownCast.progress : 0;
            this.broken = { id: ev.id, name: cap(ab.name), kind: ab.kind === 'shot' ? 'shot' : 'spell', progress, until: w.t + BROKEN_SHOWN };
          }
          break;
        }
        case 'heal':
          if ((ev.id === p.id || ev.src === p.id) && ev.amount > 0) this.float(ev.id, `+${ev.amount}`, 'heal');
          break;
        case 'discover': this.banner(ev.name, '#eddbad', 3); break;
        case 'levelup':
          if (ev.level > 0) this.banner(`Level ${ev.level}`, '#ffe58a');
          else this.banner(RANK_TITLES[w.char!.realm][realmRank(w.char!.rp)], '#ff9f4a');
          break;
        case 'crownExposed': {
          const r = REALM_DEFS[ev.realm];
          if (r) this.banner(`The crown of ${r.name} can be taken!`, r.color, 5);
          break;
        }
        case 'crownTaken': {
          const r = REALM_DEFS[ev.realm], f = REALM_DEFS[ev.from];
          if (r && f) this.banner(`Realmfall: ${r.name} takes the crown of ${f.name}`, r.color, 7);
          break;
        }
        case 'keepAlarm': {
          const k = w.keeps[ev.keep];
          if (k) this.banner(`${k.site.name}, your keep, is under attack!`, '#ff8a6a', 5);
          break;
        }
        case 'capture': {
          const k = w.keeps[ev.keep];
          const r = ev.realm as number;
          if (r >= 0) {
            this.banner(`${REALM_DEFS[r].name} captures ${k.site.name}`, REALM_DEFS[r].color);
          }
          break;
        }
      }
    }
    const lines = w.logs.splice(0);
    for (const l of lines) this.log.push({ text: l.text, kind: l.kind, seq: ++this.seq });
    if (this.log.length > 300) this.log.splice(0, this.log.length - 250);
    if (lines.length) this.renderLog(false);
    if (lines.some((l) => l.kind === 'loot' && /copper|silver|gold/.test(l.text))) sfx.coin();
  }

  private float(id: number, text: string, cls: string) {
    const el = document.createElement('div');
    el.className = `fl ${cls}`;
    el.textContent = text;
    $(this.root, '#floaters').appendChild(el);
    this.floaters.push({ el, id, t: 0, dx: (Math.random() - 0.5) * 40 });
    if (this.floaters.length > 40) {
      const f = this.floaters.shift()!;
      f.el.remove();
    }
  }

  private shownSeq = 0;
  private renderLog(full: boolean) {
    if (this.logFilter === 'fight') {
      if (full) this.fightShown = '';
      this.renderFight();
      return;
    }
    const want = (k: LogKind) =>
      this.logFilter === 'all' ? true : this.logFilter === 'chat' ? k === 'chat' || k === 'say' || k === 'realm' : k !== 'chat' && k !== 'say';
    if (full) {
      this.logEl.innerHTML = '';
      this.shownSeq = 0;
    }
    const frag = document.createDocumentFragment();
    for (const l of this.log) {
      if (l.seq <= this.shownSeq || !want(l.kind)) continue;
      const d = document.createElement('div');
      d.textContent = l.text;
      d.style.color = LOG_COLORS[l.kind];
      frag.appendChild(d);
    }
    this.shownSeq = this.seq;
    this.logEl.appendChild(frag);
    while (this.logEl.childElementCount > 150) this.logEl.firstElementChild!.remove();
    this.logEl.scrollTop = this.logEl.scrollHeight;
  }

  /** Redraws the Last fight view only when there is something new to show. */
  private renderFight() {
    const log = this.w.fightLog;
    const key = `${log.version}:${log.current ? 1 : 0}`;
    if (key === this.fightShown) return;
    this.fightShown = key;
    this.logEl.innerHTML = fightViewHtml(log, this.partyOpen);
    this.logEl.scrollTop = 0;
  }

  private veil?: HTMLElement;

  /** Takes a layout and puts the HUD in it now. */
  setLayout(l: HudLayout) {
    this.layout = l;
    this.layoutIn = 0;
    if (!this.editing) applyHudLayout(this.root, l);
  }

  /** Puts the HUD back in its layout soon, as after a resize. */
  relayout() { this.layoutIn = 0; }

  update(dt: number) {
    const w = this.w;
    const p = w.player;
    const ch = w.char;
    if (!p || !ch) return;
    // a moved group stays on screen as the window and the groups themselves change size
    if ((this.layoutIn -= dt) <= 0 && !this.editing) {
      this.layoutIn = 0.5;
      applyHudLayout(this.root, this.layout);
    }
    if (this.logFilter === 'fight') this.renderFight();
    // mesmerized: the edges of the world close in, and a line says how long is left and what ends it
    const mez = p.dead ? undefined : p.effects.find((f) => f.type === 'mez');
    if (mez && !this.veil) {
      this.veil = document.createElement('div');
      this.veil.id = 'sleepveil';
      this.root.append(this.veil);
    }
    if (this.veil) {
      this.veil.style.display = mez ? 'flex' : 'none';
      if (mez) {
        const text = `Mesmerized · ${Math.max(1, Math.ceil(mez.until - w.t))}s · any damage wakes you${p.abilities.includes('purge') ? ' · Purge works' : ''}`;
        if (this.veil.textContent !== text) this.veil.textContent = text;
      }
    }
    // floating text follows its owner
    const pt = { x: 0, y: 0 };
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      if (f.t > 1.3 || !this.r.project(f.id, pt, 0.3)) {
        f.el.remove();
        this.floaters.splice(i, 1);
        continue;
      }
      f.el.style.transform = `translate(${pt.x + f.dx}px, ${pt.y - f.t * 55}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(1 - Math.max(0, f.t - 0.8) / 0.5);
    }
    // cast bar every frame
    const cb = $(this.root, '#castbar');
    if (p.cast) {
      const ab = ABILITIES[p.cast.ab];
      const k = (w.t - p.cast.start) / (p.cast.end - p.cast.start);
      cb.style.display = 'block';
      ($(cb, 'i')).style.width = `${Math.min(100, k * 100)}%`;
      $(cb, 'span').textContent = `${ab.name}${p.cast.focus ? ' (focused)' : ''}`;
    } else cb.style.display = 'none';
    this.targetCast();
    this.partyCasts();
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) $(this.root, '#banner').classList.remove('show');
    }
    this.lastSlow += dt;
    if (this.lastSlow < 0.1) return;
    this.lastSlow = 0;
    this.frame($(this.root, '#pframe'), p, true);
    this.partyFrames();
    const t = w.get(p.target);
    const tf = $(this.root, '#tframe');
    if (t && (!t.dead || t.kind === 'mob')) {
      tf.style.display = 'block';
      this.frame(tf, t, false);
    } else tf.style.display = 'none';
    this.hotbar();
    // xp
    const xpEl = $(this.root, '#xp');
    const need = xpToNext(ch.level);
    const frac = ch.level >= MAX_LEVEL ? 1 : ch.xp / need;
    ($(xpEl, 'i')).style.width = `${frac * 100}%`;
    const rr = realmRank(ch.rp);
    const next = REALM_RANKS[rr + 1];
    ($(xpEl, 'b')).style.width = next ? `${((ch.rp - REALM_RANKS[rr]) / (next - REALM_RANKS[rr])) * 100}%` : '100%';
    $(xpEl, 'span').textContent = ch.level >= MAX_LEVEL
      ? `Level ${ch.level} (max) · Realm rank ${realmLevelText(ch.rp)}: ${ch.rp} RP`
      : `Level ${ch.level} · ${ch.xp.toLocaleString()} / ${need.toLocaleString()} xp · Realm rank ${realmLevelText(ch.rp)} · ${ch.rp} RP`;
    $(this.root, '#money').textContent = formatMoney(ch.copper);
    // death
    const dd = $(this.root, '#death');
    const deathKey = p.dead ? `${p.id}/${ch.deaths}` : '';
    if (p.dead && dd.dataset.life !== deathKey) {
      dd.dataset.life = deathKey;
      const rows = w.incomingHits.filter(hit => p.deadAt - hit.time <= 10).map(hit => {
        const row = document.createElement('li');
        const source = document.createElement('span');
        source.textContent = hit.source;
        const amount = document.createElement('strong');
        amount.textContent = `${hit.amount} damage`;
        row.append(source, amount);
        if (hit.finishing) {
          const label = document.createElement('small');
          label.textContent = 'Finishing hit';
          row.append(label);
        }
        return row;
      });
      $(dd, '.last-hits').replaceChildren(...rows);
      dd.style.display = 'flex';
      $(dd, 'button').focus({ preventScroll: true });
    } else if (!p.dead && dd.style.display !== 'none') {
      dd.style.display = 'none';
      delete dd.dataset.life;
    }
    if (p.dead) $(dd, 'p').textContent = `Release to return to ${w.bindPoint().name}.`;
    // interaction prompt
    const it = w.interactable();
    const pr = $(this.root, '#prompt');
    const prompt = w.tombRelief.prompt() ?? (w.beacon.prompt() || w.survey.prompt() || w.relic.prompt());
    const looking = w.survey.progress() ?? w.relic.progress();
    if (looking != null) {
      // the three seconds at a survey stake: a bar that fills, in place of the key
      pr.style.display = 'block';
      if (!pr.querySelector('.watch')) pr.innerHTML = `${prompt}<span class="watch"><i></i></span>`;
      pr.querySelector<HTMLElement>('.watch i')!.style.width = `${looking * 100}%`;
    } else if (prompt) {
      pr.style.display = 'block';
      pr.innerHTML = `<b>F</b> ${prompt}`;
    } else if (it) {
      pr.style.display = 'block';
      const wait = 'winch' in it ? oilWait(w, w.keeps[it.winch]) : 0;
      pr.innerHTML = 'portal' in it ? `<b>F</b> ${it.portal === 'enter' ? 'Enter' : 'Leave'} ${it.dungeon.name}`
        : 'ferry' in it ? (it.ferry === 'out' ? `<b>F</b> Ferry to the Shattered Isles <small>(levels ${FERRY_LEVELS[0]}–${FERRY_LEVELS[1]})</small>` : `<b>F</b> Sail home to ${REALM_DEFS[ch.realm].name}`)
        : 'winch' in it ? (wait > 0 ? `Boiling oil: heating, ${Math.ceil(wait)}s` : '<b>F</b> Pour boiling oil') : 'kind' in it ? `<b>F</b> Talk to ${it.name}` : `<b>F</b> Travel from ${it.site.name}`;
    } else pr.style.display = 'none';
    // task tracker
    const tk = $(this.root, '#task');
    const band = w.war.ledBy(p);
    const bits: string[] = [];
    const siege = w.war.localSiege(p);
    if (siege) {
      const { keep, target, ram } = siege;
      const defend = keep.owner === p.realm;
      const gate = target.kind === 'door';
      const order = gate ? (defend ? 'Hold the gate' : ram ? 'Pushing the ram' : 'Break the gate') : (defend ? 'Protect the lord' : 'Defeat the lord');
      const hp = Math.ceil(target.hp);
      bits.push(`<section class="siege"><strong>${keep.site.name}</strong><div>${order}</div>
        <progress aria-label="${gate ? 'Gate' : 'Lord'} health" value="${hp}" max="${target.maxHp}"></progress>
        <small>${hp} / ${target.maxHp}</small></section>`);
    }
    const warning = w.beacon.tracker();
    if (warning) bits.push(`<b>The Captain’s warning</b> ${warning}`);
    if (ch.task?.kind === 'survey') bits.push(`<b>Task</b> ${w.survey.tracker()}`);
    else if (ch.task?.kind === 'bounty') bits.push(`<b>Bounty</b> ${bountyTracker(w)}`);
    else if (ch.task?.kind === 'relic') bits.push(`<b>Relic</b> ${w.relic.tracker()}`);
    else if (ch.task?.kind === 'defence') bits.push(`<b>Defence</b> ${w.defence.tracker()}`);
    else if (ch.task) bits.push(`<b>Task</b> Slay ${plural(ch.task.mobName)} in ${ch.task.zone}: ${ch.task.have}/${ch.task.need}${ch.task.have >= ch.task.need ? '<br><i>Return to the Taskmaster.</i>' : ''}`);
    if (band) {
      const alive = band.members.map((id) => w.get(id)).filter((e): e is Entity => !!e && !e.dead);
      bits.push(`<b>Your warband</b> · ${alive.length} strong${alive.map((e) => `<div class="wb"><span>${e.name}</span><i style="width:${Math.round((e.hp / e.maxHp) * 100)}%"></i></div>`).join('')}`);
    }
    if (bits.length) {
      tk.style.display = 'block';
      tk.innerHTML = bits.join('<hr>');
    } else tk.style.display = 'none';
    this.drawMinimap(!!it && 'kind' in it && it.role === 'captain');
  }

  /** Companions under the player frame; click one to target it (for heals). */
  private partyFrames() {
    const w = this.w, p = w.player!;
    const box = $(this.root, '#party');
    placeParty(this.root);
    const cs = w.companions().sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0));
    const key = cs.map((c) => `${c.id}:${c.slot}`).join(',');
    if (box.dataset.k !== key) {
      box.dataset.k = key;
      box.innerHTML = cs.map((c) => {
        const badge = companyBadge(c.slot);
        return `<div class="pm" data-id="${c.id}"><div class="pmn">${badge ? `<img src="${badge.url}" alt="${badge.name} badge">` : ''}<b></b><small></small><i class="incn"></i></div><div class="bar hp"><i></i><em class="inc"></em></div><div class="bar pw"><i></i></div><div class="pmcast"><span></span><i></i></div></div>`;
      }).join('');
      if (cs.length) {
        const order = document.createElement('button');
        order.className = 'regroup';
        order.type = 'button';
        order.addEventListener('click', () => w.setRegroup(!w.regrouping));
        const rootOrder = document.createElement('button');
        rootOrder.type = 'button';
        rootOrder.className = 'root-order';
        rootOrder.addEventListener('click', () => {
          const target = w.get(p.target);
          w.setRootOrder(target !== w.markedRoot() && w.canMarkRoot(target) ? target : undefined);
        });
        const row = document.createElement('div');
        row.className = 'party-orders';
        const formation = document.createElement('select');
        formation.setAttribute('aria-label', 'Party formation');
        formation.title = 'Travel formation. Regroup brings everyone close. Guard healer uses Close without a living healer.';
        for (const [id, label] of Object.entries(FORMATIONS)) formation.add(new Option(label, id));
        formation.value = w.formation;
        formation.addEventListener('change', () => {
          w.formation = formation.value as Formation;
          formation.blur(); // return movement keys to the game
        });
        row.append(order, formation);
        // a call for one heal, interrupt or ward, answered by whichever companion can (asks.ts)
        const asks = document.createElement('div');
        asks.className = 'party-asks';
        asks.setAttribute('role', 'group');
        asks.setAttribute('aria-label', 'Ask the company for help');
        for (const k of ASK_KINDS) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'ask';
          b.dataset.ask = k;
          b.setAttribute('aria-keyshortcuts', ASKS[k].key);
          b.innerHTML = '<b></b><small></small>';
          $(b, 'b').textContent = ASKS[k].label;
          b.addEventListener('click', () => {
            w.ask(k);
            b.blur(); // return the keys to the game
            this.drawAsks();
          });
          b.addEventListener('mouseenter', () => { this.askHover = k; this.drawAsks(); });
          b.addEventListener('mouseleave', () => { this.askHover = null; this.tip(null); });
          asks.append(b);
        }
        box.append(row, asks, rootOrder);
      }
      box.querySelectorAll<HTMLElement>('.pm').forEach((el) => {
        el.addEventListener('click', () => { p.target = +el.dataset.id!; });
        el.addEventListener('mouseenter', () => {
          const m = memberOf(w, w.get(+el.dataset.id!));
          if (!m) return;
          const traits = (m.traits ?? []).map((t) => `<b>${TRAITS[t].name}</b>: ${TRAITS[t].effect}`).join('<br>');
          const gear = carriedHtml(m);
          const mem = [...memoriesOf(m)].reverse().map(memoryText);
          const memories = mem.length ? `<span class="memories">Remembers ${listText(mem)}.</span>` : '';
          if (traits || gear || memories) this.tip(`<b>${m.name}</b>${traits ? `<br>${traits}` : ''}${memories ? `<br>${memories}` : ''}${gear ? `<br>Carries:<br>${gear}` : ''}`, el);
        });
        el.addEventListener('mouseleave', () => this.tip(null));
      });
    }
    const rootOrder = box.querySelector<HTMLButtonElement>('.root-order');
    if (rootOrder) {
      const target = w.get(p.target), marked = w.markedRoot();
      const canMark = w.canMarkRoot(target) && target !== marked;
      rootOrder.hidden = !canMark && !marked;
      rootOrder.textContent = canMark ? 'Leave rooted target' : 'Cancel root order';
      if (marked) rootOrder.title = 'Leaving ' + marked.name + ' alone';
      else rootOrder.removeAttribute('title');
    }
    const order = box.querySelector<HTMLButtonElement>('.regroup');
    if (order) {
      order.textContent = w.regrouping ? 'Resume fighting' : 'Regroup';
      order.setAttribute('aria-pressed', String(w.regrouping));
    }
    this.drawAsks();
    box.querySelectorAll<HTMLElement>('.pm').forEach((el) => {
      const c = w.get(+el.dataset.id!);
      if (!c) return;
      el.classList.toggle('dead', c.dead);
      el.classList.toggle('sel', p.target === c.id);
      el.classList.toggle('veteran', memoriesOf(memberOf(w, c)).length >= MEMORY.veteran);
      $(el, 'b').textContent = c.name;
      const ward = c.effects.find(f => f.type === 'absorb' && f.ab === 'song_of_the_hearth' && f.value > 0 && f.until > w.t);
      const detail = $(el, 'small');
      detail.classList.toggle('hearth', !!ward);
      detail.textContent = c.dead ? 'Down' : ward ? `Ward ${ward.value} · ${Math.ceil(ward.until - w.t)}s` : `${c.level} ${CLASSES[c.cls!].name}`;
      ($(el, '.hp i')).style.width = `${c.dead ? 0 : (c.hp / c.maxHp) * 100}%`;
      const inc = this.incoming($(el, '.hp'), c);
      $(el, '.incn').textContent = inc ? `+${inc} incoming` : '';
      const pw = $(el, '.pw');
      pw.style.display = c.maxPower ? 'block' : 'none';
      ($(pw, 'i')).style.width = `${c.maxPower ? (c.power / c.maxPower) * 100 : 0}%`;
    });
    this.partyCasts();
  }

  /**
   * The hatched part of a health bar that the heals being cast on `e` will fill, from just after
   * its health; gone the moment a cast ends, fails or loses its reach. Returns the amount, or 0.
   */
  private incoming(bar: HTMLElement, e: Entity): number {
    const inc = incomingHeal(this.w, e);
    const seg = inc && incomingSegment(e.hp, e.maxHp, inc.amount);
    const el = $(bar, '.inc');
    el.classList.toggle('on', !!seg);
    if (seg) {
      el.style.left = `${seg.left}%`;
      el.style.width = `${seg.width}%`;
    }
    const amount = seg ? inc!.amount : 0;
    if (bar.dataset.inc !== String(amount)) {
      bar.dataset.inc = String(amount);
      bar.title = amount ? `Health · +${amount} healing on its way` : 'Health';
    }
    return amount;
  }

  /** How the target frame draws an enemy's cast, from the Menu: its layout, and whether it counts down. */
  castBar: { style: CastBarStyle; time: boolean } = { style: 'standard', time: false };
  /** the target's cast as last drawn, so a break can hold the bar where it stopped */
  private shownCast: { id: number; ab: string; progress: number } | null = null;
  /** a cast of the target's that the hero broke: the bar stays a moment, marked, to say so */
  private broken: { id: number; name: string; kind: 'spell' | 'shot'; progress: number; until: number } | null = null;

  /** A hostile target’s spell or bow draw, only while the hero can see them and they live. */
  private targetCast() {
    const w = this.w, p = w.player;
    const frame = $(this.root, '#tframe');
    const bar = $(frame, '.tcast');
    const { style, time } = this.castBar;
    if (frame.dataset.cast !== style) {
      frame.dataset.cast = style;
      frame.classList.toggle('cast-large', style !== 'standard');
      frame.classList.toggle('cast-contrast', style === 'contrast');
    }
    const t = p && w.get(p.target);
    const seen = !!t && !!p && !t.dead && w.hostile(p, t) && w.canSee(p, t) && w.los(p, t);
    const info = seen && t.cast ? targetCastReadout(t.cast, w.t) : null;
    this.shownCast = info && t?.cast ? { id: t.id, ab: t.cast.ab, progress: info.progress } : null;
    const broken = this.broken;
    if (broken && (broken.until <= w.t || broken.id !== t?.id || !seen || info)) this.broken = null;
    if (!info && this.broken) {
      const b = this.broken;
      bar.classList.add('on', 'broke');
      bar.classList.toggle('shot', b.kind === 'shot');
      $(bar, 'em').textContent = `Interrupted · ${b.name}`;
      $(bar, '.left').textContent = '';
      ($(bar, 'i')).style.width = `${b.progress * 100}%`;
      return;
    }
    bar.classList.remove('broke');
    if (!info) { bar.classList.remove('on'); return; }
    const text = castBarText(info, style, time);
    bar.classList.add('on');
    bar.classList.toggle('shot', info.kind === 'shot');
    $(bar, 'em').textContent = text.label;
    $(bar, '.left').textContent = text.left;
    ($(bar, 'i')).style.width = `${info.progress * 100}%`;
  }

  /** The spell or shot a companion is in, and whom it will land on. Idle frames stay blank. */
  /** the call-for-help button under the pointer, whose tooltip keeps up */
  private askHover: AskKind | null = null;

  /** Whom a call would be for, as the button says it. */
  private askFor(plan: AskPlan) {
    const t = plan.target;
    return !t ? '' : t === this.w.player ? 'you' : t.name;
  }

  /** What the tooltip and screen readers say of a call: for whom, who would answer and how, or why no one can. */
  private askText(k: AskKind, plan: AskPlan, html: boolean) {
    const w = this.w, b = (s: string) => html ? `<b>${s}</b>` : s;
    const pending = w.asks.find((a) => a.kind === k);
    const head = `${ASKS[k].ask} (${ASKS[k].key})`;
    const forWhom = plan.target ? `For ${this.askFor(plan)}${plan.target === w.player ? '' : plan.target.cast && k === 'interrupt' ? `, casting ${ABILITIES[plan.target.cast.ab].name}` : ''}.` : '';
    const how = pending ? `${pending.name} is on it.`
      : plan.helper ? `${plan.helper.name} would use ${ABILITIES[plan.ab!].name}.`
      : `No one can: ${plan.why ?? 'no one is free.'}`;
    const lines = [html ? b(head) : head, forWhom, how].filter(Boolean);
    return html ? lines.join('<br>') : lines.join(' ');
  }

  /** The call-for-help buttons: for whom each would be, and whether anyone can answer, pending, or just answered. */
  private drawAsks() {
    const w = this.w;
    const box = this.root.querySelector<HTMLElement>('#party .party-asks');
    if (!box) return;
    for (const b of box.querySelectorAll<HTMLButtonElement>('.ask')) {
      const k = b.dataset.ask as AskKind;
      const plan = askPlan(w, k);
      const small = $(b, 'small'), forWhom = this.askFor(plan);
      if (small.textContent !== forWhom) small.textContent = forWhom;
      const pending = w.asks.some((a) => a.kind === k);
      const news = w.askNews[k];
      const fresh = news && w.t - news.at < ASK_NEWS ? news.state : null;
      b.classList.toggle('none', !plan.helper && !pending);
      b.classList.toggle('pending', pending);
      b.classList.toggle('done', !pending && fresh === 'done');
      b.classList.toggle('failed', !pending && (fresh === 'failed' || fresh === 'none'));
      const label = this.askText(k, plan, false);
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
      if (this.askHover === k) this.tip(this.askText(k, plan, true), b);
    }
  }

  private partyCasts() {
    const w = this.w, p = w.player;
    if (!p) return;
    for (const el of this.root.querySelectorAll<HTMLElement>('#party .pm')) {
      const line = el.querySelector<HTMLElement>('.pmcast');
      if (!line) continue;
      const c = w.get(+el.dataset.id!);
      if (!c?.cast) { line.classList.remove('on'); continue; }
      const target = w.get(c.cast.target);
      const visible = !!target && (!w.hostile(p, target) || w.canSee(p, target));
      const info = companionCastLine(c, c.cast, w.t, p.id, target, visible);
      line.classList.add('on');
      line.classList.toggle('heal', info.heal);
      line.classList.toggle('notime', info.progress == null);
      line.querySelector('span')!.textContent = info.label;
      (line.querySelector('i') as HTMLElement).style.width = info.progress == null ? '0' : `${info.progress * 100}%`;
    }
  }

  private frame(el: HTMLElement, e: Entity, self: boolean) {
    const w = this.w;
    const p = w.player!;
    const lvl = $(el, '.lvl'), nmEl = $(el, '.nm'), sub = $(el, '.sub');
    lvl.textContent = String(e.level);
    nmEl.textContent = e.kind === 'mob' && !e.named ? cap(e.name) : e.kind === 'door' ? `Gate of ${e.name}` : e.name;
    nmEl.classList.toggle('vet', self && !!w.char?.veteran);
    let color = '#f3e6c4';
    let subText = '';
    let known: RivalMember | undefined;
    // the difficulty band, wherever the name takes its colour, so it reads without the colour too
    let con: ConColor | null = null;
    if (self) {
      subText = `${raceName(e)}${CLASSES[e.cls!].name} · ${REALM_DEFS[e.realm as number].name}${e.title ? ' · ' + e.title : ''}`;
      color = REALM_DEFS[e.realm as number].color;
    } else if (e.kind === 'mob') {
      con = conColor(p.level, e.level);
      color = CON_HEX[con];
      subText = e.named ? (e.night ? nightTrait(w, e) : 'Named') : e.affix ? affixLine(e.affix) : mobTrait(e) || nightTrait(w, e);
    } else if (e.kind === 'engine') {
      if (e.realm !== p.realm) con = conColor(p.level, e.level);
      color = con ? CON_HEX[con] : '#8fd7ff';
      subText = e.engine === 'wagon' ? 'Supply wagon' : 'Siege ram';
    } else if (e.realm === p.realm) {
      color = '#8fd7ff';
      subText = e.kind === 'npc' ? roleName(e) : `${raceName(e)}${e.cls ? CLASSES[e.cls].name : ''}${e.kind === 'guard' ? ' · Guard' : e.kind === 'soldier' ? ` · ${e.title ?? 'Warband'}` : e.kind === 'lord' ? ' · Keep lord' : partyLine(w, e)}`;
    } else {
      color = CON_HEX[conColor(p.level, e.level)];
      if (e.kind !== 'door') con = conColor(p.level, e.level);
      const realm = e.realm === -1 ? 'Mistborn' : REALM_DEFS[e.realm as number].name;
      subText = e.kind === 'door' ? `${realm} keep gate` : `${realm} ${raceName(e)}${e.cls ? CLASSES[e.cls].name : ''}${e.kind === 'lord' ? ' · Keep lord' : e.kind === 'soldier' && e.title ? ` · ${e.title}` : ''}`;
      // someone of a rival company the hero has met before: what marks them out, and the record between them
      known = e.kind === 'soldier' ? knownRival(w.char?.rivals, e) : undefined;
    }
    nmEl.style.color = color;
    const knownEl = el.querySelector<HTMLElement>('.known');
    if (knownEl) {
      // a line of its own: someone of a rival company met before, or one of a Rival Expedition
      const exp = e.expedition != null && e.title ? e.title : '';
      const text = known ? knownLine(known) : exp ? `${exp} · worth no reward` : '';
      if (knownEl.textContent !== text) {
        knownEl.textContent = text;
        knownEl.title = known ? ledgerLine(known, CLASSES[known.cls as ClassId]?.name ?? known.cls) : exp ? 'Here for this Heroic run only, and carries nothing worth having: no experience, coin, loot or realm points.' : '';
        knownEl.hidden = !text;
      }
    }
    const st = sub.querySelector<HTMLElement>('.st');
    (st ?? sub).textContent = subText;
    const badge = sub.querySelector<HTMLElement>('.con');
    if (badge) {
      const key = con ? `${con}|${e.kind === 'mob'}` : '';
      if (badge.dataset.con !== key) {
        badge.dataset.con = key;
        badge.hidden = !con;
        if (con) {
          badge.innerHTML = `${conSvg(con)}<b>${CON_BANDS[con].name}</b>`;
          const title = conTitle(con, e.kind === 'mob');
          badge.title = title;
          badge.setAttribute('aria-label', `Difficulty ${title}`);
        } else {
          badge.textContent = '';
          badge.removeAttribute('title');
          badge.removeAttribute('aria-label');
        }
      }
    }
    const hp = $(el, '.hp');
    ($(hp, 'i')).style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
    const inc = self ? this.incoming(hp, e) : null;
    $(hp, 'span').textContent = self ? `${Math.ceil(e.hp)} / ${e.maxHp}${inc ? ` · +${inc} incoming` : ''}` : `${Math.ceil((e.hp / e.maxHp) * 100)}%`;
    if (self) {
      const pw = $(el, '.pw');
      pw.style.display = e.maxPower ? 'block' : 'none';
      ($(pw, 'i')).style.width = `${e.maxPower ? (e.power / e.maxPower) * 100 : 0}%`;
      $(pw, 'span').textContent = `${Math.floor(e.power)} / ${e.maxPower}`;
      const en = $(el, '.en');
      ($(en, 'i')).style.width = `${e.endu}%`;
      $(en, 'span').textContent = `${Math.floor(e.endu)}%`;
    }
    const buffs = $(el, '.buffs');
    const parts = e.effects.map((f) => {
      const left = Math.max(0, Math.ceil(f.until - w.t));
      const good = (f.type === 'buff' && f.value >= 0) || f.type === 'hot' || f.type === 'absorb' || f.type === 'focus' || f.type === 'freedom' || f.type === 'thorns' || f.type === 'imbue';
      if (f.type === 'thorns') {
        const b = w.briars(e);
        if (b) return `<span class="good">Thorn Skin ${left}s · Briars ×${b.count} (${Math.ceil(b.until - w.t)}s)</span>`;
      }
      // a bleed or burn on a sleeper wakes it at its next tick, whatever the hero holds back
      if (f.type === 'mez' && !self && wakingWound(e)) return `<span class="bad">Mesmerized · bleeding wakes it</span>`;
      if (f.stat === 'berserk') return `<span class="good">Berserk +${Math.round(100 * berserkBonus(e, f.value))}% · ${left}s</span>`;
      const label = f.type === 'snare' ? 'Slowed' : f.type === 'stun' ? 'Stunned' : f.type === 'mez' ? 'Mesmerized' : f.type === 'root' ? 'Rooted' : f.type === 'dot' ? 'Bleeding' : f.type === 'taunt' ? 'Taunted' : f.type === 'focus' ? 'Focus' : f.name;
      if (f.type === 'absorb' && f.ab === 'song_of_the_hearth') {
        return f.value > 0 && left > 0 ? `<span class="hearth">${label} ${f.value} · ${left}s</span>` : '';
      }
      if (f.reinforcedUntil && f.reinforcedUntil > w.t + 1e-6) {
        const bonus = f.stat === 'hearth' ? 'Hearth · 7% wards' : 'Iron · +11% damage';
        return `<span class="hearth">${bonus} · ${Math.ceil(f.reinforcedUntil - w.t)}s</span>`;
      }
      // what a song gives is renewed every few seconds, so a countdown would only flicker
      if (f.ab && ABILITIES[f.ab]?.song) return `<span class="good">${label}${f.travel && w.t - e.lastCombat < TRAVEL_SONG_DELAY ? ' (after the fight)' : ''}</span>`;
      return `<span class="${good ? 'good' : 'bad'}">${label} ${left > 99 ? Math.ceil(left / 60) + 'm' : left + 's'}</span>`;
    });
    const embers = !self && w.player && w.embers(w.player, e);
    if (embers) parts.unshift(`<span class="embers">Embers ×${embers.count} · ${Math.ceil(embers.until - w.t)}s</span>`);
    const distortion = !self && w.player && w.distortion(w.player, e);
    if (distortion) parts.unshift(`<span class="distortion"><img src="${iconUrl('void', 'void')}" alt="">Distortion · ${Math.ceil(distortion.until - w.t)}s</span>`);
    const mezFree = (e.immune?.mez ?? 0) - w.t;
    if (mezFree > 0 && !e.effects.some((f) => f.type === 'mez')) parts.push(`<span class="${self ? 'good' : 'bad'}">Can’t be mesmerized ${Math.ceil(mezFree)}s</span>`);
    if (self && e.focusRune && e.focusRune.until > w.t) {
      const inside = w.inFocusRune(e);
      parts.unshift(`<span class="${inside ? 'good' : 'bad'}">${inside ? 'Rune +8%' : 'Outside rune'} · ${Math.ceil(e.focusRune.until - w.t)}s</span>`);
    }
    if (self && e.reinforcedSong) parts.unshift('<span class="hearth">Next pulse strengthened</span>');
    else if (self && e.song) parts.unshift(`<span class="good">Singing</span>`);
    if (self && e.sprinting) parts.unshift('<span class="good">Sprinting</span>');
    if (self && e.stealthed) parts.unshift('<span class="good">Hidden</span>');
    if (e.timedGuard && e.timedGuard.until > w.t) {
      const { phase, until } = e.timedGuard;
      const left = (until - w.t).toFixed(1);
      const text = phase === 'guard' ? `Guard · ${left}s` :
        phase === 'counter' ? `Riposte +15% · ${left}s` : 'Riposte +15% queued';
      parts.unshift(`<span class="good">${text}</span>`);
    }
    if (self && e.attacking) parts.unshift('<span class="good">Attacking</span>');
    buffs.innerHTML = parts.join('');
  }

  private hotbar() {
    const c = this.w.char;
    if (c) {
      const free = freePoints(c.level, c.specs);
      const canTrain = LINES[c.cls].some((l) => (c.specs[l.id] ?? 1) < c.level && free >= (c.specs[l.id] ?? 1) + 1);
      const btn = this.root.querySelector<HTMLElement>('#menubar [data-b="abilities"]');
      if (btn && btn.classList.contains('glow') !== canTrain) btn.classList.toggle('glow', canTrain);
      const raFreePts = raFree(c.rp, c.ras);
      const canBuy = REALM_ABILITIES.some((r) => !raBlocked(c.cls, r) && (c.ras[r.id] ?? 0) < r.costs.length && raFreePts >= r.costs[c.ras[r.id] ?? 0]);
      const rb = this.root.querySelector<HTMLElement>('#menubar [data-b="realm"]');
      if (rb && rb.classList.contains('glow') !== canBuy) rb.classList.toggle('glow', canBuy);
    }
    const w = this.w;
    const p = w.player!;
    const ch = w.char!;
    const tgt = w.get(p.target);
    // what every slot asks of the target, worked out once
    const probe = hotbarProbe(w, p);
    if (w.t - this.sleepersAt >= 0.25 || w.t < this.sleepersAt) {
      this.sleepers = p.dead ? [] : sleepersSeen(w, p);
      this.sleepersAt = w.t;
    } else if (this.sleepers.length) this.sleepers = this.sleepers.filter((o) => !o.dead && w.has(o, 'mez'));
    for (let i = 0; i < 12; i++) {
      const s = this.slots[i];
      const img = $<HTMLImageElement>(s, 'img');
      const cd = $(s, '.cd');
      const n = $(s, '.n');
      if (i >= 10) {
        const kind = i === 10 ? 'health' : 'power';
        img.src = iconUrl(i === 10 ? 'potion' : 'potion2', i === 10 ? 'potion' : 'potion2');
        n.textContent = String(ch.potions[kind]);
        const left = (p.cds.potion ?? 0) - w.t;
        cd.style.background = left > 0 ? `conic-gradient(rgba(0,0,0,0.65) ${(left / 25) * 360}deg, transparent 0)` : 'none';
        s.classList.toggle('dim', ch.potions[kind] <= 0 || (kind === 'power' && !p.maxPower));
        s.style.display = kind === 'power' && !p.maxPower ? 'none' : '';
        continue;
      }
      const id = ch.hotbar[i];
      s.classList.remove('brace', 'counter');
      if (!id) {
        img.style.visibility = 'hidden';
        cd.style.background = 'none';
        n.textContent = '';
        s.classList.remove('dim', 'queued', 'next', 'active', 'singing');
        this.slotWhy(i, s, null, null);
        this.slotWindow(i, s, null, null, false);
        this.slotWake(i, s, null, null);
        continue;
      }
      const block = slotBlock(w, p, id, probe);
      this.slotWhy(i, s, id, block);
      this.slotWake(i, s, id, this.sleepers.length ? wakeForecast(w, p, id, pressTarget(w, p, id), this.sleepers) : null);
      const ab = ABILITIES[id];
      img.style.visibility = 'visible';
      const url = iconUrl(ab.icon, ab.school);
      if (img.dataset.k !== url.slice(-40)) { img.src = url; img.dataset.k = url.slice(-40); }
      const ready = p.cds[id] ?? 0;
      const left = ready - w.t;
      cd.style.background = left > 0 && ab.cd ? `conic-gradient(rgba(0,0,0,0.7) ${(left / ab.cd) * 360}deg, transparent 0)` : 'none';
      n.textContent = left > 0 ? String(Math.ceil(left)) : '';
      this.slotWindow(i, s, id, styleWindow(w, p, id), left > 0);
      let usable = !p.dead && left <= 0 && (ab.whileStunned || !w.controlled(p));
      if (usable && ab.costType === 'endu' && p.endu < ab.cost) usable = false;
      if (usable && ab.costType === 'power' && p.maxPower && p.power < (ab.cost / 100) * p.maxPower) usable = false;
      if (usable && ab.req?.shield && !p.shield) usable = false;
      if (usable && ab.kind === 'style' && tgt && w.styleBlocked(p, tgt, ab)) usable = false;
      if (usable && (ab.target === 'enemy' || ab.target === 'enemyAoe') && (!tgt || !w.hostile(p, tgt))) usable = false;
      s.classList.toggle('dim', !usable);
      s.classList.toggle('queued', p.queuedStyle === id || p.cast?.ab === id);
      s.classList.toggle('next', p.queuedCast === id);
      s.classList.toggle('singing', p.song === id);
      // highlight follow-up and reactive styles when they are open, and a positional one only when it would land now
      const open = ab.req?.pos ? !block : ab.req && tgt && w.hostile(p, tgt) && !w.styleBlocked(p, tgt, ab);
      s.classList.toggle('active', !!open);
      if (id === 'riposte' && p.cls === 'warden') {
        const mode = w.riposteMode(p);
        const cue = mode === 'ready' && tgt && w.guardCue(p, tgt);
        const charged = mode === 'counter' || mode === 'queued';
        const available = w.canUse(p, id, tgt) === null;
        s.classList.toggle('dim', !available && !charged && mode !== 'guard');
        s.classList.toggle('brace', (!!cue && available) || mode === 'guard');
        s.classList.toggle('counter', charged);
        if (charged) n.textContent = '+15%';
        else if (mode === 'guard') n.textContent = (p.timedGuard!.until - w.t).toFixed(1);
        else if (mode === 'reuse') n.textContent = String(Math.ceil(p.cds.guard - w.t));
        else if (cue && available) n.textContent = 'Guard';
      }
    }
  }

  private drawMinimap(atCaptain: boolean) {
    const w = this.w;
    const p = w.player!;
    const c = this.minimap;
    const g = c.getContext('2d')!;
    const S = c.width;
    const span = 360 / this.mapZoom; // metres across
    const scale = S / span;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#2a3a2a';
    g.fillRect(0, 0, S, S);
    const frame = this.r.mapAt(p.x, p.z), map = frame.canvas;
    // what the minimap shows: a square `span` across round the hero
    const view = { x: p.x, z: p.z, half: span / 2 };
    const dg = dungeonAt(p.x, p.z);
    if (dg) {
      // underground: the rooms, not the world, in the dungeon's own colours
      const pal = minimapPalette(dg.theme);
      g.fillStyle = pal.dark;
      g.fillRect(0, 0, S, S);
      const ex = this.r.explored;
      const box = (r: { x0: number; z0: number; x1: number; z1: number }, grow = 0) => g.fillRect(S / 2 + (r.x0 - p.x) * scale - grow, S / 2 + (r.z0 - p.z) * scale - grow, (r.x1 - r.x0) * scale + grow * 2, (r.z1 - r.z0) * scale + grow * 2);
      const seen = (i: number) => !ex || ex.d !== dg || ex.rectSeen(i);
      // the walls round what has been seen: a lighter rim drawn under the floor, so only the outside shows
      g.fillStyle = pal.edge;
      dg.rects.forEach((r, i) => { if (seen(i)) box(r, 1.5); });
      // only the rooms seen this visit, and a stub of each way on out of them
      g.fillStyle = pal.stub;
      dg.rects.forEach((r, i) => {
        if (seen(i)) return;
        for (const [j, q] of dg.rects.entries()) {
          if (!seen(j)) continue;
          const o = { x0: Math.max(r.x0, q.x0 - 4), z0: Math.max(r.z0, q.z0 - 4), x1: Math.min(r.x1, q.x1 + 4), z1: Math.min(r.z1, q.z1 + 4) };
          const touches = Math.min(r.x1, q.x1) > Math.max(r.x0, q.x0) && Math.min(r.z1, q.z1) > Math.max(r.z0, q.z0);
          if (touches && o.x0 < o.x1 && o.z0 < o.z1) box(o);
        }
      });
      g.fillStyle = pal.floor;
      dg.rects.forEach((r, i) => { if (seen(i)) box(r); });
      // the way out
      const s0 = startOf(dg);
      g.fillStyle = pal.exit;
      g.beginPath();
      g.arc(S / 2 + (s0.x - 4 - p.x) * scale, S / 2 + (s0.z - p.z) * scale, 3.5, 0, Math.PI * 2);
      g.fill();
    } else if (map) {
      // the isles' map ends in open sea, the mainland's in the hills past the rim
      if (inIsles(p.x, p.z)) { g.fillStyle = '#83b1ca'; g.fillRect(0, 0, S, S); }
      g.imageSmoothingEnabled = true;
      drawGround(g, map, frame, view, S);
    }
    const toS = (x: number, z: number) => toChart(view, S, x, z);
    const guide = $(this.root, '#mm .captain-guide');
    const band = this.trackedBand === undefined ? undefined : w.war.bands.find(b => b.id === this.trackedBand && b.realm === p.realm);
    const report = band && w.war.bandReport(band);
    if (this.trackedBand !== undefined && !report) {
      this.trackedBand = undefined;
      w.log('The tracked warband has dispersed.', 'realm');
    }
    const distanceLabel = $(this.root, '#mm .band-distance');
    distanceLabel.hidden = !report || !!dg;
    const captain = !report && !dg && !p.dead && !atCaptain && w.beacon.invitesRecruit()
      ? w.list.find(e => e.role === 'captain' && e.realm === p.realm) : undefined;
    guide.hidden = !captain;
    if (captain) {
      const dx = (captain.x - p.x) * scale, dy = (captain.z - p.z) * scale;
      // Keep the bearing legible beside the hero arrow and inside the circular rim.
      const distance = Math.hypot(dx, dy);
      const factor = Math.min(S / 2 - 17, Math.max(22, distance)) / Math.max(0.001, distance);
      if (distance < 22) {
        g.beginPath();
        g.moveTo(S / 2 + dx, S / 2 + dy);
        g.lineTo(S / 2 + dx * factor, S / 2 + dy * factor);
        g.strokeStyle = '#ffe29a';
        g.lineWidth = 1.5;
        g.stroke();
      }
      const flag = $(guide, 'i');
      flag.style.left = (S / 2 + dx * factor) + 'px';
      flag.style.top = (S / 2 + dy * factor) + 'px';
    }
    // keeps
    for (const k of w.keeps) {
      const [x, y] = toS(k.site.x, k.site.z);
      if (x < -10 || y < -10 || x > S + 10 || y > S + 10) continue;
      drawShield(g, k.owner, x - 8, y - 9, 16, 18, '#111', 1.25);
    }
    // a ruin with a relic to recover: a gold diamond on it
    const relic = w.relic.task();
    if (relic && !relic.found && !dg) {
      const [x, y] = toS(relic.x, relic.z);
      if (x > 6 && y > 6 && x < S - 6 && y < S - 6) {
        g.fillStyle = '#e8cf8f';
        g.strokeStyle = '#1a120c';
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y); g.lineTo(x, y + 6); g.lineTo(x - 5, y); g.closePath();
        g.fill(); g.stroke();
      }
    }
    // a farm to defend: a red house on it
    const farm = w.defence.task();
    if (farm && farm.stage !== 'won' && !dg) {
      const [x, y] = toS(farm.x, farm.z);
      if (x > 7 && y > 7 && x < S - 7 && y < S - 7) drawHouse(g, x, y, 6);
    }
    // the homeland's world boss, while it is awake
    // or, on the isles, the Ashwalker while it is up
    const wb = inIsles(p.x, p.z) ? awakeIsleBoss(w) : awakeBoss(w, p.realm);
    if (wb && !dg) {
      const [x, y] = toS(wb.x, wb.z);
      if (x > 7 && y > 7 && x < S - 7 && y < S - 7) drawSkull(g, x, y, 6.5);
    }
    // supply wagons: the realm's own, and the enemy's while seen
    if (!dg) for (const e of knownWagons(w, p.realm)) {
      const [x, y] = toS(e.x, e.z);
      if (x > 7 && y > 7 && x < S - 7 && y < S - 7) drawCart(g, x, y, 5, REALM_DEFS[e.realm as number].color);
    }
    // a bounty's quarry: a dashed ring round where it was last seen
    const bounty = bountyTask(w);
    if (bounty && !bounty.done && !dg) {
      const [x, y] = toS(bounty.x, bounty.z);
      const r = Math.max(6, BOUNTY_AREA * scale);
      if (x > -r && y > -r && x < S + r && y < S + r) {
        g.strokeStyle = '#ff9f2e';
        g.lineWidth = 2;
        g.setLineDash([4, 3]);
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
        g.setLineDash([]);
      }
    }
    // a survey stake still to be looked from: a little pennon, once it is near enough to be on the map
    const survey = w.survey.task();
    if (survey && !survey.seen && !dg) {
      const [x, y] = toS(survey.x, survey.z);
      if (x > 4 && y > 8 && x < S - 8 && y < S - 4) {
        g.strokeStyle = '#1a120c';
        g.lineWidth = 3;
        g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x, y - 8); g.stroke();
        g.fillStyle = REALM_DEFS[p.realm as number].color;
        g.beginPath(); g.moveTo(x, y - 8); g.lineTo(x + 8, y - 5.5); g.lineTo(x, y - 3); g.closePath();
        g.fill();
        g.lineWidth = 1;
        g.stroke();
        g.strokeStyle = '#e8cf8f';
        g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y + 4); g.lineTo(x, y - 8); g.stroke();
      }
    }
    // the way to the Shattered Isles and back: the realm's ferry while it sails, and on the isles the boat home and the cave
    if (!dg) {
      const isle = inIsles(p.x, p.z) ? isleMarks(w).filter((mk) => mk.kind === 'boat' || mk.kind === 'cave') : [];
      const ferry = isle.length ? null : ferryMark(w);
      for (const mk of ferry ? [ferry] : isle) {
        const [x, y] = toS(mk.x, mk.z);
        if (x < 8 || y < 12 || x > S - 8 || y > S - 6) continue;
        if (mk.kind === 'cave') drawCave(g, x, y, 5);
        else drawBoat(g, x, y + 2, 6);
      }
    }
    this.spotter.update(w, p.realm, p.x, p.z, span / 2);
    // where enemies were last seen: a fading cross, one for a group lost together, freshest first
    const crosses: [number, number][] = [];
    for (const m of this.spotter.marks(w.t).sort((a, b) => b.fade - a.fade)) {
      const [x, y] = toS(m.x, m.z);
      if (crosses.some(([cx, cy]) => Math.hypot(cx - x, cy - y) < 9)) continue;
      crosses.push([x, y]);
      g.lineCap = 'round';
      g.strokeStyle = `rgba(20,10,8,${0.7 * m.fade})`;
      g.lineWidth = 3.5;
      g.beginPath();
      g.moveTo(x - 4, y - 4); g.lineTo(x + 4, y + 4);
      g.moveTo(x + 4, y - 4); g.lineTo(x - 4, y + 4);
      g.stroke();
      g.strokeStyle = `rgba(255,75,62,${m.fade})`;
      g.lineWidth = 1.75;
      g.stroke();
      g.lineCap = 'butt';
    }
    w.near(p.x, p.z, span * 0.75, (e) => {
      if (e === p || e.dead || e.kind === 'door' || e.engine === 'wagon' || !w.canSee(p, e)) return;
      if (isEnemy(p.realm, e) && !this.spotter.shows(e)) return;
      if (dg && e.leader !== p.id && this.r.explored && !this.r.explored.seenAt(e.x, e.z)) return;
      const [x, y] = toS(e.x, e.z);
      let col = '#ddd';
      if (e.kind === 'mob') col = CON_HEX[conColor(p.level, e.level)];
      else if (e.realm === p.realm) col = e.kind === 'npc' ? '#ffffff' : '#5fd068';
      else col = '#ff4b3e';
      g.fillStyle = col;
      g.beginPath();
      g.arc(x, y, e.kind === 'mob' ? 2 : 2.6, 0, Math.PI * 2);
      g.fill();
      if (e.id === p.target) {
        g.strokeStyle = '#fff';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(x, y, 5, 0, Math.PI * 2);
        g.stroke();
      }
    });
    if (report && !dg) {
      const dx = report.leader.x - p.x, dz = report.leader.z - p.z;
      const distance = Math.hypot(dx, dz);
      const factor = Math.min(scale, (S / 2 - 12) / Math.max(1, distance));
      const x = S / 2 + dx * factor, y = S / 2 + dz * factor;
      distanceLabel.textContent = distance <= 18 ? `With the warband · ${report.objective}` : `${report.label} · ${Math.round(distance)} m`;
      g.beginPath();
      g.moveTo(x, y - 7); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.closePath();
      g.fillStyle = '#ffe58a'; g.fill();
      g.strokeStyle = '#322413'; g.lineWidth = 2; g.stroke();
    }
    // the hero
    g.translate(S / 2, S / 2);
    g.rotate(p.facing + Math.PI / 2);
    g.fillStyle = '#ffe58a';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(5.5, 6);
    g.lineTo(0, 3);
    g.lineTo(-5.5, 6);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    g.strokeStyle = '#c9a65a';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#f3e6c4';
    g.font = 'bold 13px Georgia, serif';
    g.textAlign = 'center';
    g.fillText('N', S / 2, 16);
    const zone = w.zoneAt(p.x, p.z);
    $(this.root, '#mm .zone').textContent = zone.name;
    const day = this.r.dayFrac();
    const hh = Math.floor(day * 24), mm = Math.floor((day * 24 - hh) * 60);
    $(this.root, '#mm .coords').textContent = `${readout(p.x, p.z)} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
}

function roleName(e: Entity) {
  return e.role === 'merchant' ? 'Merchant' : e.role === 'teleporter' ? 'Porter' : e.role === 'healer' ? 'Healer' : e.role === 'taskmaster' ? 'Taskmaster' : e.role === 'captain' ? 'Captain' : 'Gatekeeper';
}

/** Seconds the target frame keeps a cast the hero broke, marked as broken. */
const BROKEN_SHOWN = 1.5;

/** The glyphs a hotbar slot wears for what would stop it firing: too far, out of sight, short of power or endurance, at the wrong angle. */
/** A small clock: a style a moment has opened, and how long it stays open or when the next swing comes. */
const WINDOW_ICON = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 4.2 V8 L10.6 9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
/** A crescent moon cracked through: an attack that would break someone's sleep. */
const SLEEP_BROKEN = '<svg viewBox="0 0 16 16"><path d="M10.8 1.6 A6.4 6.4 0 1 0 14.6 12.2 A5 5 0 1 1 10.8 1.6 Z" fill="currentColor"/><path d="M4.4 3.6 L7.6 7.2 L5.6 8.8 L9.6 13.6" fill="none" stroke="#120d08" stroke-width="2.2" stroke-linejoin="round"/></svg>';

const WHY_ICON = {
  range: '<svg viewBox="0 0 16 16"><path d="M1 8 L5 4.5 V7 H11 V4.5 L15 8 L11 11.5 V9 H5 V11.5 Z" fill="currentColor"/></svg>',
  sight: '<svg viewBox="0 0 16 16"><path d="M1.5 8 Q8 2.5 14.5 8 Q8 13.5 1.5 8 Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="8" r="2" fill="currentColor"/><path d="M3 13.5 L13 2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  resource: '<svg viewBox="0 0 16 16"><path d="M8 1.5 C6 5 3.5 7.5 3.5 10.3 A4.5 4.5 0 0 0 12.5 10.3 C12.5 7.5 10 5 8 1.5 Z" fill="currentColor"/></svg>',
  position: '<svg viewBox="0 0 16 16"><path d="M8 3 A5 5 0 1 1 3 8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M0.8 8.4 L5.2 8.4 L3 4.6 Z" fill="currentColor"/><circle cx="8" cy="8" r="1.7" fill="currentColor"/></svg>',
  // in position: the target faces up and away, with a chevron at its back, or at its side
  behind: '<svg viewBox="0 0 16 16"><path d="M8 1.2 L11.6 6.6 H4.4 Z" fill="currentColor"/><path d="M3.2 14.6 L8 9.8 L12.8 14.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  flank: '<svg viewBox="0 0 16 16"><path d="M11 4.2 L14.6 9.6 H7.4 Z" fill="currentColor"/><path d="M1.6 3.2 L6.2 8 L1.6 12.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/**
 * An ability's tooltip. Given whose it is, it adds what the ability does for them now (from the same
 * sums the game uses, with nothing rolled or spent) and, in the Abilities window, what the next point
 * in its line would change.
 */
export function abilityTip(id: string, cls?: ClassId, ctx?: TipContext) {
  const ab = ABILITIES[id];
  const bits: string[] = [];
  const { est, at } = ctx ? tipEstimate(ctx, id) : { est: undefined, at: undefined };
  if (ab.kind === 'style') bits.push('Style (next swing)');
  // haste shortens a cast; the unhasted time follows in brackets
  const cast = ab.cast && est?.cast !== undefined && !at && Math.abs(est.cast - ab.cast) > 0.05 ? `${seconds(est.cast)} (${ab.cast}s)` : `${ab.cast}s`;
  if (ab.cast) bits.push(`${ab.kind === 'shot' ? 'Draw' : 'Cast'} ${cast}`);
  else if (ab.kind !== 'style') bits.push('Instant');
  if (ab.cd) bits.push(`Recast ${ab.cd}s`);
  if (ab.range && ab.kind !== 'style') bits.push(`Range ${ab.range}m`);
  bits.push(ab.costType === 'endu' ? `${ab.cost} endurance` : `${ab.cost}% power`);
  const line = cls ? lineOf(cls, id) : undefined;
  const where = RA_BY_ID[id as RaId] ? 'Realm ability' : line ? `${line.name} ${ab.level}` : `level ${ab.level}`;
  const numbers = ctx && est ? estimateHtml(ctx, id, est, at) : '';
  return `<b>${ab.name}</b> <small>${where}</small><br><span class="meta">${bits.join(' · ')}</span><br>${abilityDescription(ab, cls)}${numbers}`;
}

export { nm, KEEPS };

/** "Troll " before a class name, or nothing for those without a race. */
function raceName(e: Entity) {
  return e.race ? `${RACES[e.race].name} ` : '';
}

/** Mix two #rrggbb colours. */
function mixHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

/** The minimap's colours underground, from the dungeon's own palette. */
function minimapPalette(theme: Theme) {
  const t = THEMES[theme];
  return {
    dark: t.fog,
    floor: mixHex(t.stone, t.fog, 0.58),
    stub: mixHex(t.stone, t.fog, 0.8),
    edge: mixHex(t.stone, '#ffffff', 0.12),
    exit: t.glow,
  };
}

/** A world boss awake in the hero's homeland, on the minimap and the map: a bone-white skull with a dark edge. */
export function drawSkull(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#efe6d2';
  g.strokeStyle = '#1a120c';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y - r * 0.15, r * 0.8, Math.PI * 0.8, Math.PI * 2.2);
  g.lineTo(x + r * 0.45, y + r * 0.85); g.lineTo(x - r * 0.45, y + r * 0.85);
  g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#1a120c';
  for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * r * 0.33, y - r * 0.1, r * 0.22, 0, Math.PI * 2); g.fill(); }
  g.fillRect(x - r * 0.08, y + r * 0.25, r * 0.16, r * 0.3);
}

/** A supply wagon, on the minimap and the map: a covered cart on one wheel, in its realm's colour. */
export function drawCart(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  g.strokeStyle = '#1a120c';
  g.lineWidth = 1.5;
  // the canvas tilt over the bed
  g.fillStyle = '#e8dcc0';
  g.beginPath();
  g.moveTo(x - r, y + r * 0.1);
  g.quadraticCurveTo(x, y - r * 1.3, x + r * 0.7, y + r * 0.1);
  g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = color;
  g.fillRect(x - r * 1.1, y + r * 0.1, r * 2, r * 0.4);
  g.strokeRect(x - r * 1.1, y + r * 0.1, r * 2, r * 0.4);
  // the shaft, and the wheel
  g.beginPath(); g.moveTo(x + r * 0.9, y + r * 0.35); g.lineTo(x + r * 1.5, y + r * 0.5); g.stroke();
  g.fillStyle = '#5d4128';
  g.beginPath(); g.arc(x - r * 0.1, y + r * 0.7, r * 0.42, 0, Math.PI * 2); g.fill(); g.stroke();
}

/** The supply wagons the hero's realm knows of: its own, and enemy ones while its side can see them. */
export function knownWagons(w: World, realm: Team) {
  return w.war.wagons.flatMap((r) => {
    const e = r.state === 'road' ? w.get(r.id) : undefined;
    return e && !e.dead && (r.realm === realm || w.spotted(realm, e)) ? [e] : [];
  });
}

/** A farm under threat, on the minimap and the map: a red house with a dark edge. */
export function drawHouse(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#e0553f';
  g.strokeStyle = '#1a120c';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, y - r * 1.1); g.lineTo(x + r, y - r * 0.15); g.lineTo(x + r * 0.75, y - r * 0.15); g.lineTo(x + r * 0.75, y + r * 0.9);
  g.lineTo(x - r * 0.75, y + r * 0.9); g.lineTo(x - r * 0.75, y - r * 0.15); g.lineTo(x - r, y - r * 0.15);
  g.closePath();
  g.fill(); g.stroke();
}

/** A ferry, on the minimap and the map: a boat flying the ferries' ember pennant (render/ferryMark.ts). */
export function drawBoat(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#e2632b';
  g.strokeStyle = '#1a120c';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x - r, y - r * 0.2); g.lineTo(x + r, y - r * 0.2); g.lineTo(x + r * 0.55, y + r * 0.55); g.lineTo(x - r * 0.55, y + r * 0.55);
  g.closePath();
  g.fill(); g.stroke();
  // the mast and its pennant
  g.beginPath(); g.moveTo(x, y - r * 0.2); g.lineTo(x, y - r * 1.55); g.stroke();
  g.beginPath(); g.moveTo(x, y - r * 1.55); g.lineTo(x + r * 0.9, y - r * 1.22); g.lineTo(x, y - r * 0.9); g.closePath();
  g.fill(); g.stroke();
}

/** A cave mouth, on the minimap and the map: the dark arch the map draws for a dungeon's door. */
export function drawCave(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#1a1410';
  g.strokeStyle = '#e8cf8f';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, y, r, Math.PI, 0);
  g.lineTo(x + r, y + r * 0.85);
  g.lineTo(x - r, y + r * 0.85);
  g.closePath();
  g.fill(); g.stroke();
}

/** A peak, on the map: a dark cone with a pale crown of ash. */
export function drawPeak(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.fillStyle = '#4a4440';
  g.strokeStyle = '#1a120c';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.7); g.lineTo(x - r, y + r * 0.7);
  g.closePath();
  g.fill(); g.stroke();
  g.fillStyle = '#d8d0c4';
  g.beginPath();
  g.moveTo(x, y - r); g.lineTo(x + r * 0.38, y - r * 0.35); g.lineTo(x - r * 0.38, y - r * 0.35);
  g.closePath();
  g.fill();
}

/** The hero on a map: a yellow arrowhead pointing the way they face. */
export function drawHeroArrow(g: CanvasRenderingContext2D, x: number, y: number, facing: number, r: number) {
  g.save();
  g.translate(x, y);
  g.rotate(facing + Math.PI / 2);
  g.fillStyle = '#ffe58a';
  g.strokeStyle = '#000';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.7, r * 0.8);
  g.lineTo(0, r * 0.4);
  g.lineTo(-r * 0.7, r * 0.8);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

/** A companion on the map: a green dot with a dark edge, as friends are green on the minimap. */
export function drawCompanionDot(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = '#5fd068';
  g.strokeStyle = '#0d1a0e';
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(x, y, 4.5, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}

/** One of the isles' marks (game/mapMarks.ts), the same on the map and in its key. */
export function drawIsleMark(g: CanvasRenderingContext2D, kind: MarkKind, x: number, y: number) {
  if (kind === 'boat' || kind === 'ferry') drawBoat(g, x, y + 3, 9);
  else if (kind === 'cave') drawCave(g, x, y, 7);
  else if (kind === 'summit') drawPeak(g, x, y, 9);
  else if (kind === 'boss') drawSkull(g, x, y, 9);
  else {
    g.fillStyle = kind === 'landing' ? '#ffe58a' : '#fff4dc';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, kind === 'landing' ? 6 : 4.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}
