import { label, parseLabel, hintMarks, BLACK, EMPTY } from './engine.js';
import { ShardedCert, repOf, Play, pairLayout } from './nine.js';

const NS = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);
const svg = $('board');
const N = 9;
const DATA = '9x9/';

let index = null;          // index.json (tools/nine-web-data)
let byRep = new Map();     // rep cell -> first-move record
let classOf = [];          // cell -> rep cell
let play = null;
let blacks = [];           // Black's moves in the current game, for take-back
let busy = false;
let gen = 0;               // bumped by each new game, so a stale replay stops
const certs = new Map();   // rep cell -> ShardedCert

function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

// Row 1 at the bottom, coordinates in a margin on the left and bottom (as on the 15 x 15 page).
const M = 0.8;
const xy = (cell) => [cell % N, Math.floor(cell / N)];
const sx = (x) => x;
const sy = (y) => N - 1 - y;
const centre = (cell) => { const [x, y] = xy(cell); return [sx(x) + 0.5, sy(y) + 0.5]; };
const num = (n) => n.toLocaleString('en-US');

async function loadIndex() {
  try {
    const r = await fetch(DATA + 'index.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.statusText);
    index = await r.json();
    if (index.format !== 'snaky-9x9-web-v1') throw new Error(`unknown format ${index.format}`);
  } catch (e) {
    setStatus('The certificate data is not published on this site.', String(e.message || e));
    render();
    return;
  }
  const reps = index.moves.map((m) => parseLabel(N, m.cell));
  byRep = new Map(index.moves.map((m) => [parseLabel(N, m.cell), m]));
  classOf = Array.from({ length: N * N }, (_, c) => repOf(N, N, c, reps).rep);
  $('nodes').textContent = num(index.nodes);
  setStatus(FIRST, '');
  render();
}

function certFor(rep) {
  if (!certs.has(rep)) {
    const rec = byRep.get(rep);
    certs.set(rep, new ShardedCert(N, N, rec, (k) => fetch(`${DATA}${rec.dir}/${k}.txt`).then((r) => {
      if (!r.ok) throw new Error(`could not load ${rec.dir}/${k}.txt`);
      return r.text();
    })));
  }
  return certs.get(rep);
}

function drawGrid(onCell) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cell = y * N + x;
      const r = el('rect', { x: sx(x), y: sy(y), width: 1, height: 1, class: 'cell' }, svg);
      r.appendChild(document.createElementNS(NS, 'title')).textContent = label(N, cell);
      onCell(cell, r);
    }
  }
  for (let x = 0; x < N; x++) el('text', { x: sx(x) + 0.5, y: N + M / 2, class: 'coord' }, svg).textContent = String.fromCharCode(97 + x);
  for (let y = 0; y < N; y++) el('text', { x: -M / 2, y: sy(y) + 0.5, class: 'coord' }, svg).textContent = String(y + 1);
}

// White's pairing: one colour per pair, and a pair that spans other cells bows into an arc, so
// collinear pairs never merge into one line (pairLayout in nine.js picks the bows and colours).
function drawPairs(pairs) {
  const g = el('g', { 'pointer-events': 'none' }, svg);
  for (const { a, b, bow, colour } of pairLayout(N, N, pairs, PAIR_COLOURS)) {
    const [x1, y1] = centre(a), [x2, y2] = centre(b);
    const cls = `pair pc${colour}`;
    if (!bow) el('line', { x1, y1, x2, y2, class: cls }, g);
    else {
      // The bow is along a->b's left normal on the board (row 1 at the bottom); the screen's y
      // runs down, so that normal is (dy, -dx) in screen terms.
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), h = 0.5 * bow / len;
      const cx = (x1 + x2) / 2 + h * dy, cy = (y1 + y2) / 2 - h * dx;
      el('path', { d: `M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`, class: cls }, g);
    }
    for (const [cx, cy] of [[x1, y1], [x2, y2]]) el('circle', { cx, cy, r: 0.11, class: `pair-end pc${colour}` }, g);
  }
}
const PAIR_COLOURS = 5;   // .pc0 .. .pc4 in style.css

const FIRST = 'Your move: you are Black.  Pick a first move.';

async function newGame(moves = []) {
  const my = ++gen;
  play = null;
  blacks = [];
  busy = false;
  setStatus(index ? FIRST : $('status').textContent, '');
  for (const m of moves) {
    if (my !== gen || !(await blackMove(m, false))) break;
  }
  if (my === gen) render();
}

