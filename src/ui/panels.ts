/** Windows: character, backpack, abilities, war map, NPC dialogue, help, the game menu and the practice yard. */
import { PHOTO_KEYS, photoKeyName } from './photo';
import { sameFinish } from '../render/gear';
import { Inspection, type TryOn } from './inspect';
import { inIsles, ISLE_POINTS, ISLE_TRAILS, islePoint } from '../game/isles';
import { STARTER_DUNGEONS, UNDERDEEP, dungeonById, epithet } from '../game/dungeon';
import { SurveyMission, SURVEY_AREA, SURVEY_LEVELS } from '../game/survey';
import type { Bounty, Cull, Defence, Entity, PartyMember, Relic, Survey, Task } from '../game/types';
import { RelicMission } from '../game/relic';
import { FarmDefence, farmQuiet } from '../game/defence';
import { BOUNTY_AREA, bountyClue, bountyTask } from '../game/bounty';
import { World, moneyText, plural, dist, type Interactable, type Winch } from '../game/world';
import { ABILITIES, abilityDescription, CLASSES, CON_BANDS, CON_HEX, conColor, ALL_ROLES, classFor, type Role, STATS, STAT_NAMES, realmRank, RANK_TITLES, xpToNext, WEAPONS, canWield, wieldersText, type ClassId, type WeaponKind } from '../game/data';
import { loadout } from '../game/stats';
import { gearPreview, type GearPreview } from '../game/gearCompare';
import { REALM_DEFS, WORLD_R, SITES, FRONTIER_R, ROADS, reachesAt, siteById } from '../game/geo';
import { FERRY_LEVELS } from '../game/ferry';
import { BAND_KINDS, ORDERS, ORDER_IDS } from '../game/war';
import type { BattleSize } from '../game/battles';
import { NAMED_ITEMS } from '../game/itemEffects';
import { setVeteran, vetBlocked } from '../game/veteran';
import { HEROIC_LINE, HEROIC_UP, challengeEnds, heroicBlocked } from '../game/heroic';
import { heroDay } from '../game/provenance';
import { KEEP_PERKS, heroPerk, perksOf } from '../game/perks';
import { WORKS, WORK_IDS, nextCost, workLevel, type WorkId } from '../game/keepWorks';
import { crownRibbon, type CampaignSummary } from '../game/crowns';
import { BAG_ORDERS, BAG_ORDER_NAMES, isBagOrder } from '../game/bagSort';
import { giveGear, givePreview, carried, dismissRefusal, TRAITS, type GiveChange } from '../game/companionGear';
import { MEMORY, listText, memoriesOf, memoryText } from '../game/memories';
import { itemHistory } from '../game/provenance';
import { escapeHtml, historyHtml } from './history';
import { lastLine, ledgerLine, met as metRival } from '../game/rivals';
import { bestiaryShell, bestiaryStamp, fillBestiary } from './bestiaryPanel';
import { ANY_BEAST, type BeastQuery } from '../game/bestiary';
import { gearLook, SLOTS, SLOT_NAMES, RARITY_HEX, RARITY_NAMES, BAG_SIZE, formatMoney, itemScore, isUpgrade, wearLevel, canWear, canWield as canWieldItem, type Item, type Slot } from '../game/items';
import type { Renderer } from '../render/scene';
import { crestUrl, drawShield, MAP_SHIELD } from '../render/heraldry';
import { iconUrl } from './icons';
import { conLegend } from './con';
import { abilityTip, drawCart, drawCompanionDot, drawHeroArrow, drawHouse, drawIsleMark, drawSkull, knownWagons, type Hud } from './hud';
import { ISLES_CHART, MAINLAND_FRAME, drawGround, toChart } from './mapFrame';
import { ferryMark, isleMarks, type MarkKind } from '../game/mapMarks';
import { supplied } from '../game/supply';
import { awakeBoss } from '../game/worldBoss';
import { awakeIsleBoss } from '../game/isleBoss';
import { previewGroup, sfx, type SoundGroup } from './audio';
import { showNotes } from './title';
import { DEFAULT_SETTINGS } from './save';
import { chronicleShell, fillChronicle } from './chroniclePanel';
import type { ChronFilter } from '../game/chronicle';
import { isDefaultHud } from './hudLayout';
import { LINES, freePoints, nextUnlock, nextUnlockDetail, respecCost } from '../game/specs';
import { BUILD_NAME_MAX, MAX_BUILDS } from '../game/builds';
import { ARMOUR, LEVELS, MOTION, RESIST, report, type PracticeSetup } from '../game/practice';
import { REALM_ABILITIES, raFree, raBlocked, raText, raRespecCost, realmLevel, realmLevelText, nextRealmLevelNote, type RaId, type RealmAbilityDef } from '../game/realm';

export type PanelId = 'char' | 'bag' | 'abilities' | 'realm' | 'map' | 'beasts' | 'dialog' | 'help' | 'menu' | 'practice';

/** The help's line on the small first dungeons, naming those there are. */
function firstDungeons() {
  const where = STARTER_DUNGEONS.map((d) => `${d.name.replace(/^The /, 'the ')} in ${REALM_DEFS[d.realm].name}`);
  const list = where.length > 1 ? `${where.slice(0, -1).join(', ')} and ${where.at(-1)}` : where[0];
  return `Closer to town ${where.length > 1 ? 'lie smaller first dungeons' : 'lies a smaller first dungeon'} for levels 7–11, with one lieutenant and a boss, best with two companions: ${list}.`;
}

/** A company member's gear and traits, for the Captain's list. */
function companyNotes(m: PartyMember) {
  const gear = carried(m).map((it) => {
    const h = itemHistory(it);
    return `<span style="color:${RARITY_HEX[it.rarity]}"${h ? ` title="${escapeHtml(h)}"` : ''}>${it.name}</span>`;
  }).join(', ');
  const traits = (m.traits ?? []).map((t) => `<b class="trait" title="${TRAITS[t].effect}. Earned: ${TRAITS[t].earned}.">${TRAITS[t].name}</b>`).join(' ');
  return `${traits ? ` ${traits}` : ''}${memoryNotes(m)}${gear ? `<br><small class="muted">Carries ${gear}</small>` : ''}`;
}

/** What a company member remembers, the latest first, for the Captain's list; past a few, the rest are in its hover. */
function memoryNotes(m: PartyMember) {
  const all = [...memoriesOf(m)].reverse().map(memoryText);
  if (!all.length) return '';
  const shown = all.slice(0, MEMORY.shown), more = all.length - shown.length;
  const title = more ? ` title="${escapeHtml(`Remembers ${listText(all)}.`)}"` : '';
  return `<br><small class="memories"${title}>Remembers ${listText(more ? [...shown, `${more} more`] : shown)}.</small>`;
}

/** Whether sending a member away loses something they have earned with the hero. */
const hasHistory = (m: PartyMember) => !!(m.deed || m.traits?.length || memoriesOf(m).length);


/** A developer who starts on the isles (`?isles`) sees each plan point's id on their map (isles.ts). */
const ISLE_IDS = typeof location !== 'undefined' && new URLSearchParams(location.search).has('isles');
export class Panels {
  private w: World;
  private r: Renderer;
  private hud: Hud;
  private host: HTMLElement;
  open: Set<PanelId> = new Set();
  private els = new Map<PanelId, HTMLElement>();
  private dialogWith: Exclude<Interactable, Winch> | null = null;
  /** the campaign just ended, shown in the dialog window until it is closed */
  private campaignEnd: CampaignSummary | null = null;
  /** what the Taskmaster last had on offer, for the buttons that take it */
  private offers: { cull: Cull | null; survey: Survey | null; bounty: Bounty | null; relic: Relic | null; defence: Defence | null } = { cull: null, survey: null, bounty: null, relic: null, defence: null };
  private shop = false;
  /** the company member the Captain's Dismiss button is asking about, once clicked */
  private dismissing: PartyMember | null = null;
  onQuit: () => void = () => {};
  /** Menu → Start the war afresh: forget this world's saved war and reload. */
  onResetWar: () => void = () => {};
  /** Edit HUD from the Menu: open the editor, or put the HUD back as it starts. */
  onHud: (what: 'edit' | 'reset') => void = () => {};
  onSettings: (k: string, v: boolean | number | string) => void = () => {};
  /** the menu's Screenshot mode button */
  onPhoto: () => void = () => {};
  /** the Captain's way down to the practice yard, and the way back up from it */
  onPractice: () => void = () => {};
  onLeavePractice: () => void = () => {};
  /** what the practice window last drew, by the practice's version */
  private practiceShown = -1;
  settings = { ...DEFAULT_SETTINGS };

  constructor(parent: HTMLElement, w: World, r: Renderer, hud: Hud) {
    this.w = w;
    this.r = r;
    this.hud = hud;
    this.host = document.createElement('div');
    this.host.id = 'panels';
    parent.appendChild(this.host);
    // where the pointer is, so auto-sort can wait while it is over the backpack's tiles; read from
    // the events themselves, as a browser may be late to move :hover when nothing is being drawn
    document.addEventListener('pointermove', (e) => { this.pointer = { x: e.clientX, y: e.clientY }; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { this.pointer = null; });
  }

  /** The pointer's last place on the page, or null once it has left it. */
  private pointer: { x: number; y: number } | null = null;

  /** Whether the pointer is over the open backpack's tiles, which a sort would move under it. */
  private overBagTiles() {
    const grid = this.open.has('bag') ? this.els.get('bag')?.querySelector('.baggrid') : null;
    if (!grid || !this.pointer) return false;
    const r = grid.getBoundingClientRect(), { x, y } = this.pointer;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  private panel(id: PanelId, title: string, cls = ''): HTMLElement {
    let el = this.els.get(id);
    if (!el) {
      el = document.createElement('div');
      el.className = `panel ${cls}`;
      el.dataset.id = id;
      el.innerHTML = `<header><h3></h3><button class="x" title="Close">×</button></header><div class="body"></div>`;
      el.querySelector('.x')!.addEventListener('click', () => this.close(id));
      this.host.appendChild(el);
      this.els.set(id, el);
    }
    el.querySelector('h3')!.textContent = title;
    return el;
  }

  toggle(id: PanelId) {
    if (this.open.has(id)) this.close(id);
    else this.show(id);
  }

  show(id: PanelId) {
    sfx.click();
    this.open.add(id);
    this.refresh(id);
    this.els.get(id)!.style.display = 'flex';
  }

  close(id: PanelId) {
    this.open.delete(id);
    if (id === 'bag') {
      this.inspection?.close();
      this.shop = false;
    }
    if (id === 'abilities' || id === 'realm') this.respecArmed = false;
    if (id === 'dialog') this.dismissing = null;
    const el = this.els.get(id);
    if (el) el.style.display = 'none';
    if (id === 'dialog') { this.dialogWith = null; this.campaignEnd = null; }
    this.hud.tip(null);
  }

  closeTop(): boolean {
    const last = [...this.open].pop();
    if (!last) return false;
    this.close(last);
    return true;
  }

  private updateVaultDoor() {
    const t = this.dialogWith;
    if (!t || !('portal' in t) || t.portal !== 'enter' || t.dungeon !== UNDERDEEP) return;
    const el = this.els.get('dialog')!;
    const blocked = this.w.vaultEntryBlocked();
    el.querySelector('[data-vault-status]')!.textContent = blocked ?? 'Your realm holds Highcrown. If it falls, enemy patrols can follow you inside.';
    el.querySelector<HTMLButtonElement>('[data-dungeon="enter"]')!.disabled = !!blocked;
  }

  private tick = 0;
  private bagKey = '';
  private inventoryKey() {
    const ch = this.w.char!;
    return `${ch.bag.map(it => it.uid).join(',')}|${ch.level}|${ch.copper}`;
  }
  update(dt: number) {
    this.tick += dt;
    if (this.tick < 0.5) return;
    this.tick = 0;
    this.updateVaultDoor();
    for (const id of this.open) if (id === 'char' || id === 'map') this.refresh(id);
    const ch = this.w.char;
    if (ch) {
      // loot lands in the open backpack, and the Bag button glows while an upgrade waits in it
      let key = this.inventoryKey();
      // with auto-sort on, new loot takes its place, but not while the pointer is over the tiles
      // that would move under it: the sort waits until it leaves
      const wait = this.settings.autoSort && this.overBagTiles();
      if (key !== this.bagKey && !wait) {
        if (this.settings.autoSort) {
          this.w.sortBag(this.settings.bagOrder);
          key = this.inventoryKey();
        }
        this.bagKey = key;
        if (this.open.has('bag')) this.refresh('bag');
        this.bagMarker();
      }
    }
    if (this.open.has('abilities') && this.w.char && this.w.char.level !== this.shownLevel) this.refresh('abilities');
    if (this.open.has('beasts') && this.w.char && bestiaryStamp(this.w.char.bestiary) !== this.beastStamp) this.beastList();
    if (this.open.has('realm') && this.w.char && this.w.char.rp !== this.shownRealmPoints) this.refresh('realm');
    if (this.open.has('practice')) {
      // a new setup or sample is drawn afresh; a sample's count down only changes its button
      if (this.w.practice?.version !== this.practiceShown) this.refresh('practice');
      else this.practiceCountdown();
    }
    if (this.dialogWith && this.w.player && dist(this.w.player, 'site' in this.dialogWith ? this.dialogWith.site : this.dialogWith) > 12) this.close('dialog');
  }

  refresh(id: PanelId) {
    switch (id) {
      case 'char': return this.charPanel();
      case 'bag': return this.bagPanel();
      case 'abilities': return this.abilityPanel();
      case 'realm': return this.realmPanel();
      case 'map': return this.mapPanel();
      case 'beasts': return this.beastPanel();
      case 'dialog': return this.dialogPanel();
      case 'help': return this.helpPanel();
      case 'menu': return this.menuPanel();
      case 'practice': return this.practicePanel();
    }
  }

  // ---------- character ----------

  private charPanel() {
    const w = this.w, ch = w.char!, p = w.player!;
    const el = this.panel('char', ch.name, 'left');
    const cls = CLASSES[ch.cls];
    const rr = realmRank(ch.rp);
    const rows = STATS.map((s) => `<tr><td>${STAT_NAMES[s]}</td><td>${Math.round(p.stats[s])}</td></tr>`).join('');
    const slots = SLOTS.map((s) => {
      const it = ch.equip[s];
      return `<div class="eq" data-uid="${it?.uid ?? ''}"><small>${SLOT_NAMES[s]}</small><span style="color:${it ? RARITY_HEX[it.rarity] : '#777'}">${it ? it.name : '—'}</span></div>`;
    }).join('');
    const absorb = Math.round((p.af / (p.af + 10 + 2 * p.level)) * 100);
    el.querySelector('.body')!.innerHTML = `
      <p class="lead" style="color:${REALM_DEFS[ch.realm].color}">Level ${ch.level} ${cls.name} of ${REALM_DEFS[ch.realm].name}</p>
      <p class="muted">${RANK_TITLES[ch.realm][rr]} · realm rank ${realmLevelText(ch.rp)} · ${ch.rp.toLocaleString()} realm points${nextRealmLevelNote(ch.rp)}</p>
      ${ch.title ? `<p class="muted earned">Known as <b>${ch.title}</b></p>` : ''}
      <div class="cols">
        <table class="stats">${rows}
          <tr><td>Hit points</td><td>${p.maxHp}</td></tr>
          ${p.maxPower ? `<tr><td>Power</td><td>${p.maxPower}</td></tr>` : ''}
          <tr><td>Weapon DPS</td><td>${p.weapon.dps.toFixed(1)} (${p.weapon.speed.toFixed(1)}s)</td></tr>
          <tr><td>${cap(WEAPONS[p.weapon.kind].noun)}</td><td>${gripShort(ch.cls, p.weapon.kind)}</td></tr>
          <tr><td>Armour</td><td>${p.af.toFixed(0)} AF (~${absorb}% vs. equals)</td></tr>
          <tr><td>Evade / Parry / Block</td><td>${Math.round(p.evade * 100)}% / ${Math.round(p.parry * 100)}% / ${Math.round(p.block * 100)}%</td></tr>
        </table>
        <div class="equip">${slots}</div>
      </div>
      <p class="muted">Experience ${ch.xp.toLocaleString()} / ${xpToNext(ch.level).toLocaleString()} · ${ch.kills} kills · ${ch.realmKills} enemies of the realm · ${ch.deaths} deaths · played ${Math.floor(ch.played / 60)} min</p>
    `;
    el.querySelectorAll<HTMLElement>('.eq').forEach((d) => {
      const uid = +(d.dataset.uid ?? 0);
      const it = Object.values(ch.equip).find((x) => x?.uid === uid);
      if (!it) return;
      d.addEventListener('mouseenter', () => this.hud.tip(itemTip(it, ch), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
    });
  }

  // ---------- bestiary ----------

  /** what the bestiary is showing: words in a name, a region, defeated or not */
  private beastQuery: BeastQuery = { ...ANY_BEAST };
  private beastStamp = '';

  private beastPanel() {
    const el = this.panel('beasts', 'Bestiary', 'center beasts');
    const body = el.querySelector<HTMLElement>('.body')!;
    if (!body.querySelector('.beastfind')) {
      body.innerHTML = bestiaryShell();
      const q = body.querySelector<HTMLInputElement>('[data-f="q"]')!;
      q.addEventListener('input', () => { this.beastQuery.q = q.value; this.beastList(); });
      // Esc leaves the search; a second closes the window
      q.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); q.blur(); } });
      body.querySelector<HTMLSelectElement>('[data-f="at"]')!.addEventListener('change', (e) => {
        this.beastQuery.at = (e.target as HTMLSelectElement).value;
        this.beastList();
      });
      body.querySelector<HTMLSelectElement>('[data-f="won"]')!.addEventListener('change', (e) => {
        const v = (e.target as HTMLSelectElement).value;
        this.beastQuery.won = v === 'won' || v === 'not' ? v : 'all';
        this.beastList();
      });
    }
    body.querySelector<HTMLInputElement>('[data-f="q"]')!.value = this.beastQuery.q;
    body.querySelector<HTMLSelectElement>('[data-f="won"]')!.value = this.beastQuery.won;
    this.beastList();
  }

