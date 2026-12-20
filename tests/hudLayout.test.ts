import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HUD, HUD_MARGIN, SNAP_GAP, clampShift, cleanHudLayout, cleanScale, fitScale, isDefaultHud, overlapText, overlaps, snapShift, toFraction, toPixels,
} from '../src/ui/hudLayout';

describe('HUD layout', () => {
  it('reads a saved layout safely, and anything broken as the HUD starts', () => {
    expect(cleanHudLayout(undefined)).toEqual(DEFAULT_HUD);
    expect(cleanHudLayout('big')).toEqual(DEFAULT_HUD);
    expect(cleanHudLayout({ scale: 'huge', offsets: 7 })).toEqual(DEFAULT_HUD);
    expect(cleanHudLayout({
      scale: 1.23,
      offsets: {
        player: { x: 0.1, y: -0.05 },
        target: { x: NaN, y: 0 },
        party: { x: 4, y: -9 },
        chat: { x: 0, y: 0 },
        minimap: 'here',
        hotbar: { x: 0.2 },
        nonsense: { x: 0.3, y: 0.3 },
      },
    })).toEqual({ scale: 1.25, offsets: { player: { x: 0.1, y: -0.05 }, party: { x: 1, y: -1 } } });
  });

  it('keeps the size on the slider’s steps, from 80% to 150%', () => {
    expect(cleanScale(0.5)).toBe(0.8);
    expect(cleanScale(3)).toBe(1.5);
    expect(cleanScale(1.12)).toBe(1.1);
    expect(cleanScale(Infinity)).toBe(1);
    expect(isDefaultHud({ scale: 1, offsets: { chat: { x: 0, y: 0 } } })).toBe(true);
    expect(isDefaultHud({ scale: 1.05, offsets: {} })).toBe(false);
  });

  it('a moved group stays inside the window, whatever it is asked', () => {
    const base = { left: 12, top: 12, right: 262, bottom: 112 }, vw = 1280, vh = 800;
    expect(clampShift(base, { x: 100, y: 50 }, vw, vh)).toEqual({ x: 100, y: 50 });
    expect(clampShift(base, { x: -500, y: -500 }, vw, vh)).toEqual({ x: HUD_MARGIN - 12, y: HUD_MARGIN - 12 });
    expect(clampShift(base, { x: 5000, y: 5000 }, vw, vh)).toEqual({ x: vw - HUD_MARGIN - 262, y: vh - HUD_MARGIN - 112 });
    // after the window shrinks, the same place is pulled back in
    const small = clampShift(base, toPixels({ x: 0.7, y: 0.7 }, vw, vh), 640, 480);
    expect(base.right + small.x).toBeLessThanOrEqual(640 - HUD_MARGIN);
    expect(base.bottom + small.y).toBeLessThanOrEqual(480 - HUD_MARGIN);
    // too big to fit: its top left corner stays on screen
    expect(clampShift({ left: 0, top: 0, right: 900, bottom: 700 }, { x: 300, y: 300 }, 640, 480)).toEqual({ x: HUD_MARGIN, y: HUD_MARGIN });
  });

  it('keeps an offset as a share of the window, so it follows a resize', () => {
    expect(toFraction({ x: 128, y: -80 }, 1280, 800)).toEqual({ x: 0.1, y: -0.1 });
    expect(toPixels({ x: 0.1, y: -0.1 }, 1920, 1080)).toEqual({ x: 192, y: -108 });
    expect(toPixels(undefined, 1920, 1080)).toEqual({ x: 0, y: 0 });
  });

  it('snaps an edge or a centre to the window and the other groups when close', () => {
    const base = { left: 100, top: 100, right: 300, bottom: 200 }, vw = 1280, vh = 800;
    // the left edge within a few pixels of the usual gap from the window's edge
    const left = snapShift(base, { x: -84, y: 0 }, [], vw, vh);
    expect(left.shift.x).toBe(SNAP_GAP - 100);
    expect(left.guides).toContainEqual({ axis: 'x', at: SNAP_GAP });
    // the centre onto the window's centre
    const mid = snapShift(base, { x: 437, y: 0 }, [], vw, vh);
    expect(mid.shift.x).toBe(440);
    // the top onto another group's bottom
    const other = { left: 600, top: 20, right: 800, bottom: 260 };
    const under = snapShift(base, { x: 0, y: 157 }, [other], vw, vh);
    expect(under.shift.y).toBe(160);
    expect(under.guides).toContainEqual({ axis: 'y', at: 260 });
    // too far from anything: as asked, with no guide
    const free = snapShift(base, { x: 360, y: 77 }, [other], vw, vh);
    expect(free).toEqual({ shift: { x: 360, y: 77 }, guides: [] });
  });

  it('draws a big HUD only as big as fits the window, and never shrinks it below 100% for that', () => {
    const hotbar = { w: 590, h: 80 }, map = { w: 200, h: 250 };
    expect(fitScale(1.5, [hotbar, map], 1920, 1080)).toBe(1.5);
    // 640 wide: 1.2 × 590 would not fit
    expect(fitScale(1.2, [hotbar, map], 640, 480)).toBe(1.07);
    // a window too small even at 100% keeps 100%, and a smaller choice stands
    expect(fitScale(1.2, [hotbar, map], 400, 300)).toBe(1);
    expect(fitScale(0.8, [hotbar, map], 400, 300)).toBe(0.8);
    expect(fitScale(1.3, [], 640, 480)).toBe(1.3);
  });

  it('names the groups drawn on top of each other, but not ones that only touch', () => {
    const chat = { left: 12, top: 540, right: 384, bottom: 788 };
    const hotbar = { left: 258, top: 690, right: 1022, bottom: 790 };
    const buttons = { left: 1004, top: 720, right: 1270, bottom: 790 };
    const map = { left: 1030, top: 12, right: 1268, bottom: 250 };
    expect(overlaps({ chat, hotbar, buttons, minimap: map })).toEqual([['chat', 'hotbar'], ['hotbar', 'buttons']]);
    // side by side, or crossing by a pixel or two, is no overlap
    expect(overlaps({ chat: { ...chat, right: 258 }, hotbar, buttons: { ...buttons, left: 1020 }, minimap: map })).toEqual([]);
    expect(overlapText([])).toBe('');
    expect(overlapText([['chat', 'hotbar'], ['hotbar', 'buttons']])).toBe('On top of each other: Chat and Hotbar, Hotbar and Buttons. Drag them apart, or make the HUD smaller.');
  });
});
