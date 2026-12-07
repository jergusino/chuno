// Simple Chuno bot. Each step it tries every move (plus one follow-up move
// when it has moves left), scores the board, and plays the best one.
import * as E from './engine.js';

const V = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };
const WIN = 100000;

function ring(sq) {
  const r = sq >> 3, f = sq & 7, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
    const rr = r + dr, ff = f + df;
    if ((dr || df) && rr >= 0 && rr < 8 && ff >= 0 && ff < 8) out.push(rr * 8 + ff);
  }
  return out;
}

function attackMap(pos, color) {
  const m = Array(64).fill(Infinity);
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p || p.c !== color) continue;
    const val = p.t === 'k' ? 2000 : V[p.t];
    for (const t of E.attacks(pos, sq)) if (val < m[t]) m[t] = val;
  }
  return m;
}

// Score a position for army `me`. `left` = moves I still have this turn.
export function evaluate(pos, me, left) {
  const opp = E.other(me);
  const mine = attackMap(pos, me), theirs = attackMap(pos, opp);
  const oppRisk = left > 0 ? 0.3 : 0.7; // opponent usually draws several moves
  let s = 0, myKing = -1, theirKing = -1;
  for (let sq = 0; sq < 64; sq++) {
    const p = pos.board[sq];
    if (!p) continue;
    if (p.t === 'k') { if (p.c === me) myKing = sq; else theirKing = sq; continue; }
    const sign = p.c === me ? 1 : -1;
    const r = sq >> 3, f = sq & 7;
    let v = V[p.t];
    if (p.t === 'p') v += (p.c === 'w' ? 6 - r : r - 1) * 8;
    else v += 14 - (Math.abs(3.5 - r) + Math.abs(3.5 - f)) * 3;
    s += sign * v;
    const hit = p.c === me ? theirs : mine, guard = p.c === me ? mine : theirs;
    if (hit[sq] < Infinity) {
      const loss = guard[sq] < Infinity ? Math.max(0, V[p.t] - hit[sq]) : V[p.t];
      s -= sign * loss * (p.c === me ? oppRisk : left > 0 ? 0.9 : 0.15);
    }
  }
  if (myKing < 0) return -WIN;
  if (theirKing < 0) return WIN;
  if (mine[theirKing] < Infinity) s += 300;
  for (const sq of ring(theirKing)) if (mine[sq] < Infinity) s += 12;
  for (const sq of ring(myKing)) if (theirs[sq] < Infinity) s -= 30;
  return s;
}

// `moved` = squares of pieces that already moved this turn (onePiece rule), or null.
const free = (list, moved) => (moved ? list.filter((m) => !moved.includes(m.from)) : list);

function scoreMove(pos, me, m, left, depth, moved) {
  const p = E.copyPos(pos);
  const cap = E.applyMove(p, m);
  if (cap && cap.t === 'k') return WIN * 2;
  const opp = E.other(me);
  if (E.inCheck(p, opp)) {
    // Check ends the turn: great if mate, otherwise it wastes the moves left.
    if (!E.legalMoves(p, opp).length) return WIN * 1.5;
    return evaluate(p, me, 0) + 40 - (left - 1) * 25;
  }
  const rest = left - 1;
  if (rest > 0 && depth > 0) {
    let best = evaluate(p, me, 0); // option: stop here
    const moved2 = moved ? moved.concat(m.to) : null;
    for (const m2 of free(E.legalMoves(p, me), moved2)) best = Math.max(best, scoreMove(p, me, m2, rest, depth - 1, moved2));
    return best;
  }
  return evaluate(p, me, rest);
}

function bestRevive(st) {
  const me = st.turn;
  let best = null, bestScore = -Infinity;
  const types = E.revivable(st).sort((a, b) => V[b] - V[a]).slice(0, 1); // strongest piece first
  for (const t of types) {
    for (const sq of E.reviveSquares(st, me, t)) {
      const p = E.copyPos(st);
      p.board[sq] = { t, c: me };
      const sc = evaluate(p, me, 0) + Math.random();
      if (sc > bestScore) { bestScore = sc; best = { type: 'revive', t, sq }; }
    }
  }
  return best || { type: 'stop' };
}

// Next action for the side to move:
// {type:'draw'} | {type:'move', from, to} | {type:'revive', t, sq} | {type:'stop'}
export function chooseAction(st) {
  if (st.phase === 'draw') return { type: 'draw' };
  if (st.phase === 'revive') return bestRevive(st);
  const me = st.turn, pos = E.copyPos(st);
  const moved = st.rules.onePiece ? st.moved || [] : null;
  let best = null, bestScore = -Infinity;
  for (const m of E.turnMoves(st)) {
    const sc = scoreMove(pos, me, m, st.movesLeft, 1, moved) + Math.random() * 3;
    if (sc > bestScore) { bestScore = sc; best = m; }
  }
  if (E.canEndTurn(st) && evaluate(pos, me, 0) >= bestScore) return { type: 'stop' };
  return best ? { type: 'move', from: best.from, to: best.to } : { type: 'stop' };
}

export function runAction(st, a) {
  if (a.type === 'draw') return E.draw(st);
  if (a.type === 'move') return E.move(st, a);
  if (a.type === 'revive') return E.revive(st, a);
  return E.stop(st);
}