  /** Redraws the bestiary's list for its query, leaving the search box as it is. */
  private beastList() {
    const ch = this.w.char;
    const el = this.els.get('beasts');
    if (!ch || !el) return;
    this.beastQuery = fillBestiary(el, ch.bestiary, this.beastQuery);
    this.beastStamp = bestiaryStamp(ch.bestiary);
  }

  // ---------- backpack ----------

  private inspection?: Inspection;

  private tryOn(item: Item, price?: number) {
    const ch = this.w.char!;
    const equip = { ...ch.equip, [item.slot]: item };
    const look = gearLook(equip);
    const weapon = equip.weapon?.weapon;
    const supported = canWieldItem(item, ch.cls);
    const details = [SLOT_NAMES[item.slot], `Requires level ${wearLevel(item)}`];
    const reasons: string[] = [];
    if (!canWear(item, ch.level)) reasons.push('Above your level');
    if (price !== undefined) {
      details.push(formatMoney(price));
      if (ch.copper < price) reasons.push('Not enough coin');
      if (ch.bag.length >= BAG_SIZE) reasons.push('Backpack full');
    }
    if (item.weapon && !supported) reasons.push(`Only ${wieldersText(item.weapon)} can use this weapon`);
    else if (weapon !== ch.equip.weapon?.weapon && weapon) details.push(gripShort(ch.cls, weapon));
    else if (sameFinish(item.slot, gearLook(ch.equip), look)) details.push('Same appearance');
    this.inspect({ name: item.name, details: details.join(' · '), reason: reasons.join(' · '), supported, look, weapon });
  }

  private inspect(candidate?: TryOn) {
    this.hud.tip(null);
    this.inspection?.close();
    this.inspection = new Inspection(this.w.char!, () => { this.inspection = undefined; }, candidate);
  }

  /** the backpack item picked out for a closer look */
  private bagSel: number | null = null;

  /** The backpack's sort: what to put first, a button to sort now, and whether to keep it sorted. */
  private sorter() {
    const { bagOrder, autoSort } = this.settings;
    const opts = BAG_ORDERS.map((o) => `<option value="${o}"${o === bagOrder ? ' selected' : ''}>${BAG_ORDER_NAMES[o]}</option>`).join('');
    return `<span class="sorter"><select data-a="order" aria-label="Sort the backpack by" title="What Sort puts first">${opts}</select>`
      + `<button data-a="sort" title="Sort by ${BAG_ORDER_NAMES[bagOrder].toLowerCase()} now">Sort</button>`
      + `<label class="auto" title="Sort this way whenever the backpack changes"><input type="checkbox" data-a="autosort"${autoSort ? ' checked' : ''}> Auto</label></span>`;
  }

