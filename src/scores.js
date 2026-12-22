import { $ } from './util.js';
import { game, DIFF } from './state.js';

/* The high scores: the ten best runs at each difficulty, kept in this browser (localStorage).
   A run goes from "Start the shift" to the title. It has one row, with its best score, however many times a stage
   is retried. game.run is its id: the time it started. The row is saved as soon as there is a score, under the name
   that was typed last, and typing another name changes the row. */

const KEY = 'sodium-quay.scores', ROWS = 10, NAME = 10;
let book = { name: '', boards: DIFF.map(() => []) };

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME);
const byScore = (a, b) => b.score - a.score;

/* Read again before every use, as another tab may have saved. Without storage the boards last as long as the page. */
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (raw) book = { name: clean(raw.name), boards: DIFF.map((_, d) => rowsOf(raw.boards?.[d])) };
  } catch { /* storage may be unavailable, or hold something else */ }
  return book;
}

function rowsOf(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(r => r && r.score > 0 && r.id > 0)
    .map(r => ({ id: +r.id, name: clean(r.name), score: +r.score, stage: +r.stage || 1, win: !!r.win })).sort(byScore).slice(0, ROWS);
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { /* ignore */ }
}

/* Put the run on its board, or raise its row. Returns its place, from 1, and the score that stands there; or null. */
export function scoreRecord(win) {
  const { name, boards } = load(), b = boards[game.diff], stage = game.stage + 1;
  let r = b.find(o => o.id === game.run);
  if (!r && game.score <= 0) return null;
  if (!r) b.push(r = { id: game.run, name, score: 0, stage, win });
  if (game.score > r.score) Object.assign(r, { score: game.score, stage, win });
  b.sort(byScore); b.length = Math.min(b.length, ROWS);
  const i = b.indexOf(r);
  if (i < 0) return null;
  save();
  return { place: i + 1, score: r.score };
}

/* The run's place and the name field, under the figures of the tally or of game over. at: what scoreRecord returned */
export function scoreSign(under, at) {
  const f = $('signoff');
  f.hidden = !at; under.after(f);
  if (!at) return;
  $('signoffAt').textContent = 'High score ' + at.place + ' · ' + DIFF[game.diff].n + (at.score > game.score ? ' · best try ' + at.score : '');
  $('signoffName').value = load().name;
}

$('signoffName').oninput = e => {
  const { boards } = load(), r = boards[game.diff].find(o => o.id === game.run);
  book.name = clean(e.target.value); if (r) r.name = book.name;
  save();
};
// Enter: the name is saved already, so go on to the screen's main button
$('signoff').onsubmit = e => { e.preventDefault(); e.target.closest('.screen').querySelector('button.primary').focus(); };

/* Fill the "High scores" sheet with the board of one difficulty. The last run's row is lit. */
export function scoresDraw(diff) {
  const b = load().boards[diff];
  for (const o of document.querySelectorAll('.tab')) o.setAttribute('aria-pressed', +o.dataset.s === diff ? 'true' : 'false');
  $('ranks').replaceChildren(...Array.from({ length: ROWS }, (_, i) => {
    const r = b[i], li = document.createElement('li');
    const cells = r ? [i + 1, r.name || 'No name', r.win ? 'Secured' : 'Stage ' + r.stage, r.score] : [i + 1, '–', '', ''];
    for (const c of cells) { const s = document.createElement('span'); s.textContent = c; li.append(s, ' '); }
    if (!r) { li.className = 'open'; li.setAttribute('aria-hidden', 'true'); } else if (r.id === game.run) li.className = 'mine';
    return li;
  }));
  $('ranksNote').textContent = b.length ? 'Scores are kept in this browser only.' : 'No scores here yet. They are kept in this browser only.';
}
for (const b of document.querySelectorAll('.tab')) b.onclick = () => scoresDraw(+b.dataset.s);
