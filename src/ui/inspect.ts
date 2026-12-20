import { CLASSES, RACES, type WeaponKind } from '../game/data';
import { gearLook, type GearLook } from '../game/items';
import type { CharSave } from '../game/types';
import { HeroPreview } from '../render/preview';

export interface TryOn {
  name: string;
  details: string;
  reason: string;
  look: GearLook;
  weapon?: WeaponKind;
  supported: boolean;
}

/** Owns one modal's canvas, controls and key handling. The world keeps running. */
export class Inspection {
  private readonly keys = new AbortController();
  private readonly dialog = document.createElement('dialog');
  private readonly preview = new HeroPreview(true);

  constructor(private readonly hero: CharSave, private readonly onClose: () => void, readonly candidate?: TryOn) {
    const d = this.dialog, preview = this.preview;
    d.className = 'inspect';
    d.setAttribute('aria-labelledby', 'inspect-name');
    d.innerHTML = `<header><div><h3 id="inspect-name"></h3><small>Level ${hero.level} · ${RACES[hero.race].name} ${CLASSES[hero.cls].name}</small></div>
      <button aria-label="Close inspection" title="Close (Esc)" data-view="close">×</button></header>
      <div class="inspect-stage"><span>Loading hero…</span></div>
      <footer><div class="inspect-tools">
        <button data-view="front">Front</button><button data-view="back">Back</button>
        <button aria-label="Zoom out" data-view="out">−</button><output></output><button aria-label="Zoom in" data-view="in">+</button>
        <button data-view="reset">Reset</button>
      </div><small>Drag to turn · Scroll to zoom · Arrow keys to adjust</small></footer>`;
    d.querySelector('h3')!.textContent = hero.name;
    const stage = d.querySelector('.inspect-stage')!;
    stage.prepend(preview.canvas);
    if (!preview.available) stage.querySelector('span')!.textContent = '3D preview unavailable';
    const button = (id: string) => d.querySelector<HTMLButtonElement>(`[data-view="${id}"]`)!;
    let zoom = 1;
    const setZoom = (n: number) => {
      zoom = preview.zoomTo(n);
      d.querySelector('output')!.value = Math.round(zoom * 100) + '%';
      button('out').disabled = zoom === 1;
      button('in').disabled = zoom === 2.5;
    };
    const reset = () => { preview.turnTo(0.4); setZoom(1); };
    reset();
    button('front').onclick = () => preview.turnTo(0);
    button('back').onclick = () => preview.turnTo(Math.PI);
    button('reset').onclick = reset;
    button('in').onclick = () => setZoom(zoom + 0.25);
    button('out').onclick = () => setZoom(zoom - 0.25);
    button('close').onclick = () => this.close();
    d.oncancel = ev => { ev.preventDefault(); this.close(); };
    // Tab and disabling a focused zoom button can move focus to the document.
    document.addEventListener('keydown', ev => {
      ev.stopPropagation();
      switch (ev.key) {
        case 'Escape': this.close(); break;
        case 'ArrowLeft': preview.rotate(-Math.PI / 12); break;
        case 'ArrowRight': preview.rotate(Math.PI / 12); break;
        case 'ArrowUp': case '+': case '=': setZoom(zoom + 0.25); break;
        case 'ArrowDown': case '-': setZoom(zoom - 0.25); break;
        case 'Home': reset(); break;
        default: return;
      }
      ev.preventDefault();
    }, { signal: this.keys.signal });
    preview.canvas.addEventListener('wheel', ev => {
      ev.preventDefault();
      setZoom(zoom - Math.sign(ev.deltaY) * 0.125);
    }, { passive: false });
    document.body.append(d);
    d.showModal();
    if (candidate) this.compare(candidate);
    else this.show();
  }

  private compare(item: TryOn) {
    const panel = document.createElement('section');
    panel.className = 'try-on';
    panel.innerHTML = `<div><strong></strong><small></small><small class="reason"></small></div>
      <div role="group" aria-label="Compare gear">
        <button data-view="current">Current</button><button data-view="preview">Preview</button>
      </div>`;
    panel.querySelector('strong')!.textContent = item.name;
    panel.querySelector('small')!.textContent = item.details;
    panel.querySelector('.reason')!.textContent = item.reason;
    this.dialog.querySelector('header')!.after(panel);
    const [current, preview] = panel.querySelectorAll('button');
    const select = (trying: boolean) => {
      current.setAttribute('aria-pressed', String(!trying));
      preview.setAttribute('aria-pressed', String(trying));
      const worn = this.hero.equip.weapon?.weapon;
      if (trying) this.show(item.look, item.weapon, worn);
      else this.show(gearLook(this.hero.equip), worn, item.supported ? item.weapon : undefined);
    };
    current.onclick = () => select(false);
    preview.onclick = () => select(true);
    preview.disabled = !item.supported;
    select(item.supported);
  }

  private show(look: Readonly<GearLook> = gearLook(this.hero.equip), weapon = this.hero.equip.weapon?.weapon, compareWith?: WeaponKind) {
    const { name, race, cls, realm } = this.hero;
    this.preview.dress(look);
    this.preview.show({ name, race, cls, realm, weapon, compareWith });
  }

  close() {
    if (!this.dialog.open) return;
    this.keys.abort();
    this.preview.dispose();
    this.dialog.close();
    this.dialog.remove();
    this.onClose();
  }
}
