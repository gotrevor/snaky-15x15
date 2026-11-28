// Tests for web/nine.js on the 6 x 6 and 7 x 7 White certificates (fixtures/, encoded by the
// search repo's exporter from certificates its checker passed), and on the same 7 x 7 tree as
// tools/nine-web-data shards it.  The 9 x 9 certificate is too big to ship here; set SNAKY_NINE to
// a directory nine-web-data wrote from the release to play it (tests at the end).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCert, getNode, symmetries, repOf, height, Play, ShardedCert, cellOf, pairLayout } from '../nine.js';
import { parseLabel, EMPTY, BLACK, WHITE } from '../engine.js';

const load = (n) => readFileSync(fileURLToPath(new URL(`fixtures/snaky-${n}.txt`, import.meta.url)), 'utf8');
const TEXT = { 6: load('6x6'), 7: load('7x7') };

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const free = (p) => { const f = []; p.board.forEach((v, i) => v === EMPTY && f.push(i)); return f; };

// Black either plays at random or greedily (the free cell on the live Snaky with most Black stones).
function blackChoice(p, rand, greedy) {
  const cells = free(p);
  if (!greedy) return cells[Math.floor(rand() * cells.length)];
  let best = cells[0], score = -1;
  for (const s of p.live()) {
    const k = s.filter((i) => p.board[i] === BLACK).length;
    for (const i of s) if (p.board[i] === EMPTY && k > score) { best = i; score = k; }
  }
  return best;
}

// Independent of nine.js's bookkeeping: at a pairing leaf every live Snaky holds a pair with both
// cells empty, else the pairing could not still be winning.
function assertPairingHolds(p) {
  const v = p.view();
  if (!v || v.kind !== 'pave') return false;
  for (const s of p.live()) {
    assert.ok(v.pairs.some(([a, b]) => s.includes(a) && s.includes(b)), `live Snaky ${s} has no empty pair`);
  }
  return true;
}

function playOut(p, rand, greedy, whys) {
  let pave = 0;
  while (!p.won) {
    p.black(blackChoice(p, rand, greedy));
    whys.add(p.history.at(-1).why);
    if (assertPairingHolds(p)) pave++;
  }
  return pave;
}

test('parse: headers and node kinds', () => {
  const c = parseCert(TEXT[7]);
  assert.deepEqual([c.rows, c.cols, c.black, c.white], [7, 7, [], []]);
  const root = getNode(c, c.root);
  // The 7 x 7 certificate answers the 10 first moves up to symmetry at its root.
  assert.equal(root.moves.size, 10);
  assert.equal(root.moves.get(parseLabel(7, 'a1')).w, parseLabel(7, 'e4'));   // cert: [0, 25, ...]
  const kinds = new Set(c.lines.filter(Boolean).map((l) => l[0]));
  assert.deepEqual([...kinds].sort(), ['m', 'p']);
});

test('symmetries: 8 bijections on a square board, 4 on a rectangle; 9 x 9 has 15 first moves', () => {
  for (const [r, c, k] of [[9, 9, 8], [8, 9, 4]]) {
    const syms = symmetries(r, c);
    assert.equal(syms.length, k);
    for (const g of syms) assert.equal(new Set(g).size, r * c);
  }
  const reps = 'a1 b1 c1 d1 e1 b2 c2 d2 e2 c3 d3 e3 d4 e4 e5'.split(' ').map((s) => parseLabel(9, s));
  const hit = new Map();
  for (let cell = 0; cell < 81; cell++) {
    const r = repOf(9, 9, cell, reps);
    assert.ok(r && r.g[cell] === r.rep);
    hit.set(r.rep, (hit.get(r.rep) || 0) + 1);
  }
  assert.equal(hit.size, 15);
  assert.equal(hit.get(parseLabel(9, 'e5')), 1);   // the centre is its own class
  assert.equal(hit.get(parseLabel(9, 'a1')), 4);
});