// Plays Black's move and White's answer, then loads the node White's proof is now at.  Returns
// false if the move was refused.
async function blackMove(cell, draw = true) {
  if (busy || !index) return false;
  const my = gen;
  busy = true;
  try {
    if (!play) {
      const rep = classOf[cell];
      const { g } = repOf(N, N, cell, [rep]);
      const cert = certFor(rep);
      setStatus(`Loading White's proof for ${label(N, cell)}…`, '');
      await cert.ensure(cert.root);
      if (my !== gen) return false;
      const p = new Play(N, N);
      p.firstMove(cell, cert, g);
      play = p;
    } else {
      if (play.won || play.board[cell] !== EMPTY) return false;
      play.black(cell);
      if (!play.won) await play.cert.ensure(play.node);
      if (my !== gen) return false;
    }
    blacks.push(cell);
  } catch (e) {
    setStatus(`Could not load White's proof: ${e.message || e}`, 'Try again, or start a new game.');
    if (!blacks.length) play = null;
    return false;
  } finally {
    busy = false;
  }
  describe();
  if (draw) render();
  return true;
}

const WHY = {
  tree: 'from its tree',
  symmetry: 'from its tree, through a symmetry of the position',
  pair: 'the partner of your move in its pairing',
  pass: 'anywhere: its tree passes here, so this stone is a bonus',
  irrelevant: 'anywhere: your move is in no Snaky that can still fit',
  unpaired: 'anywhere: your move is in no pair, so it threatens nothing',
  taken: 'anywhere: the cell its proof names is already taken',
};

function describe() {
  const live = play.live().length;
  const last = play.history.at(-1);
  const open = `${live} Snaky placement${live === 1 ? '' : 's'} still open to you.`;
  if (play.won === 'white') {
    setStatus('White wins: no Snaky fits anywhere now.', `White's last move ${label(N, last.cell)}.`);
    return;
  }
  if (play.won === 'black') {   // only if the published certificate were wrong
    setStatus('Black made a Snaky: the certificate is wrong.  Please report it.', '');
    return;
  }
  setStatus(`Your move.  ${open}`, `White played ${label(N, last.cell)}, ${WHY[last.why] || last.why}.`);
}

// Black hints, as the 15 x 15 page's White hints: a disc ringed green / amber / red, the big
// number the moves given up against Black's best move, the small one the most Black moves White's
// proof can still need after that move.  Which cells get a disc: hintMarks in engine.js (the best
// always; the most common value and everything worse stay unmarked).  "!" marks a Black win (only
// if the certificate were wrong), a dot a dead cell.
const lossClass = (loss) => (loss === 0 ? 'good' : loss < 3 ? 'hot' : 'bad');

function blackHints() {
  if (!play) {
    return Array.from({ length: N * N }, (_, cell) => ({ cell, kind: 'value', value: byRep.get(classOf[cell]).height }));
  }
  return play.won ? [] : play.hints();
}

function hintSummary(hints) {
  const vals = hints.filter((h) => h.kind === 'value');
  if (!vals.length) return { best: null, marks: null };
  const marks = hintMarks(vals.map((h) => h.value));
  return { best: marks.best, marks };
}

function drawHints(hints) {
  const { best, marks } = hintSummary(hints);
  const g = el('g', { 'pointer-events': 'none' }, svg);
  for (const h of hints) {
    const [cx, cy] = centre(h.cell);
    if (h.kind === 'dead') {
      el('circle', { cx, cy, r: 0.06, class: 'hint-dead' }, g);
    } else if (h.kind === 'win') {
      el('circle', { cx, cy, r: 0.42, class: 'hint-disc hint-bad' }, g);
      el('text', { x: cx, y: cy + 0.02, class: 'hint-lost' }, g).textContent = '!';
    } else if (marks.show(h.value)) {
      el('circle', { cx, cy, r: 0.42, class: `hint-disc hint-${lossClass(best - h.value)}` }, g);
      el('text', { x: cx, y: cy - 0.05, class: 'hint-loss' }, g).textContent = String(best - h.value);
      el('text', { x: cx, y: cy + 0.25, class: 'hint-left' }, g).textContent = String(h.value);
    }
  }
}

