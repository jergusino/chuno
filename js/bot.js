// Simple Chuno bot: tries every card + move, scores the result, picks the best.
import * as E from './engine.js';

const V = { p: 100, n: 300, b: 320, r: 500, q: 900, k: 0 };
const CARD_COST = 25; // each card in hand is a bit bad (other way to win)
const THREAT = 0.45;  // chance-ish the opponent has the right card to hit a piece

function attackMap(st, color) {
  const m = Array(64).fill(Infinity);
  for (let sq = 0; sq < 64; sq++) {
    const p = st.board[sq];
    if (!p || p.c !== color) continue;
    const val = p.t === 'k' ? 2000 : V[p.t];
    for (const t of E.attacks(st, sq)) if (val < m[t]) m[t] = val;
  }
  return m;
}

export function evaluate(st, me) {
  const opp = E.other(me);
  if (st.winner === me) return 1e6;
  if (st.winner === opp) return -1e6;
  const mine = attackMap(st, me), theirs = attackMap(st, opp);
  let s = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = st.board[sq];
    if (!p) continue;
    const sign = p.c === me ? 1 : -1;
    const r = sq >> 3, f = sq & 7;
    let v = V[p.t];
    if (p.t === 'p') v += (p.c === 'w' ? 6 - r : r - 1) * 6;
    if (p.t === 'n' || p.t === 'b') v += 12 - (Math.abs(3.5 - r) + Math.abs(3.5 - f)) * 3;
    s += sign * v;
    // Threats: pieces that can be hit next turn.
    const hit = p.c === me ? theirs : mine, guard = p.c === me ? mine : theirs;
    if (hit[sq] < Infinity) {
      let risk;
      if (p.t === 'k') risk = p.c === me ? 3500 : 250;
      else risk = guard[sq] < Infinity ? Math.max(0, V[p.t] - hit[sq]) : V[p.t];
      s -= sign * risk * (p.c === me ? THREAT : 0.12);
    }
  }
  s += (st.hands[opp].length - st.hands[me].length) * CARD_COST;
  if (st.hands[me].length === 1) s += 60;
  return s;
}

function bestColor(hand) {
  const n = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) if (c.color) n[c.color]++;
  return E.COLORS.reduce((a, b) => (n[b] > n[a] ? b : a), E.COLORS[Math.floor(Math.random() * 4)]);
}

function scoreOption(st, opt, depth) {
  const me = st.turn;
  const s = E.clone(st);
  const card = s.hands[me].find((c) => c.id === opt.cardId);
  const color = E.isWild(card) ? bestColor(s.hands[me].filter((c) => c.id !== card.id)) : undefined;
  if (s.hands[me].length === 2) s.uno[me] = true;
  E.play(s, { cardId: opt.cardId, move: opt.move, color });
  let score;
  if (s.winner) score = s.winner === me ? 1e6 : -1e6;
  else if (s.turn === me && depth === 0) score = bestScore(s, 1).score; // extra turn: look one play ahead
  else score = evaluate(s, me);
  // Save wild cards for later unless near the end.
  if (E.isWild(card) && st.hands[me].length > 3) score -= card.kind === 'wild4' ? 40 : 60;
  return { score, color };
}

function bestScore(st, depth) {
  const me = st.turn;
  let best = { score: evaluate(st, me) - CARD_COST - 15, action: { type: 'draw' } };
  if (st.drawn !== null) best = { score: evaluate(st, me), action: { type: 'pass' } };
  for (const opt of E.listOptions(st)) {
    const { score, color } = scoreOption(st, opt, depth);
    const jitter = Math.random() * 4;
    if (score + jitter > best.score) best = { score: score + jitter, action: { type: 'play', cardId: opt.cardId, move: opt.move, color } };
  }
  return best;
}

// Returns {type:'play', cardId, move, color} | {type:'draw'} | {type:'pass'}
export function chooseAction(st) {
  return bestScore(st, 0).action;
}

// Bot sometimes forgets to say UNO, like a person.
export const botSaysUno = () => Math.random() < 0.85;
