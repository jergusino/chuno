// Run: node tests/engine.test.mjs
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { chooseAction, runAction } from '../js/bot.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };

// Put a chosen card on top of the deck.
const rig = (st, card) => st.deck.push({ id: 900 + st.deck.length, color: 'red', ...card });
const runBot = (st) => runAction(st, chooseAction(st));
const empty = (st, pieces) => {
  st.board = Array(64).fill(null);
  st.castle = { wk: false, wq: false, bk: false, bq: false };
  for (const [sq, t, c] of pieces) st.board[sq] = { t, c };
};

test('deck has 100 cards and no wilds', () => {
  const d = E.buildDeck();
  assert.equal(d.length, 100);
  assert.ok(d.every((c) => c.color));
});

test('opening has 20 legal moves', () => {
  assert.equal(E.legalMoves(E.newGame({ seed: 1 }), 'w').length, 20);
});

test('number card gives that many moves, then turn passes', () => {
  const st = E.newGame({ seed: 2 });
  rig(st, { kind: 'num', n: 3 });
  E.draw(st);
  assert.equal(st.movesLeft, 3);
  E.move(st, { from: 52, to: 36 }); // e4
  E.move(st, { from: 51, to: 35 }); // d4
  E.move(st, { from: 62, to: 45 }); // Nf3
  assert.equal(st.turn, 'b');
  assert.equal(st.phase, 'draw');
});

test('each piece moves once per turn (option can turn it off)', () => {
  let st = E.newGame({ seed: 2 });
  rig(st, { kind: 'num', n: 3 }); E.draw(st);
  E.move(st, { from: 52, to: 36 }); // e4
  assert.throws(() => E.move(st, { from: 36, to: 28 }), /already moved/);
  assert.ok(!E.turnMoves(st).some((m) => m.from === 36));
  st = E.newGame({ seed: 2, rules: { onePiece: false } });
  rig(st, { kind: 'num', n: 3 }); E.draw(st);
  E.move(st, { from: 52, to: 36 });
  E.move(st, { from: 36, to: 28 }); // same pawn again: fine
  assert.equal(st.movesLeft, 1);
});

test('castling counts as moving king and rook', () => {
  const st = E.newGame({ seed: 19 });
  st.board[61] = st.board[62] = null;
  rig(st, { kind: 'num', n: 3 }); E.draw(st);
  E.move(st, { from: 60, to: 62 });
  assert.ok(!E.turnMoves(st).some((m) => m.from === 61 || m.from === 62));
});

test('zero means no moves', () => {
  const st = E.newGame({ seed: 3 });
  rig(st, { kind: 'num', n: 0 });
  E.draw(st);
  assert.equal(st.turn, 'b');
});

test('skip: opponent loses turn, you draw again', () => {
  const st = E.newGame({ seed: 4 });
  rig(st, { kind: 'skip' });
  E.draw(st);
  assert.equal(st.turn, 'w');
  assert.equal(E.currentPlayer(st), 'p1');
  assert.equal(st.phase, 'draw');
});

test('reverse: board turns, players swap armies, turn passes', () => {
  const st = E.newGame({ seed: 5 });
  rig(st, { kind: 'reverse' });
  E.draw(st);
  assert.deepEqual(st.players, { w: 'p2', b: 'p1' });
  assert.equal(st.turn, 'w');                 // white army still to move...
  assert.equal(E.currentPlayer(st), 'p2');    // ...but now player 2 runs it
  rig(st, { kind: 'num', n: 1 }); E.draw(st);
  E.move(st, { from: 52, to: 36 });
  assert.equal(E.currentPlayer(st), 'p1');    // p1 now plays black
  assert.equal(st.turn, 'b');
});

test('+2 brings back lost pieces onto your first two rows', () => {
  const st = E.newGame({ seed: 6 });
  st.board[59] = null; st.board[48] = null;   // white lost queen and a pawn
  st.lost.w = ['q', 'p'];
  rig(st, { kind: 'draw2' }); E.draw(st);
  assert.equal(st.phase, 'revive');
  assert.equal(st.reviveLeft, 2);
  assert.throws(() => E.revive(st, { t: 'q', sq: 40 }));   // a3: not home rows
  assert.throws(() => E.revive(st, { t: 'p', sq: 59 }));   // pawn not on back row
  E.revive(st, { t: 'q', sq: 59 });
  E.revive(st, { t: 'p', sq: 48 });
  assert.equal(st.board[59].t, 'q');
  assert.equal(st.turn, 'b');
  assert.deepEqual(st.lost.w, []);
});

test('+2 with nothing lost gives 2 moves', () => {
  const st = E.newGame({ seed: 7 });
  rig(st, { kind: 'draw2' }); E.draw(st);
  assert.equal(st.phase, 'move');
  assert.equal(st.movesLeft, 2);
});

test('captures are tracked as lost pieces', () => {
  const st = E.newGame({ seed: 8 });
  empty(st, [[60, 'k', 'w'], [4, 'k', 'b'], [36, 'q', 'w'], [12, 'p', 'b']]);
  rig(st, { kind: 'num', n: 1 }); E.draw(st);
  E.move(st, { from: 36, to: 12 }); // Qxe7+ (defended by king)
  assert.deepEqual(st.lost.b, ['p']);
});

