import { itemHistory } from '../game/provenance';
import { carried } from '../game/companionGear';
import { RARITY_HEX, type Item } from '../game/items';
import type { PartyMember } from '../game/types';

/** Text made safe to put in HTML, attributes included: a saved place or company name is shown as written. */
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' })[c]!);
}

/** An item's history line for a tooltip, or '' when there is nothing to say. */
export function historyHtml(it: Item) {
  const h = itemHistory(it);
  return h ? `<span class="meta history">${escapeHtml(h)}</span>` : '';
}

/** What a companion carries, one piece to a line, each with where it was won. */
export function carriedHtml(m: PartyMember) {
  return carried(m).map((it) => {
    const h = itemHistory(it);
    return `<span style="color:${RARITY_HEX[it.rarity]}">${it.name}</span>${h ? ` <small class="meta history">${escapeHtml(h)}</small>` : ''}`;
  }).join('<br>');
}
