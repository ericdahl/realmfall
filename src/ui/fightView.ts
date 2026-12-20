import { CLASSES } from '../game/data';
import { FIGHT_QUIET, type Fight, type FightLog, type FightRow } from '../game/fightLog';

/** The Last fight view in the combat log: what each of the party did in the fight that just ended. */

const n = (v: number) => Math.round(v).toLocaleString('en-US');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const times = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

export function lasted(s: number): string {
  const r = Math.max(1, Math.round(s));
  return r < 60 ? `${r} s` : `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
}

const ENDS: Record<NonNullable<Fight['how']>, string> = {
  quiet: '',
  wipe: 'The party fell.',
  travel: 'It ended when you travelled.',
  release: 'It ended when you released.',
};

/** One member's part, in words; nothing they had no hand in is listed, except what they dealt and took. */
export function rowText(r: FightRow): string {
  const out = [`dealt <b>${n(r.dealt)}</b>${r.reflected >= 0.5 ? ` (${n(r.reflected)} reflected)` : ''}`, `took <b>${n(r.taken)}</b>`];
  if (r.healed >= 0.5) out.push(`healed <b>${n(r.healed)}</b>`);
  if (r.warded >= 0.5) out.push(`wards soaked <b>${n(r.warded)}</b>`);
  if (r.saves) out.push(`a ward stopped a killing blow ${r.saves === 1 ? 'once' : `${r.saves} times`}`);
  if (r.interrupts) out.push(`broke <b>${times(r.interrupts, 'cast')}</b>`);
  if (r.turned) out.push(`turned ${times(r.turned, 'blow')}`);
  if (r.fell) out.push(r.fell === 1 ? 'fell' : `fell ${r.fell} times`);
  return out.join(' · ');
}

function rowHtml(r: FightRow): string {
  const who = r.who === 'hero' ? 'You' : esc(r.name);
  const tag = r.left ? ' <i class="left">left the company</i>' : '';
  return `<div class="fr${r.left ? ' gone' : ''}"><div class="who"><b>${who}</b> <i>${CLASSES[r.cls].name}</i>${tag}</div><div class="did">${rowText(r)}</div></div>`;
}

function fightHtml(f: Fight, partyOpen: boolean): string {
  const hero = f.rows.find((r) => r.who === 'hero');
  const party = f.rows.filter((r) => r.who !== 'hero');
  const sum = (k: 'dealt' | 'taken' | 'healed') => f.rows.reduce((s, r) => s + r[k], 0);
  const head = [`<b>${lasted((f.end ?? f.last) - f.start)}</b>`, `${times(f.defeated, 'foe')} defeated`];
  if (party.length) {
    const healed = sum('healed');
    head.push(`the party dealt ${n(sum('dealt'))}${healed >= 0.5 ? `, took ${n(sum('taken'))} and healed ${n(healed)}` : ` and took ${n(sum('taken'))}`}`);
  }
  const end = f.how ? ENDS[f.how] : '';
  let html = `<div class="fhead">${head.join(' · ')}${end ? ` <span class="end">${end}</span>` : ''}</div>`;
  if (hero) html += rowHtml(hero);
  if (party.length) {
    html += `<details class="party"${partyOpen ? ' open' : ''}><summary>Party · ${times(party.length, 'companion')}</summary>${party.map(rowHtml).join('')}</details>`;
  }
  const notes = ['Counts what landed: overkill, overhealing and misses are left out.'];
  if (f.unknown >= 0.5) notes.push(`${n(f.unknown)} of what the party took came from a wound whose maker was gone.`);
  return html + `<div class="fnote">${notes.join(' ')}</div>`;
}

/** The whole view: the last fight to end, and a word if another is under way. */
export function fightViewHtml(log: FightLog, partyOpen: boolean): string {
  const now = log.current ? `<div class="fnow">A fight is under way: its summary comes once it has been quiet for ${FIGHT_QUIET} seconds.</div>` : '';
  if (!log.last) return now || '<div class="fnote">No fight yet. When one ends, what each of the party did in it shows here.</div>';
  return now + fightHtml(log.last, partyOpen);
}
