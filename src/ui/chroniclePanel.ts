/**
 * The Chronicle tab of the war map: the world's history, newest first, a campaign to a section, with
 * the hero's own part beside what they helped do (chronicle.ts).
 */
import { REALM_DEFS } from '../game/geo';
import { chronDay, chronRows, chronText, type ChronEntry, type ChronFilter, type ChronicleSave } from '../game/chronicle';
import { crestUrl } from '../render/heraldry';

const FILTERS: { id: ChronFilter; name: string; title: string }[] = [
  { id: 'all', name: 'All', title: 'Everything written, with your part in it' },
  { id: 'war', name: 'War', title: 'Keeps and crowns taken' },
  { id: 'mine', name: 'Yours', title: 'Only what you had a hand in' },
];

export function chronicleShell() {
  return `<div class="chronicle" hidden><div class="chronfilters" role="group" aria-label="Show">${FILTERS.map((f) => `<button type="button" data-cf="${f.id}" title="${f.title}">${f.name}</button>`).join('')}</div><ol class="chronlist"></ol><p class="muted chronnote">The chronicle belongs to this world and this browser, as the war does. Starting the war afresh clears it.</p></div>`;
}

function icon(e: ChronEntry) {
  if (e.kind === 'boss') return '<span class="chronicon" aria-hidden="true">☠</span>';
  return `<span class="crest tiny" style="background-image:${crestUrl(e.realm ?? -1)}" aria-hidden="true"></span>`;
}

function when(e: ChronEntry) {
  return e.kind === 'report' ? `Report while away · heard on day ${chronDay(e)}` : `Day ${chronDay(e)}`;
}

/**
 * Draws the list for a filter, unless what it would draw is what `shown` says it drew last. Returns
 * what it drew, to pass back next time.
 */
export function fillChronicle(el: HTMLElement, book: ChronicleSave, hero: string | undefined, filter: ChronFilter, campaign: number, shown: string): string {
  const own = hero ? book.heroes[hero] ?? [] : [];
  const stamp = `${filter}|${hero}|${campaign}|${book.shared.length}:${book.shared.at(-1)?.key}|${own.length}:${own.at(-1)?.key}`;
  if (stamp === shown) return shown;
  el.querySelectorAll<HTMLButtonElement>('[data-cf]').forEach((b) => {
    b.classList.toggle('on', b.dataset.cf === filter);
    b.setAttribute('aria-pressed', String(b.dataset.cf === filter));
    if (b.dataset.cf === 'mine') b.textContent = own.length ? `Yours (${own.length})` : 'Yours';
  });
  const rows = chronRows(book, hero, filter);
  const list = el.querySelector('.chronlist')!;
  if (!rows.length) {
    list.innerHTML = `<li class="chronempty muted">${filter === 'mine'
      ? 'Nothing of yours is written yet. Help break a keep’s gate or fight its lord, or stand by it as your realm takes it; fight a Crownwarden or a world boss. What you do is written here.'
      : 'Nothing is written yet. Keeps and crowns taken and world bosses slain are written here as they happen, and keeps taken while nobody was here come in as reports.'}</li>`;
    return stamp;
  }
  const out: string[] = [];
  let at = -1;
  for (const { e, credit } of rows) {
    if (e.campaign !== at) {
      at = e.campaign;
      const won = book.shared.find((x) => x.kind === 'crown' && x.campaign === at) ?? own.find((x) => x.kind === 'crown' && x.campaign === at);
      const state = at === campaign ? 'under way' : won ? `won by ${REALM_DEFS[won.realm as number].name}` : 'ended';
      out.push(`<li class="chronsep">Campaign ${at + 1} · ${state}</li>`);
    }
    out.push(`<li class="chron ${e.kind}${credit ? ' yours' : ''}">${icon(e)}<div><small>${when(e)}</small> ${chronText(e)}${credit ? `<span class="chroncredit">${credit}</span>` : ''}</div></li>`);
  }
  list.innerHTML = out.join('');
  return stamp;
}
