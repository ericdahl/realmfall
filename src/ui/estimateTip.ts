/** The numbers in an ability's tooltip: what it does for this hero now, and what the next point in its line would make of it. */
import { ABILITIES } from '../game/data';
import { estimateAbility, nextRank, sameEstimate, withLine, type AbilityEstimate, type Span } from '../game/estimate';
import { lineOf } from '../game/specs';
import type { Entity } from '../game/types';
import type { World } from '../game/world';

/** Who the tooltip is for. `next` adds the next rank's numbers, as the Abilities window shows them; `free` is the points to spend. */
export interface TipContext { w: World; e: Entity; next?: boolean; free?: number }

const span = (s: Span) => (s.low === s.high ? `${s.low}` : `${s.low}–${s.high}`);
/** "2.5s", "2.17s" shown as "2.2s" */
export const seconds = (n: number) => `${Math.round(n * 10) / 10}s`;

/** One line for each thing the ability does, with `fmt` drawing each number (so a preview can show old → new). */
function lines(est: AbilityEstimate, fmt: (get: (e: AbilityEstimate) => string | undefined) => string): string[] {
  const out: string[] = [];
  if (est.damage) out.push(`Hits for ${fmt((e) => e.damage && span(e.damage))}${est.each ? ' each' : ''}`);
  if (est.dot) out.push(`Then ${fmt((e) => e.dot && span(e.dot.tick))} a second for ${est.dot.ticks}s, ${fmt((e) => e.dot && span(e.dot.total))} in all`);
  if (est.heal) out.push(`Heals ${fmt((e) => e.heal && span(e.heal))}`);
  if (est.hot) out.push(`Heals ${fmt((e) => e.hot && span(e.hot.tick))} a second for ${est.hot.ticks}s, ${fmt((e) => e.hot && span(e.hot.total))} in all`);
  if (est.mez) out.push(`Holds ${fmt((e) => e.mez !== undefined ? seconds(e.mez) : undefined)}, half that on an elite`);
  return out;
}

/** What the numbers leave out, said once. */
function assumptions(est: AbilityEstimate): string {
  const said: string[] = [];
  if (est.damage) said.push('A normal hit, before the target’s armour and level; a critical hit does half again.');
  if (est.heal || est.hot) said.push('Before any overhealing.');
  return said.length ? `<small class="assume">${said.join(' ')}</small>` : '';
}

/** The estimate for a tooltip: for an ability not yet learned, as it would be at the rank that teaches it. */
export function tipEstimate(ctx: TipContext, id: string): { est: AbilityEstimate; at?: string } {
  const { w, e } = ctx;
  const ab = ABILITIES[id];
  const line = e.cls ? lineOf(e.cls, id) : undefined;
  if (line && ab && !e.abilities.includes(id) && (e.specs?.[line.id] ?? 1) < ab.level) {
    const as = { ...withLine(e, line.id, ab.level), level: Math.max(e.level, ab.level) };
    return { est: estimateAbility(w, as, id), at: `${line.name} ${ab.level}` };
  }
  return { est: estimateAbility(w, e, id) };
}

/** The tooltip's numbers block, or '' for an ability with none to give. */
export function estimateHtml(ctx: TipContext, id: string, est: AbilityEstimate, at?: string): string {
  const now = lines(est, (get) => `<b>${get(est) ?? ''}</b>`);
  if (!now.length) return '';
  let html = `<div class="est">${at ? `<small>At ${at}, as you are now:</small><br>` : ''}${now.join('<br>')}</div>`;
  if (ctx.next && !at) {
    const nr = nextRank(ctx.w, ctx.e, id);
    if (nr && 'capped' in nr) {
      // only worth saying when the line is what moves these numbers
      const lv = ctx.e.specs?.[nr.line.id] ?? 1;
      if (lv > 1 && !sameEstimate(estimateAbility(ctx.w, withLine(ctx.e, nr.line.id, lv - 1), id), est)) {
        html += `<div class="est next"><small>${nr.line.name} is at your level: it rises when you do.</small></div>`;
      }
    } else if (nr && !sameEstimate(nr.then, est)) {
      const short = ctx.free !== undefined && ctx.free < nr.cost;
      const head = `<small>Training ${nr.line.name} to ${nr.level} (${nr.cost} points${short ? `, you have ${ctx.free}` : ''}):</small>`;
      const then = lines(est, (get) => {
        const a = get(est), b = get(nr.then);
        return a === b ? `<b>${a ?? ''}</b>` : `${a ?? ''} → <b class="up">${b ?? ''}</b>`;
      });
      html += `<div class="est next">${head}<br>${then.join('<br>')}</div>`;
    }
  }
  return html + assumptions(est);
}
