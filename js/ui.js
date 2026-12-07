// Chuno web UI. Talks to the engine; all rules live in engine.js.
import * as E from './engine.js';
import { chooseAction, runAction } from './bot.js';

const $ = (id) => document.getElementById(id);
const VS = '︎'; // text style, not emoji
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const SYM = { skip: '⊘', reverse: '⇄', draw2: '+2' };
const SAVE_KEY = 'chuno-save-v2';
const OPT_KEY = 'chuno-opts-v2';
const VALUE = { q: 9, r: 5, b: 3, n: 3, p: 1 };

let G = null; // { st, mode: 'bot' | 'local', human: 'p1' | 'p2', flip: bool }
let ui = freshUi();
let opts = loadOpts();
let msgTimer = null;
let lastView = null;

function freshUi() {
  return { from: null, revT: null, busy: false, msg: '', fresh: false };
}

// ---------- helpers ----------
const st = () => G.st;
const isBotTurn = () => G.mode === 'bot' && E.currentPlayer(st()) !== G.human;
const myTurn = () => !st().winner && !ui.busy && !isBotTurn();
const pname = (pid) => (G.mode === 'bot' ? (pid === G.human ? 'You' : 'Bot') : pid === 'p1' ? 'Player 1' : 'Player 2');
const army = (c) => (c === 'w' ? 'White' : 'Black');
// Army shown at the bottom of the board.
function viewColor() {
  if (G.mode === 'bot') return E.colorOf(st(), G.human);
  return G.flip ? st().turn : 'w';
}
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function loadOpts() {
  const def = { side: 'w', allMoves: false, wild: false, flip: true };
  try { return { ...def, ...JSON.parse(localStorage.getItem(OPT_KEY)) }; } catch { return def; }
}
function saveOpts() { try { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); } catch { /* ignore */ } }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch { /* private mode */ } }
function loadSave() {
  try { const g = JSON.parse(localStorage.getItem(SAVE_KEY)); return g && g.st && !g.st.winner ? g : null; } catch { return null; }
}

function flash(text) {
  ui.msg = text;
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { ui.msg = ''; renderStatus(); }, 2600);
  renderStatus();
}

// ---------- card markup ----------
function cardHTML(c, cls = '', attrs = '') {
  const corner = c.kind === 'num' ? c.n : SYM[c.kind];
  const center = c.kind === 'num' ? `<span class="g">${c.n}</span>` : `<span class="g sym">${SYM[c.kind]}</span>`;
  return `<span class="card ${cls}" data-color="${c.color}" ${attrs}><span class="oval"></span>${center}<span class="k tl">${corner}</span><span class="k br">${corner}</span></span>`;
}

// ---------- render ----------
function render() {
  if (!G) return;
  renderBoard();
  renderPanel();
  renderStatus();
}

function renderBoard() {
  const s = st(), v = viewColor();
  if (lastView && lastView !== v) {
    const w = $('board-wrap');
    w.classList.remove('spin'); void w.offsetWidth; w.classList.add('spin');
  }
  lastView = v;
  const order = [...Array(64).keys()];
  if (v === 'b') order.reverse();
  const live = myTurn();
  const moving = live && s.phase === 'move';
  const movable = new Set(moving ? E.turnMoves(s).map((m) => m.from) : []);
  const tgts = new Map(moving && ui.from !== null ? E.turnMoves(s, ui.from).map((m) => [m.to, m]) : []);
  const revSq = new Set(live && s.phase === 'revive' && ui.revT ? E.reviveSquares(s, s.turn, ui.revT) : []);
  const bottomRow = v === 'w' ? 7 : 0, leftFile = v === 'w' ? 0 : 7;
  $('board').innerHTML = order.map((sq) => {
    const r = sq >> 3, f = sq & 7, p = s.board[sq];
    const cls = ['sq', (r + f) % 2 ? 'd' : 'l'];
    if (s.lastMove && (s.lastMove.from === sq || s.lastMove.to === sq)) cls.push('last');
    if (movable.has(sq)) cls.push('can');
    if (ui.from === sq) cls.push('sel');
    if (tgts.has(sq)) cls.push('tgt', p || tgts.get(sq).ep ? 'cap' : '');
    if (revSq.has(sq)) cls.push('tgt');
    if (p && p.t === 'k' && E.inCheck(s, p.c)) cls.push('check');
    const piece = p ? `<span class="pc ${p.c}">${GLYPH[p.t]}${VS}</span>` : '';
    const coords = (r === bottomRow ? `<span class="coord f">${'abcdefgh'[f]}</span>` : '') + (f === leftFile ? `<span class="coord r">${8 - r}</span>` : '');
    const label = E.sqName(sq) + (p ? ' ' + army(p.c).toLowerCase() + ' ' + E.PIECE_NAME[p.t] : '');
    return `<button class="${cls.join(' ')}" data-sq="${sq}" aria-label="${label}">${coords}${piece}</button>`;
  }).join('');
}