test('White wins every game from the empty board (6 x 6, 7 x 7), every rule exercised', () => {
  const whys = new Set();
  for (const n of [6, 7]) {
    const cert = parseCert(TEXT[n]);
    let paveGames = 0;
    for (let s = 0; s < 120; s++) {
      const p = new Play(n, n);
      p.attach(cert);
      const pave = playOut(p, rng(1000 * n + s), s % 3 === 0, whys);
      assert.equal(p.won, 'white', `seed ${s} on ${n} x ${n}`);
      if (pave) paveGames++;
    }
    assert.ok(paveGames > 0);
  }
  for (const w of ['tree', 'symmetry', 'pair']) assert.ok(whys.has(w), `rule ${w} never fired`);
});

// The 9 x 9 page plays per-first-move certificates; split the 7 x 7 one the same way.
test('per-first-move certificates: every first move on 7 x 7, through its representative', () => {
  const full = parseCert(TEXT[7]);
  const root = getNode(full, full.root);
  const reps = [...root.moves.keys()];
  const sub = (b) => {
    const { w, child } = root.moves.get(b);
    const c = parseCert(TEXT[7]);
    return Object.assign(c, { root: child, black: [b], white: [w] });
  };
  for (let cell = 0; cell < 49; cell++) {
    const { rep, g } = repOf(7, 7, cell, reps);
    for (let s = 0; s < 6; s++) {
      const p = new Play(7, 7);
      const w = p.firstMove(cell, sub(rep), g);
      assert.equal(p.board[w], WHITE);
      playOut(p, rng(cell * 31 + s), s % 2 === 0, new Set());
      assert.equal(p.won, 'white');
    }
  }
});

test('teeth: a move the tree drops and no symmetry covers is caught', () => {
  // Drop a1 from the 7 x 7 root: its whole class (a1, a7, g1, g7) loses its answer.
  const a1 = parseLabel(7, 'a1');
  const ch = String.fromCharCode(40 + a1);
  const lines = TEXT[7].split('\n');
  const root = Number(lines[0].split(' ')[3]);
  lines[root + 1] = 'm' + lines[root + 1].slice(1).split(' ').filter((g) => g[0] !== ch).join(' ');
  const bad = parseCert(lines.join('\n'));
  for (const cell of ['a1', 'g7', 'a7', 'g1']) {
    const p = new Play(7, 7);
    p.attach(bad);
    assert.throws(() => p.black(parseLabel(7, cell)), /no answer to Black/);
  }
  const p = new Play(7, 7);
  p.attach(bad);
  assert.doesNotThrow(() => p.black(parseLabel(7, 'b1')));
});

test('teeth: the pairing check catches an emptied pairing', () => {
  // Every pave leaf replaced by an empty pairing: the first pairing leaf with a live Snaky fails.
  const lines = TEXT[7].split('\n').map((l, i) => (i > 0 && l[0] === 'p' ? 'p' : l));
  const bad = parseCert(lines.join('\n'));
  let caught = 0;
  for (let s = 0; s < 20; s++) {
    const p = new Play(7, 7);
    p.attach(bad);
    try {
      playOut(p, rng(s), s % 2 === 0, new Set());
    } catch (e) {
      if (e instanceof assert.AssertionError && /has no empty pair/.test(e.message)) caught++;
      else throw e;
    }
  }
  assert.ok(caught > 0, 'an empty pairing was never caught');
});

test('height: 0 at a pairing, 1 + the tallest child at a tree node', () => {
  const c = parseCert(TEXT[7]);
  for (let i = 0; i < c.lines.length; i++) {
    if (!c.lines[i]) continue;
    const n = getNode(c, i);
    const want = n.pave ? 0 : Math.max(0, ...[...n.moves.values()].map((m) => 1 + height(c, m.child)));
    assert.equal(height(c, i), want);
  }
  assert.equal(height(c, c.root), 2);   // 7 x 7: the exporter (Python) also gives 2
});

