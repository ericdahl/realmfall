/**
 * The Bestiary window: the creatures the hero has met, found by name, by where they were first seen
 * and by whether the hero has put one down. Words only: no creature is drawn, so opening the book
 * loads nothing.
 */
import { BOSSES } from '../game/data';
import { beastRegions, findBeasts, shownMoves, type BeastPage, type BeastQuery, type Bestiary } from '../game/bestiary';
import { escapeHtml } from './history';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const article = (s: string) => (/^[aeiou]/i.test(s) ? 'an' : 'a');

/** "Old Greyjaw", then what it is: a named grey wolf, a boss or a lieutenant. */
function kindLine(p: BeastPage): string {
  const { info } = p;
  if (info.kind === 'named') return `A named ${info.base!.name}`;
  if (info.kind === 'boss') {
    const id = info.key.slice('boss:'.length);
    return `${BOSSES[id].boss ? 'A boss' : 'A lieutenant'}, ${article(info.base!.name)} ${info.base!.name}`;
  }
  return '';
}

const killText = (n: number) => (n < 1 ? 'Not yet defeated' : n === 1 ? 'Defeated once' : `Defeated ${n.toLocaleString()} times`);

function pageHtml(p: BeastPage): string {
  const kind = kindLine(p);
  const moves = shownMoves(p.rec);
  const seen = `First seen ${p.rec.at ? `in ${escapeHtml(p.rec.at)}, ` : ''}day ${p.rec.day}`;
  return `<li class="beast${p.rec.kills > 0 ? ' won' : ''}" data-key="${escapeHtml(p.info.key)}">
    <div class="bname"><b>${escapeHtml(cap(p.info.name))}</b>${kind ? ` <small class="bkind">${escapeHtml(kind)}</small>` : ''}</div>
    <div class="bmeta">${seen} · <span class="bkills">${killText(p.rec.kills)}</span></div>
    ${moves.length ? `<ul class="bmoves">${moves.map((m) => `<li><b>${escapeHtml(m.name)}.</b> ${escapeHtml(m.note)}</li>`).join('')}</ul>` : ''}
  </li>`;
}

/** The window's controls, written once so a search keeps its place while the list changes under it. */
export function bestiaryShell(): string {
  return `<div class="beastfind">
      <input type="search" data-f="q" placeholder="Search by name" aria-label="Search the bestiary by name" maxlength="40" autocomplete="off">
      <select data-f="at" aria-label="Where first seen"></select>
      <select data-f="won" aria-label="Defeated or not">
        <option value="all">All</option><option value="won">Defeated</option><option value="not">Not yet defeated</option>
      </select>
    </div>
    <p class="beastcount muted" aria-live="polite"></p>
    <ul class="beastlist"></ul>`;
}

/** Fills the window's region list, its count and its pages for a query. Returns the query as shown (a region gone from the list is dropped). */
export function fillBestiary(el: HTMLElement, book: Bestiary, query: BeastQuery): BeastQuery {
  const regions = beastRegions(book);
  const at = regions.includes(query.at) ? query.at : '';
  const sel = el.querySelector<HTMLSelectElement>('[data-f="at"]')!;
  const opts = `<option value="">All regions</option>${regions.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}`;
  if (sel.innerHTML !== opts) sel.innerHTML = opts;
  sel.value = at;
  const shown = { ...query, at };
  const all = findBeasts(book);
  const pages = findBeasts(book, shown);
  const won = all.filter((p) => p.rec.kills > 0).length;
  const count = el.querySelector('.beastcount')!;
  const list = el.querySelector('.beastlist')!;
  if (!all.length) {
    count.textContent = '';
    list.innerHTML = '<li class="empty">You haven’t met any creatures yet. Each kind you see is written here: where you first saw it, how many you have put down, and what you have seen it do.</li>';
    return shown;
  }
  const filtered = shown.q.trim() || shown.at || shown.won !== 'all';
  count.textContent = `${all.length} ${all.length === 1 ? 'kind' : 'kinds'} met · ${won} defeated${filtered ? ` · showing ${pages.length}` : ''}`;
  list.innerHTML = pages.length ? pages.map(pageHtml).join('') : '<li class="empty">Nothing you have met matches.</li>';
  return shown;
}

/** A short fingerprint of the book, so an open window redraws only when something in it changes. */
export function bestiaryStamp(book: Bestiary): string {
  let n = 0, kills = 0, moves = 0;
  for (const r of Object.values(book)) { n++; kills += r.kills; moves += r.moves?.length ?? 0; }
  return `${n}|${kills}|${moves}`;
}
