import { CON_BANDS, CON_HEX, CON_ORDER, type ConColor } from '../game/data';

/** A band's mark as inline SVG, in its colour over a black outline so it reads on snow and in a dark hall alike. */
export function conSvg(c: ConColor) {
  return `<svg class="conmark" viewBox="-1.5 -1.5 19 19" aria-hidden="true"><path d="${CON_BANDS[c].mark}" fill="${CON_HEX[c]}" stroke="#000" stroke-width="2" stroke-linejoin="round" paint-order="stroke"/></svg>`;
}

/**
 * What a band means, for its tooltip and screen readers: "Dangerous: well above you: much more experience".
 * A monster far below you pays nothing; an enemy of another realm still pays a fifth of their realm points.
 */
export function conTitle(c: ConColor, mob: boolean) {
  const b = CON_BANDS[c];
  return `${b.name}: ${c === 'grey' && !mob ? 'far below you: little reward' : b.hint}`;
}

/** The legend in How to play: every band, weakest first, with its colour's name beside its own. */
export function conLegend() {
  return `<ul class="conlegend">${CON_ORDER.map((c) => `<li>${conSvg(c)}<b style="color:${CON_HEX[c]}">${CON_BANDS[c].name}</b><span>${c} · ${CON_BANDS[c].hint}</span></li>`).join('')}</ul>`;
}