function lostHTML(color) {
  return [...st().lost[color]].sort((a, b) => VALUE[b] - VALUE[a]).map((t) => `<span class="${color}">${GLYPH[t]}${VS}</span>`).join('');
}

function renderPanel() {
  const s = st();
  // "me" = bottom army's player in bot mode / army at bottom in local mode.
  const meC = viewColor(), oppC = E.other(meC);
  const label = (c) => `${pname(E.playerOf(s, c))} · ${army(c)}`;
  $('me-name').textContent = label(meC);
  $('opp-name').textContent = label(oppC);
  $('me-dot').className = 'dot ' + meC;
  $('opp-dot').className = 'dot ' + oppC;
  $('me-lost').innerHTML = lostHTML(meC);
  $('opp-lost').innerHTML = lostHTML(oppC);
  $('me').classList.toggle('turn', !s.winner && s.turn === meC);
  $('opp').classList.toggle('turn', !s.winner && s.turn === oppC);

  const top = s.discard[s.discard.length - 1];
  $('discard').innerHTML = top ? cardHTML(top, ui.fresh ? 'fresh' : '') + `<span class="card-lab">${esc(E.effectText(top))}</span>` : '';
  ui.fresh = false;
  $('pile-n').textContent = s.deck.length;

  const showMoves = s.phase === 'move' || (s.phase === 'over' && s.movesTotal);
  $('moves-n').textContent = s.phase === 'move' ? s.movesLeft : s.phase === 'revive' ? s.reviveLeft : '–';
  $('moves-l').textContent = s.phase === 'revive' ? 'to bring back' : s.phase === 'move' ? (s.movesLeft === 1 ? 'move left' : 'moves left') : 'draw a card';
  $('pips').innerHTML = showMoves && s.phase === 'move' ? Array.from({ length: s.movesTotal }, (_, i) => `<i class="${i < s.movesTotal - s.movesLeft ? 'used' : ''}"></i>`).join('') : '';

  const live = myTurn();
  $('pile').disabled = !(live && s.phase === 'draw');
  $('btn-draw').hidden = !(s.phase === 'draw' || s.phase === 'over');
  $('btn-draw').disabled = !(live && s.phase === 'draw');
  $('btn-end').hidden = !(live && (s.phase === 'move' || s.phase === 'revive'));
  $('btn-end').disabled = !E.canEndTurn(s);
  $('btn-end').textContent = s.phase === 'revive' ? 'Done' : 'End turn';

  const rev = live && s.phase === 'revive';
  $('revive').hidden = !rev;
  if (rev) {
    const types = E.revivable(s).sort((a, b) => VALUE[b] - VALUE[a]);
    if (!types.includes(ui.revT)) ui.revT = types[0] || null;
    $('revive-list').innerHTML = types.map((t) => {
      const n = s.lost[s.turn].filter((x) => x === t).length;
      return `<button class="rv ${ui.revT === t ? 'on' : ''}" data-t="${t}" aria-label="${E.PIECE_NAME[t]}"><span class="${s.turn}">${GLYPH[t]}${VS}</span>${n > 1 ? `<small>×${n}</small>` : ''}</button>`;
    }).join('');
  }

  $('log').innerHTML = s.log.slice(-10).reverse().map((l) => `<li><b>${esc(pname(l.who))}</b> ${esc(l.text)}</li>`).join('');
}

