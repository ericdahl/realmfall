/**
 * Where the player has put the HUD, and how large: one scale for all of it, and an offset for each
 * group that can be moved, as a fraction of the window so a layout survives a resize. Pure sums, no
 * DOM: hudEdit.ts measures the page and draws the editor.
 */

export const HUD_GROUPS = ['player', 'target', 'party', 'chat', 'minimap', 'hotbar', 'buttons'] as const;
export type HudGroup = typeof HUD_GROUPS[number];

/**
 * Each group's element and its name in the editor. A group that `follows` another sits where that one's
 * move takes it, and its own offset is from there: the party stays under the player frame unless moved.
 * (Each grows from the corner it is anchored to, in style.css.)
 */
export const HUD_GROUP_INFO: Record<HudGroup, { sel: string; name: string; follows?: HudGroup }> = {
  player: { sel: '#pframe', name: 'Your frame' },
  target: { sel: '#tframe', name: 'Target' },
  party: { sel: '#party', name: 'Party', follows: 'player' },
  chat: { sel: '#log', name: 'Chat' },
  minimap: { sel: '#mm', name: 'Map' },
  hotbar: { sel: '#bottom', name: 'Hotbar' },
  buttons: { sel: '#menubar', name: 'Buttons' },
};

/** What isn't moved on its own but goes with a group: the purse over the buttons, the tracker under the map, your cast bar over the hotbar. */
export const HUD_FOLLOWERS: readonly { sel: string; follows: HudGroup }[] = [
  { sel: '#money', follows: 'buttons' },
  { sel: '#task', follows: 'minimap' },
  { sel: '#castbar', follows: 'hotbar' },
];

export const HUD_SCALE_MIN = 0.8;
export const HUD_SCALE_MAX = 1.5;
export const HUD_SCALE_STEP = 0.05;
/** How close to the window's edge a group may come, in pixels. */
export const HUD_MARGIN = 4;
/** How near an edge or a centre line must be, in pixels, for a dragged group to snap to it. */
export const SNAP_PX = 8;
/** The gap a group keeps from the window's edge when it snaps there, as the HUD has by default. */
export const SNAP_GAP = 12;

export interface Shift { x: number; y: number }
export interface HudLayout {
  /** 0.8 to 1.5 */
  scale: number;
  /** a moved group's shift from where it sits by default, as fractions of the window's width and height */
  offsets: Partial<Record<HudGroup, Shift>>;
}

export const DEFAULT_HUD: HudLayout = { scale: 1, offsets: {} };