test('ending early: allowed by default, blocked with "use all moves"', () => {
  let st = E.newGame({ seed: 9 });
  rig(st, { kind: 'num', n: 5 }); E.draw(st);
  E.move(st, { from: 52, to: 36 });
  E.stop(st);
  assert.equal(st.turn, 'b');
  st = E.newGame({ seed: 9, rules: { allMoves: true } });
  rig(st, { kind: 'num', n: 5 }); E.draw(st);
  assert.throws(() => E.stop(st));
});

test('giving check ends the turn', () => {
  const st = E.newGame({ seed: 12 });
  empty(st, [[60, 'k', 'w'], [4, 'k', 'b'], [63, 'r', 'w'], [8, 'p', 'b']]);
  rig(st, { kind: 'num', n: 5 }); E.draw(st);
  E.move(st, { from: 63, to: 7 }); // Rh8+
  assert.equal(st.turn, 'b');
});

test('you may not leave your king in check', () => {
  const st = E.newGame({ seed: 13 });
  empty(st, [[60, 'k', 'w'], [4, 'k', 'b'], [52, 'r', 'w'], [12, 'q', 'b']]);
  rig(st, { kind: 'num', n: 1 }); E.draw(st);
  assert.throws(() => E.move(st, { from: 52, to: 51 })); // pinned rook
});

test('checkmate wins', () => {
  const st = E.newGame({ seed: 14 });
  empty(st, [[60, 'k', 'w'], [7, 'k', 'b'], [14, 'p', 'b'], [15, 'p', 'b'], [56, 'r', 'w']]);
  rig(st, { kind: 'num', n: 3 }); E.draw(st);
  E.move(st, { from: 56, to: 0 }); // Ra8#
  assert.equal(st.winner, 'p1');
  assert.equal(st.reason, 'checkmate');
});

test('king in check gets 1 escape move on a 0 or +2', () => {
  for (const card of [{ kind: 'num', n: 0 }, { kind: 'draw2' }]) {
    const st = E.newGame({ seed: 16 });
    empty(st, [[60, 'k', 'w'], [4, 'k', 'b'], [63, 'r', 'w']]);
    st.lost.b = ['q'];
    rig(st, { kind: 'num', n: 1 }); E.draw(st);
    E.move(st, { from: 63, to: 7 }); // Rh8+
    rig(st, card); E.draw(st);
    assert.equal(st.phase, 'move');
    assert.equal(st.movesLeft, 1);
  }
});

test('cannot end turn while in check', () => {
  const st = E.newGame({ seed: 16 });
  empty(st, [[60, 'k', 'w'], [4, 'k', 'b'], [63, 'r', 'w'], [8, 'p', 'b']]);
  rig(st, { kind: 'num', n: 1 }); E.draw(st);
  E.move(st, { from: 63, to: 7 }); // Rh8+
  rig(st, { kind: 'num', n: 4 }); E.draw(st);
  assert.ok(!E.canEndTurn(st));
  assert.throws(() => E.stop(st), /check/);
  E.move(st, { from: 4, to: 11 }); // Kd7
  assert.ok(E.canEndTurn(st));
});

test('castling and en passant', () => {
  const st = E.newGame({ seed: 17, rules: { onePiece: false } });
  st.board[61] = st.board[62] = null;
  rig(st, { kind: 'num', n: 9 }); E.draw(st);
  E.move(st, { from: 60, to: 62 });
  assert.equal(st.board[61].t, 'r');
  E.move(st, { from: 52, to: 36 });
  E.move(st, { from: 36, to: 28 });
  st.board[27] = st.board[11]; st.board[11] = null; // black d7-d5
  st.ep = { sq: 19, c: 'b' };
  E.move(st, { from: 28, to: 19 }); // exd6 e.p.
  assert.equal(st.board[27], null);
});

test('bot finds a back-rank mate', () => {
  const st = E.newGame({ seed: 15 });
  // Own knight on a3 blocks the a-file: knight steps away, then Ra8#.
  empty(st, [[60, 'k', 'w'], [7, 'k', 'b'], [14, 'p', 'b'], [15, 'p', 'b'], [56, 'r', 'w'], [40, 'n', 'w']]);
  rig(st, { kind: 'num', n: 2 }); E.draw(st);
  runBot(st); if (!st.winner) runBot(st);
  assert.equal(st.winner, 'p1');
});

test('bot brings back its best piece', () => {
  const st = E.newGame({ seed: 18 });
  st.board[59] = null; st.lost.w = ['p', 'q'];
  rig(st, { kind: 'draw2' }); E.draw(st);
  runBot(st);
  assert.ok(!st.lost.w.includes('q'));
});

test('100 bot-vs-bot games all finish', () => {
  const t0 = Date.now();
  let turns = 0;
  const tally = { p1: 0, p2: 0, draw: 0 };
  for (let g = 0; g < 100; g++) {
    const st = E.newGame({ seed: 2000 + g, rules: { allMoves: g % 3 === 0, onePiece: g % 4 !== 1 } });
    let guard = 0;
    while (!st.winner && guard++ < 20000) runBot(st);
    assert.ok(st.winner, 'game did not end');
    tally[st.winner]++;
    turns += st.turnNo;
  }
  console.log('   ', JSON.stringify(tally), 'avg turns', Math.round(turns / 100), 'ms', Date.now() - t0);
});

console.log(`\n${passed} tests passed`);