function renderStatus() {
  if (!G) return;
  const s = st(), el = $('status');
  if (ui.msg) { el.textContent = ui.msg; return; }
  if (s.winner) {
    el.innerHTML = s.winner === 'draw' ? 'Draw by stalemate.' : `<b>${esc(pname(s.winner))}</b> ${G.mode === 'bot' && s.winner === G.human ? 'win' : 'wins'} by ${esc(s.reason)}.`;
    return;
  }
  const who = pname(E.currentPlayer(s));
  const you = G.mode === 'bot' ? 'You' : who;
  if (isBotTurn()) { el.textContent = s.phase === 'draw' ? 'Bot is drawing…' : 'Bot is moving…'; return; }
  const check = E.inCheck(s, s.turn) ? ' <b>Your king is in check!</b>' : '';
  if (s.phase === 'draw') {
    const flipped = s.log.length && /Reverse/.test(s.log[s.log.length - 1].text) ? 'Board turned! ' : '';
    el.innerHTML = `${flipped}${esc(you)}${G.mode === 'local' ? ` (${army(s.turn)})` : ''}: tap the deck to draw.${check}`;
  } else if (s.phase === 'move') {
    el.innerHTML = ui.from === null ? `Pick a ${army(s.turn).toLowerCase()} piece to move.${check}` : 'Pick a square. Tap the piece again to drop it.';
  } else if (s.phase === 'revive') {
    el.innerHTML = 'Pick a lost piece, then an empty square in your first two rows.';
  }
}

// ---------- actions ----------
function after() {
  const s = st();
  ui.from = null;
  save();
  render();
  if (s.winner) { setTimeout(showOver, 500); return; }
  maybeBot();
}

function onDraw() {
  if (!myTurn() || st().phase !== 'draw') return;
  E.draw(st());
  ui.fresh = true;
  const s = st(), c = s.card;
  const rescue = s.phase === 'move' && (c.kind === 'draw2' || c.n === 0) && E.inCheck(s, s.turn);
  if (rescue) flash('In check: you get 1 move to get out.');
  else if (c.kind === 'num' && c.n === 0) flash('Zero. No moves this turn.');
  else if (c.kind === 'skip') flash('Skip! Draw again.');
  else if (c.kind === 'reverse') flash('Reverse! The board turns. You swap armies.');
  else if (c.kind === 'draw2' && s.phase === 'move') flash('+2, nothing to bring back: make 2 moves.');
  after();
}

function onSquare(sq) {
  if (!myTurn()) return;
  const s = st();
  if (s.phase === 'revive') {
    if (!ui.revT) return;
    try { E.revive(s, { t: ui.revT, sq }); } catch (e) { flash(e.message); return; }
    after();
    return;
  }
  if (s.phase !== 'move') return;
  if (ui.from !== null) {
    if (ui.from === sq) { ui.from = null; render(); return; }
    const m = E.turnMoves(s, ui.from).find((x) => x.to === sq);
    if (m) {
      try { E.move(s, { from: m.from, to: m.to }); } catch (e) { flash(e.message); }
      after();
      return;
    }
  }
  const p = s.board[sq];
  if (p && p.c === s.turn) {
    if (E.turnMoves(s, sq).length) ui.from = sq;
    else flash(s.rules.onePiece && (s.moved || []).includes(sq) ? 'That piece already moved this turn.' : 'That piece has no legal move.');
  } else ui.from = null;
  render();
}

function onEnd() {
  if (!myTurn()) return;
  try { E.stop(st()); } catch (e) { flash(e.message); return; }
  after();
}

function maybeBot() {
  if (!isBotTurn() || st().winner) return;
  ui.busy = true;
  render();
  setTimeout(botStep, st().phase === 'draw' ? 800 : 550);
}

function botStep() {
  if (!G || !isBotTurn() || st().winner) { ui.busy = false; if (G) render(); return; }
  const s = st();
  const a = chooseAction(s);
  runAction(s, a);
  if (a.type === 'draw') ui.fresh = true;
  save();
  if (s.winner) { ui.busy = false; render(); setTimeout(showOver, 600); return; }
  if (isBotTurn()) { render(); setTimeout(botStep, s.phase === 'draw' ? 900 : 550); return; }
  ui.busy = false;
  render();
}