function hintText(hints) {
  const { best, marks } = hintSummary(hints);
  const view = play && play.view();
  let head;
  if (view && view.kind === 'pave') {
    head = $('pairs').checked
      ? 'White holds a pairing (the linked cells): it answers each move with its partner, so every move scores 0.  Play goes on until no Snaky fits.'
      : 'White holds a pairing: it answers each move with its partner, so every move scores 0 (green).  Play goes on until no Snaky fits.';
  } else if (best === 0) {
    head = 'Decided, not over: whatever you play next, White\'s answer reaches a pairing (linked cells, one pair in every Snaky you could still make).  Play anywhere to see it.';
  } else if (marks && marks.uniform) {
    head = `Every move scores the same (green board): White's proof needs up to ${best} more Black moves whatever you play.`;
  } else if (best !== null) {
    head = `Your best moves (green, 0) keep White's proof going for up to ${best} more Black moves.`;
  } else head = '';
  const rest = !marks || marks.hiddenLoss === null || (view && view.kind === 'pave') ? ''
    : `Every unmarked cell gives up ${marks.hiddenLoss} or more.`;
  return { head, rest, values: best !== null };
}

function render() {
  svg.setAttribute('viewBox', `${-M} 0 ${N + M} ${N + M}`);
  svg.replaceChildren();
  drawGrid((cell, r) => {
    if (index && (!play || (!play.won && play.board[cell] === EMPTY))) {
      r.classList.add('playable');
      r.addEventListener('click', () => blackMove(cell));
    }
  });
  const showHints = $('bhints').checked && index;
  const hints = showHints ? blackHints() : [];
  const view = play && play.view();
  if (play) {
    if (view && view.kind === 'pave' && $('pairs').checked) {
      drawPairs(view.pairs);
    }
    play.board.forEach((v, cell) => {
      if (v === EMPTY) return;
      const [cx, cy] = centre(cell);
      el('circle', { cx, cy, r: 0.42, class: v === BLACK ? 'stone-b' : 'stone-w', 'pointer-events': 'none' }, svg);
    });
    const last = play.history.at(-1);
    if (last) {
      const [cx, cy] = centre(last.cell);
      el('circle', { cx, cy, r: 0.18, class: 'last', 'pointer-events': 'none' }, svg);
    }
  }
  // At a drawn pairing the pairs are the answer to every move; discs would cover them.
  const paired = view && view.kind === 'pave' && $('pairs').checked;
  // When every move is a best move, a green board says it instead of a disc on every cell.
  const sum = showHints && !paired ? hintSummary(hints) : null;
  const allBest = !!(sum && sum.marks && sum.marks.uniform);
  svg.classList.toggle('allbest', allBest);
  if (showHints && !paired && !allBest) drawHints(hints);
  const t = showHints ? hintText(hints) : null;
  $('hints-help').hidden = !t || !t.values || allBest || paired;
  $('green-help').hidden = !allBest;
  $('hint-head').textContent = t ? [t.head, t.rest].filter(Boolean).join('  ') : '';
  const list = $('moves');
  list.replaceChildren();
  const h = play ? play.history : [];
  for (let i = 0; i < h.length; i += 2) {
    const li = document.createElement('li');
    const w = h[i + 1];
    li.textContent = `${label(N, h[i].cell).padEnd(4)} ${w ? label(N, w.cell) : ''}`;
    list.appendChild(li);
  }
  list.scrollTop = list.scrollHeight;
  const hash = blacks.map((c) => label(N, c)).join(',');
  history.replaceState(null, '', hash ? `#play=${hash}` : location.pathname + location.search);
}

function setStatus(a, b) { $('status').textContent = a; $('why').textContent = b; }

$('new').addEventListener('click', () => newGame());
$('undo').addEventListener('click', () => newGame(blacks.slice(0, -1)));
$('pairs').addEventListener('change', render);
$('bhints').addEventListener('change', render);

// Deep links: #play=c3,e4 starts a game with those Black moves.  Read before the first render,
// which rewrites the hash to the (empty) game.
const startHash = location.hash;

async function fromHash() {
  const h = decodeURIComponent(startHash.slice(1));
  if (!h.startsWith('play=') || !index) return;
  const ms = h.slice(5).split(',').map((s) => parseLabel(N, s)).filter((c) => c >= 0 && c < N * N);
  await newGame(ms);
}

render();
loadIndex().then(fromHash);