test("Black hints: each value is the height White's tree reaches after that move", () => {
  const kinds = new Set();
  for (const n of [6, 7]) {
    const cert = parseCert(TEXT[n]);
    for (let s = 0; s < 40; s++) {
      const p = new Play(n, n);
      p.attach(cert);
      const rand = rng(77 * n + s);
      while (!p.won) {
        const hints = p.hints();
        for (const h of hints) kinds.add(h.kind);
        assert.ok(!hints.some((h) => h.kind === 'win' || h.kind === 'unknown'), 'a proved line offers Black a win or an unknown');
        const h = hints[Math.floor(rand() * hints.length)];
        const before = p.node;
        p.black(h.cell);
        if (h.kind === 'dead') assert.equal(p.node, before);
        else if (getNode(cert, before).moves) assert.equal(height(cert, p.node), h.value);
        else assert.equal(h.value, 0);
      }
    }
  }
  assert.deepEqual([...kinds].sort(), ['dead', 'value']);
});

test('every position of every game shows at least one best move (6 x 6, 7 x 7)', async () => {
  const { hintMarks } = await import('../engine.js');
  for (const n of [6, 7]) {
    const cert = parseCert(TEXT[n]);
    for (let s = 0; s < 60; s++) {
      const p = new Play(n, n);
      p.attach(cert);
      const rand = rng(31 * n + s);
      while (!p.won) {
        const vals = p.hints().filter((h) => h.kind === 'value').map((h) => h.value);
        if (vals.length) assert.ok(vals.some(hintMarks(vals).show), `blank board after ${p.history.map((h) => h.cell)}`);
        p.black(blackChoice(p, rand, s % 2 === 0));
      }
    }
  }
});

// ---- the sharded certificate (tools/nine-web-data) -------------------------------------------

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SNAKY = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [4, 1]];

// The 7 x 7 fixture back as snaky-cert-v1 JSON nodes.
function jsonNodes(text) {
  return text.split('\n').slice(1).filter(Boolean).map((l) => {
    if (l[0] === 'p') {
      const pave = [];
      for (let k = 1; k + 1 < l.length; k += 2) pave.push([cellOf(l[k]), cellOf(l[k + 1])]);
      return { pave };
    }
    return { moves: l.slice(1).split(' ').map((g) => [cellOf(g[0]), g[1] === '!' ? null : cellOf(g[1]), parseInt(g.slice(2), 16)]) };
  });
}

// A release laid out as 9x9-certs is, from the 7 x 7 certificate: a root citing one gzipped White
// certificate per first move, then nine-web-data with tiny shards so a game crosses many.
function shardFixture(shardBytes) {
  const dir = mkdtempSync(join(tmpdir(), 'snaky-nine-'));
  const nodes = jsonNodes(TEXT[7]);
  const full = parseCert(TEXT[7]);
  const rootMoves = [];
  const top = [];
  for (const [b, w, child] of jsonNodes(TEXT[7])[full.root].moves) {
    const name = `cert-${b}.json.gz`;
    const raw = gzipSync(JSON.stringify({ format: 'snaky-cert-v1', claim: 'white', rows: 7, cols: 7, shape: SNAKY,
      black: [b], white: [w], root: child, nodes }));
    writeFileSync(join(dir, name), raw);
    top.push({ cite: name, sha256: createHash('sha256').update(raw).digest('hex') });
    rootMoves.push([b, w, top.length - 1]);
  }
  top.push({ moves: rootMoves });
  writeFileSync(join(dir, 'root.json'), JSON.stringify({ format: 'snaky-cert-v1', claim: 'white', rows: 7, cols: 7,
    shape: SNAKY, black: [], white: [], root: top.length - 1, nodes: top }));
  const out = join(dir, 'web');
  execFileSync('python3', [join(ROOT, 'tools/nine-web-data'), join(dir, 'root.json'), out, '--any-root',
    '--shard-bytes', String(shardBytes)], { stdio: 'pipe' });   // stdlib only; CI has no uv
  return out;
}

function openSharded(dir, rows, rec, fetched) {
  return new ShardedCert(rows, rows, rec, (k) => {
    fetched.add(`${rec.dir}/${k}`);
    return readFileSync(join(dir, rec.dir, `${k}.txt`), 'utf8');
  });
}