function showOver() {
  const s = st();
  if (!s.winner) return;
  const youWon = G.mode === 'bot' && s.winner === G.human;
  $('over-k').textContent = s.winner === 'draw' ? 'Stalemate' : youWon ? 'Nice one' : 'Game over';
  $('over-title').textContent = s.winner === 'draw' ? 'Draw' : G.mode === 'bot' ? (youWon ? 'You win!' : 'Bot wins') : `${pname(s.winner)} wins!`;
  $('over-text').textContent = s.winner === 'draw' ? 'Nobody could move.' : `${pname(s.winner)} won by ${s.reason}.`;
  $('over').hidden = false;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

// ---------- screens ----------
function startGame(mode) {
  const side = opts.side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : opts.side;
  G = { st: E.newGame({ rules: { allMoves: opts.allMoves, onePiece: !opts.wild } }), mode, human: side === 'w' ? 'p1' : 'p2', flip: opts.flip };
  ui = freshUi();
  lastView = null;
  $('over').hidden = true;
  showGame();
  save();
}

function showGame() {
  $('menu').hidden = true;
  $('game').hidden = false;
  render();
  maybeBot();
}

function showMenu() {
  $('game').hidden = true;
  $('menu').hidden = false;
  $('over').hidden = true;
  $('btn-continue').hidden = !loadSave();
  document.querySelectorAll('[data-side]').forEach((x) => x.classList.toggle('on', x.dataset.side === opts.side));
  $('opt-all').checked = opts.allMoves;
  $('opt-wild').checked = opts.wild;
  $('opt-flip').checked = opts.flip;
  const fan = [{ color: 'red', kind: 'num', n: 3 }, { color: 'yellow', kind: 'reverse' }, { color: 'green', kind: 'num', n: 7 }, { color: 'blue', kind: 'draw2' }, { color: 'red', kind: 'skip' }];
  document.querySelector('.menu-fan').innerHTML = fan.map((c, i) => cardHTML(c, '', `style="transform:translateX(-50%) rotate(${(i - 2) * 14}deg)"`)).join('');
}

// ---------- events ----------
$('btn-bot').onclick = () => startGame('bot');
$('btn-local').onclick = () => startGame('local');
$('btn-continue').onclick = () => { G = loadSave(); ui = freshUi(); lastView = null; showGame(); };
document.querySelectorAll('[data-side]').forEach((b) => (b.onclick = () => {
  opts.side = b.dataset.side; saveOpts();
  document.querySelectorAll('[data-side]').forEach((x) => x.classList.toggle('on', x === b));
}));
$('opt-all').onchange = (e) => { opts.allMoves = e.target.checked; saveOpts(); };
$('opt-wild').onchange = (e) => { opts.wild = e.target.checked; saveOpts(); };
$('opt-flip').onchange = (e) => { opts.flip = e.target.checked; saveOpts(); };
const openRules = () => { $('rules').hidden = false; $('btn-rules-close').focus(); };
$('btn-rules').onclick = openRules;
$('btn-help').onclick = openRules;
$('btn-rules-close').onclick = () => ($('rules').hidden = true);
$('btn-menu').onclick = () => { ui.busy = false; showMenu(); };

$('board').addEventListener('click', (e) => {
  const el = e.target.closest('.sq');
  if (el) onSquare(Number(el.dataset.sq));
});
$('revive-list').addEventListener('click', (e) => {
  const el = e.target.closest('.rv');
  if (el) { ui.revT = el.dataset.t; render(); }
});
$('btn-draw').onclick = onDraw;
$('pile').onclick = onDraw;
$('btn-end').onclick = onEnd;

$('btn-again').onclick = () => startGame(G.mode);
$('btn-over-menu').onclick = showMenu;
$('btn-over-board').onclick = () => { $('over').hidden = true; };

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('rules').hidden) { $('rules').hidden = true; return; }
    if (ui.from !== null) { ui.from = null; render(); }
  }
  if ((e.key === ' ' || e.key === 'Enter') && G && !$('game').hidden && e.target === document.body) { e.preventDefault(); onDraw(); }
});

// ---------- boot (keeps a live game across reloads) ----------
window.claude?.hot?.snapshot?.(() => ({ G }));
function boot(data) {
  if (data && data.G && data.G.st && !data.G.st.winner) { G = data.G; ui = freshUi(); showGame(); }
  else showMenu();
}
if (window.claude?.hot?.ready) window.claude.hot.ready(boot);
else boot(window.claude?.hot?.data ?? {});
