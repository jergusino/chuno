// Chuno engine: chess + uno. Pure game logic, no DOM.
// State is plain JSON so it can be saved, cloned and reused in mobile apps.

export const COLORS = ['red', 'yellow', 'green', 'blue'];
// Number card -> piece it moves. 0 King, 1-3 Pawn, 4-5 Knight, 6-7 Bishop, 8 Rook, 9 Queen.
export const NUM_PIECE = ['k', 'p', 'p', 'p', 'n', 'n', 'b', 'b', 'r', 'q'];
export const PIECE_NAME = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King', any: 'Any piece' };
export const KIND_NAME = { num: '', skip: 'Skip', reverse: 'Reverse', draw2: 'Draw Two', wild: 'Wild', wild4: 'Wild Draw Four' };

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KING = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];

export const other = (c) => (c === 'w' ? 'b' : 'w');
export const sqName = (sq) => 'abcdefgh'[sq & 7] + (8 - (sq >> 3));
export const clone = (st) => JSON.parse(JSON.stringify(st));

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
  for (let k = 0; k < 4; k++) d.push({ id: id++, color: null, kind: 'wild' });
  for (let k = 0; k < 4; k++) d.push({ id: id++, color: null, kind: 'wild4' });
  return d; // 108 cards
}

export const isWild = (c) => c.kind === 'wild' || c.kind === 'wild4';
// Which piece type a card lets you move: 'p'..'k', 'any', or null (no move, extra turn).
export function cardPiece(c) {
  if (c.kind === 'num') return NUM_PIECE[c.n];
  if (c.kind === 'reverse' || c.kind === 'wild') return 'any';
  return null;
}
export const extraTurn = (c) => c.kind === 'skip' || c.kind === 'draw2' || c.kind === 'wild4';

export function cardName(c) {
  const col = c.color ? c.color[0].toUpperCase() + c.color.slice(1) + ' ' : '';
  return col + (c.kind === 'num' ? c.n : KIND_NAME[c.kind]);
}

export function matches(st, c) {
  if (isWild(c)) return true;
  if (c.color === st.color) return true;
  const top = st.discard[st.discard.length - 1];
  if (c.kind === 'num') return top.kind === 'num' && top.n === c.n;
  return top.kind === c.kind;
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

// Pseudo-legal moves (no check rule in Chuno: you win by capturing the king).
export function pieceMoves(st, from) {
  const b = st.board, p = b[from];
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
      else if (!t && st.ep && st.ep.sq === to && st.ep.c !== p.c) push(to, { ep: true });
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

  // Castling: king and rook unmoved, squares between empty.
  if (p.t === 'k') {
    const home = p.c === 'w' ? 60 : 4, cr = st.castle;
    const rook = (sq) => b[sq] && b[sq].t === 'r' && b[sq].c === p.c;
    if (from === home) {
      if (cr[p.c + 'k'] && !b[home + 1] && !b[home + 2] && rook(home + 3)) push(home + 2, { castle: 'k' });
      if (cr[p.c + 'q'] && !b[home - 1] && !b[home - 2] && !b[home - 3] && rook(home - 4)) push(home - 2, { castle: 'q' });
    }
  }
  return out;
}

// Squares a piece attacks (incl. squares with own pieces -> used for defence).
export function attacks(st, from) {
  const b = st.board, p = b[from];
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

export function legalMoves(st, color, type) {
  const out = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = st.board[sq];
    if (p && p.c === color && (type === 'any' || p.t === type)) out.push(...pieceMoves(st, sq));
  }
  return out;
}

function applyMove(st, m) {
  const b = st.board, p = b[m.from];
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
  if (p.t === 'k') st.castle[p.c + 'k'] = st.castle[p.c + 'q'] = false;
  const corner = { 63: 'wk', 56: 'wq', 7: 'bk', 0: 'bq' };
  for (const sq of [m.from, m.to]) if (corner[sq]) st.castle[corner[sq]] = false;
  st.ep = m.double ? { sq: (m.from + m.to) / 2, c: p.c } : null;
  return cap;
}

export function moveText(st, m, piece, cap) {
  const letter = piece.t === 'p' ? '' : piece.t.toUpperCase();
  if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
  return letter + sqName(m.from) + (cap ? 'x' : '-') + sqName(m.to) + (m.promo ? '=Q' : '');
}

// ---------- game ----------
export function newGame(opts = {}) {
  const st = {
    rs: (opts.seed ?? Math.floor(Math.random() * 2147483645)) % 2147483646 + 1,
    board: initialBoard(),
    castle: { wk: true, wq: true, bk: true, bq: true },
    ep: null,
    deck: [], discard: [], color: null,
    hands: { w: [], b: [] },
    turn: 'w', winner: null, reason: '',
    drawn: null, uno: { w: false, b: false },
    passes: 0, lastMove: null, log: [], turnNo: 1,
  };
  st.deck = shuffle(st, buildDeck());
  for (let i = 0; i < 7; i++) for (const c of ['w', 'b']) st.hands[c].push(st.deck.pop());
  // Start pile with a number card.
  let i = st.deck.length - 1;
  while (st.deck[i].kind !== 'num') i--;
  const [top] = st.deck.splice(i, 1);
  st.discard.push(top);
  st.color = top.color;
  return st;
}

function takeCard(st) {
  if (!st.deck.length) {
    if (st.discard.length <= 1) return null;
    const top = st.discard.pop();
    st.deck = shuffle(st, st.discard);
    st.discard = [top];
  }
  return st.deck.pop();
}
function drawN(st, who, n) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const c = takeCard(st);
    if (!c) break;
    st.hands[who].push(c);
    got++;
  }
  return got;
}
export const canDraw = (st) => st.deck.length > 0 || st.discard.length > 1;

