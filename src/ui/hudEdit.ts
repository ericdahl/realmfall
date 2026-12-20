/**
 * Puts the HUD where the player chose, and the editor that lets them choose: drag a group, or pick
 * it and nudge it with the arrow keys, set one scale for the whole HUD, then Apply, Cancel or Reset.
 * The sums are in hudLayout.ts; this measures the page.
 */
import {
  DEFAULT_HUD, HUD_FOLLOWERS, HUD_GROUPS, HUD_GROUP_INFO, HUD_SCALE_MAX, HUD_SCALE_MIN, HUD_SCALE_STEP, cleanHudLayout, cleanScale,
  clampShift, fitScale, overlapText, overlaps, snapShift, toFraction, toPixels, type Box, type Guide, type HudGroup, type HudLayout, type Shift,
} from './hudLayout';

const boxOf = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
const shifted = (b: Box, s: Shift): Box => ({ left: b.left + s.x, right: b.right + s.x, top: b.top + s.y, bottom: b.bottom + s.y });

/** Where a group sits with no shift: its box as drawn now, less the shift it has. Null while it isn't shown. */
function baseBox(el: HTMLElement): Box | null {
  const prev = el.style.translate;
  el.style.translate = '';
  const r = el.getBoundingClientRect();
  el.style.translate = prev;
  return r.width > 0 && r.height > 0 ? boxOf(r) : null;
}

const ZERO: Shift = { x: 0, y: 0 };

/** The party sits just under the player frame as drawn, at the HUD's size (before either is moved). */
export function placeParty(root: HTMLElement) {
  const pf = root.querySelector<HTMLElement>('#pframe'), box = root.querySelector<HTMLElement>('#party');
  if (!pf || !box) return;
  const scale = parseFloat(root.style.getPropertyValue('--hud-scale')) || 1;
  const top = `${pf.offsetTop + pf.offsetHeight * scale + 6}px`;
  if (box.style.top !== top) box.style.top = top;
}

/** Moves an element by a shift kept on screen; returns the shift drawn. */
function shiftTo(el: HTMLElement, want: Shift, vw: number, vh: number): Shift {
  if (!want.x && !want.y) {
    el.style.translate = '';
    return ZERO;
  }
  const base = baseBox(el);
  // not shown just now: it takes the shift as asked, and is kept on screen once it shows
  const s = base ? clampShift(base, want, vw, vh) : { x: Math.round(want.x), y: Math.round(want.y) };
  el.style.translate = `${s.x}px ${s.y}px`;
  return s;
}

/**
 * Scales the HUD and moves each group to its place, kept on screen. Returns each group's shift in
 * pixels as drawn, its leader's included.
 */
export function applyHudLayout(root: HTMLElement, layout: HudLayout): Record<HudGroup, Shift> {
  const vw = window.innerWidth, vh = window.innerHeight;
  // each shown group's size at 100%, from its size as drawn now
  const drawn = parseFloat(root.style.getPropertyValue('--hud-scale')) || 1;
  const sizes: { w: number; h: number }[] = [];
  for (const g of HUD_GROUPS) {
    const r = root.querySelector<HTMLElement>(HUD_GROUP_INFO[g].sel)?.getBoundingClientRect();
    if (r && r.width && r.height) sizes.push({ w: r.width / drawn, h: r.height / drawn });
  }
  const scale = String(fitScale(layout.scale, sizes, vw, vh));
  if (root.style.getPropertyValue('--hud-scale') !== scale) root.style.setProperty('--hud-scale', scale);
  placeParty(root);
  const out = {} as Record<HudGroup, Shift>;
  for (const g of HUD_GROUPS) {
    const el = root.querySelector<HTMLElement>(HUD_GROUP_INFO[g].sel);
    const lead = HUD_GROUP_INFO[g].follows ? out[HUD_GROUP_INFO[g].follows!] ?? ZERO : ZERO;
    const own = toPixels(layout.offsets[g], vw, vh);
    out[g] = el ? shiftTo(el, { x: lead.x + own.x, y: lead.y + own.y }, vw, vh) : ZERO;
  }
  for (const f of HUD_FOLLOWERS) {
    const el = root.querySelector<HTMLElement>(f.sel);
    if (el) shiftTo(el, out[f.follows], vw, vh);
  }
  return out;
}

