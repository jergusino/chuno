// Chuno engine: chess + UNO. Pure game logic, no DOM. State is plain JSON.
//
// Each turn you draw a card:
//   number 0-9  -> make that many chess moves (0 = none)
//   Skip        -> opponent loses their turn, you draw again
//   Reverse     -> the board turns around: players swap armies
//   Draw Two    -> bring back up to 2 of your lost pieces (nothing lost: 2 moves)
// Normal chess legality. Each piece moves once per turn. Giving check ends
// your turn. Checkmate wins. A king in check always gets 1 move to escape.
//
// Colours ('w'/'b') are the armies on the board. Players are 'p1'/'p2';
// st.players says who controls which army (Reverse swaps them).

export const COLORS = ['red', 'yellow', 'green', 'blue'];
export const PIECE_NAME = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
export const KIND_NAME = { num: '', skip: 'Skip', reverse: 'Reverse', draw2: 'Draw Two' };

export const DEFAULT_RULES = {
  allMoves: false, // true = you must use every move the card gives
  onePiece: true, // each piece moves at most once per turn
};

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export const other = (c) => (c === 'w' ? 'b' : 'w');
export const otherPlayer = (p) => (p === 'p1' ? 'p2' : 'p1');
export const sqName = (sq) => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
export const clone = (st) => JSON.parse(JSON.stringify(st));
export const playerOf = (st, color) => st.players[color];
export const colorOf = (st, player) => (st.players.w === player ? 'w' : 'b');
export const currentPlayer = (st) => st.players[st.turn];

