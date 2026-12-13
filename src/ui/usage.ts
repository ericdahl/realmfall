import type { CharSave } from '../game/types';

declare const __APP_VERSION__: string;
declare global {
  interface Window {
    /** From ericdahl.app/beat.js (see index.html). Missing when offline, blocked or still loading. */
    beat?: { set(facts: Record<string, string | number>): void };
  }
}

/** What the anonymous usage pings say about the hero being played. Never the name: a player typed that. */
export function reportHero(c: Pick<CharSave, 'cls' | 'level'>) {
  window.beat?.set({ v: __APP_VERSION__, class: c.cls, level: c.level });
}