function log(st, who, text) {
  st.log.push({ who, text, n: st.turnNo });
  if (st.log.length > 60) st.log.shift();
}

// Info about playing one card for the player to move.
export function cardInfo(st, card) {
  if (st.winner) return { playable: false, why: 'Game over' };
  if (st.drawn !== null && st.drawn !== card.id) return { playable: false, why: 'Play the card you drew, or pass' };
  if (!matches(st, card)) return { playable: false, why: "Doesn't match the pile" };
  const piece = cardPiece(card);
  if (!piece) return { playable: true, needsMove: false, piece: null, moves: [] };
  const moves = legalMoves(st, st.turn, piece);
  if (!moves.length) return { playable: false, why: `No ${PIECE_NAME[piece]} can move` };
  return { playable: true, needsMove: true, piece, moves };
}

// Every possible play for the player to move: [{cardId, move|null}]
export function listOptions(st) {
  const out = [];
  for (const card of st.hands[st.turn]) {
    const info = cardInfo(st, card);
    if (!info.playable) continue;
    if (!info.needsMove) out.push({ cardId: card.id, move: null });
    else for (const m of info.moves) out.push({ cardId: card.id, move: m });
  }
  return out;
}

export function sayUno(st) {
  if (st.hands[st.turn].length !== 2) return false;
  st.uno[st.turn] = true;
  return true;
}

// action: {cardId, move?: {from,to}, color?}
export function play(st, action) {
  const me = st.turn, opp = other(me), hand = st.hands[me];
  const idx = hand.findIndex((c) => c.id === action.cardId);
  if (idx < 0) throw new Error('Card not in hand');
  const card = hand[idx];
  const info = cardInfo(st, card);
  if (!info.playable) throw new Error(info.why);
  let move = null;
  if (info.needsMove) {
    if (!action.move) throw new Error('Card needs a move');
    move = info.moves.find((m) => m.from === action.move.from && m.to === action.move.to);
    if (!move) throw new Error('Illegal move');
  }
  if (isWild(card) && !COLORS.includes(action.color)) throw new Error('Pick a colour');

  hand.splice(idx, 1);
  st.discard.push(card);
  st.color = isWild(card) ? action.color : card.color;

  let text = cardName(card) + (isWild(card) ? ` → ${action.color}` : '');
  let cap = null;
  if (move) {
    const piece = st.board[move.from];
    cap = applyMove(st, move);
    st.lastMove = { from: move.from, to: move.to };
    text += ' · ' + moveText(st, move, piece, cap);
  }
  log(st, me, text);

  if (hand.length === 1 && !st.uno[me]) {
    const got = drawN(st, me, 2);
    log(st, me, `Forgot to say UNO · draws ${got}`);
  }
  st.uno[me] = false;
  st.drawn = null;
  st.passes = 0;

  if (cap && cap.t === 'k') return end(st, me, 'captured the king');
  if (hand.length === 0) return end(st, me, 'emptied their hand');

  if (card.kind === 'draw2') log(st, opp, `Draws ${drawN(st, opp, 2)}`);
  if (card.kind === 'wild4') log(st, opp, `Draws ${drawN(st, opp, 4)}`);
  if (!extraTurn(card)) nextTurn(st);
  return st;
}

// Draw one card. If it can't be played, the turn passes at once.
export function draw(st) {
  if (st.winner) throw new Error('Game over');
  if (st.drawn !== null) throw new Error('Already drew');
  const c = takeCard(st);
  if (!c) return pass(st, true), { card: null, playable: false };
  st.hands[st.turn].push(c);
  st.uno[st.turn] = false;
  log(st, st.turn, 'Draws a card');
  st.drawn = c.id;
  const playable = cardInfo(st, c).playable;
  if (!playable) pass(st);
  return { card: c, playable };
}

export function pass(st, forced = false) {
  if (st.drawn === null && canDraw(st) && !forced) throw new Error('Draw first');
  if (st.drawn === null) log(st, st.turn, 'Passes');
  st.drawn = null;
  st.passes++;
  if (st.passes >= 6 && !canDraw(st)) return end(st, null, 'nobody can move');
  nextTurn(st);
  return st;
}

function nextTurn(st) {
  st.turn = other(st.turn);
  st.turnNo++;
}

function end(st, who, reason) {
  st.winner = who ?? 'draw';
  st.reason = reason;
  st.drawn = null;
  return st;
}