// ---------- random (seeded, stored in state) ----------
function rand(st) {
  st.rs = (st.rs * 16807) % 2147483647;
  return (st.rs - 1) / 2147483646;
}
function shuffle(st, a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(st) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- cards ----------
export function buildDeck() {
  const d = [];
  let id = 0;
  for (const color of COLORS) {
    d.push({ id: id++, color, kind: 'num', n: 0 });
    for (let n = 1; n <= 9; n++) for (let k = 0; k < 2; k++) d.push({ id: id++, color, kind: 'num', n });
    for (const kind of ['skip', 'reverse', 'draw2']) for (let k = 0; k < 2; k++) d.push({ id: id++, color, kind });
  }
  return d; // 100 cards, no wilds
}

export function cardName(c) {
  return c.color[0].toUpperCase() + c.color.slice(1) + ' ' + (c.kind === 'num' ? c.n : KIND_NAME[c.kind]);
}

export function effectText(c) {
  if (c.kind === 'num') return c.n === 0 ? 'No moves' : `${c.n} move${c.n === 1 ? '' : 's'}`;
  if (c.kind === 'skip') return 'Go again';
  if (c.kind === 'reverse') return 'Swap sides';
  return 'Bring back 2';
}

// ---------- board ----------
export function initialBoard() {
  const b = Array(64).fill(null);
  const back = 'rnbqkbnr';
  for (let f = 0; f < 8; f++) {
    b[f] = { t: back[f], c: 'b' };
    b[8 + f] = { t: 'p', c: 'b' };
    b[48 + f] = { t: 'p', c: 'w' };
    b[56 + f] = { t: back[f], c: 'w' };
  }
  return b;
}

const onBoard = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;

// Moves for the piece on `from`, ignoring check. Works on any {board, castle, ep}.
export function pieceMoves(pos, from) {
  const b = pos.board, p = b[from];
  if (!p) return [];
  const r = from >> 3, f = from & 7, out = [];
  const push = (to, extra) => out.push({ from, to, ...extra });

  if (p.t === 'p') {
    const dir = p.c === 'w' ? -1 : 1, start = p.c === 'w' ? 6 : 1, last = p.c === 'w' ? 0 : 7;
    const promo = (rr) => (rr === last ? { promo: 'q' } : {});
    const r1 = r + dir;
    if (onBoard(r1, f) && !b[r1 * 8 + f]) {
      push(r1 * 8 + f, promo(r1));
      const r2 = r + 2 * dir;
      if (r === start && !b[r2 * 8 + f]) push(r2 * 8 + f, { double: true });
    }
    for (const df of [-1, 1]) {
      if (!onBoard(r1, f + df)) continue;
      const to = r1 * 8 + f + df, t = b[to];
      if (t && t.c !== p.c) push(to, promo(r1));
      else if (!t && pos.ep && pos.ep.sq === to && pos.ep.c !== p.c) push(to, { ep: true });
    }
    return out;
  }

  const steps = p.t === 'n' ? KNIGHT : p.t === 'k' ? KING : null;
  if (steps) {
    for (const [dr, df] of steps) {
      if (!onBoard(r + dr, f + df)) continue;
      const to = (r + dr) * 8 + f + df;
      if (!b[to] || b[to].c !== p.c) push(to);
    }
  } else {
    const dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTHO : DIAG.concat(ORTHO);
    for (const [dr, df] of dirs) {
      let rr = r + dr, ff = f + df;
      while (onBoard(rr, ff)) {
        const to = rr * 8 + ff;
        if (b[to]) {
          if (b[to].c !== p.c) push(to);
          break;
        }
        push(to);
        rr += dr; ff += df;
      }
    }
  }

  if (p.t === 'k') {
    const home = p.c === 'w' ? 60 : 4, cr = pos.castle;
    const rook = (sq) => b[sq] && b[sq].t === 'r' && b[sq].c === p.c;
    if (from === home) {
      if (cr[p.c + 'k'] && !b[home + 1] && !b[home + 2] && rook(home + 3)) push(home + 2, { castle: 'k' });
      if (cr[p.c + 'q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && rook(home - 4)) push(home - 2, { castle: 'q' });
    }
  }
  return out;
}

// Squares a piece attacks (incl. own pieces, for defence).
export function attacks(pos, from) {
  const b = pos.board, p = b[from];
  if (!p) return [];
  const r = from >> 3, f = from & 7, out = [];
  if (p.t === 'p') {
    const dir = p.c === 'w' ? -1 : 1;
    for (const df of [-1, 1]) if (onBoard(r + dir, f + df)) out.push((r + dir) * 8 + f + df);
    return out;
  }
  const steps = p.t === 'n' ? KNIGHT : p.t === 'k' ? KING : null;
  if (steps) {
    for (const [dr, df] of steps) if (onBoard(r + dr, f + df)) out.push((r + dr) * 8 + f + df);
    return out;
  }
  const dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTHO : DIAG.concat(ORTHO);
  for (const [dr, df] of dirs) {
    let rr = r + dr, ff = f + df;
    while (onBoard(rr, ff)) {
      out.push(rr * 8 + ff);
      if (b[rr * 8 + ff]) break;
      rr += dr; ff += df;
    }
  }
  return out;
}

export function pseudoMoves(pos, color) {
  const out = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (p && p.c === color) out.push(...pieceMoves(pos, sq));
  }
  return out;
}

export function kingSq(pos, c) {
  for (let sq = 0; sq < 64; sq++) { const p = pos.board[sq]; if (p && p.t === 'k' && p.c === c) return sq; }
  return -1;
}

export function isAttacked(pos, sq, by) {
  for (let from = 0; from < 64; from++) {
    const p = pos.board[from];
    if (p && p.c === by && attacks(pos, from).includes(sq)) return true;
  }
  return false;
}

export function inCheck(pos, c) {
  const k = kingSq(pos, c);
  return k >= 0 && isAttacked(pos, k, other(c));
}

export const copyPos = (pos) => ({ board: pos.board.slice(), castle: { ...pos.castle }, ep: pos.ep });

// Legal moves: never leave your own king in check. Taking a king (left in check) is allowed.
export function legalMoves(pos, color, onlyFrom = -1) {
  const out = [], opp = other(color);
  const list = onlyFrom >= 0 ? pieceMoves(pos, onlyFrom) : pseudoMoves(pos, color);
  for (const m of list) {
    const t = pos.board[m.to];
    if (t && t.t === 'k') { out.push(m); continue; }
    if (m.castle && (inCheck(pos, color) || isAttacked(pos, (m.from + m.to) / 2, opp))) continue;
    const p2 = copyPos(pos);
    applyMove(p2, m);
    if (!inCheck(p2, color)) out.push(m);
  }
  return out;
}

// Legal moves this turn: with the onePiece rule, pieces that already moved sit out.
export function turnMoves(st, onlyFrom = -1) {
  const list = legalMoves(st, st.turn, onlyFrom);
  if (!st.rules.onePiece || !st.moved || !st.moved.length) return list;
  return list.filter((m) => !st.moved.includes(m.from));
}

// Apply a move to {board, castle, ep}. Returns the captured piece or null.
export function applyMove(pos, m) {
  const b = pos.board, p = b[m.from];
  let cap = b[m.to];
  if (m.ep) {
    const capSq = m.to + (p.c === 'w' ? 8 : -8);
    cap = b[capSq];
    b[capSq] = null;
  }
  b[m.to] = m.promo ? { t: m.promo, c: p.c } : p;
  b[m.from] = null;
  if (m.castle === 'k') { b[m.from + 1] = b[m.from + 3]; b[m.from + 3] = null; }
  if (m.castle === 'q') { b[m.from - 1] = b[m.from - 4]; b[m.from - 4] = null; }
  if (p.t === 'k') pos.castle[p.c + 'k'] = pos.castle[p.c + 'q'] = false;
  const corner = { 63: 'wk', 56: 'wq', 7: 'bk', 0: 'bq' };
  for (const sq of [m.from, m.to]) if (corner[sq]) pos.castle[corner[sq]] = false;
  pos.ep = m.double ? { sq: (m.from + m.to) / 2, c: p.c } : null;
  return cap || null;
}

export function moveText(m, piece, cap) {
  if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
  const letter = piece.t === 'p' ? '' : piece.t.toUpperCase();
  return letter + sqName(m.from) + (cap ? 'x' : '-') + sqName(m.to) + (m.promo ? '=Q' : '');
}

// ---------- bringing pieces back (+2) ----------
// Home zone: your army's first two rows. Pawns only on the pawn row.
export function reviveSquares(pos, color, t) {
  const rows = color === 'w' ? [6, 7] : [1, 0];
  const out = [];
  for (const r of rows) {
    if (t === 'p' && r !== rows[0]) continue;
    for (let f = 0; f < 8; f++) if (!pos.board[r * 8 + f]) out.push(r * 8 + f);
  }
  return out;
}

// Which lost piece types can come back now (one entry per type).
export function revivable(st) {
  const lost = st.lost[st.turn];
  return [...new Set(lost)].filter((t) => reviveSquares(st, st.turn, t).length);
}

// ---------- game ----------
// phase: 'draw' -> 'move' (number card) | 'revive' (+2) -> next turn. 'over' when done.
export function newGame(opts = {}) {
  const st = {
    rs: (opts.seed ?? Math.floor(Math.random() * 2147483645)) % 2147483646 + 1,
    rules: { ...DEFAULT_RULES, ...(opts.rules || {}) },
    board: initialBoard(),
    castle: { wk: true, wq: true, bk: true, bq: true },
    ep: null,
    players: { w: 'p1', b: 'p2' },
    lost: { w: [], b: [] }, // captured pieces of each army
    deck: [], discard: [],
    turn: 'w', phase: 'draw',
    card: null, movesLeft: 0, movesTotal: 0, reviveLeft: 0,
    winner: null, reason: '',
    lastMove: null, log: [], turnNo: 1, flips: 0,
    moved: [], // squares of pieces that already moved this turn
  };
  st.deck = shuffle(st, buildDeck());
  return st;
}

function log(st, text) {
  st.log.push({ who: currentPlayer(st), text, n: st.turnNo });
  if (st.log.length > 80) st.log.shift();
}

function takeCard(st) {
  if (!st.deck.length) {
    const top = st.discard.pop();
    st.deck = shuffle(st, st.discard);
    st.discard = top ? [top] : [];
  }
  return st.deck.pop();
}

// You can't end your turn early while your king is in check (if you can get out).
export const canEndTurn = (st) => !st.winner && (
  st.phase === 'revive' || (st.phase === 'move' && (
    !turnMoves(st).length || (!st.rules.allMoves && !inCheck(st, st.turn)))));

// Draw the top card and apply it.
export function draw(st) {
  if (st.winner || st.phase !== 'draw') throw new Error('Not time to draw');
  const card = takeCard(st);
  st.discard.push(card);
  st.card = card;
  log(st, `drew ${cardName(card)} · ${effectText(card)}`);

  if (card.kind === 'skip') return st; // opponent loses their turn: draw again

  if (card.kind === 'reverse') {
    // Board turns around: players swap armies. The army to move stays the same,
    // but it now belongs to the other player, so the turn passes.
    st.players = { w: st.players.b, b: st.players.w };
    st.flips++;
    st.turnNo++;
    return st;
  }

  // Rescue: a king in check always gets one move to get out, even on a 0 or +2.
  if (inCheck(st, st.turn) && (card.kind === 'draw2' || card.n === 0)) {
    log(st, 'in check · 1 move to escape');
    return startMoves(st, 1);
  }

  if (card.kind === 'draw2') {
    st.reviveLeft = Math.min(2, st.lost[st.turn].length);
    st.phase = 'revive';
    if (!revivable(st).length) {
      log(st, 'nothing to bring back · 2 moves instead');
      return startMoves(st, 2);
    }
    return st;
  }

  return startMoves(st, card.n);
}

function startMoves(st, n) {
  st.movesLeft = st.movesTotal = n;
  st.phase = 'move';
  st.moved = [];
  if (n === 0) return endTurn(st);
  if (!legalMoves(st, st.turn).length) {
    if (inCheck(st, st.turn)) return finish(st, playerOf(st, other(st.turn)), 'checkmate');
    return finish(st, 'draw', 'stalemate');
  }
  return st;
}

// Put one lost piece back: {t, sq}
export function revive(st, { t, sq }) {
  if (st.phase !== 'revive') throw new Error('Nothing to bring back');
  const me = st.turn, lost = st.lost[me];
  const i = lost.indexOf(t);
  if (i < 0) throw new Error('That piece is not lost');
  if (!reviveSquares(st, me, t).includes(sq)) throw new Error('Put it on an empty square in your first two rows');
  lost.splice(i, 1);
  st.board[sq] = { t, c: me };
  st.lastMove = { from: sq, to: sq };
  st.reviveLeft--;
  log(st, `brought back ${t === 'p' ? 'a pawn' : PIECE_NAME[t]} on ${sqName(sq)}`);
  if (afterAction(st)) return st;
  if (st.reviveLeft <= 0 || !revivable(st).length) endTurn(st);
  return st;
}

// After a move or revive: handle check / mate. Returns true if the turn or game ended.
function afterAction(st) {
  const opp = other(st.turn);
  if (!inCheck(st, opp)) return false;
  if (!legalMoves(st, opp).length) { finish(st, currentPlayer(st), 'checkmate'); return true; }
  log(st, 'check · turn ends');
  endTurn(st);
  return true;
}

// Make one chess move: {from, to}
export function move(st, mv) {
  if (st.winner || st.phase !== 'move') throw new Error('No moves left');
  const p = st.board[mv.from];
  if (!p || p.c !== st.turn) throw new Error('Not your piece');
  st.moved ||= []; // games saved before this rule existed
  if (st.rules.onePiece && st.moved.includes(mv.from)) throw new Error('That piece already moved this turn');
  const m = legalMoves(st, st.turn, mv.from).find((x) => x.to === mv.to);
  if (!m) throw new Error('Illegal move');
  const cap = applyMove(st, m);
  if (cap) st.lost[cap.c].push(cap.t);
  st.lastMove = { from: m.from, to: m.to };
  st.moved.push(m.to);
  if (m.castle) st.moved.push(m.castle === 'k' ? m.from + 1 : m.from - 1); // rook moved too
  st.movesLeft--;
  log(st, moveText(m, p, cap));
  if (cap && cap.t === 'k') return finish(st, currentPlayer(st), 'captured the king');
  if (afterAction(st)) return st;
  if (st.movesLeft <= 0 || !turnMoves(st).length) endTurn(st);
  return st;
}

export function endTurn(st) {
  if (st.phase === 'move' && st.movesLeft > 0) log(st, `ended turn (${st.movesLeft} unused)`);
  st.turn = other(st.turn);
  st.phase = 'draw';
  st.movesLeft = 0;
  st.reviveLeft = 0;
  st.moved = [];
  st.turnNo++;
  return st;
}

// Stop before using all moves (if rules allow), or skip bringing pieces back.
export function stop(st) {
  if (!canEndTurn(st)) throw new Error(inCheck(st, st.turn) ? 'Get your king out of check first' : 'You must use all your moves');
  return endTurn(st);
}

function finish(st, who, reason) {
  st.winner = who; // 'p1' | 'p2' | 'draw'
  st.reason = reason;
  st.phase = 'over';
  st.movesLeft = 0;
  return st;
}