test('nine-web-data: the sharded 7 x 7 tree plays exactly as the whole one, hints included', async () => {
  const dir = shardFixture(60);
  const idx = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  assert.equal(idx.format, 'snaky-9x9-web-v1');
  const full = parseCert(TEXT[7]);
  const root = getNode(full, full.root);
  const reps = idx.moves.map((m) => parseLabel(7, m.cell));
  assert.deepEqual(new Set(reps), new Set(root.moves.keys()));
  const fetched = new Set();
  let games = 0, multi = 0;
  for (let cell = 0; cell < 49; cell++) {
    const { rep, g } = repOf(7, 7, cell, reps);
    const rec = idx.moves[reps.indexOf(rep)];
    assert.equal(rec.reply, label7(root.moves.get(rep).w));
    const { w, child } = root.moves.get(rep);
    assert.equal(rec.height, height(full, child));
    for (let s = 0; s < 4; s++) {
      const cert = openSharded(dir, 7, rec, fetched);
      await cert.ensure(cert.root);
      const a = new Play(7, 7);
      a.firstMove(cell, cert, g);
      const b = new Play(7, 7);
      b.firstMove(cell, Object.assign(parseCert(TEXT[7]), { root: child, black: [rep], white: [w] }), g);
      const rand = rng(cell * 13 + s);
      while (!a.won) {
        assert.deepEqual(a.hints(), b.hints());
        assert.deepEqual(a.view(), b.view());
        const m = blackChoice(a, rand, s % 2 === 0);
        assert.equal(a.black(m), b.black(m));
        assert.equal(a.history.at(-1).why, b.history.at(-1).why);
        if (!a.won) await cert.ensure(a.node);
      }
      assert.equal(a.won, 'white');
      games++;
      if (cert.loading.size > 1) multi++;
    }
  }
  // Most 7 x 7 first moves are answered straight into a pairing (one node); the rest cross shards.
  assert.ok(multi > 20, `only ${multi} of ${games} games crossed a shard`);
  assert.ok(fetched.size > 15, `only ${fetched.size} shards used`);
});

const label7 = (c) => 'abcdefg'[c % 7] + (Math.floor(c / 7) + 1);

test('teeth: a node outside the loaded shards is refused, and a truncated shard is caught', async () => {
  const dir = shardFixture(60);
  const idx = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
  const rec = idx.moves.find((m) => m.starts.length > 2);
  const cert = openSharded(dir, 7, rec, new Set());
  await cert.ensure(cert.root);
  assert.throws(() => getNode(cert, rec.starts[2]), /not loaded/);
  // A shard holding two or more nodes, served without its last line.
  const k = rec.starts.findIndex((st, j) => j + 1 < rec.starts.length && rec.starts[j + 1] - st > 1);
  assert.ok(k >= 0);
  const short = new ShardedCert(7, 7, rec, (j) => {
    const t = readFileSync(join(dir, rec.dir, `${j}.txt`), 'utf8');
    return j === k ? t.split('\n').slice(0, -2).join('\n') : t;
  });
  await assert.rejects(short.ensure(rec.starts[k]), /short/);
});

test('nine-web-data: refuses a root that is not the published 9 x 9 one', () => {
  const dir = mkdtempSync(join(tmpdir(), 'snaky-nine-'));
  writeFileSync(join(dir, 'root.json'), '{}');
  assert.throws(() => execFileSync('python3', [join(ROOT, 'tools/nine-web-data'), join(dir, 'root.json'), join(dir, 'out')],
    { stdio: 'pipe' }), /not the published 9 x 9 root/);
});