export function isDefaultHud(l: HudLayout): boolean {
  return l.scale === 1 && HUD_GROUPS.every((g) => !l.offsets[g] || (l.offsets[g]!.x === 0 && l.offsets[g]!.y === 0));
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** A scale on the slider's steps, within its range. */
export function cleanScale(v: unknown): number {
  if (!finite(v)) return 1;
  const s = Math.round(Math.min(HUD_SCALE_MAX, Math.max(HUD_SCALE_MIN, v)) / HUD_SCALE_STEP) * HUD_SCALE_STEP;
  return Math.round(s * 100) / 100;
}

/** A saved layout made safe: an unknown or broken value falls back to where the HUD starts. */
export function cleanHudLayout(v: unknown): HudLayout {
  if (!v || typeof v !== 'object') return { scale: 1, offsets: {} };
  const o = v as { scale?: unknown; offsets?: unknown };
  const offsets: HudLayout['offsets'] = {};
  if (o.offsets && typeof o.offsets === 'object') {
    for (const g of HUD_GROUPS) {
      const s = (o.offsets as Record<string, unknown>)[g] as { x?: unknown; y?: unknown } | undefined;
      if (!s || typeof s !== 'object' || !finite(s.x) || !finite(s.y)) continue;
      const x = Math.max(-1, Math.min(1, s.x)), y = Math.max(-1, Math.min(1, s.y));
      if (x || y) offsets[g] = { x, y };
    }
  }
  return { scale: cleanScale(o.scale), offsets };
}

export interface Box { left: number; top: number; right: number; bottom: number }

/**
 * The size the HUD is drawn at: the one chosen, unless a group would then be wider or taller than the
 * window (a big HUD in a small window), when it is the largest that fits. It is never made smaller
 * than 100% for that, nor than the size chosen. `sizes` are the shown groups' sizes at 100%.
 */
export function fitScale(want: number, sizes: { w: number; h: number }[], vw: number, vh: number, margin = HUD_MARGIN): number {
  let fit = Infinity;
  for (const s of sizes) {
    if (s.w > 0) fit = Math.min(fit, (vw - 2 * margin) / s.w);
    if (s.h > 0) fit = Math.min(fit, (vh - 2 * margin) / s.h);
  }
  return Math.min(want, Math.max(Math.min(want, 1), Math.floor(fit * 100) / 100));
}

/**
 * The shift that puts a group as near `want` as the window allows: `base` is where it sits unshifted.
 * A group too big for the window keeps its top left corner on screen.
 */
export function clampShift(base: Box, want: Shift, vw: number, vh: number, margin = HUD_MARGIN): Shift {
  const fit = (lo: number, hi: number, start: number, end: number, w: number) => {
    const min = lo - start, max = hi - end;
    return min > max ? min : Math.min(max, Math.max(min, w));
  };
  return {
    x: Math.round(fit(margin, vw - margin, base.left, base.right, want.x)),
    y: Math.round(fit(margin, vh - margin, base.top, base.bottom, want.y)),
  };
}

/** A shift in pixels as the fractions a layout keeps. */
export function toFraction(s: Shift, vw: number, vh: number): Shift {
  return { x: vw > 0 ? Math.round((s.x / vw) * 1e4) / 1e4 : 0, y: vh > 0 ? Math.round((s.y / vh) * 1e4) / 1e4 : 0 };
}

export function toPixels(s: Shift | undefined, vw: number, vh: number): Shift {
  return s ? { x: s.x * vw, y: s.y * vh } : { x: 0, y: 0 };
}

export interface Guide { axis: 'x' | 'y'; at: number }

/**
 * Snaps a dragged group's edges or centre to the window's edges (less the HUD's usual gap), its centre
 * lines, and the edges and centres of the other groups, when within SNAP_PX. Returns the adjusted shift
 * and the lines it snapped to, for the editor to draw.
 */
export function snapShift(base: Box, want: Shift, others: Box[], vw: number, vh: number, px = SNAP_PX): { shift: Shift; guides: Guide[] } {
  const w = base.right - base.left, h = base.bottom - base.top;
  const xs = [SNAP_GAP, vw - SNAP_GAP, vw / 2], ys = [SNAP_GAP, vh - SNAP_GAP, vh / 2];
  for (const o of others) {
    xs.push(o.left, o.right, (o.left + o.right) / 2);
    ys.push(o.top, o.bottom, (o.top + o.bottom) / 2);
  }
  const best = (start: number, size: number, lines: number[]) => {
    let pick: { d: number; at: number } | null = null;
    for (const at of lines) {
      for (const edge of [start, start + size, start + size / 2]) {
        const d = at - edge;
        if (Math.abs(d) <= px && (!pick || Math.abs(d) < Math.abs(pick.d))) pick = { d, at };
      }
    }
    return pick;
  };
  const sx = best(base.left + want.x, w, xs), sy = best(base.top + want.y, h, ys);
  const guides: Guide[] = [];
  if (sx) guides.push({ axis: 'x', at: sx.at });
  if (sy) guides.push({ axis: 'y', at: sy.at });
  return { shift: { x: want.x + (sx?.d ?? 0), y: want.y + (sy?.d ?? 0) }, guides };
}

/** How far two groups must cross, in pixels both ways, to count as on top of each other (touching edges don't). */
export const OVERLAP_PX = 3;

/** The pairs of groups drawn on top of each other, in HUD_GROUPS order, for the editor to point out. */
export function overlaps(boxes: Partial<Record<HudGroup, Box>>, px = OVERLAP_PX): [HudGroup, HudGroup][] {
  const out: [HudGroup, HudGroup][] = [];
  for (let i = 0; i < HUD_GROUPS.length; i++) {
    const a = boxes[HUD_GROUPS[i]];
    if (!a) continue;
    for (let j = i + 1; j < HUD_GROUPS.length; j++) {
      const b = boxes[HUD_GROUPS[j]];
      if (!b) continue;
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w >= px && h >= px) out.push([HUD_GROUPS[i], HUD_GROUPS[j]]);
    }
  }
  return out;
}

/** The editor's line for groups on top of each other, or '' for none. */
export function overlapText(pairs: [HudGroup, HudGroup][]): string {
  if (!pairs.length) return '';
  const names = pairs.map(([a, b]) => `${HUD_GROUP_INFO[a].name} and ${HUD_GROUP_INFO[b].name}`);
  return `On top of each other: ${names.join(', ')}. Drag them apart, or make the HUD smaller.`;
}