/** The HUD editor: a sheet over the game with a handle on each group, and its own small toolbar. */
export class HudEditor {
  private sheet: HTMLElement;
  private draft: HudLayout;
  private handles = new Map<HudGroup, HTMLElement>();
  private guides: HTMLElement;
  private picked: HudGroup | null = null;
  /** each group's shift as last drawn */
  private shown = {} as Record<HudGroup, Shift>;
  private dragging: { g: HudGroup; from: Shift; at: { x: number; y: number }; id: number } | null = null;
  private readonly onResize = () => this.redraw();
  /** the groups change size as the game goes on (the party follows the frame's size, a companion joins): the handles keep up */
  private readonly ticker = window.setInterval(() => { if (!this.dragging) this.redraw(); }, 250);
  /** Esc leaves as it was, Enter keeps it (a focused button does its own thing); the game hears neither */
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.finish(false); }
    else if (e.key === 'Enter') {
      const t = e.target as HTMLElement | null;
      if (t?.tagName === 'BUTTON' && !t.classList.contains('hehandle')) return;
      e.preventDefault(); e.stopImmediatePropagation(); this.finish(true);
    }
  };

  constructor(
    private root: HTMLElement,
    private saved: HudLayout,
    /** called once, with the layout to keep, or null for none: Cancel */
    private done: (layout: HudLayout | null) => void,
  ) {
    this.draft = cleanHudLayout(saved);
    root.classList.add('editing');
    const sheet = document.createElement('div');
    sheet.id = 'hudedit';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Edit the HUD');
    sheet.innerHTML = `
      <div class="guides"></div>
      <div class="hebar">
        <h3>Edit HUD</h3>
        <p>Drag a frame, or pick one and move it with the arrow keys (Shift for bigger steps). Edges and centres snap.</p>
        <label class="rng">Size <input type="range" min="${HUD_SCALE_MIN * 100}" max="${HUD_SCALE_MAX * 100}" step="${HUD_SCALE_STEP * 100}" data-h="scale" aria-valuetext=""><output></output></label>
        <p class="fitnote" aria-live="polite"></p>
        <p class="overnote" aria-live="polite"></p>
        <div class="hebtns"><button data-h="reset" title="Put everything back where it starts, at 100%">Reset</button><button data-h="cancel" title="Leave as it was (Esc)">Cancel</button><button data-h="apply" class="go" title="Keep this layout (Enter)">Apply</button></div>
      </div>`;
    this.sheet = sheet;
    this.guides = sheet.querySelector('.guides')!;
    for (const g of HUD_GROUPS) {
      const h = document.createElement('button');
      h.className = 'hehandle';
      h.dataset.g = g;
      h.textContent = HUD_GROUP_INFO[g].name;
      h.setAttribute('aria-label', `${HUD_GROUP_INFO[g].name}: drag, or use the arrow keys to move it`);
      h.addEventListener('pointerdown', (e) => this.grab(g, e));
      h.addEventListener('focus', () => this.pick(g));
      h.addEventListener('keydown', (e) => this.nudge(g, e));
      sheet.insertBefore(h, sheet.querySelector('.hebar'));
      this.handles.set(g, h);
    }
    sheet.addEventListener('pointermove', (e) => this.drag(e));
    sheet.addEventListener('pointerup', (e) => this.drop(e));
    sheet.addEventListener('pointercancel', (e) => this.drop(e));
    const range = sheet.querySelector<HTMLInputElement>('[data-h="scale"]')!;
    range.addEventListener('input', () => {
      this.draft.scale = cleanScale(+range.value / 100);
      this.redraw();
    });
    sheet.querySelector('[data-h="reset"]')!.addEventListener('click', () => { this.draft = cleanHudLayout(DEFAULT_HUD); this.redraw(); });
    sheet.querySelector('[data-h="cancel"]')!.addEventListener('click', () => this.finish(false));
    sheet.querySelector('[data-h="apply"]')!.addEventListener('click', () => this.finish(true));
    (root.parentElement ?? document.body).appendChild(sheet);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKey, true);
    this.redraw();
    sheet.querySelector<HTMLElement>('[data-h="apply"]')!.focus();
  }

  /** The layout as it stands in the editor. */
  get layout(): HudLayout { return cleanHudLayout(this.draft); }

  /** Moves the HUD to the draft, and each handle over its group. */
  private redraw(guides: Guide[] = []) {
    this.shown = applyHudLayout(this.root, this.draft);
    const boxes: Partial<Record<HudGroup, Box>> = {};
    for (const g of HUD_GROUPS) {
      const h = this.handles.get(g)!;
      const el = this.root.querySelector<HTMLElement>(HUD_GROUP_INFO[g].sel);
      const r = el?.getBoundingClientRect();
      if (!r || !r.width || !r.height) { h.hidden = true; continue; }
      h.hidden = false;
      boxes[g] = boxOf(r);
      Object.assign(h.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      h.classList.toggle('on', this.picked === g);
    }
    // groups on top of each other are marked, and named under the size, so a hidden button isn't a surprise
    const clash = overlaps(boxes);
    for (const [g, h] of this.handles) h.classList.toggle('clash', clash.some((p) => p.includes(g)));
    const over = this.sheet.querySelector<HTMLElement>('.hebar .overnote')!;
    const said = overlapText(clash);
    if (over.textContent !== said) over.textContent = said;
    const range = this.sheet.querySelector<HTMLInputElement>('[data-h="scale"]')!;
    const pct = Math.round(this.draft.scale * 100);
    // the size drawn, when this window is too small for the size chosen
    const fits = Math.round((parseFloat(this.root.style.getPropertyValue('--hud-scale')) || 1) * 100);
    range.value = String(pct);
    range.setAttribute('aria-valuetext', fits < pct ? `${pct}%, shown at ${fits}% to fit the window` : `${pct}%`);
    this.sheet.querySelector('.hebar output')!.textContent = `${pct}%`;
    const note = this.sheet.querySelector<HTMLElement>('.hebar .fitnote')!;
    note.textContent = fits < pct ? `Shown at ${fits}% to fit this window` : '';
    this.guides.innerHTML = guides.map((l) => `<i class="${l.axis}" style="${l.axis === 'x' ? 'left' : 'top'}:${Math.round(l.at)}px"></i>`).join('');
  }

  private pick(g: HudGroup) {
    this.picked = g;
    for (const [k, h] of this.handles) h.classList.toggle('on', k === g);
  }

  /** The shift its leader gives a group that follows one. */
  private lead(g: HudGroup): Shift {
    const f = HUD_GROUP_INFO[g].follows;
    return f ? this.shown[f] ?? ZERO : ZERO;
  }

  /** The group's whole shift in pixels as drawn, its leader's included, and where it sits with none. */
  private shiftOf(g: HudGroup): { base: Box; shift: Shift } | null {
    const el = this.root.querySelector<HTMLElement>(HUD_GROUP_INFO[g].sel);
    const base = el && baseBox(el);
    if (!base) return null;
    return { base, shift: this.shown[g] ?? ZERO };
  }

  /** Sets a group's shift, in pixels, kept on screen; snapped to the guides when `snap`. */
  private place(g: HudGroup, want: Shift, snap: boolean) {
    const at = this.shiftOf(g);
    if (!at) return;
    const vw = window.innerWidth, vh = window.innerHeight;
    let guides: Guide[] = [];
    if (snap) {
      const others: Box[] = [];
      for (const o of HUD_GROUPS) {
        // (a group that goes with this one is no place to snap it to)
        if (o === g || HUD_GROUP_INFO[o].follows === g) continue;
        const r = this.root.querySelector<HTMLElement>(HUD_GROUP_INFO[o].sel)?.getBoundingClientRect();
        if (r && r.width && r.height) others.push(boxOf(r));
      }
      const snapped = snapShift(at.base, want, others, vw, vh);
      want = snapped.shift;
      guides = snapped.guides;
    }
    const s = clampShift(at.base, want, vw, vh);
    // a guide only shows where the group actually sits on it
    const box = shifted(at.base, s);
    guides = guides.filter((l) => l.axis === 'x' ? [box.left, box.right, (box.left + box.right) / 2].some((v) => Math.abs(v - l.at) < 1) : [box.top, box.bottom, (box.top + box.bottom) / 2].some((v) => Math.abs(v - l.at) < 1));
    // a follower keeps only its own part of the move
    const lead = this.lead(g), own = { x: s.x - lead.x, y: s.y - lead.y };
    if (own.x || own.y) this.draft.offsets[g] = toFraction(own, vw, vh);
    else delete this.draft.offsets[g];
    this.redraw(guides);
  }

  private grab(g: HudGroup, e: PointerEvent) {
    if (e.button !== 0) return;
    const at = this.shiftOf(g);
    if (!at) return;
    e.preventDefault();
    this.pick(g);
    this.handles.get(g)!.focus({ preventScroll: true });
    this.dragging = { g, from: at.shift, at: { x: e.clientX, y: e.clientY }, id: e.pointerId };
    try { this.sheet.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
  }

  private drag(e: PointerEvent) {
    const d = this.dragging;
    if (!d || e.pointerId !== d.id) return;
    this.place(d.g, { x: d.from.x + e.clientX - d.at.x, y: d.from.y + e.clientY - d.at.y }, !e.altKey);
  }

  private drop(e: PointerEvent) {
    if (!this.dragging || e.pointerId !== this.dragging.id) return;
    this.dragging = null;
    this.redraw();
  }

  private nudge(g: HudGroup, e: KeyboardEvent) {
    const step = e.shiftKey ? 10 : 1;
    const d = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const at = this.shiftOf(g);
    if (!at) return;
    this.place(g, { x: at.shift.x + d[0], y: at.shift.y + d[1] }, false);
  }

  private finish(keep: boolean) {
    if (!this.sheet.isConnected) return;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKey, true);
    window.clearInterval(this.ticker);
    this.sheet.remove();
    this.root.classList.remove('editing');
    const layout = keep ? this.layout : null;
    applyHudLayout(this.root, layout ?? this.saved);
    this.done(layout);
  }

  /** Leaves the editor as Cancel does. */
  cancel() { this.finish(false); }
}
