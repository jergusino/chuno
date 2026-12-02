// Run: node tests/engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { chooseAction, botSaysUno } from '../js/bot.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

test('deck has 108 cards', () => {
  const d = E.buildDeck();
  assert.equal(d.length, 108);
  assert.equal(d.filter((c) => E.isWild(c)).length, 8);
});

test('new game deals 7 each and starts on a number card', () => {
  const st = E.newGame({ seed: 42 });
  assert.equal(st.hands.w.length, 7);
  assert.equal(st.hands.b.length, 7);
  assert.equal(st.discard[0].kind, 'num');
  assert.equal(st.deck.length + 14 + 1, 108);
});

test('opening moves: 16 pawn moves, 4 knight moves', () => {
  const st = E.newGame({ seed: 1 });
  assert.equal(E.legalMoves(st, 'w', 'p').length, 16);
  assert.equal(E.legalMoves(st, 'w', 'n').length, 4);
  assert.equal(E.legalMoves(st, 'w', 'k').length, 0);
  assert.equal(E.legalMoves(st, 'w', 'any').length, 20);
});

test('card mapping', () => {
  assert.equal(E.cardPiece({ kind: 'num', n: 0 }), 'k');
  assert.equal(E.cardPiece({ kind: 'num', n: 9 }), 'q');
  assert.equal(E.cardPiece({ kind: 'wild' }), 'any');
  assert.equal(E.cardPiece({ kind: 'skip' }), null);
});

test('number card with no legal move is not playable', () => {
  const st = E.newGame({ seed: 3 });
  st.color = 'red';
  const king = { id: 999, color: 'red', kind: 'num', n: 0 };
  st.hands.w.push(king);
  assert.equal(E.cardInfo(st, king).playable, false);
});

test('playing a card moves a piece and passes turn', () => {
  const st = E.newGame({ seed: 5 });
  st.color = 'blue';
  st.discard.push({ id: 900, color: 'blue', kind: 'num', n: 5 });
  const c = { id: 901, color: 'blue', kind: 'num', n: 2 }; // pawn
  st.hands.w.push(c);
  E.play(st, { cardId: 901, move: { from: 52, to: 36 } }); // e2-e4
  assert.equal(st.board[36].t, 'p');
  assert.equal(st.turn, 'b');
  assert.deepEqual(st.ep, { sq: 44, c: 'w' });
});

test('skip gives an extra turn, draw2 gives opponent 2', () => {
  const st = E.newGame({ seed: 7 });
  st.color = 'green';
  st.hands.w.push({ id: 910, color: 'green', kind: 'draw2' });
  const before = st.hands.b.length;
  E.play(st, { cardId: 910 });
  assert.equal(st.turn, 'w');
  assert.equal(st.hands.b.length, before + 2);
});

test('capturing the king wins', () => {
  const st = E.newGame({ seed: 9 });
  st.board = Array(64).fill(null);
  st.board[60] = { t: 'k', c: 'w' };
  st.board[4] = { t: 'k', c: 'b' };
  st.board[36] = { t: 'q', c: 'w' }; // e4, open file to e8
  st.color = 'red';
  st.hands.w.push({ id: 920, color: 'red', kind: 'num', n: 9 });
  E.play(st, { cardId: 920, move: { from: 36, to: 4 } });
  assert.equal(st.winner, 'w');
});

test('forgetting UNO costs 2 cards; saying it does not', () => {
  const st = E.newGame({ seed: 11 });
  st.color = 'red';
  st.hands.w = [{ id: 930, color: 'red', kind: 'skip' }, { id: 931, color: 'red', kind: 'skip' }];
  E.play(st, { cardId: 930 });
  assert.equal(st.hands.w.length, 3);
  st.hands.w = [{ id: 932, color: 'red', kind: 'skip' }, { id: 933, color: 'red', kind: 'skip' }];
  assert.ok(E.sayUno(st));
  E.play(st, { cardId: 932 });
  assert.equal(st.hands.w.length, 1);
  E.play(st, { cardId: 933 });
  assert.equal(st.winner, 'w');
});

test('castling moves the rook', () => {
  const st = E.newGame({ seed: 13 });
  st.board[61] = st.board[62] = null;
  const m = E.pieceMoves(st, 60).find((x) => x.castle === 'k');
  assert.ok(m);
  st.color = 'red';
  st.hands.w.push({ id: 940, color: 'red', kind: 'num', n: 0 });
  E.play(st, { cardId: 940, move: { from: 60, to: 62 } });
  assert.equal(st.board[61].t, 'r');
  assert.equal(st.board[62].t, 'k');
});

test('100 bot-vs-bot games all finish without errors', () => {
  const tally = { w: 0, b: 0, draw: 0, king: 0, hand: 0 };
  let turns = 0;
  for (let g = 0; g < 100; g++) {
    const st = E.newGame({ seed: 1000 + g });
    let guard = 0;
    while (!st.winner && guard++ < 2000) {
      if (st.hands[st.turn].length === 2 && botSaysUno()) E.sayUno(st);
      const a = chooseAction(st);
      if (a.type === 'play') E.play(st, a);
      else if (a.type === 'draw') E.draw(st);
      else E.pass(st);
    }
    assert.ok(st.winner, 'game did not end');
    tally[st.winner]++;
    if (st.reason === 'captured the king') tally.king++;
    if (st.reason === 'emptied their hand') tally.hand++;
    turns += st.turnNo;
  }
  console.log('   ', JSON.stringify(tally), 'avg turns', Math.round(turns / 100));
});

console.log(`\n${passed} tests passed`);
