/** Title screen: saved heroes and hero creation, over a live view of the war. */
import { REALM_DEFS, type RealmId } from '../game/geo';
import { CLASSES, RACES, STAT_NAMES, STATS, classesOf, classFor, defaultRace, racesOf, realmName, type ClassId, type RaceId } from '../game/data';
import type { CharSave } from '../game/types';
import { World } from '../game/world';
import { loadChars, deleteChar } from './save';
import { showTransfer } from './transfer';
import { sfx } from './audio';
import { changelogHtml } from '../changelog';
import { crestUrl } from '../render/heraldry';
import { HeroPreview } from '../render/preview';

declare const __APP_VERSION__: string;

/** One painted strip behind the transparent preview. Changes with the card itself,
 * so even a late image decode can only reveal the current realm. */
function homeland(realm: RealmId) {
  const detail = [
    '<i class="pennant"></i><i class="pennant"></i>',
    '<i class="leaf"></i>'.repeat(5),
    '<i class="torch"><i></i><i></i><i></i></i>',
  ][realm];
  return `<div aria-hidden="true" class="homeland" data-realm="${realm}">${detail}</div>`;
}

export class Title {
  el: HTMLElement;
  onPlay: (c: CharSave) => void = () => {};
  onImported: () => void = () => {};
  private realm: RealmId = 0;
  private cls: ClassId = 'warden';
  private race: RaceId = 'valmoran';
  /** the creator's Veteran monsters box */
  private veteran = false;
  /**
   * The last name offered by the realm or the dice. The field still holds a suggestion while it
   * matches this; anything else, including a cleared field, is the player's and survives a realm change.
   */
  private suggestion = '';
  /** made on first use, then kept so a model only loads once */
  preview: HeroPreview | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'title';
    parent.appendChild(this.el);
  }

  show() {
    this.el.style.display = 'flex';
    const chars = loadChars();
    if (chars.length) this.list(chars);
    else this.create();
  }

  /** Wires the version button; called after each redraw. */
  private wireVersion() {
    this.el.querySelector('.ver')?.addEventListener('click', () => {
      sfx.click();
      showNotes(this.el);
    });
  }

  /** Wires the button that opens the save transfer window; called after each redraw. */
  private wireTransfer() {
    this.el.querySelector('[data-transfer]')?.addEventListener('click', () => {
      sfx.click();
      showTransfer(this.el, () => this.onImported());
    });
  }

  hide() {
    this.el.style.display = 'none';
    this.preview?.stop();
  }

  private head() {
    return `<div class="logo"><h1>Realmfall</h1><p>Three realms. Seven keeps. One frontier.</p></div>`;
  }

  private list(chars: CharSave[]) {
    this.preview?.stop();
    this.el.innerHTML = `${this.head()}<div class="card-panel">
      <h2>Your heroes</h2>
      <div class="chars">${chars.map((c) => `<div class="char" data-id="${c.id}">
        <span class="crest" style="background-image:${crestUrl(c.realm)}" aria-hidden="true"></span>
        <div><b>${c.name}</b>${c.veteran ? ' <span class="vet" title="Veteran monsters">☠</span>' : ''}<br><small>Level ${c.level} ${RACES[c.race].name} ${CLASSES[c.cls].name} of ${REALM_DEFS[c.realm].name}</small></div>
        <button class="play">Play</button><button class="del" title="Delete">✕</button></div>`).join('')}</div>
      <div class="row"><button class="big ghost" data-transfer>Export / Import</button><button class="big ghost" data-new>Create a new hero</button></div>
      </div><button class="ver" title="Release notes">v${__APP_VERSION__} · release notes</button>`;
    this.el.querySelectorAll<HTMLElement>('.char').forEach((d) => {
      const c = chars.find((x) => x.id === d.dataset.id)!;
      d.querySelector('.play')!.addEventListener('click', () => { sfx.click(); this.onPlay(c); });
      d.querySelector('.del')!.addEventListener('click', () => {
        if (confirm(`Delete ${c.name} for good?`)) {
          deleteChar(c.id);
          this.show();
        }
      });
    });
    this.el.querySelector('[data-new]')!.addEventListener('click', () => { sfx.click(); this.create(); });
    this.wireTransfer();
    this.wireVersion();
  }

  /** Rebuilds the creator. Pass the field's text to keep it; omit it to offer a name for this realm. */
  private create(keep?: string) {
    const chars = loadChars();
    const rng = () => Math.random();
    const name = keep !== undefined ? keep : (this.suggestion = realmName(this.realm, rng));
    this.el.innerHTML = `${this.head()}<div class="card-panel wide creator">
      <div class="preview" style="--c:${REALM_DEFS[this.realm].color}">${homeland(this.realm)}<span class="preview-cap"></span><small class="preview-hint">Drag to turn</small></div>
      <div class="choices">
      <h2>Choose your realm</h2>
      <div class="realms">${REALM_DEFS.map((r) => `<button class="realm ${r.id === this.realm ? 'on' : ''}" data-r="${r.id}" style="--c:${r.color};--d:${r.dark}">
        <span class="crest" style="background-image:${crestUrl(r.id)}" aria-hidden="true"></span><b>${r.name}</b><small>${r.blurb}</small></button>`).join('')}</div>
      <h2>Choose your people</h2>
      <div class="races">${racesOf(this.realm).map((r) => `<button class="race ${r === this.race ? 'on' : ''} ${RACES[r].size}" data-race="${r}" style="--c:${REALM_DEFS[this.realm].color}">
        <span class="fig"></span><b>${RACES[r].name}</b><small>${RACES[r].lore}</small></button>`).join('')}</div>
      <p class="clsdesc">${RACES[this.race].desc}<br><small class="shifts">${raceShifts(this.race)}</small></p>
      <h2>Choose your calling</h2>
      <div class="classes">${classesOf(this.realm).map((c) => `<button class="cls ${c === this.cls ? 'on' : ''}" data-c="${c}"><b>${CLASSES[c].name}</b><small>${CLASSES[c].role}</small></button>`).join('')}</div>
      <p class="clsdesc">${CLASSES[this.cls].desc}</p>
      <div class="namerow"><input maxlength="14" aria-label="Name" autocomplete="off" spellcheck="false"><button class="dice" title="Another name">⟳</button></div>
      <label class="chk vet"><input type="checkbox" data-vet ${this.veteran ? 'checked' : ''}> Veteran monsters: tougher fights, better rewards <small>(you can change this in town)</small></label>
      <div class="row">${chars.length ? '<button class="big ghost" data-back>Back</button>' : '<button class="big ghost" data-transfer>Import a save</button>'}<button class="big" data-go>Enter ${REALM_DEFS[this.realm].name}</button></div>
      </div></div><button class="ver" title="Release notes">v${__APP_VERSION__} · release notes</button>`;
    const input = this.el.querySelector<HTMLInputElement>('.namerow input')!;
    input.value = name;
    this.preview ??= new HeroPreview();
    this.el.querySelector('.preview')!.prepend(this.preview.canvas);
    const look = () => {
      this.preview!.show({ realm: this.realm, cls: this.cls, race: this.race, name: heroName(input.value) || 'Hero' });
      this.el.querySelector('.preview-cap')!.textContent = `${RACES[this.race].name} ${CLASSES[this.cls].name}`;
    };
    look();
    input.addEventListener('input', look);
    this.el.querySelectorAll<HTMLButtonElement>('.realm').forEach((b) => b.addEventListener('click', () => {
      sfx.click();
      const kept = input.value !== this.suggestion ? input.value : undefined;
      this.realm = +b.dataset.r! as RealmId;
      this.cls = classFor(this.realm, CLASSES[this.cls].arch);
      this.race = defaultRace(this.realm);
      this.create(kept);
    }));
    this.el.querySelectorAll<HTMLButtonElement>('.cls').forEach((b) => b.addEventListener('click', () => {
      sfx.click();
      this.cls = b.dataset.c as ClassId;
      this.create(input.value);
    }));
    this.el.querySelectorAll<HTMLButtonElement>('.race').forEach((b) => b.addEventListener('click', () => {
      sfx.click();
      this.race = b.dataset.race as RaceId;
      this.create(input.value);
    }));
    this.el.querySelector('.dice')!.addEventListener('click', () => {
      input.value = this.suggestion = realmName(this.realm, rng);
      look();
    });
    this.el.querySelector<HTMLInputElement>('[data-vet]')!.addEventListener('change', (ev) => { this.veteran = (ev.target as HTMLInputElement).checked; });
    this.el.querySelector('[data-back]')?.addEventListener('click', () => this.show());
    const go = () => {
      const n = heroName(input.value);
      if (!n) { input.focus(); return; }
      sfx.click();
      this.onPlay(World.newChar(n, this.realm, this.cls, Date.now(), this.race, this.veteran));
    };
    this.el.querySelector('[data-go]')!.addEventListener('click', go);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    this.wireTransfer();
    this.wireVersion();
  }
}