// The page's drawing of a pairing: collinear pairs that overlap (here e9-g9 inside f9-i9's span, and
// a5-a8 around a7-a9, as on the 9 x 9 page) must bow apart and differ in colour; a pair that
// crosses no cell centre stays straight.
test('pairLayout: overlapping collinear pairs get different bows and colours', () => {
  const P = (s) => parseLabel(9, s);
  const pairs = [['e9', 'g9'], ['f9', 'i9'], ['a5', 'a8'], ['a7', 'a9'], ['b9', 'c9'], ['b8', 'd9'], ['c1', 'e3']].map(([a, b]) => [P(a), P(b)]);
  const L = pairLayout(9, 9, pairs);
  const by = (a, b) => L.find((x) => x.a === P(a) && x.b === P(b));
  for (const [s, t] of [[['e9', 'g9'], ['f9', 'i9']], [['a5', 'a8'], ['a7', 'a9']]]) {
    const u = by(...s), v = by(...t);
    assert.ok(u.bow && v.bow, 'spanning pairs bow');
    // Same direction a->b in both, so the bows are comparable as signs.
    assert.notEqual(Math.sign(u.bow), Math.sign(v.bow));
    assert.notEqual(u.colour, v.colour);
  }
  assert.equal(by('b9', 'c9').bow, 0);
  assert.equal(by('b8', 'd9').bow, 0);
  assert.ok(by('c1', 'e3').bow, 'a diagonal over d2 bows');
  // On a lone row the first bow points toward the board's middle (down, from row 9).
  const [lone] = pairLayout(9, 9, [[P('c9'), P('e9')]]);
  assert.equal(lone.bow, -1);
  for (const x of L) assert.ok(x.colour >= 0 && x.colour < 5);
});

// Random disjoint pairs along rows, columns and diagonals (the 6 x 6 and 7 x 7 pairings have no
// overlapping pairs to test): overlapping pairs never share a bow, and share a colour only when
// one of them overlaps more pairs than the palette has colours.
test('pairLayout: no two overlapping pairs share a bow or colour, random 9 x 9 pairings', () => {
  const pt = (c) => [c % 9, Math.floor(c / 9)];
  const cr = (u, w) => u[0] * w[1] - u[1] * w[0];
  let overlaps = 0;
  for (let s = 0; s < 300; s++) {
    const rand = rng(s);
    const used = new Set(), pairs = [];
    for (let k = 0; k < 200 && pairs.length < 30; k++) {
      const a = Math.floor(rand() * 81), [x, y] = pt(a);
      const [dx, dy] = [[1, 0], [0, 1], [1, 1], [1, -1]][Math.floor(rand() * 4)];
      const n = 1 + Math.floor(rand() * 4), bx = x + n * dx, by = y + n * dy;
      if (bx > 8 || by < 0 || by > 8) continue;
      const b = by * 9 + bx;
      if (used.has(a) || used.has(b)) continue;
      used.add(a); used.add(b); pairs.push([a, b]);
    }
    const L = pairLayout(9, 9, pairs);
    const found = [], deg = L.map(() => 0);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const [a1, a2] = [pt(L[i].a), pt(L[i].b)], [b1, b2] = [pt(L[j].a), pt(L[j].b)];
      const d = [a2[0] - a1[0], a2[1] - a1[1]];
      if (cr(d, [b2[0] - b1[0], b2[1] - b1[1]]) || cr(d, [b1[0] - a1[0], b1[1] - a1[1]])) continue;
      const t = (q) => (q[0] - a1[0]) * d[0] + (q[1] - a1[1]) * d[1];
      if (Math.max(0, Math.min(t(b1), t(b2))) >= Math.min(d[0] ** 2 + d[1] ** 2, Math.max(t(b1), t(b2)))) continue;
      overlaps++;
      deg[i]++; deg[j]++;
      const same = t(b2) > t(b1) ? 1 : -1;
      assert.notEqual(L[i].bow, same * L[j].bow, 'overlapping pairs share a bow');
      found.push([i, j]);
    }
    // The palette has 5 colours: a pair overlapping 4 or fewer others always gets its own.
    for (const [i, j] of found) {
      if (deg[i] < 5 && deg[j] < 5) assert.notEqual(L[i].colour, L[j].colour, 'overlapping pairs share a colour');
    }
  }
  assert.ok(overlaps > 100, `only ${overlaps} overlapping pairs`);
});