  /** The Bag button glows while an upgrade waits in the backpack. */
  private bagMarker() {
    const ch = this.w.char;
    if (ch) document.querySelector('[data-b="bag"]')?.classList.toggle('has-up', ch.bag.some((it) => isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls)));
  }

  /**
   * A row for each companion: what they carry in the selected item's slot, what the item would
   * change in their numbers (or why they can't take it), and a button to give it. Nothing moves
   * until a button is pressed.
   */
  private giveRow(sel: Item) {
    const ch = this.w.char!;
    if (!ch.party.length) return '';
    const rows = ch.party.map((m, i) => {
      const pv = givePreview(this.w, i, sel);
      const cls = CLASSES[classFor(ch.realm, m.role)].name;
      const carries = pv.back
        ? `Carries <span style="color:${RARITY_HEX[pv.back.rarity]}">${pv.back.name}</span>, which comes back to your backpack`
        : 'Carries nothing there: a backpack space comes free';
      const effect = pv.refusal ? `<span class="down">${pv.refusal}</span>`
        : pv.changes.length ? pv.changes.map(changeHtml).join(' · ')
        : `<span class="muted">${pv.armourOnly ? 'No change: companions don’t count armour.' : pv.belowFloor ? 'No change: they hit as hard without it.' : 'No change to their numbers.'}</span>`;
      return `<div class="giverow"><div class="who"><b>${m.name}</b> <small class="muted">${cls}</small><small>${carries}</small><small class="chg">${effect}</small></div>`
        + `<button data-give="${i}"${pv.refusal ? ' disabled' : ''} aria-label="Give the ${sel.name} to ${m.name}">Give</button></div>`;
    }).join('');
    const pin = sel.pinned ? '<small class="muted">It stays pinned while they carry it, and when it comes back.</small>' : '';
    return `<div class="giveto"><h5>Give to a companion</h5>${rows}${pin}</div>`;
  }

  private bagPanel() {
    // A redraw replaces the selection or the merchant's stock (including its UIDs).
    if (this.inspection?.candidate) this.inspection.close();
    // whatever was just worn, sold or sorted, the glow on the Bag button is right at once
    this.bagMarker();
    const w = this.w, ch = w.char!;
    // every redraw follows a finished change (a sale, a purchase, a piece worn or given): auto-sort orders it once
    if (this.settings.autoSort) w.sortBag(this.settings.bagOrder);
    this.bagKey = this.inventoryKey();
    const el = this.panel('bag', this.shop ? 'Merchant' : 'Backpack', 'right');
    el.classList.add('bag');
    if (!el.querySelector('[data-a="inspect"]')) {
      const inspect = document.createElement('button');
      inspect.dataset.a = 'inspect';
      inspect.textContent = 'Inspect hero';
      inspect.onclick = () => this.inspect();
      el.querySelector('header .x')!.before(inspect);
    }
    const body = el.querySelector('.body')!;
    // the company as these rows show it: a Give goes to the member it names, or not at all
    const party = [...ch.party];
    if (!ch.bag.some((it) => it.uid === this.bagSel)) this.bagSel = null;
    const sel = ch.bag.find((it) => it.uid === this.bagSel);
    const upgrades = ch.bag.filter((it) => isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls));
    const worn = SLOTS.map((s) => {
      const it = ch.equip[s];
      const hl = sel?.slot === s ? ' cmp' : '';
      return `<div class="wornslot${hl}" data-worn="${s}">${it ? itemTile(it, '') : '<span class="tile empty"></span>'}<small>${SLOT_NAMES[s]}</small></div>`;
    }).join('');
    const tiles = Array.from({ length: BAG_SIZE }, (_, i) => {
      const it = ch.bag[i];
      if (!it) return '<span class="tile empty"></span>';
      const cls = [isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls) ? 'up' : '', canWear(it, ch.level) && canWieldItem(it, ch.cls) ? '' : 'locked', it.uid === this.bagSel ? 'sel' : ''].join(' ');
      return itemTile(it, cls);
    }).join('');
    let detail = '<p class="muted hint">Click an item to compare it with what you wear. Double-click to equip it. Press P on an item to pin it, so it is never sold or dropped by mistake.</p>';
    if (sel) {
      const cur = ch.equip[sel.slot];
      const pinLabel = sel.pinned ? 'Unpin' : 'Pin';
      const sell = this.shop
        ? `<button data-a="sell"${sel.pinned ? ' disabled title="Unpin it before selling"' : ''}>Sell for ${formatMoney(sel.value)}</button>`
        : `<button data-a="drop"${sel.pinned ? ' disabled title="Unpin it before dropping"' : ''}>Drop</button>`;
      // a pinned item says so, and what the pin does and doesn't stop
      const lock = sel.pinned ? `<p class="pinlock">${LOCK_SVG}<span><b>Pinned.</b> It can’t be sold or dropped until you unpin it. You can still wear it or give it to a companion.</span></p>` : '';
      detail = `<div class="cmpcols"><div>${itemTip(sel, ch, cur, false)}</div><div class="cur"><span class="meta">Wearing</span><br>${cur ? itemTip(cur, ch) : '<span class="meta">Nothing</span>'}</div></div>
        ${gearPreviewHtml(gearPreview(w, w.player!, ch.equip, ch.hotbar, sel))}
        ${lock}<div class="row acts">${canWear(sel, ch.level) && canWieldItem(sel, ch.cls) ? '<button data-a="equip">Equip</button>' : ''}<button data-a="try">Try on</button><button data-a="pin" aria-label="${pinLabel} ${sel.name}" aria-keyshortcuts="P" title="${pinLabel} (P)">${pinLabel}</button>${sell}</div>${this.giveRow(sel)}`;
    }
    const pots = `<span title="Healing Draughts">${ch.potions.health} healing</span>${w.player!.maxPower ? ` · <span title="Draughts of Clarity">${ch.potions.power} clarity</span>` : ''}`;
    const bagHtml = `<div class="worn">${worn}</div>
      <div class="bagbar"><span>${ch.bag.length}/${BAG_SIZE}</span><span>${formatMoney(ch.copper)}</span><span>${pots}</span><span class="grow"></span>
        ${upgrades.length ? `<button data-a="wearall" title="Equip the best upgrade for each slot">Wear upgrades</button>` : ''}${this.sorter()}</div>
      <div class="baggrid">${tiles}</div>
      <div class="bagsel">${detail}</div>`;
    let shopHtml = '';
    let stock: Item[] = [];
    if (this.shop) {
      stock = w.shopStock();
      const sale = w.spareSale();
      shopHtml = `<h4>For sale</h4>${heroPerk(w, 'forges') ? '<p class="muted">10% off while your realm holds Dun Harrow’s forges.</p>' : ''}
        <div class="item"><span class="iname">Healing Draught</span><small>restores 45% life · you have ${ch.potions.health}</small><span class="acts"><button data-buy="health">Buy ${formatMoney(w.priceOf('health'))}</button></span></div>
        ${w.player!.maxPower ? `<div class="item"><span class="iname">Draught of Clarity</span><small>restores 45% power · you have ${ch.potions.power}</small><span class="acts"><button data-buy="power">Buy ${formatMoney(w.priceOf('power'))}</button></span></div>` : ''}
        ${stock.map((it, i) => `<div class="item stock" data-i="${i}"><span class="iname">${it.name}</span><small>${SLOT_NAMES[it.slot]} · lvl ${it.level}${isUpgrade(it, ch.equip[it.slot], ch.level, ch.cls) ? ' · <em>upgrade</em>' : ''}</small><span class="acts"><button data-try="${it.uid}">Try on</button><button data-stock="${i}">Buy ${formatMoney(w.priceOf(it))}</button></span></div>`).join('')}
        <div class="row sellall"><button data-a="sellall" title="Leaves upgrades, pinned items and named items"${sale.items.length ? '' : ' disabled'}>Sell everything that isn't an upgrade</button><small class="muted">${saleText(sale)}</small></div>
        <h4>Your backpack</h4>`;
    }
    body.innerHTML = shopHtml + bagHtml;

    const redraw = () => {
      this.hud.tip(null);
      this.bagPanel();
      if (this.open.has('char')) this.charPanel();
    };
    body.querySelectorAll<HTMLElement>('.stock').forEach((d) => {
      const it = stock[+d.dataset.i!];
      d.addEventListener('mouseenter', () => this.hud.tip(itemTip(it, ch, ch.equip[it.slot]) + gearPreviewHtml(gearPreview(w, w.player!, ch.equip, ch.hotbar, it)), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
    });
    body.querySelectorAll<HTMLButtonElement>('[data-try]').forEach(b => b.addEventListener('click', () => {
      const item = stock.find(it => it.uid === Number(b.dataset.try));
      if (item) this.tryOn(item, w.priceOf(item));
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-stock]').forEach((b) => b.addEventListener('click', () => { if (w.buy(stock[+b.dataset.stock!])) sfx.coin(); redraw(); }));
    body.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => b.addEventListener('click', () => { if (w.buy(b.dataset.buy as 'health')) sfx.coin(); redraw(); }));
    body.querySelector('[data-a="sellall"]')?.addEventListener('click', () => {
      if (w.sellSpares()) sfx.coin();
      redraw();
    });
    body.querySelector('[data-a="sort"]')?.addEventListener('click', () => { sfx.click(); w.sortBag(this.settings.bagOrder); redraw(); });
    body.querySelector<HTMLSelectElement>('[data-a="order"]')?.addEventListener('change', (ev) => {
      const order = (ev.target as HTMLSelectElement).value;
      if (!isBagOrder(order)) return;
      this.settings.bagOrder = order;
      this.onSettings('bagOrder', order);
      // with auto-sort on, a new order applies at once; otherwise Sort applies it
      if (this.settings.autoSort) redraw();
    });
    body.querySelector<HTMLInputElement>('[data-a="autosort"]')?.addEventListener('change', (ev) => {
      const on = (ev.target as HTMLInputElement).checked;
      this.settings.autoSort = on;
      this.onSettings('autoSort', on);
      if (on) { sfx.click(); redraw(); }
    });
    body.querySelector('[data-a="wearall"]')?.addEventListener('click', () => {
      sfx.click();
      for (const s of SLOTS) {
        const best = ch.bag.filter((it) => it.slot === s && isUpgrade(it, ch.equip[s], ch.level, ch.cls)).sort((a, b) => itemScore(b) - itemScore(a))[0];
        if (best) w.equip(best.uid);
      }
      redraw();
    });
    body.querySelectorAll<HTMLElement>('.wornslot').forEach((d) => {
      const it = ch.equip[d.dataset.worn as Slot];
      if (!it) return;
      d.addEventListener('mouseenter', () => this.hud.tip(itemTip(it, ch), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
    });
    body.querySelectorAll<HTMLElement>('.baggrid .tile[data-uid]').forEach((d) => {
      const uid = +d.dataset.uid!;
      const it = ch.bag.find((x) => x.uid === uid)!;
      d.addEventListener('mouseenter', () => this.hud.tip(itemTip(it, ch, ch.equip[it.slot]), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
      d.addEventListener('click', () => { sfx.click(); this.bagSel = uid; redraw(); });
      d.addEventListener('dblclick', () => { this.bagSel = null; w.equip(uid); redraw(); });
      // P pins or unpins the item whose tile has the keyboard, which keeps it after the redraw
      d.addEventListener('keydown', (ev) => {
        if (ev.code !== 'KeyP' || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (w.pin(uid) == null) return;
        sfx.click();
        this.bagSel = uid;
        redraw();
        this.els.get('bag')?.querySelector<HTMLElement>(`.baggrid .tile[data-uid="${uid}"]`)?.focus();
      });
    });
    body.querySelectorAll<HTMLButtonElement>('.bagsel button').forEach((b) => b.addEventListener('click', () => {
      if (!sel) return;
      const a = b.dataset.a;
      if (a === 'try') { this.tryOn(sel); return; }
      if (a === 'pin') { sfx.click(); w.pin(sel.uid); redraw(); return; }
      if (b.dataset.give != null) {
        const why = giveGear(w, +b.dataset.give, sel.uid, party[+b.dataset.give]);
        if (why) w.log(why, 'error'); else sfx.click();
        this.bagSel = null;
        redraw();
        return;
      }
      if (a === 'equip') w.equip(sel.uid);
      if (a === 'sell' && w.sell(sel.uid)) sfx.coin();
      if (a === 'drop') {
        if ((sel.rarity >= 2 || sel.effect) && !confirm(`Drop the ${sel.name} for good?`)) return;
        // the world checks the pin again: the item may have been pinned since this was drawn
        w.destroy(sel.uid);
      }
      this.bagSel = null;
      redraw();
    }));
  }

  openShop() {
    this.shop = true;
    this.show('bag');
  }

  // ---------- abilities ----------

  private respecArmed = false;
  private shownLevel = 0;
  /** the saved build being looked at before a switch, or named before a save */
  private buildOpen: { slot: number; mode: 'use' | 'save' } | null = null;

  /** The Builds list: up to three saved sets of lines and hotbar, a switch to each with what it would do first. */
  private buildsHtml() {
    const w = this.w, ch = w.char!;
    const open = this.buildOpen;
    const lines = LINES[ch.cls];
    const rows = Array.from({ length: MAX_BUILDS }, (_, slot) => {
      const b = ch.builds[slot] ?? null;
      const summary = b ? lines.map((l) => `${l.name} ${b.specs[l.id] ?? 1}`).join(' · ') : '';
      const inUse = !!b && lines.every((l) => (b.specs[l.id] ?? 1) === (ch.specs[l.id] ?? 1)) && b.hotbar.every((a, i) => a === (ch.hotbar[i] ?? null));
      const head = b
        ? `<div class="bhead"><b>${escapeHtml(b.name)}</b>${inUse ? ' <small class="inuse">in use</small>' : ''}<span class="grow"></span>`
          + `<button data-b="use" ${inUse ? 'disabled title="Your lines and hotbar are this build already"' : 'title="See what switching to it would do"'}>Use</button>`
          + `<button data-b="save" title="Save your lines and hotbar here, over this build">Save here</button>`
          + `<button data-b="del" title="Forget this build" aria-label="Forget ${escapeHtml(b.name)}">×</button></div><small class="muted">${summary}</small>`
        : `<div class="bhead"><span class="muted">Empty</span><span class="grow"></span><button data-b="save" title="Save your lines and hotbar here">Save current</button></div>`;
      let more = '';
      if (open?.slot === slot && open.mode === 'save') {
        more = `<div class="bmore"><label>Name <input type="text" data-b="name" maxlength="${BUILD_NAME_MAX}" value="${escapeHtml(b?.name ?? `Build ${slot + 1}`)}"></label>`
          + `<button data-b="ok">Save</button><button data-b="cancel">Cancel</button></div>`;
      } else if (open?.slot === slot && open.mode === 'use' && b) more = this.buildPlanHtml(slot);
      return `<div class="build${open?.slot === slot ? ' open' : ''}" data-slot="${slot}">${head}${more}</div>`;
    }).join('');
    return `<h4>Builds</h4><p class="muted">Save your lines and hotbar as a build, and switch back to it later. The hotbar alone is free to switch; changing a line is a respec, and costs one.</p><div class="builds">${rows}</div>`;
  }

  /** What putting up a build would do, before it is done: the lines, the cost, what is learned and lost, or why it can't. */
  private buildPlanHtml(slot: number) {
    const plan = this.w.buildPlan(slot)!;
    const name = (id: string) => ABILITIES[id]?.name ?? id;
    const parts: string[] = [];
    if (plan.respec) {
      parts.push(`Lines: ${plan.changes.map((c) => `${c.line} ${c.from} → ${c.to}`).join(', ')}`);
      parts.push(`A respec: ${plan.usesFree ? 'your free one' : moneyText(plan.cost)}`);
      parts.push(`Points: ${plan.points} of ${plan.total}${plan.total > plan.points ? `, ${plan.total - plan.points} left to spend` : ''}`);
    } else if (!plan.refusal || plan.hotbar.length) parts.push('Same lines: only the hotbar changes. Free.');
    if (plan.learn.length) parts.push(`Learn: ${plan.learn.map(name).join(', ')}`);
    if (plan.forget.length) parts.push(`Forget: ${plan.forget.map(name).join(', ')}`);
    if (plan.dropped.length) parts.push(`Left off the bar, as you won't have ${plan.dropped.length === 1 ? 'it' : 'them'}: ${plan.dropped.map(name).join(', ')}`);
    const list = parts.length ? `<ul class="bplan">${parts.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
    const why = plan.refusal ? `<p class="bwhy" role="alert">${escapeHtml(plan.refusal)}</p>` : '';
    return `<div class="bmore">${list}${why}<div class="bbtns">${plan.refusal ? '' : '<button data-b="switch">Switch</button>'}<button data-b="cancel">Cancel</button></div></div>`;
  }

  /** The Builds list's buttons, after each redraw of the Abilities window. */
  private wireBuilds(el: HTMLElement) {
    const w = this.w;
    el.querySelectorAll<HTMLElement>('.build').forEach((row) => {
      const slot = +row.dataset.slot!;
      const on = (b: string, fn: () => void) => row.querySelector(`[data-b="${b}"]`)?.addEventListener('click', () => { fn(); this.abilityPanel(); });
      on('use', () => { sfx.click(); this.buildOpen = { slot, mode: 'use' }; });
      on('save', () => { sfx.click(); this.buildOpen = { slot, mode: 'save' }; });
      on('cancel', () => { this.buildOpen = null; });
      on('del', () => { sfx.click(); w.deleteBuild(slot); this.buildOpen = null; });
      const save = () => {
        const why = w.saveBuild(slot, row.querySelector<HTMLInputElement>('[data-b="name"]')?.value);
        if (why) w.log(why, 'error'); else sfx.click();
        this.buildOpen = null;
      };
      on('ok', save);
      const input = row.querySelector<HTMLInputElement>('[data-b="name"]');
      input?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); save(); this.abilityPanel(); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.buildOpen = null; this.abilityPanel(); }
      });
      on('switch', () => {
        const why = w.switchBuild(slot);
        if (why) w.log(why, 'error'); else sfx.click();
        this.buildOpen = why ? this.buildOpen : null;
      });
    });
    const input = el.querySelector<HTMLInputElement>('[data-b="name"]');
    if (input) { input.focus(); input.select(); }
  }

  private abilityPanel() {
    const w = this.w, ch = w.char!, p = w.player!;
    const el = this.panel('abilities', 'Abilities', 'left');
    const body = el.querySelector('.body') as HTMLElement;
    const scroll = body.scrollTop;
    this.shownLevel = ch.level;
    const cls = CLASSES[ch.cls];
    const free = freePoints(ch.level, ch.specs);
    const cost = ch.freeRespec ? 0 : respecCost(ch.level);
    const lines = LINES[ch.cls].map((l) => {
      const lv = ch.specs[l.id] ?? 1;
      const next = lv + 1;
      const can = lv < ch.level && free >= next;
      const why = lv >= ch.level ? 'Lines can\u2019t go above your level' : free < next ? `Needs ${next} points` : `Spend ${next} points to reach ${next}`;
      const unlock = nextUnlock(l, lv);
      const preview = unlock
        ? `<span class="next" tabindex="0" aria-describedby="next-${l.id}">Next: ${unlock.label}</span>`
        : `<span class="next done">No further ability</span>`;
      const detail = unlock ? `<div class="nextdetail" id="next-${l.id}">${nextUnlockDetail(l, lv, ch.level, free)}</div>` : '';
      const abil = l.abilities.map((id) => {
        const ab = ABILITIES[id];
        const known = p.abilities.includes(id);
        return `<div class="abil ${known ? '' : 'locked'}" draggable="${known}" data-ab="${id}"><img src="${iconUrl(ab.icon, ab.school)}" alt=""><div><b>${ab.name}</b> <small>${l.name} ${ab.level}</small><br><small>${abilityDescription(ab, ch.cls)}</small></div></div>`;
      }).join('');
      return `<div class="line"><div class="lhead"><b>${l.name}</b><span class="lv">${lv}</span>${preview}<button class="train" data-line="${l.id}" ${can ? '' : 'disabled'} title="${why}">+ ${next} pts</button></div>${detail}<p class="muted ldesc">${l.desc}</p>${abil}</div>`;
    }).join('');
    const respecLabel = this.respecArmed ? 'Click again to respec' : `Respec${cost ? ` (${moneyText(cost)})` : ' (free)'}`;
    body.innerHTML = `<p class="muted">${cls.desc}</p>
      <div class="specbar"><span>Points to spend: <b class="${free ? 'pts' : ''}">${free}</b></span><button class="respec ${this.respecArmed ? 'armed' : ''}">${respecLabel}</button></div>
      <p class="muted">Raising a line from n to n+1 costs n+1 points. A line unlocks its abilities and makes them stronger, and can't go above your level. Drag an ability onto the hotbar; right-click a hotbar slot to clear it.</p>
      ${this.buildsHtml()}${lines}
      <h4>Everyone</h4><p class="muted"><b>X</b> sprint on/off, or hold <b>Shift</b> (uses endurance) · <b>Z</b> toggle attack · <b>G</b>/<b>V</b> potions</p>`;
    body.scrollTop = scroll;
    this.wireBuilds(el);
    el.querySelectorAll<HTMLButtonElement>('.train').forEach((b) => b.addEventListener('click', () => {
      const why = w.train(b.dataset.line!);
      if (why) w.log(why, 'error'); else sfx.click();
      this.respecArmed = false;
      this.abilityPanel();
    }));
    el.querySelector<HTMLButtonElement>('.respec')!.addEventListener('click', () => {
      if (!this.respecArmed) { this.respecArmed = true; this.abilityPanel(); return; }
      this.respecArmed = false;
      const why = w.respec();
      if (why) w.log(why, 'error');
      this.abilityPanel();
    });
    el.querySelectorAll<HTMLElement>('.abil').forEach((d) => {
      d.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/ability', d.dataset.ab!));
      d.addEventListener('mouseenter', () => this.hud.tip(abilityTip(d.dataset.ab!, ch.cls, { w, e: p, next: true, free: freePoints(ch.level, ch.specs) }), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
      d.addEventListener('dblclick', () => {
        const slot = ch.hotbar.indexOf(null);
        const id = d.dataset.ab!;
        if (slot >= 0 && !ch.hotbar.includes(id) && p.abilities.includes(id)) ch.hotbar[slot] = id;
      });
    });
  }

  // ---------- realm abilities ----------

  private shownRealmPoints = -1;

  private realmPanel() {
    const w = this.w, ch = w.char!;
    const el = this.panel('realm', 'Realm Abilities', 'left');
    const body = el.querySelector('.body') as HTMLElement;
    const scroll = body.scrollTop;
    const lv = realmLevel(ch.rp);
    this.shownRealmPoints = ch.rp;
    const free = raFree(ch.rp, ch.ras);
    const toNext = nextRealmLevelNote(ch.rp);
    const row = (ra: RealmAbilityDef) => {
      const have = ch.ras[ra.id] ?? 0;
      const max = ra.costs.length;
      const blocked = raBlocked(ch.cls, ra);
      const cost = have < max ? ra.costs[have] : 0;
      const can = !blocked && have < max && free >= cost;
      const now = have ? raText(ra, have) : '';
      const then = have < max ? raText(ra, have + 1) : '';
      const lvTxt = ra.kind === 'active' ? (have ? 'Learned' : 'Active') : `${have} / ${max}`;
      const btn = blocked ? `<small class="muted">${blocked}</small>` : have >= max ? '<small class="muted">Max</small>' : `<button class="buy" data-ra="${ra.id}" ${can ? '' : 'disabled'}>${have ? '+' : 'Buy'} ${cost} pt${cost === 1 ? '' : 's'}</button>`;
      const drag = ra.kind === 'active' && have ? `draggable="true" data-ab="${ra.id}"` : '';
      return `<div class="abil ra ${blocked ? 'locked' : ''}" ${drag}><img src="${iconUrl(ra.icon, ra.school)}" alt=""><div class="rtext"><b>${ra.name}</b> <small>${lvTxt}</small><br><small>${now ? `Now: ${now}` : ''}${now && then ? '<br>' : ''}${then ? `${have ? 'Next' : ra.kind === 'active' ? '' : 'Level 1'}${have || ra.kind !== 'active' ? ': ' : ''}${then}` : ''}</small></div>${btn}</div>`;
    };
    const passives = REALM_ABILITIES.filter((r) => r.kind === 'passive').map(row).join('');
    const actives = REALM_ABILITIES.filter((r) => r.kind === 'active').map(row).join('');
    const crowns = REALM_DEFS.filter((r) => ch.campaignRibbons.includes(crownRibbon(r.id))).map((r) =>
      `<li class="earned crown" aria-label="${r.name} crown, earned"><i aria-hidden="true"></i><span>Crown of ${r.name}</span></li>`).join('');
    const ribbons = w.keeps.map(({ site }) => {
      const earned = ch.campaignRibbons.includes(site.id);
      return `<li class="${earned ? 'earned' : ''}" aria-label="${site.name}, ${earned ? 'earned' : 'unearned'}">
        <i aria-hidden="true"></i><span>${site.name}</span></li>`;
    }).join('');
    const cost = raRespecCost(ch.rp);
    body.innerHTML = `<p class="muted">${RANK_TITLES[ch.realm][lv.rank]} · realm rank ${realmLevelText(ch.rp)} · ${ch.rp.toLocaleString()} RP${toNext}</p>
      <div class="specbar"><span>Realm ability points: <b class="${free ? 'pts' : ''}">${free}</b></span><button class="respec ${this.respecArmed ? 'armed' : ''}">${this.respecArmed ? 'Click again to respec' : `Respec (${moneyText(cost)})`}</button></div>
      <p class="muted">Every realm level (ten to a rank) brings a point. Earn realm points by killing enemy soldiers, guards and lords, and by being there when your realm takes a keep.</p>
      <h4>Campaign ribbons · ${w.keeps.filter(({ site }) => ch.campaignRibbons.includes(site.id)).length} / ${w.keeps.length}</h4>
      <ul class="campaign-ribbons" style="--ribbon-cloth:${REALM_DEFS[ch.realm].color}">${ribbons}</ul>
      ${crowns ? `<h4>Crowns taken</h4><ul class="campaign-ribbons" style="--ribbon-cloth:#d9b24a">${crowns}</ul>` : ''}
      <h4>Passive</h4>${passives}<h4>Active</h4><p class="muted">Drag a learned one onto the hotbar.</p>${actives}`;
    body.scrollTop = scroll;
    el.querySelectorAll<HTMLButtonElement>('.buy').forEach((b) => b.addEventListener('click', () => {
      const why = w.buyRealmAbility(b.dataset.ra as RaId);
      if (why) w.log(why, 'error'); else sfx.click();
      this.respecArmed = false;
      this.realmPanel();
    }));
    el.querySelector<HTMLButtonElement>('.respec')!.addEventListener('click', () => {
      if (!this.respecArmed) { this.respecArmed = true; this.realmPanel(); return; }
      this.respecArmed = false;
      const why = w.respecRealm();
      if (why) w.log(why, 'error');
      this.realmPanel();
    });
    el.querySelectorAll<HTMLElement>('.abil[data-ab]').forEach((d) => {
      d.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/ability', d.dataset.ab!));
      d.addEventListener('mouseenter', () => this.hud.tip(abilityTip(d.dataset.ab!, ch.cls, { w, e: w.player! }), d));
      d.addEventListener('mouseleave', () => this.hud.tip(null));
      d.addEventListener('dblclick', () => {
        const slot = ch.hotbar.indexOf(null);
        const id = d.dataset.ab!;
        if (slot >= 0 && !ch.hotbar.includes(id)) ch.hotbar[slot] = id;
      });
    });
  }

  // ---------- war map ----------

  private selectedBand?: number;
  /** the keep chosen for a muster or a recall, kept across redraws */
  private orderKeep?: number;
  /** the war map's tab, and the chronicle's filter and what it last drew */
  private mapTab: 'map' | 'chronicle' = 'map';
  private chronFilter: ChronFilter = 'all';
  private chronShown = '';

  /**
   * The map on the Shattered Isles: their own chart, close enough that the island fills it, with the
   * trails, the named places, the landing, the boat home and the cave, and the party. A developer
   * who started there (`?isles`) also sees each plan point's id.
   */
  private islesMap(body: HTMLElement, g: CanvasRenderingContext2D, S: number, p: Entity) {
    const w = this.w;
    const m = this.r.mapAt(p.x, p.z);
    const f = ISLES_CHART;
    const toS = (x: number, z: number) => toChart(f, S, x, z);
    g.fillStyle = '#83b1ca';
    g.fillRect(0, 0, S, S);
    if (m.canvas) drawGround(g, m.canvas, m, f, S);
    // nothing of the mainland's map stays: no ruins, no warband to click, no orders
    const overlay = body.querySelector<SVGSVGElement>('.ruin-markers')!;
    overlay.replaceChildren();
    delete overlay.dataset.found;
    body.querySelector('canvas')!.onclick = null;
    body.closest('.panel')!.querySelector('h3')!.textContent = 'The Shattered Isles';
    (body.querySelector('.map-sidebar') as HTMLElement).style.display = 'none';
    const key = body.querySelector<HTMLElement>('.isles-key')!;
    // the isles' roaming boss, while it is up (isleBoss.ts)
    const ashwalker = awakeIsleBoss(w);
    key.hidden = false;
    const realm = REALM_DEFS[w.char!.realm];
    key.innerHTML = `<h4>The Shattered Isles</h4><p class="muted">Levels ${FERRY_LEVELS[0]}–${FERRY_LEVELS[1]}</p>
      <div class="key-row"><canvas data-key="boat" width="28" height="28"></canvas><span><b>Boat home</b>: sails you home to ${realm.name}</span></div>
      <div class="key-row"><canvas data-key="landing" width="28" height="28"></canvas><span><b>Ashfall Landing</b>: where you come ashore, and wake if you fall</span></div>
      <div class="key-row"><canvas data-key="cave" width="28" height="28"></canvas><span><b>Cave</b>: a way underground</span></div>
      <div class="key-row"><canvas data-key="summit" width="28" height="28"></canvas><span><b>Peak</b></span></div>
      <div class="key-row"><canvas data-key="party" width="28" height="28"></canvas><span><b>You</b> and your companions</span></div>${ashwalker ? `
      <div class="key-row"><canvas data-key="boss" width="28" height="28"></canvas><span><b>The Ashwalker</b>: walks the slopes of Cinder Peak (level ${ashwalker.level})</span></div>` : ''}`;
    for (const kc of key.querySelectorAll<HTMLCanvasElement>('canvas[data-key]')) {
      const kg = kc.getContext('2d')!;
      const kind = kc.dataset.key!;
      if (kind === 'party') { drawHeroArrow(kg, 9, 15, -Math.PI / 2, 7); drawCompanionDot(kg, 21, 15); } else drawIsleMark(kg, kind as MarkKind, 14, 16);
    }
    g.strokeStyle = 'rgba(70,45,25,0.85)';
    g.lineWidth = 2;
    g.setLineDash([5, 4]);
    for (const [a, b] of ISLE_TRAILS) {
      const [ax, ay] = toS(islePoint(a).x, islePoint(a).z), [bx, by] = toS(islePoint(b).x, islePoint(b).z);
      g.beginPath();
      g.moveTo(ax, ay);
      g.lineTo(bx, by);
      g.stroke();
    }
    g.setLineDash([]);
    const labels: MapLabel[] = [];
    const marks: Box[] = [];
    // names stay readable when the chart is shown small, on a narrow screen
    const shown = body.querySelector('.map-surface canvas')!.getBoundingClientRect().width || S;
    const fs = Math.max(1, (S / shown) * 0.75), size = Math.round(13 * fs);
    for (const mk of isleMarks(w, ashwalker)) {
      const [x, y] = toS(mk.x, mk.z);
      drawIsleMark(g, mk.kind, x, y);
      const r = mk.kind === 'place' ? 6 : 11, d = size - 13;
      marks.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
      const big = mk.kind === 'boat' || mk.kind === 'landing';
      labels.push({
        text: mk.name, x, y, font: `${big ? 'bold ' : ''}${size}px Georgia, serif`, size,
        fill: mk.kind === 'boat' ? '#ffd0a8' : mk.kind === 'landing' ? '#ffe58a' : '#fff4dc', line: 3.5, stroke: 'rgba(0,0,0,0.8)',
        spots: [[0, -r - 5], [0, r + 14 + d], [r + 5, 4, 'left'], [-r - 5, 4, 'right'], [0, -r - 19 - d], [0, r + 28 + d * 2]],
      });
    }
    placeLabels(g, labels, marks, S);
    if (ISLE_IDS) {
      g.font = '10px monospace';
      g.textAlign = 'center';
      g.lineWidth = 3;
      g.strokeStyle = '#000';
      g.fillStyle = '#d8d0c0';
      for (const pt of ISLE_POINTS) {
        const [x, y] = toS(pt.x, pt.z);
        if (pt.kind === 'trail') { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); }
        g.strokeText(pt.id, x, y + 24);
        g.fillText(pt.id, x, y + 24);
      }
    }
    // the party: companions, then the hero over them
    for (const c of w.companions()) {
      if (c.dead) continue;
      const [x, y] = toS(c.x, c.z);
      drawCompanionDot(g, x, y);
    }
    const [px, py] = toS(p.x, p.z);
    drawHeroArrow(g, px, py, p.facing, 10);
  }

  private mapPanel() {
    const w = this.w;
    const el = this.panel('map', 'The Realms', 'wide');
    const body = el.querySelector('.body') as HTMLElement;
    let c = body.querySelector('canvas') as HTMLCanvasElement | null;
    if (!c) {
      body.innerHTML = `<div class="maptabs" role="tablist"><button type="button" role="tab" data-tab="map">Map</button><button type="button" role="tab" data-tab="chronicle">Chronicle</button></div><div class="mapwrap"><div class="map-surface"><canvas width="720" height="720"></canvas><svg class="ruin-markers" viewBox="0 0 720 720" aria-label="Discovered ruins"></svg></div><aside class="map-sidebar"><div class="warband-picker">
        <label>Friendly warbands <select></select></label><p class="order"></p><button type="button">Track</button>
      </div><div class="orders"><h4>Orders</h4><label>Keep <select class="order-keep"></select></label>${ORDER_IDS.map((id) => `<div class="order-row"><button type="button" data-order="${id}">${ORDERS[id].name}</button><small class="why"></small></div>`).join('')}<p class="said muted"></p></div><div class="keeplist"></div></aside><aside class="isles-key" hidden></aside></div>${chronicleShell()}`;
      c = body.querySelector('canvas')!;
      body.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.addEventListener('click', () => {
        this.mapTab = b.dataset.tab as 'map' | 'chronicle';
        this.mapPanel();
      }));
      body.querySelectorAll<HTMLButtonElement>('[data-cf]').forEach((b) => b.addEventListener('click', () => {
        this.chronFilter = b.dataset.cf as ChronFilter;
        this.mapPanel();
      }));
      this.chronShown = '';
    }
    body.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      const on = b.dataset.tab === this.mapTab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    body.querySelector<HTMLElement>('.mapwrap')!.hidden = this.mapTab !== 'map';
    const chron = body.querySelector<HTMLElement>('.chronicle')!;
    chron.hidden = this.mapTab !== 'chronicle';
    if (this.mapTab === 'chronicle') {
      const shown = fillChronicle(chron, w.chronicle, w.char?.id, this.chronFilter, w.war.crowns.campaign, this.chronShown);
      this.chronShown = shown;
      return;
    }
    const g = c.getContext('2d')!;
    const S = c.width;
    const k = S / (MAINLAND_FRAME.half * 2);
    const toS = (x: number, z: number) => toChart(MAINLAND_FRAME, S, x, z);
    g.clearRect(0, 0, S, S);
    const here = w.player;
    if (here && inIsles(here.x, here.z)) {
      this.islesMap(body, g, S, here);
      return;
    }
    (body.querySelector('.map-sidebar') as HTMLElement).style.display = '';
    body.querySelector<HTMLElement>('.isles-key')!.hidden = true;
    if (this.r.mapCanvas) g.drawImage(this.r.mapCanvas, 0, 0, S, S);
    g.fillStyle = 'rgba(20,16,10,0.15)';
    g.fillRect(0, 0, S, S);
    // frontier ring
    g.strokeStyle = 'rgba(255,230,180,0.5)';
    g.setLineDash([6, 6]);
    g.lineWidth = 2;
    g.beginPath();
    g.arc(S / 2, S / 2, FRONTIER_R * k, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    // the homelands' outer reaches, darkened
    const reaches = reachesMap();
    g.drawImage(reaches.canvas, 0, 0, S, S);
    // roads
    g.strokeStyle = 'rgba(120,95,60,0.7)';
    g.lineWidth = 2;
    for (const road of ROADS) {
      g.beginPath();
      road.forEach((pt, i) => { const [x, y] = toS(pt.x, pt.z); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    }
    // Names are laid out last, each in the first of its spots that covers no marker and no name
    // already placed, so a crowded homeland stays readable.
    const labels: MapLabel[] = [];
    const marks: Box[] = [];
    const overlay = body.querySelector<SVGSVGElement>('.ruin-markers')!;
    const found = w.char!.found;
    if (overlay.dataset.found !== found.join(',')) {
      overlay.dataset.found = found.join(',');
      overlay.replaceChildren();
      const ns = 'http://www.w3.org/2000/svg';
      for (const ruin of w.landmarks.filter(r => found.includes(r.id))) {
        const [x, y] = toS(ruin.x, ruin.z);
        const glyph = document.createElementNS(ns, 'path');
        glyph.dataset.ruin = ruin.id;
        glyph.setAttribute('transform', `translate(${x} ${y})`);
        glyph.setAttribute('d', 'M-6 6h12v3H-6z M-4 5V-6l3 2 1-4 4 2V5z');
        glyph.setAttribute('aria-label', ruin.name);
        const title = document.createElementNS(ns, 'title');
        title.textContent = ruin.name;
        glyph.append(title);
        overlay.append(glyph);
      }
    }
    for (const ruin of w.landmarks) {
      if (!found.includes(ruin.id)) continue;
      const [x, y] = toS(ruin.x, ruin.z);
      marks.push({ x0: x-8, x1: x+8, y0: y-9, y1: y+10 });
    }
    // realm names
    for (const r of REALM_DEFS) {
      const [x, y] = toS(Math.cos(r.angle) * 860, Math.sin(r.angle) * 860);
      labels.push({ text: r.name.toUpperCase(), x, y, font: 'bold 26px Cinzel, Georgia, serif', size: 26, fill: r.color, line: 5, stroke: 'rgba(0,0,0,0.7)', spots: [[0, -40], [0, -62], [0, -18], [-60, -40], [60, -40], [0, 34]] });
    }
    for (const f of reaches.flanks) {
      const [x, y] = toS(f.x, f.z);
      labels.push({ text: f.name, x, y, font: 'italic 13px Georgia, serif', size: 13, fill: '#d8c8e8', line: 3.5, stroke: 'rgba(0,0,0,0.8)', spots: [[0, 4], [0, -14], [0, 22], [0, -32]] });
    }
    // sites
    // dungeon doors in your own realm
    for (const en of w.entrances) {
      if (en.realm !== w.char!.realm) continue;
      const [x, y] = toS(en.x, en.z);
      g.fillStyle = '#1a1410';
      g.strokeStyle = '#e8cf8f';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 7, Math.PI, 0);
      g.lineTo(x + 7, y + 6);
      g.lineTo(x - 7, y + 6);
      g.closePath();
      g.fill();
      g.stroke();
      marks.push({ x0: x - 8, y0: y - 8, x1: x + 8, y1: y + 7 });
      labels.push({ text: `${en.dungeon.name} (${en.dungeon.levels[0]}–${en.dungeon.levels[1]})`, x, y, font: '12px Georgia, serif', size: 12, fill: '#e8cf8f', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 20], [0, -12], [12, 4, 'left'], [-12, 4, 'right'], [0, 33], [0, -25]] });
    }
    // the realm's ferry to the Shattered Isles, while ferries sail
    const ferry = ferryMark(w);
    if (ferry) {
      const [x, y] = toS(ferry.x, ferry.z);
      drawIsleMark(g, 'ferry', x, y);
      marks.push({ x0: x - 10, y0: y - 12, x1: x + 10, y1: y + 9 });
      labels.push({ text: ferry.name, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#ffd0a8', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 22], [0, -16], [13, 4, 'left'], [-13, 4, 'right'], [0, 35], [0, -29]] });
    }
    // a relic to recover: a gold diamond on its ruin
    const relic = w.relic.task();
    if (relic && !relic.found) {
      const [x, y] = toS(relic.x, relic.z);
      g.fillStyle = '#e8cf8f';
      g.strokeStyle = '#1a120c';
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(x, y - 9); g.lineTo(x + 7, y); g.lineTo(x, y + 9); g.lineTo(x - 7, y); g.closePath();
      g.fill(); g.stroke();
      marks.push({ x0: x - 8, y0: y - 10, x1: x + 8, y1: y + 10 });
      labels.push({ text: `Relic: ${relic.ruinName}`, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#e8cf8f', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 22], [0, -14], [12, 4, 'left'], [-12, 4, 'right']] });
    }
    // a farm to defend: a red house on it
    const farm = w.defence.task();
    if (farm && farm.stage !== 'won') {
      const [x, y] = toS(farm.x, farm.z);
      drawHouse(g, x, y, 9);
      marks.push({ x0: x - 10, y0: y - 11, x1: x + 10, y1: y + 10 });
      labels.push({ text: `Raid: ${farm.farmName.replace(/^the /, 'The ')}`, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#f08a75', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 23], [0, -15], [13, 4, 'left'], [-13, 4, 'right']] });
    }
    // the homeland's world boss, while it is awake
    const wb = awakeBoss(w, w.player!.realm);
    if (wb) {
      const [x, y] = toS(wb.x, wb.z);
      drawSkull(g, x, y, 10);
      marks.push({ x0: x - 10, y0: y - 10, x1: x + 10, y1: y + 10 });
      labels.push({ text: wb.name, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#f0d9a8', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 24], [0, -16], [14, 4, 'left'], [-14, 4, 'right']] });
    }
    // a bounty's quarry: the country it was last seen in
    const bounty = bountyTask(w);
    if (bounty && !bounty.done) {
      const [x, y] = toS(bounty.x, bounty.z);
      const r = BOUNTY_AREA * k;
      g.fillStyle = 'rgba(255,159,46,0.14)';
      g.strokeStyle = '#ff9f2e';
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.setLineDash([]);
      marks.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
      labels.push({ text: `Bounty: ${bounty.target}`, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#ffc07a', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, r + 13], [0, -r - 5], [r + 5, 4, 'left'], [-r - 5, 4, 'right']] });
    }
    // a survey still to be made: the stretch of road to search, not the stake itself
    const survey = w.survey.task();
    if (survey && !survey.seen) {
      const [x, y] = toS(survey.x, survey.z);
      const r = SURVEY_AREA * k;
      g.fillStyle = 'rgba(232,207,143,0.16)';
      g.strokeStyle = '#e8cf8f';
      g.lineWidth = 2;
      g.setLineDash([4, 3]);
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.setLineDash([]);
      marks.push({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });
      labels.push({ text: `Survey: ${survey.place}`, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: '#e8cf8f', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, r + 13], [0, -r - 5], [r + 5, 4, 'left'], [-r - 5, 4, 'right']] });
    }
    for (const s of SITES) {
      const [x, y] = toS(s.x, s.z);
      g.font = '13px Georgia, serif';
      let labelAt = y + 24;
      if (s.kind === 'keep') {
        const ks = w.keeps.find((kk) => kk.site.id === s.id)!;
        const attacked = w.t - ks.lastAttacked < 15;
        const { w: sw, h: sh } = MAP_SHIELD;
        // The charge fills the shield. The swords sit outside its top-right corner.
        drawShield(g, ks.owner, x - sw / 2, y - sh / 2, sw, sh, attacked ? '#ff3b2a' : '#1a120c', attacked ? 3.5 : 2);
        if (attacked) crossedSwords(g, x + sw / 2 + 12, y - sh / 2 - 1);
        labelAt = y + sh / 2 + 15;
      } else {
        g.fillStyle = s.kind === 'town' ? '#f3e6c4' : REALM_DEFS[s.realm as number].color;
        g.beginPath();
        g.arc(x, y, s.kind === 'town' ? 7 : 6, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#111';
        g.lineWidth = 2;
        g.stroke();
      }
      const half = s.kind === 'keep' ? MAP_SHIELD.w / 2 : 8, top = s.kind === 'keep' ? MAP_SHIELD.h / 2 : 8;
      marks.push({ x0: x - half, y0: y - top, x1: x + half, y1: y + top });
      const below = labelAt - y, side = half + 5;
      // a keep of the hero's realm that a wagon has supplied says so
      const ks = s.kind === 'keep' ? w.keeps.find((kk) => kk.site.id === s.id) : undefined;
      const text = ks && ks.owner === w.player!.realm && supplied(w, ks) ? `${s.name} · supplied` : s.name;
      labels.push({ text, x, y, font: '13px Georgia, serif', size: 13, fill: '#f3e6c4', line: 4, stroke: 'rgba(0,0,0,0.75)', spots: [[0, below], [0, -top - 6], [side, 4, 'left'], [-side, 4, 'right'], [0, below + 14], [0, -top - 20]] });
    }
    // fighting in the field, as the map last heard of it, under the names so they stay readable
    for (const m of w.battles.markers) {
      const [x, y] = toS(m.x, m.z);
      crossedSwords(g, x, y, BATTLE_R[m.size], w.battles.fade(m));
    }
    // supply wagons: the realm's own, and the enemy's while seen
    const wagons = knownWagons(w, w.player!.realm);
    for (const e of wagons) {
      const [x, y] = toS(e.x, e.z);
      marks.push({ x0: x - 10, y0: y - 11, x1: x + 13, y1: y + 10 });
      const mine = e.realm === w.player!.realm;
      labels.push({ text: mine ? 'Supply wagon' : `${REALM_DEFS[e.realm as number].adjective} wagon`, x, y, font: 'italic 12px Georgia, serif', size: 12, fill: mine ? '#f3e6c4' : '#f08a75', line: 3.5, stroke: 'rgba(0,0,0,0.75)', spots: [[0, 22], [0, -14], [15, 4, 'left'], [-12, 4, 'right']] });
    }
    placeLabels(g, labels, marks, S);
    // friendly warbands (scouts report your own realm's movements)
    const p = w.player!;
    const bands = w.war.bands.flatMap(b => {
      const report = b.realm === p.realm && w.war.bandReport(b);
      if (!report) return [];
      const [x, y] = toS(report.leader.x, report.leader.z);
      return [{ id: b.id, report, x, y }];
    });
    const picker = body.querySelector<HTMLElement>('.warband-picker')!;
    const select = picker.querySelector('select')!;
    const track = picker.querySelector('button')!;
    picker.hidden = !bands.length;
    const roster = bands.map(b => b.id).join(',');
    if (select.dataset.roster !== roster) {
      select.replaceChildren(...bands.map(b => new Option(b.report.label, String(b.id))));
      select.dataset.roster = roster;
    }
    const selected = bands.find(b => b.id === this.selectedBand)
      ?? bands.find(b => b.id === this.hud.trackedBand) ?? bands[0];
    this.selectedBand = selected?.id;
    if (selected) {
      select.value = String(selected.id);
      picker.querySelector('.order')!.textContent = `${selected.report.strength === 1 ? 'Alone' : `${selected.report.strength} strong`} · ${selected.report.order}`;
      track.textContent = this.hud.trackedBand === selected.id ? 'Stop tracking' : 'Track';
      track.onclick = () => {
        this.hud.trackedBand = this.hud.trackedBand === selected.id ? undefined : selected.id;
        this.mapPanel();
      };
    }
    select.onchange = () => { this.selectedBand = Number(select.value); this.mapPanel(); };
    c.onclick = event => {
      const rect = c.getBoundingClientRect();
      const x = (event.clientX - rect.left) * S / rect.width, y = (event.clientY - rect.top) * S / rect.height;
      const hit = bands.map(b => ({ id: b.id, d: Math.hypot(b.x - x, b.y - y) }))
        .filter(b => b.d <= 12).sort((a,b) => a.d - b.d)[0];
      if (hit) { this.selectedBand = hit.id; this.mapPanel(); }
    };
    for (const { id, x, y } of bands) {
      g.fillStyle = REALM_DEFS[p.realm].color;
      g.strokeStyle = id === selected?.id ? '#ffe58a' : '#fff';
      g.lineWidth = id === selected?.id ? 3 : 1.5;
      g.beginPath();
      g.moveTo(x, y - 7);
      g.lineTo(x + 6, y + 5);
      g.lineTo(x - 6, y + 5);
      g.closePath();
      g.fill();
      g.stroke();
    }
    // the wagons over their escorts' triangles
    for (const e of wagons) {
      const [x, y] = toS(e.x, e.z);
      drawCart(g, x, y, 8, REALM_DEFS[e.realm as number].color);
    }
    // the hero
    const [px, py] = toS(p.x, p.z);
    drawHeroArrow(g, px, py, p.facing, 10);
    // orders for the realm, for a hero of high enough rank
    const orders = body.querySelector<HTMLElement>('.orders')!;
    const keepSel = orders.querySelector<HTMLSelectElement>('.order-keep')!;
    const keepNames = w.keeps.map((kk) => `${kk.index}:${kk.owner}`).join(',');
    if (keepSel.dataset.keeps !== keepNames) {
      keepSel.replaceChildren(...w.keeps.map((kk) => new Option(`${kk.site.name}${kk.owner === p.realm ? ' (ours)' : ''}`, String(kk.index))));
      keepSel.dataset.keeps = keepNames;
    }
    if (this.orderKeep === undefined) this.orderKeep = w.keeps.find((kk) => kk.owner !== p.realm)?.index ?? 0;
    keepSel.value = String(this.orderKeep);
    keepSel.onchange = () => { this.orderKeep = Number(keepSel.value); this.mapPanel(); };
    for (const id of ORDER_IDS) {
      const row = orders.querySelector<HTMLElement>(`[data-order="${id}"]`)!;
      const why = w.war.orderBlocked(id, this.orderKeep);
      (row as HTMLButtonElement).disabled = !!why;
      row.title = why ?? '';
      row.nextElementSibling!.textContent = why ?? '';
      row.onclick = () => {
        const no = w.war.order(id, this.orderKeep);
        orders.querySelector('.said')!.textContent = no ?? `${ORDERS[id].name}: given.`;
        this.mapPanel();
      };
    }
    // keep list
    const counts = [0, 0, 0];
    for (const kk of w.keeps) if (kk.owner !== -1) counts[kk.owner as number]++;
    const list = body.querySelector('.keeplist')!;
    const times = (n: number) => (n === 0 ? 'never' : n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
    // the company, and under it the people in it the hero has met: by name, by what marks them out, and how it went
    const rivals = (w.char?.rivals ?? []).map((r) => {
      const met = r.roster.filter(metRival);
      const ledger = met.length ? `<ul class="ledger">${met.map((m) => `<li>${escapeHtml(ledgerLine(m, CLASSES[m.cls as ClassId]?.name ?? m.cls))} <small>${escapeHtml(lastLine(m))}</small></li>`).join('')}</ul>` : '';
      return `<p class="rival">Your rival: the ${escapeHtml(r.company)} of ${REALM_DEFS[r.realm].name}. They have killed you ${times(r.kills)}; you have broken them ${times(r.wipes)}.</p>${ledger}`;
    }).join('') + (w.char?.title ? `<p class="rival">You are known as ${w.char.title}.</p>` : '');
    list.innerHTML = `${rivals ? `<h4>Rivals</h4>${rivals}` : ''}<h4>The Cinder Vault</h4><p>${w.vaultAccessMessage()}</p><h4>Keeps held</h4>${REALM_DEFS.map((r) => `<div><span class="crest tiny" style="background-image:${crestUrl(r.id)}" aria-hidden="true"></span>${r.name}: <b>${counts[r.id]}</b></div>`).join('')}
      <h4>Keeps</h4>${w.keeps.map((kk) => {
        const attacked = w.t - kk.lastAttacked < 15;
        const door = w.get(kk.doorId);
        const owner = kk.owner === -1 ? 'Mistborn (neutral)' : REALM_DEFS[kk.owner as number].name;
        const perk = KEEP_PERKS[kk.site.id];
        const gives = perk ? `${perk.name}: ${perk.text}` : 'Opens the Cinder Vault stair';
        const patron = w.war.patron(kk);
        return `<div title="${gives}"><span class="crest tiny" style="background-image:${crestUrl(kk.owner)}" aria-hidden="true"></span>${kk.site.name} <small>${owner} · <span class="perk">${perk ? perk.name : 'Vault stair'}</span>${patron ? ` · <span class="patron">Patron: ${patron}</span>` : ''}${attacked ? ' · <span class="warn">under attack</span>' : ''}${door?.dead ? ' · gate broken' : ''}${kk.owner === p.realm && supplied(w, kk) ? ` · supplied ${Math.ceil(((kk.suppliedUntil ?? 0) - w.t) / 60)}m` : ''}</small></div>`;
      }).join('')}
      <h4>Your realm holds</h4>${(() => {
        const held = perksOf(w, p.realm);
        return held.length ? held.map((pk) => `<div><b>${pk.name}</b>: <small>${pk.text}</small></div>`).join('') : '<p class="muted">No keep perks.</p>';
      })()}
      <p class="muted">Triangles are your realm's warbands. Carts are supply wagons: your realm's, and the enemy's while your side can see them. Crossed swords on a keep mark fighting there now. Out in the field they mark where fighting was last heard of, small, medium or large by how many fought, and fade a minute or two after it ends. The shaded country on each homeland's far flanks is its outer reaches, where elite packs of level 19 to 21 make their camps.</p>`;
  }

  // ---------- dialogue ----------

  talk(target: Interactable) {
    // a keep's winch is worked, not talked to (main.ts pours the oil)
    if ('winch' in target) return;
    this.dialogWith = target;
    this.shop = false;
    if ('kind' in target && target.role === 'merchant') {
      this.openShop();
      return;
    }
    this.show('dialog');
  }

  /** A campaign has ended: how it went, in the dialog window. */
  showCampaign(s: CampaignSummary) {
    this.dialogWith = null;
    this.campaignEnd = s;
    this.show('dialog');
  }

  private campaignPanel(s: CampaignSummary) {
    const ch = this.w.char;
    const el = this.panel('dialog', `Realmfall · campaign ${s.campaign + 1}`, 'center');
    const body = el.querySelector('.body')!;
    const mins = Math.max(1, Math.round(s.secs / 60));
    const long = mins >= 120 ? `${Math.floor(mins / 60)} hours ${mins % 60} minutes` : `${mins} minute${mins === 1 ? '' : 's'}`;
    const yours = ch ? (ch.realm === s.winner ? 'Your realm has won the war.' : ch.realm === s.fallen ? 'Your realm has lost its crown.' : `Your realm, ${REALM_DEFS[ch.realm].name}, was beaten to it.`) : '';
    body.innerHTML = `<p class="campaign-win" style="color:${REALM_DEFS[s.winner].color}"><b>${REALM_DEFS[s.winner].name}</b> takes the crown of <b>${REALM_DEFS[s.fallen].name}</b>.</p>
      <p>${yours} The campaign lasted ${long}.</p>
      <h4>Keeps taken</h4>${REALM_DEFS.map((r) => `<div><span class="crest tiny" style="background-image:${crestUrl(r.id)}" aria-hidden="true"></span>${r.name}: <b>${s.taken[r.id]}</b></div>`).join('')}
      ${ch ? `<h4>Your part in it</h4><div>Enemies of the realm killed: <b>${s.kills}</b></div><div>Realm points earned: <b>${s.rp.toLocaleString()}</b></div>${s.rewarded ? `<p>You were there when the crown fell: 2,000 realm points and the ${REALM_DEFS[s.fallen].name} crown ribbon.</p>` : ''}` : ''}
      <p class="muted">Every keep is back with the realm that first held it, and every crown is safe. The war begins again.</p>
      <button class="opt" data-campaign="close">To war</button>`;
    body.querySelector<HTMLButtonElement>('[data-campaign]')!.addEventListener('click', () => this.close('dialog'));
  }

  private dialogPanel() {
    const w = this.w, ch = w.char!, p = w.player!;
    const t = this.dialogWith;
    if (!t) {
      if (this.campaignEnd) this.campaignPanel(this.campaignEnd);
      return;
    }
    const isKeep = 'site' in t;
    const el = this.panel('dialog', 'portal' in t ? t.dungeon.name : 'ferry' in t ? (t.ferry === 'out' ? 'The ferry to the Shattered Isles' : 'The boat home') : isKeep ? t.site.name : t.name, 'center');
    const body = el.querySelector('.body')!;
    let html = '';
    const travel = () => w.travelOptions().map((o, i) => `<button class="opt" data-travel="${i}">${o.label}</button>`).join('') || '<p class="muted">Nowhere to go from here.</p>';
    if ('ferry' in t) {
      const n = ch.party.length, company = n ? `Your ${n === 1 ? 'companion sails' : `${n} companions sail`} with you.` : 'You have no companions: the Captain in town has some for hire.';
      const [lo, hi] = FERRY_LEVELS;
      html = t.ferry === 'out'
        ? `<p>${w.ferries[t.realm ?? ch.realm]?.jetty ? 'A boat with an ember pennant rides at the jetty. Its skipper' : 'An ember pennant flies over the ferry post. The skipper rows parties down to the sea, and'} sails for the Shattered Isles, a broken ring of islands far out to sea under a smoking peak, held by hardened monsters.</p>
          <p class="muted">Meant for heroes of levels ${lo} to ${hi} in a company of four. ${company}${ch.level < lo ? ` At level ${ch.level} you will find them hard going.` : ''}</p>
          <p class="muted">You land at Ashfall Landing, where the boat home waits at the water’s edge. Fall on the isles and you wake at the landing.</p>
          <button class="opt" data-ferry="sail">Sail to the Shattered Isles</button><button class="opt" data-ferry="stay">Not now</button>`
        : `<p>The skipper is ready to take you back to ${REALM_DEFS[ch.realm].name}.</p>
          <p class="muted">You step ashore at your realm’s ferry, near ${siteById(`town${ch.realm}`).name}. ${company} The boat will bring you back whenever you like.</p>
          <button class="opt" data-ferry="sail">Sail home</button><button class="opt" data-ferry="stay">Stay on the isles</button>`;
    } else if ('portal' in t) {
      const d = t.dungeon;
      const n = ch.party.length;
      const vault = d === UNDERDEEP && t.portal === 'enter';
      // a hero at the cap may take the same halls on Heroic, and the door's challenge as well
      const canHeroic = t.portal === 'enter' && !d.starter && !heroicBlocked(ch.level, d === UNDERDEEP);
      const dare = canHeroic ? w.challengeAt(d) : null;
      const today = heroDay(ch.played);
      const challenge = dare
        ? `<p class="muted challenge-line"><b>This door’s challenge, until the end of day ${challengeEnds(today)}: ${dare.name}.</b> ${dare.desc} ${dare.counter} The loot is Heroic’s.</p><button class="opt" data-dungeon="challenge">Enter on Heroic with ${dare.name}</button>` : '';
      const heroic = canHeroic
        ? `<p class="muted heroic-line">${HEROIC_LINE}</p><button class="opt" data-dungeon="heroic">Enter on Heroic (levels ${d.levels[0] + HEROIC_UP} to ${d.levels[1] + HEROIC_UP})</button>${challenge}` : '';
      html = t.portal === 'enter'
        ? `<p>${d.blurb}</p><p class="muted">Monsters of levels ${d.levels[0]}–${d.levels[1]}, ${d.starter ? 'one lieutenant' : 'two lieutenants'} and a boss. ${d.starter ? 'Best with two companions' : 'Built for a group of four'}: you have ${n ? `${n} companion${n > 1 ? 's' : ''}` : 'no companions'}${n < (d.starter ? 2 : 3) ? ' (the Captain in town has more for hire)' : ''}. Every visit starts fresh.</p>${vault ? '<p data-vault-status></p>' : ''}<button class="opt" data-dungeon="enter">Go in</button>${heroic}`
        : w.practice ? `<p>The stair leads back up to the Captain.</p><p class="muted">Going up ends practice: you are your real self again, as you were when you came down.</p><button class="opt" data-dungeon="leave">Go back up</button>`
        : `<p>Daylight shows faintly up the stair.</p><p class="muted">Leaving resets ${d.name}: whatever you left alive will be waiting, and whatever you killed will be back.</p><button class="opt" data-dungeon="leave">Climb out</button>`;
    } else if ('kind' in t && t.role === 'captain') {
      const cost = World.hireCost(ch.level);
      const roles = ALL_ROLES.map((r) => {
        const c = CLASSES[classFor(ch.realm, r)];
        return `<button class="opt" data-hire="${r}" ${ch.party.length >= 3 ? 'disabled' : ''}>Hire a ${c.name} <small class="muted">(${c.role})</small></button>`;
      }).join('');
      const party = ch.party.map((m, i) => `<div class="hireling"><span><b>${m.name}</b>${epithet(m) ? ` <i class="epithet" title="Was there when the master of ${dungeonById(m.deed!)?.name} fell">${epithet(m)}</i>,` : ''} the ${CLASSES[classFor(ch.realm, m.role)].name}${companyNotes(m)}</span><button data-dismiss="${i}"${this.dismissing === m ? ' class="confirm"' : ''}${dismissRefusal(w, i) ? ` title="${dismissRefusal(w, i)}"` : ''}>${this.dismissing === m ? 'Dismiss for good' : 'Dismiss'}</button></div>`).join('');
      const recruits = ch.party.length < 3 ? ALL_ROLES.map((role) =>
        `<button class="opt" data-beacon="${role}">Take a ${CLASSES[classFor(ch.realm, role)].name} with me</button>`).join('') : '';
      const mission = ch.beacon === 'available' ? `<h4>The Captain’s warning</h4><p>“Scouts are on the gate road. Carry my warning to the watchpost brazier and help the signal runner call our reserves. Choose a companion on my coin, or take your own company.”</p>${recruits}<button class="opt" data-beacon="">Carry the warning with my current company</button>` : '';
      html = `${mission}<p>“Need blades at your back? Every one of mine is your level and goes where you go. ${moneyText(cost)} to sign one on, and they take a tenth of the coin you find.”</p>
        ${party ? `<h4>Your company</h4>${party}<p class="muted dismiss-note">Dismissing is for good: whoever you send away takes their name, traits and memories with them, and a new hire starts afresh.</p>` : ''}
        ${ch.party.length < 3 ? `<h4>For hire (${3 - ch.party.length} more)</h4>${roles}` : '<p class="muted">Your company is full: three companions at most.</p>'}
        <p class="muted">A group wants a tank to hold the monsters, a healer, and damage. Companions follow you, fight what you fight, and get back up once a fight is over.</p>`;
      const busy = p.dead ? 'Not while you lie dead.' : w.t - p.lastCombat < 7 ? 'Not in the middle of a fight.' : '';
      html += `<h4>The practice yard</h4><p class="muted">“Try your hand in the Drill Hall below the barracks. Set the target as you like and count what you do in thirty seconds.” It is only practice, on a copy of you: nothing done or used there is kept, and you come back up as you went down.</p>
        <button class="opt" data-practice${busy ? ` disabled title="${busy}"` : ''}>Go down to the practice yard</button>`;
    } else if (isKeep) {
      const patron = w.war.patron(t);
      const works = WORK_IDS.map((id) => {
        const def = WORKS[id], lvl = workLevel(t.works, id), max = def.costs.length, cost = nextCost(t.works, id);
        const why = w.war.workBlocked(t.index, id);
        const levels = max > 1 ? ` <small class="muted">${lvl} of ${max}</small>` : '';
        const price = cost === null ? 'Built' : moneyText(cost);
        return `<button class="opt work" data-work="${id}"${why ? ' disabled' : ''} title="${def.text}">${def.name}${levels} <small>· ${price}</small><br><small class="muted">${def.text}</small></button>`;
      }).join('');
      html = `<p>The banner of ${REALM_DEFS[ch.realm].name} flies over ${t.site.name}. A courier offers to take you along the realm's roads.</p>${travel()}
        <h4>Keep works</h4>
        <p class="patron">${patron ? `Patron: <b>${patron}</b>` : 'No hero has paid for works here yet.'}</p>
        <p class="muted">Pay for the keep's defences. Whoever has paid the most is its patron. All of it is lost if the keep falls.</p>${works}
        <p class="muted">Your purse: ${moneyText(ch.copper)}</p>`;
    } else if (t.role === 'teleporter' || t.role === 'gatekeeper') {
      html = t.role === 'teleporter'
        ? `<p>“The Frontier is no place for the green, ${CLASSES[ch.cls].name}. The other realms send warbands against our keeps day and night. Most who go out there are level 15 or better. Shall I send you?”</p>${travel()}`
        : `<p>“Beyond this gate lies the Frontier. Keeps held by ${REALM_DEFS[ch.realm].name} can take you in; I can send you home, or to any of them.”</p>${travel()}`;
    } else if (t.kind === 'soldier') {
      const b = w.war.band(t);
      const led = w.war.ledBy(p);
      const n = b?.members.length ?? 0;
      const k = b ? w.keeps[b.objective] : null;
      const aim = b && BAND_KINDS[b.kind].aim;
      const doing = aim === 'roam' ? `roaming near ${k?.site.name}` : aim === 'ambush' ? `waiting for them on the road near ${k?.site.name}` :
        b?.mode === 'hold' ? `holding ${k?.site.name}` : b?.mode === 'siege' || b?.mode === 'rally' ? `pressing ${k?.site.name}` : `bound for ${k?.site.name ?? 'the front'}`;
      if (aim === 'escort') html = `<p>“Seeing a supply wagon ${b?.goal && w.war.wagons.some((r) => r.band === b.id && r.state === 'road') ? `to ${k?.site.name}` : 'home'}. ${p.level >= 15 ? 'Walk with us a while, the road’s not safe.' : 'Stay close, the road’s not safe.'}”</p><p class="muted">An escort stays with its wagon: it cannot be led away.</p>`;
      else if (b && led === b) html = `<p>“We're with you, ${p.title ?? CLASSES[ch.cls].name}. Point us at something.”</p><p class="muted">Your warband of ${n} follows you and attacks whatever you attack.</p><button class="opt" data-lead="release">Carry on without me (they return to the war)</button>`;
      else html = `<p>“${n === 1 ? 'Just me' : `${n} of us`}${b?.company ? ` of ${b.company}` : ''}, ${doing}. ${p.level >= 15 ? 'We could use someone to lead us.' : 'You look a little green for this, but we\'ll take any sword.'}”</p><button class="opt" data-lead="follow">“Follow me.” Take command of this warband</button>${led ? '<p class="muted">You will give up the warband you lead now.</p>' : ''}`;
    } else if (t.role === 'healer') {
      html = `<p>“Let me see to those wounds.”</p><button class="opt" data-heal="1">Heal me</button>`;
    } else if (t.role === 'taskmaster') {
      const task = ch.task;
      const pay = (t: Task) => `${moneyText(t.copper)} and ${t.xp} experience`;
      const thanks = (t: Task) => t.kind === 'survey' ? `So that is how things stand at ${t.place}. Good eyes.` : t.kind === 'bounty' ? `${t.target}, dead at last! The purse is yours, and take this as well.` : t.kind === 'relic' ? `${t.relic.charAt(0).toUpperCase() + t.relic.slice(1)}, out of ${t.ruinName}! It goes to the realm's keeping, and you have its thanks.` : t.kind === 'defence' ? `The family at ${t.farmName.replace(/^the /, '')} send their thanks, and so do I. Here is your pay.` : 'Done already? Good work.';
      if (task && w.taskDone(task)) html = `<p>“${thanks(task)}”</p><button class="opt" data-task="done">Collect ${pay(task)}${task.kind === 'bounty' ? ' and a Fine item' : ''}</button>`;
      else if (task?.kind === 'defence') html = task.stage === 'travel'
        ? `<p>“Why are you still here? ${FarmDefence.clue(task)} Get there before they do!”</p><button class="opt" data-task="drop">Give up the defence</button>`
        : `<p>“You left ${task.farmName} in the middle of a raid? Get back there!”</p><button class="opt" data-task="drop">Give up the defence</button>`;
      else if (task?.kind === 'relic') html = `<p>“${RelicMission.clue(task)} Search the ruin for it: press F inside, and keep still. Whatever guards it will not give it up easily.”</p><button class="opt" data-task="drop">Give up the recovery</button>`;
      else if (task?.kind === 'bounty') html = `<p>“${task.target} still lives. It was last seen ${task.place}. The ring on your map is as near as anyone can tell you.”</p><button class="opt" data-task="drop">Give up the bounty</button>`;
      else if (task?.kind === 'survey') html = `<p>“Not been out to ${task.place} yet? ${SurveyMission.clue(task, ch.realm)} Stand by it, look the country over, and come back and tell me how it lies.”</p><button class="opt" data-task="drop">Give up the task</button>`;
      else if (task) html = `<p>“Still ${task.need - task.have} ${plural(task.mobName)} to go, in ${task.zone}.”</p><button class="opt" data-task="drop">Give up the task</button>`;
      else {
        const cull = w.offerTask(), survey = w.offerSurvey(), bounty = w.offerBounty(), relic = w.offerRelic(), defence = w.offerDefence();
        this.offers = { cull, survey, bounty, relic, defence };
        const culling = cull ? `<p>“The ${plural(cull.mobName)} in ${cull.zone} have grown bold. Slay ${cull.need} of them and you'll be paid ${moneyText(cull.copper)}.”</p><button class="opt" data-task="take">Accept the task</button>` : '';
        const scouting = survey ? `<h4>Scouting work</h4><p>“${cull ? 'Or, if you would sooner use your eyes than your sword: ' : ''}I need to know how the road lies. ${SurveyMission.clue(survey, ch.realm)} Stand by it, look the country over, and come back alive to tell me what you saw. ${moneyText(survey.copper)} for it.”</p><button class="opt" data-task="scout">Take the survey <small class="muted">(${pay(survey)})</small></button>` : '';
        const seenAll = !survey && ch.surveyed.length > 0 && ch.level <= SURVEY_LEVELS[1] ? `<p class="muted">“No scouting for now. I have your word on ${ch.surveyed.length > 1 ? 'those lookouts' : ch.surveyed[0]}, and the next is further out than I would send you yet.”</p>` : '';
        const hunting = bounty ? `<h4>A bounty</h4><p>“${bountyClue(bounty)} Bring it down and ${moneyText(bounty.copper)} is yours, and a piece of good gear besides.”</p><button class="opt" data-task="bounty">Take the bounty <small class="muted">(${pay(bounty)} and a Fine item)</small></button>` : '';
        const recovering = relic ? `<h4>A relic to recover</h4><p>“${RelicMission.clue(relic)} Search the ruin and bring it back. Such places are seldom unguarded, mind. ${moneyText(relic.copper)} for it.”</p><button class="opt" data-task="relic">Take the recovery <small class="muted">(${pay(relic)})</small></button>` : '';
        const defending = defence ? `<h4>A farm to defend</h4><p>“${FarmDefence.clue(defence)} Get there before the raiders do: you have ${Math.round(defence.arrive / 60)} minutes or so. Then hold it until they give up. ${moneyText(defence.copper)} for it.”</p><button class="opt" data-task="defence">Take the defence <small class="muted">(${pay(defence)})</small></button>` : '';
        const plundered = farmQuiet(ch) ? `<p class="muted">“The raiders who plundered the farmstead are long gone. The family are back, but it will be a while before it is itself again.”</p>` : '';
        html = culling || scouting || hunting || recovering || defending ? culling + defending + hunting + recovering + scouting + seenAll + plundered : `<p>“Nothing for you right now.”</p>${plundered}`;
      }
    }
    body.innerHTML = html;
    this.updateVaultDoor();
    body.querySelectorAll<HTMLButtonElement>('[data-travel]').forEach((b) => b.addEventListener('click', () => {
      const o = w.travelOptions()[+b.dataset.travel!];
      if (o && w.teleport(o.x, o.z, o.name, o.facing)) { this.close('dialog'); sfx.teleport(); }
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-lead]').forEach((b) => b.addEventListener('click', () => {
      if (!('kind' in t)) return;
      if (b.dataset.lead === 'follow') {
        const band = w.war.lead(t, p);
        if (band) {
          w.log(`[Realm] ${t.name}: Warband, on ${p.name}! Follow!`, 'chat');
          sfx.horn();
        }
      } else {
        w.war.release(p);
        w.log(`[Realm] ${t.name}: Understood. Back to it!`, 'chat');
      }
      this.close('dialog');
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-dungeon]').forEach((b) => b.addEventListener('click', () => {
      if (!('portal' in t)) return;
      const how = b.dataset.dungeon;
      if (how === 'leave' && w.practice) {
        this.close('dialog');
        this.onLeavePractice();
        return;
      }
      const why = how === 'leave' ? w.leaveDungeon() : w.enterDungeon(t.dungeon.id, how === 'heroic' || how === 'challenge', how === 'challenge');
      if (why) w.log(why, 'error');
      else sfx.teleport();
      this.close('dialog');
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-ferry]').forEach((b) => b.addEventListener('click', () => {
      if (!('ferry' in t)) return;
      this.close('dialog');
      if (b.dataset.ferry !== 'sail') return;
      const out = t.ferry === 'out';
      const why = out ? w.toIsles() : w.fromIsles();
      if (why) { w.log(why, 'error'); sfx.error(); return; }
      sfx.teleport();
      crossing(out ? 'The Shattered Isles' : REALM_DEFS[ch.realm].name);
    }));
    body.querySelector<HTMLButtonElement>('[data-practice]')?.addEventListener('click', () => {
      this.close('dialog');
      this.onPractice();
    });
    body.querySelectorAll<HTMLButtonElement>('[data-beacon]').forEach((b) => b.addEventListener('click', () => {
      w.beacon.accept((b.dataset.beacon || null) as Role | null);
      this.close('dialog');
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-work]').forEach((b) => b.addEventListener('click', () => {
      if (!isKeep) return;
      const why = w.war.buyWork(t.index, b.dataset.work as WorkId);
      if (why) w.log(why, 'error'); else sfx.coin();
      this.dialogPanel();
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-hire]').forEach((b) => b.addEventListener('click', () => {
      const why = w.hire(b.dataset.hire as Role);
      if (why) w.log(why, 'error'); else sfx.click();
      this.dialogPanel();
    }));
    body.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((b) => b.addEventListener('click', () => {
      const m = w.char!.party[+b.dataset.dismiss!];
      // one who has earned something with the hero is asked about twice
      if (m && hasHistory(m) && this.dismissing !== m) {
        this.dismissing = m;
        this.dialogPanel();
        return;
      }
      this.dismissing = null;
      const why = w.dismiss(+b.dataset.dismiss!);
      if (why) w.log(why, 'error');
      this.dialogPanel();
    }));
    body.querySelector('[data-heal]')?.addEventListener('click', () => {
      p.hp = p.maxHp;
      p.power = p.maxPower;
      p.effects = p.effects.filter((f) => f.type === 'buff');
      w.log(`${t && 'name' in t ? t.name : 'The healer'} heals your wounds.`, 'heal');
      sfx.heal();
      this.close('dialog');
    });
    body.querySelectorAll<HTMLButtonElement>('[data-task]').forEach((b) => b.addEventListener('click', () => {
      const a = b.dataset.task;
      const offer = a === 'take' ? this.offers.cull : a === 'scout' ? this.offers.survey : a === 'bounty' ? this.offers.bounty : a === 'relic' ? this.offers.relic : a === 'defence' ? this.offers.defence : null;
      if (offer) w.acceptTask(offer);
      if (a === 'drop') w.abandonTask();
      if (a === 'done') w.completeTask();
      this.close('dialog');
    }));
  }

  // ---------- practice yard ----------

  /** The Drill Hall's window: the target's setup, reset, a sample and its report, and the way out. */
  private practicePanel() {
    const w = this.w, pr = w.practice, p = w.player;
    if (!pr || !p) return;
    const el = this.panel('practice', 'Practice yard', 'practice');
    const st = pr.setup, t = pr.target;
    const pick = (key: keyof PracticeSetup, label: string, list: readonly { id: string; label: string }[], cur: string) =>
      `<label><span>${label}</span><select data-set="${key}">${list.map((o) => `<option value="${o.id}"${o.id === cur ? ' selected' : ''}>${o.label}</option>`).join('')}</select></label>`;
    const con = t ? conColor(p.level, t.level) : null;
    el.querySelector('.body')!.innerHTML = `
      <p class="practice-note"><b>Practice.</b> Nothing done here is kept: no experience, coin or loot, and nothing you use. Your real self waits upstairs as you left them.</p>
      <div class="practice-setup">
        ${pick('level', 'Level', LEVELS, st.level)}
        ${pick('armour', 'Armour', ARMOUR, st.armour)}
        ${pick('resist', 'Spells', RESIST, st.resist)}
        ${pick('motion', 'Stance', MOTION, st.motion)}
        <label class="check"><input type="checkbox" data-set="friend"${st.friend ? ' checked' : ''}> A wounded recruit to heal</label>
      </div>
      ${t && con ? `<p class="muted practice-target">Level ${t.level}, <span style="color:${CON_HEX[con]}">${CON_BANDS[con].name.toLowerCase()}</span> to you, armour ${Math.round(t.af)}. It never fights back or falls.</p>` : ''}
      <div class="practice-go">
        <button data-pr="sample"></button>
        <button data-pr="reset" title="You back on your mark, whole and rested with every cooldown over; the targets whole">Reset</button>
      </div>
      ${pr.last
        ? `<h4>Last sample</h4><div class="practice-report">${report(pr.last).map((l) => `<p>${l}</p>`).join('')}</div>`
        : '<p class="muted">A sample starts the count and the dice afresh, with you whole and rested where you stand: the same moves give the same result, so two weapons or two openings can be set side by side.</p>'}
      <button class="opt" data-pr="leave">Leave the practice yard <small class="muted">(or take the stair behind you)</small></button>`;
    el.querySelectorAll<HTMLSelectElement>('select[data-set]').forEach((sel) => sel.addEventListener('change', () => {
      pr.configure({ [sel.dataset.set!]: sel.value } as Partial<PracticeSetup>);
      w.log('The targets are set out afresh.', 'system');
    }));
    el.querySelector<HTMLInputElement>('input[data-set="friend"]')!.addEventListener('change', (ev) => {
      pr.configure({ friend: (ev.target as HTMLInputElement).checked });
    });
    el.querySelector('[data-pr="sample"]')!.addEventListener('click', () => {
      if (pr.sample) return;
      pr.startSample();
      w.log('Sample started: 30 seconds, counting now.', 'system');
    });
    el.querySelector('[data-pr="reset"]')!.addEventListener('click', () => {
      pr.reset();
      w.log('Back to the start.', 'system');
    });
    el.querySelector('[data-pr="leave"]')!.addEventListener('click', () => this.onLeavePractice());
    this.practiceShown = pr.version;
    this.practiceCountdown();
  }

  /** The sample button: ready to start, or how long the sample under way has to run. */
  private practiceCountdown() {
    const pr = this.w.practice, b = this.els.get('practice')?.querySelector<HTMLButtonElement>('[data-pr="sample"]');
    if (!pr || !b) return;
    const s = pr.sample;
    b.disabled = !!s;
    b.textContent = s ? `Counting… ${Math.max(0, Math.ceil(s.end - this.w.t))} s left` : 'Start a 30-second sample';
  }

  // ---------- help and menu ----------

  private helpPanel() {
    const el = this.panel('help', 'How to play', 'center wide-ish');
    el.querySelector('.body')!.innerHTML = `
      <div class="cols"><div>
      <h4>Moving</h4>
      <p><b>W / S</b> forward and back · <b>A / D</b> strafe · <b>Q / E</b> turn · <b>Space</b> face your target · <b>J</b> jump · <b>X</b> sprint on/off (or hold <b>Shift</b>) · <b>Num Lock</b> or <b>R</b> auto-run<br>
      <b>Right-drag</b> turns you with the camera (Q/E then strafe) · <b>Left-drag</b> looks around · <b>Both buttons</b> run · <b>Wheel</b> zoom<br>
      <b>${photoKeyName(this.settings.photoKey)}</b> screenshot mode: the screen clears for a picture (the key can be changed in the menu)</p>
      <h4>Fighting</h4>
      <p><b>Click</b> to target · <b>Tab</b> nearest enemy · <b>Esc</b> clear target · <b>Z</b> or right-click an enemy to start attacking<br>
      <b>1–0</b> hotbar · <b>G</b> healing draught · <b>V</b> power draught · <b>F</b> talk / use<br>
      <b>C</b> character · <b>I</b> backpack · <b>K</b> abilities and lines · <b>L</b> realm abilities · <b>M</b> war map · <b>N</b> bestiary</p>
      <p><b>Styles</b> (sword icons) replace your next swing. Some only work after a parry or block, from the side, or straight after another style; they glow on the bar when they are open.</p>
      <p><b>Spells and shots</b> take time. Moving, or being hit, ruins them. Root and snare your enemies, or use Focus.</p>
      <p><b>Mesmerize</b> puts an enemy to sleep for up to half a minute, and <b>any damage wakes it</b>: a sleeper has z’s over its head and says so under its name. It can’t be mesmerized again for a minute after. If it happens to you, a healer’s Awaken, a singer’s verse or shout, or the Purge realm ability will wake you.</p>
      <p><b>Songs</b> (note icons) stay on until you press them again, one at a time, and reach every realm-mate within 25 m. A travel song speeds the company between fights, drops off whoever is fighting, and doesn’t add to sprinting.</p>
      </div><div>
      <h4>Levelling</h4>
      <p>Monsters are coloured by how tough they are compared to you, and your target's frame names the band beside a mark that reads without the colour (turn on <b>Difficulty marks over monsters</b> in the Menu to see it over their heads too):</p>
      ${conLegend()}
      <p>They get tougher the farther you go from town. The Taskmaster pays for culling them, and from levels 3 to 10 for scouting: find the survey stake on the gate road, press <b>F</b> and stand still. From level 5 he sometimes has a bounty on a named monster: hunt it down where the ring on your map says it was last seen. Or a relic to bring back from a ruin: press <b>F</b> inside it to search, then fight off its guardians. Or, up to level 20, a farm to defend: get there before the raiders, then beat every wave of them.</p>
      <h4>Dungeons</h4>
      <p>Each realm has a dungeon for a group of four, levels 13–18; its door is on the war map (<b>M</b>). ${firstDungeons()} Hire up to three companions from the <b>Captain</b> in town: a tank, a healer and damage make a good group. Click a companion's frame to target them. In a fight, call on them with the <b>Heal</b>, <b>Interrupt</b> and <b>Protect</b> buttons under their frames, or <b>Shift+H</b>, <b>Shift+I</b> and <b>Shift+P</b>: a heal or a ward is for the friend you have selected, or for you, an interrupt for the enemy casting. Whoever is best placed answers with a skill of their own within two seconds, and the chat says who and with what, or why no one can. Select an item in your backpack to <b>give</b> it to a companion who can use it; they hand it back when dismissed. Companions earn up to two <b>traits</b> from what they live through: hover a companion's frame to see them. They also <b>remember</b> what they went through with you: each dungeon boss and Heroic clear, the first keep taken together, and ten, fifty and a hundred fights at your side against something more than an easy kill. The Captain lists their memories, and one with three or more wears a gold rim on their badge. Memories change nothing in a fight, and dismissing someone is for good: they take theirs with them. The Captain also takes you down to the <b>practice yard</b>, to try your skills on a target that never fights back and count what they do; nothing done there is kept.</p>
      <p>At level 20 the three home dungeons' doors also offer <b>Heroic</b>: the same halls with stronger monsters and better loot. Each door offers a Heroic <b>challenge</b> as well, one more rule to take on if you choose, which changes every three of your days; the door names it, and so does the place once you are in. <b>Restless Dead:</b> when a monster marked restless falls, stand on its grave for a whole second or it climbs out again. Companions go to the graves themselves. <b>Spiteful Dead:</b> where a monster marked spiteful falls, the ground is marked for a moment and then hurts whoever of the party stands in it three times, so finish it away from your friends and step out. Companions step out on their own. <b>Rival Expeditions:</b> two small parties of heroes from the enemy realms come in after you, one at a time, and walk the halls. The chat tells you when each comes in, and when one is close. Only one takes your party on at a time, never while you are fighting the dungeon, and never in the hall you came in by or the boss’s chamber. A beaten party falls back and leaves, and they carry nothing.</p>
      <h4>World bosses</h4>
      <p>Deep in each homeland something old sleeps: Ser Aldous the Unburied in Valmora, Grandfather Thorn in Eldwyn, Bergelmir in Hroth. Every forty minutes one wakes, after a minute's warning to its realm, and a skull marks it on your map and minimap. The realm's adventurers of level 14 and up go to fight it, but it takes a full party and their help to bring down. Step out of the ground it marks. Do a twentieth of its damage and you share in its fall: an Artifact, a Superior piece and, at level 20, 1500 realm points. If no one fights it for fifteen minutes it goes back to sleep.</p>
      <h4>The Frontier</h4>
      <p>The three realms fight over seven keeps in the middle of the world. Warbands march from each realm's gate, gather outside a keep, batter down its gate and kill its lord to take it. A force of eight or more brings a ram: it rolls and strikes only while three of its realm stand by it, and you count as two, so stand by your own to push it, or drive off the crew of an enemy one and break it for realm points. Defending, work the winch just inside your keep's gate (<b>F</b>) to pour boiling oil on the ground before it: it is marked for a moment, then scalds and burns everyone of the enemy still standing there. It takes 45 seconds to heat again, and the guards pour it themselves when a crowd is on the gate. Every four minutes each realm sends a supply wagon with an escort of three from its gate to one of its keeps. A keep it reaches is supplied for five minutes: its guards come back every 10 seconds instead of 25, a broken gate is rebuilt sooner, and a standing one is mended. See your own wagon in and you earn realm points; burn an enemy one for realm points and coin. Join your realm's fights for realm points and rank: every realm level brings a point to spend on realm abilities (<b>L</b>). Talk to the Porter in town to reach your gate, and travel between the keeps your realm holds by standing at their banner and pressing <b>F</b>.</p>
      <p>Between the keeps, away from the roads, the <b>mistborn</b> keep their camps: sentinels, archers and seers of levels 18 to 21, and somewhere among them the Herald of the Mist. They leave the warbands alone and the warbands leave them, but they will fight any hero who comes near, and at level 20 they pay realm points. Watch your back: enemy stealthers hunt heroes who fight out there alone.</p>
      <p>Your hero saves itself to this browser as you play.</p>
      </div></div>`;
  }

  private menuPanel() {
    const el = this.panel('menu', 'Menu', 'center small');
    const s = this.settings;
    const vetWhy = vetBlocked(this.w);
    el.querySelector('.body')!.innerHTML = `
      <button class="opt" data-m="resume">Resume</button>
      <button class="opt" data-m="help">How to play</button>
      <button class="opt" data-m="notes">Release notes</button>
      <button class="opt" data-m="photo">Screenshot mode (${photoKeyName(s.photoKey)})</button>
      <button class="opt" data-m="hud" title="Size the HUD, and drag its frames where you want them">Edit HUD</button>
      <button class="opt" data-m="hudreset" ${isDefaultHud(s.hud) ? 'disabled title="The HUD is where it starts, at 100%"' : 'title="Put the HUD back where it starts, at 100%"'}>Reset HUD layout</button>
      <label class="chk vet"${vetWhy ? ` title="${vetWhy}"` : ''}><input type="checkbox" data-vet ${this.w.char?.veteran ? 'checked' : ''} ${vetWhy ? 'disabled' : ''}> Veteran monsters: tougher fights, better rewards</label>
      ${vetWhy ? `<p class="muted vetwhy">${vetWhy}</p>` : ''}
      <label class="chk"><input type="checkbox" data-s="muted" ${s.muted ? 'checked' : ''}> Mute sound</label>
      <label class="chk"><input type="checkbox" data-s="shake" ${s.shake ? 'checked' : ''}> Screen shake</label>
      <label class="chk"><input type="checkbox" data-s="conMarks" ${s.conMarks ? 'checked' : ''}> Difficulty marks over monsters</label>
      <label class="rng">Enemy cast bar <select data-c="castBar">${([['standard', 'Standard'], ['large', 'Large'], ['contrast', 'Large, high contrast']] as const).map(([v, t]) => `<option value="${v}"${s.castBar === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-s="castTime" ${s.castTime ? 'checked' : ''}> Show time left on enemy casts</label>
      <fieldset class="mix"><legend>Volume</legend>
      ${VOLUME_ROWS.map(([k, name, sample]) => {
        const pc = Math.round(s[k] * 100);
        return `<div class="rng vol"><label for="vol-${k}">${name}</label><input type="range" id="vol-${k}" min="0" max="100" step="5" data-r="${k}" value="${pc}" aria-valuetext="${pc}%"><output for="vol-${k}">${pc}%</output>`
          + (sample ? `<button class="try" data-try="${k}" title="${sample}" aria-label="Play a sample: ${sample}">▶</button>` : '<span class="try"></span>') + '</div>';
      }).join('')}
      <p class="muted mixnote">Footsteps, wind, weather and water are Ambience; war cries and creatures' calls are Voices. Clicks, rewards and the warning of a blow on its way play whatever the sliders say, and only Mute silences them.</p>
      </fieldset>
      <label class="chk"><input type="checkbox" data-s="shadows" ${s.shadows ? 'checked' : ''}> Shadows</label>
      <label class="chk"><input type="checkbox" data-s="adapt" ${s.adapt ? 'checked' : ''}> Lower sharpness when slow</label>
      <label class="chk"><input type="checkbox" data-s="fps" ${s.fps ? 'checked' : ''}> Show frame rate</label>
      <label class="rng">Screenshot mode key <select data-c="photoKey">${PHOTO_KEYS.map((k) => `<option value="${k}"${s.photoKey === k ? ' selected' : ''}>${photoKeyName(k)}</option>`).join('')}</select></label>
      ${this.w.practice ? '' : '<button class="opt" data-m="war">Start the war afresh</button>'}
      <button class="opt" data-m="quit">${this.w.practice ? 'Leave the practice yard' : 'Save and quit to title'}</button>`;
    el.querySelector('[data-m="resume"]')!.addEventListener('click', () => this.close('menu'));
    el.querySelector('[data-m="help"]')!.addEventListener('click', () => { this.close('menu'); this.show('help'); });
    el.querySelector('[data-m="notes"]')!.addEventListener('click', () => { this.close('menu'); showNotes(document.getElementById('app')!); });
    el.querySelector('[data-m="photo"]')!.addEventListener('click', () => { this.close('menu'); this.onPhoto(); });
    el.querySelector('[data-m="war"]')?.addEventListener('click', () => this.onResetWar());
    el.querySelector('[data-m="hud"]')!.addEventListener('click', () => { this.close('menu'); this.onHud('edit'); });
    el.querySelector('[data-m="hudreset"]')!.addEventListener('click', () => { this.onHud('reset'); this.refresh('menu'); });
    el.querySelector<HTMLInputElement>('[data-vet]')!.addEventListener('change', (ev) => {
      const why = setVeteran(this.w, (ev.target as HTMLInputElement).checked);
      if (why) this.w.log(why, 'error');
      this.refresh('menu');
    });
    el.querySelector('[data-m="quit"]')!.addEventListener('click', () => { this.close('menu'); this.onQuit(); });
    el.querySelectorAll<HTMLInputElement>('[data-s]').forEach((i) => i.addEventListener('change', () => {
      (s as unknown as Record<string, boolean>)[i.dataset.s!] = i.checked;
      this.onSettings(i.dataset.s!, i.checked);
    }));
    el.querySelectorAll<HTMLSelectElement>('[data-c]').forEach((i) => i.addEventListener('change', () => {
      (s as unknown as Record<string, string>)[i.dataset.c!] = i.value;
      this.onSettings(i.dataset.c!, i.value);
      if (i.dataset.c === 'photoKey') this.refresh('menu');
    }));
    el.querySelectorAll<HTMLInputElement>('[data-r]').forEach((i) => i.addEventListener('input', () => {
      (s as unknown as Record<string, number>)[i.dataset.r!] = +i.value / 100;
      this.onSettings(i.dataset.r!, +i.value / 100);
      const out = i.parentElement?.querySelector('output');
      if (out) out.textContent = `${i.value}%`;
      i.setAttribute('aria-valuetext', `${i.value}%`);
    }));
    el.querySelectorAll<HTMLButtonElement>('[data-try]').forEach((b) => b.addEventListener('click', () => previewGroup(b.dataset.try as SoundGroup)));
  }
}

/** The volume sliders in the menu, with what each one's sample plays (Music needs none: it is playing). */
const VOLUME_ROWS: readonly [key: 'music' | SoundGroup, name: string, sample: string | null][] = [
  ['music', 'Music', null],
  ['combat', 'Combat', 'a sword striking home'],
  ['ambience', 'Ambience', 'thunder rolling far off'],
  ['voices', 'Voices', 'a war cry'],
];

/** Two swords crossed, blades up: `r` is half their span. Drawn dark under light so they read on any ground. */
function crossedSwords(g: CanvasRenderingContext2D, x: number, y: number, r = 7, alpha = 1) {
  g.save();
  g.globalAlpha = alpha;
  g.lineCap = 'round';
  const guard = r * 0.42;
  const blades = () => {
    g.beginPath();
    for (const s of [1, -1]) {
      // the blade, from the pommel (low) to the point (high)
      g.moveTo(x - s * r, y + r); g.lineTo(x + s * r, y - r);
      // the crossguard, a quarter of the way up and square to the blade, which runs along (s, -1)
      const gx = x - s * r * 0.5, gy = y + r * 0.5, d = guard * Math.SQRT1_2;
      g.moveTo(gx - d, gy - s * d); g.lineTo(gx + d, gy + s * d);
    }
    g.stroke();
  };
  g.strokeStyle = 'rgba(0,0,0,0.85)';
  g.lineWidth = Math.max(3, r * 0.5) + 2;
  blades();
  g.strokeStyle = '#fff';
  g.lineWidth = Math.max(2, r * 0.32);
  blades();
  g.restore();
}

/** Half the span of the crossed swords that mark a small, medium or large fight in the field. */
const BATTLE_R: Record<BattleSize, number> = { small: 5, medium: 8, large: 12 };

/** The icon for an item: its weapon or the piece of armour, on its rarity's colour. */
export function itemIcon(it: Item) {
  return iconUrl(`item_${it.slot === 'weapon' ? it.weapon : it.slot}`, `r${it.rarity}`);
}

/** A small padlock for a pinned item, drawn in the text's colour. */
const LOCK_SVG = '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 7 V5 A3.5 3.5 0 0 1 11.5 5 V7" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor"/></svg>';

/** The bulk sale before it happens: "Sells 3 items for 1s 20c · keeps 2 pinned". */
function saleText(sale: { items: Item[]; copper: number; pinned: number }) {
  const keeps = sale.pinned ? ` · keeps ${sale.pinned} pinned` : '';
  return sale.items.length ? `Sells ${sale.items.length} ${sale.items.length === 1 ? 'item' : 'items'} for ${formatMoney(sale.copper)}${keeps}` : `Nothing to sell${keeps}`;
}

function itemTile(it: Item, cls: string) {
  const pin = it.pinned ? ' pinned' : '';
  return `<button class="tile r${it.rarity} ${cls}${pin}" data-uid="${it.uid}" style="--rc:${RARITY_HEX[it.rarity]}" aria-label="${it.name}${it.pinned ? ', pinned' : ''}"><img src="${itemIcon(it)}" alt="">${it.effect ? '<span class="star" aria-hidden="true">★</span>' : ''}<span class="lv">${it.level}</span></button>`;
}

/** The shield styles a two-hander gives up, as a player would read them. */
const SHIELD_ONLY = Object.values(ABILITIES).filter((a) => a.req?.shield).map((a) => a.name);

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** How a class holds a kind of weapon: "Halberd · two hands, no shield · 4.6 m reach". */
export function gripText(cls: ClassId, kind: WeaponKind) {
  const w = WEAPONS[kind], lo = loadout(cls, kind);
  const parts = [cap(w.noun)];
  if (CLASSES[cls].block > 0) parts.push(lo.shield ? 'one hand, with your shield' : 'two hands, no shield');
  parts.push(w.ranged ? `${w.range} m range` : `${w.range.toFixed(1)} m reach`);
  return parts.join(' · ');
}

/** The character sheet's shorter version: "two hands · 4.6 m". */
function gripShort(cls: ClassId, kind: WeaponKind) {
  const w = WEAPONS[kind];
  const hold = CLASSES[cls].block > 0 ? (loadout(cls, kind).shield ? 'with shield · ' : 'two hands · ') : '';
  return `${hold}${w.ranged ? w.range : w.range.toFixed(1)} m`;
}

/** One number a gift would change, in green when it rises and red when it falls. */
function changeHtml(c: GiveChange) {
  const up = c.to > c.from ? 'up' : 'down';
  if (c.label === 'DPS') return `<span class="${up}">${c.from.toFixed(1)} → ${c.to.toFixed(1)} DPS</span>`;
  if (c.label === 'block') return `<span class="${up}">block ${c.from}% → ${c.to}%</span>`;
  const d = c.to - c.from;
  return `<span class="${up}">${d > 0 ? '+' : '−'}${Math.abs(d)} ${c.label}</span>`;
}

/** An item's tooltip for this hero, compared with what they wear when given. */
/**
 * What putting a piece on would change, row by row: only what moves, gains and losses alike, with
 * named effects apart because they depend on the fight. Or why it can't be put on.
 */
export function gearPreviewHtml(p: GearPreview): string {
  if (p.why) return `<div class="gearfx"><span class="down">${p.why}</span></div>`;
  const moved = p.rows.filter((r) => r.gain !== null);
  const rows = moved.map((r) => `<tr><th>${r.label}</th><td>${r.now} → ${r.then}</td><td class="${r.gain ? 'up' : 'down'}">${r.change} ${r.gain ? 'better' : 'worse'}</td></tr>`).join('');
  const extra = [
    p.brings ? `<small>Not counted above, it brings: ${p.brings}</small>` : '',
    p.loses ? `<small class="down">You would give up: ${p.loses}</small>` : '',
  ].filter(Boolean).join('<br>');
  return `<div class="gearfx"><span class="meta">Wearing it instead</span>${rows ? `<table>${rows}</table>` : '<br><small>Nothing you fight with changes.</small>'}${extra ? `<br>${extra}` : ''}</div>`;
}

export function itemTip(it: Item, who: { level: number; cls: ClassId }, compare?: Item, nameCompare = true) {
  const { level, cls } = who;
  const lines: string[] = [`<b style="color:${RARITY_HEX[it.rarity]}">${it.name}</b>`, `<span class="meta">${RARITY_NAMES[it.rarity]} ${SLOT_NAMES[it.slot].toLowerCase()} · level ${it.level} · quality ${Math.round(it.quality * 100)}%</span>`];
  if (it.dps) lines.push(`${it.dps.toFixed(1)} DPS, ${it.speed?.toFixed(1)}s speed${compare?.dps ? ` <span class="${it.dps >= compare.dps ? 'up' : 'down'}">(${it.dps >= compare.dps ? '+' : ''}${(it.dps - compare.dps).toFixed(1)})</span>` : ''}`);
  if (it.weapon && WEAPONS[it.weapon]) {
    if (!canWield(cls, it.weapon)) lines.push(`<span class="down">Only ${wieldersText(it.weapon)} can fight with this</span>`);
    else {
      const reach = WEAPONS[it.weapon].range, was = compare?.weapon && WEAPONS[compare.weapon] ? WEAPONS[compare.weapon].range : reach;
      const diff = Math.round((reach - was) * 10) / 10;
      lines.push(`${gripText(cls, it.weapon)}${diff ? ` <span class="${diff > 0 ? 'up' : 'down'}">(${diff > 0 ? '+' : ''}${diff.toFixed(1)} m)</span>` : ''}`);
      if (CLASSES[cls].block > 0 && !loadout(cls, it.weapon).shield) lines.push(`<span class="down">No blocking, ${SHIELD_ONLY.join(' or ')}</span>`);
    }
  }
  if (it.af) lines.push(`${it.af.toFixed(0)} armour factor${compare?.af ? ` <span class="${it.af >= compare.af ? 'up' : 'down'}">(${it.af >= compare.af ? '+' : ''}${(it.af - compare.af).toFixed(0)})</span>` : ''}`);
  for (const [k, v] of Object.entries(it.bonuses)) lines.push(`<span class="up">+${v} ${k === 'hp' ? 'hit points' : STAT_NAMES[k as keyof typeof STAT_NAMES]}</span>`);
  if (it.effect) lines.push(`<span class="effect">${NAMED_ITEMS[it.effect].text}</span>`);
  if (!canWear(it, level)) lines.push(`<span class="down">Requires level ${wearLevel(it)}</span>`);
  const history = historyHtml(it);
  if (history) lines.push(history);
  if (nameCompare && compare && compare !== it) lines.push(`<span class="meta">Equipped: ${compare.name}</span>`);
  lines.push(`<span class="meta">Sells for ${formatMoney(it.value)}</span>`);
  // the backpack's details (where nameCompare is off) say it at more length under the comparison
  if (it.pinned && nameCompare) lines.push(`<span class="pinned-note">${LOCK_SVG}Pinned: never sold or dropped</span>`);
  return lines.join('<br>');
}

interface Box { x0: number; y0: number; x1: number; y1: number }
/** A name on the war map, and where it may go relative to its marker: [dx, dy, text-align]. */
/** One cell of the reaches wash, in metres: the wash is drawn once, then scaled onto the map. */
const REACHES_CELL = 10;
let reachesWash: { canvas: HTMLCanvasElement; flanks: { x: number; z: number; name: string }[] } | null = null;
/**
 * The outer reaches of every homeland as a dark wash over the map, with soft edges, and the middle
 * of each of its flanks for a name. Worked out once: the reaches are a fixed function of the ground.
 */
function reachesMap() {
  if (reachesWash) return reachesWash;
  const n = Math.round((WORLD_R * 2) / REACHES_CELL);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const img = g.createImageData(n, n);
  const sums = new Map<string, { x: number; z: number; n: number; realm: number }>();
  const cell = new Int8Array(n * n).fill(-1);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const realm = reachesAt((i + 0.5) * REACHES_CELL - WORLD_R, (j + 0.5) * REACHES_CELL - WORLD_R);
      if (realm !== null) cell[j * n + i] = realm;
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const realm = cell[j * n + i];
      if (realm < 0) continue;
      const x = (i + 0.5) * REACHES_CELL - WORLD_R, z = (j + 0.5) * REACHES_CELL - WORLD_R;
      const o = (j * n + i) * 4;
      // a pale rim where the reaches end, a dark wash within
      const rim = i === 0 || j === 0 || i === n - 1 || j === n - 1 || cell[j * n + i - 1] !== realm || cell[j * n + i + 1] !== realm || cell[(j - 1) * n + i] !== realm || cell[(j + 1) * n + i] !== realm;
      if (rim) { img.data[o] = 200; img.data[o + 1] = 176; img.data[o + 2] = 226; img.data[o + 3] = 150; }
      else { img.data[o] = 22; img.data[o + 1] = 12; img.data[o + 2] = 30; img.data[o + 3] = 120; }
      // which side of its homeland's middle line it lies on
      const a = REALM_DEFS[realm].angle, side = Math.sign(Math.cos(a) * z - Math.sin(a) * x);
      const key = `${realm}${side}`;
      const sum = sums.get(key) ?? { x: 0, z: 0, n: 0, realm };
      sum.x += x; sum.z += z; sum.n++;
      sums.set(key, sum);
    }
  }
  g.putImageData(img, 0, 0);
  const flanks = [...sums.values()].filter((f) => f.n > 20).map((f) => {
    const name = REALM_DEFS[f.realm].reaches;
    return { x: f.x / f.n, z: f.z / f.n, name: name.charAt(0).toUpperCase() + name.slice(1) };
  });
  return (reachesWash = { canvas, flanks });
}

interface MapLabel {
  text: string; x: number; y: number;
  font: string; size: number; fill: string; line: number; stroke: string;
  spots: [number, number, CanvasTextAlign?][];
}

/**
 * Write each name in the first of its spots that stays on the map and covers neither a marker nor
 * a name already written; when every spot is taken, in the one that covers least. Names go down in
 * the order given, so the important ones (realms, then towns) get their natural places.
 */
function placeLabels(g: CanvasRenderingContext2D, labels: MapLabel[], marks: Box[], S: number) {
  const placed: Box[] = [];
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  for (const l of labels) {
    g.font = l.font;
    const w = g.measureText(l.text).width;
    let best: { box: Box; x: number; y: number; align: CanvasTextAlign } | null = null, bestCost = Infinity;
    for (const [dx, dy, align = 'center'] of l.spots) {
      const x = l.x + dx, y = l.y + dy;
      const left = align === 'center' ? x - w / 2 : align === 'left' ? x : x - w;
      const box = { x0: left - 2, y0: y - l.size * 0.85, x1: left + w + 2, y1: y + l.size * 0.3 };
      // its own marker sits at (l.x, l.y): only other markers count against it
      const own = (m: Box) => m.x0 <= l.x && l.x <= m.x1 && m.y0 <= l.y && l.y <= m.y1;
      let cost = 0;
      for (const b of placed) cost += overlap(box, b);
      for (const m of marks) if (!own(m)) cost += overlap(box, m);
      if (box.x0 < 0 || box.y0 < 0 || box.x1 > S || box.y1 > S) cost += 1e5;
      if (cost < bestCost) { bestCost = cost; best = { box, x, y, align }; }
      if (cost === 0) break;
    }
    if (!best) continue;
    placed.push(best.box);
    g.textAlign = best.align;
    g.lineWidth = l.line;
    g.strokeStyle = l.stroke;
    g.strokeText(l.text, best.x, best.y);
    g.fillStyle = l.fill;
    g.fillText(l.text, best.x, best.y);
  }
  g.textAlign = 'center';
}

/** A short fade over the screen as a ferry crosses: the party is already there, the sea in between. */
function crossing(to: string) {
  document.querySelector('#crossing')?.remove();
  const el = document.createElement('div');
  el.id = 'crossing';
  el.innerHTML = `<p>Crossing to</p><h2>${to}</h2>`;
  document.body.appendChild(el);
  el.addEventListener('animationend', () => el.remove());
}