/** The name that would be saved. Empty when the field has nothing the game can keep. */
function heroName(raw: string): string {
  const n = raw.trim().replace(/[^A-Za-z' -]/g, '').slice(0, 14);
  return n ? n[0].toUpperCase() + n.slice(1) : '';
}

/** "+10 Strength, −8 Dexterity · Suited to Huskarl and Seer" */
function raceShifts(id: RaceId) {
  const r = RACES[id];
  const shifts = STATS.filter((s) => r.stats[s]).map((s) => `${r.stats[s]! > 0 ? '+' : '−'}${Math.abs(r.stats[s]!)} ${STAT_NAMES[s]}`);
  const suits = r.suits.map((c) => CLASSES[c].name);
  const list = suits.length > 1 ? `${suits.slice(0, -1).join(', ')} and ${suits[suits.length - 1]}` : suits[0];
  return `${shifts.length ? shifts.join(', ') : 'No strengths or weaknesses'} · Suited to ${list}`;
}

/** A modal with the release notes, over whatever is behind it. */
export function showNotes(parent: HTMLElement) {
  document.getElementById('notes')?.remove();
  const el = document.createElement('div');
  el.id = 'notes';
  el.innerHTML = `<div class="notes-box"><header><h3>Release notes</h3><button class="x" title="Close">×</button></header><div class="body">${changelogHtml()}</div></div>`;
  const close = () => { el.remove(); window.removeEventListener('keydown', onKey, true); };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  window.addEventListener('keydown', onKey, true);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  el.querySelector('.x')!.addEventListener('click', close);
  parent.appendChild(el);
}