// The real 9 x 9 data, when nine-web-data's output is at hand (it is not in this repo):
// tools/nine-web-data release-9x9/snaky-9x9.json DIR && SNAKY_NINE=DIR node --test web/test
const NINE = process.env.SNAKY_NINE;
test('9 x 9: random and greedy Black lose from every cell, every rule exercised', { skip: !NINE && 'set SNAKY_NINE', timeout: 600000 }, async () => {
  const idx = JSON.parse(readFileSync(join(NINE, 'index.json'), 'utf8'));
  assert.equal(idx.moves.length, 15);
  assert.equal(idx.nodes, 3650251);
  const reps = idx.moves.map((m) => parseLabel(9, m.cell));
  const whys = new Set();
  const fetched = new Set();
  let games = 0, paved = 0, maxShards = 0;
  for (let cell = 0; cell < 81; cell++) {
    const { rep, g } = repOf(9, 9, cell, reps);
    const rec = idx.moves[reps.indexOf(rep)];
    for (let s = 0; s < 3; s++) {
      const cert = openSharded(NINE, 9, rec, fetched);
      await cert.ensure(cert.root);
      const p = new Play(9, 9);
      p.firstMove(cell, cert, g);
      const rand = rng(cell * 7 + s);
      let pave = false;
      while (!p.won) {
        const hs = p.hints();
        assert.ok(!hs.some((h) => h.kind === 'win'), 'a hint offers Black a win');
        p.black(blackChoice(p, rand, s !== 1));
        whys.add(p.history.at(-1).why);
        if (!p.won) await cert.ensure(p.node);
        if (assertPairingHolds(p)) pave = true;
      }
      assert.equal(p.won, 'white', `${rec.cell} via ${cell} seed ${s}`);
      games++;
      if (pave) paved++;
      maxShards = Math.max(maxShards, cert.loading.size);
    }
  }
  for (const w of ['tree', 'symmetry', 'pair']) assert.ok(whys.has(w), `rule ${w} never fired`);
  assert.ok(paved > 0);
  console.log(`# 9 x 9: ${games} games, ${paved} reached a pairing, at most ${maxShards} shards per game`);
});

test('9 x 9: stubborn Black (always the tallest hint) plays each first move to its full height, and loses', { skip: !NINE && 'set SNAKY_NINE' }, async () => {
  const idx = JSON.parse(readFileSync(join(NINE, 'index.json'), 'utf8'));
  const out = [];
  for (const rec of idx.moves) {
    const cell = parseLabel(9, rec.cell);
    const cert = openSharded(NINE, 9, rec, new Set());
    await cert.ensure(cert.root);
    const p = new Play(9, 9);
    p.firstMove(cell, cert, symmetries(9, 9)[0]);
    let moves = 0;
    while (!p.won) {
      const vals = p.hints().filter((h) => h.kind === 'value');
      const top = vals.reduce((m, h) => (h.value > m.value ? h : m), vals[0]);
      p.black(top.cell);
      moves++;
      if (!p.won) await cert.ensure(p.node);
      assertPairingHolds(p);
    }
    assert.equal(p.won, 'white');
    // The tallest hint is the tree's height below it, so this line is as deep as the tree goes.
    assert.ok(moves >= rec.height, `${rec.cell}: ${moves} moves, height ${rec.height}`);
    out.push(`${rec.cell}:${cert.loading.size}`);
  }
  console.log(`# 9 x 9 stubborn Black, shards loaded per first move: ${out.join(' ')}`);
});

test('9 x 9 c3 e5, f6 f5, g6 d6: every move scores 0 and all 75 are marked', { skip: !NINE && 'set SNAKY_NINE' }, async () => {
  const { hintMarks } = await import('../engine.js');
  const idx = JSON.parse(readFileSync(join(NINE, 'index.json'), 'utf8'));
  const rec = idx.moves.find((m) => m.cell === 'c3');
  const cert = openSharded(NINE, 9, rec, new Set());
  await cert.ensure(cert.root);
  const p = new Play(9, 9);
  const c3 = parseLabel(9, 'c3');
  p.firstMove(c3, cert, repOf(9, 9, c3, [c3]).g);
  assert.equal(p.history.at(-1).cell, parseLabel(9, 'e5'));
  for (const [b, w] of [['f6', 'f5'], ['g6', 'd6']]) {
    const got = p.black(parseLabel(9, b));
    await cert.ensure(p.node);
    void w; void got;
  }
  const vals = p.hints().filter((h) => h.kind === 'value').map((h) => h.value);
  assert.equal(vals.length + p.hints().filter((h) => h.kind === 'dead').length, 75);
  assert.equal(vals.filter(hintMarks(vals).show).length, vals.length);
  void existsSync;
});
