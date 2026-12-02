// Chuno web UI. Talks to the engine; all rules live in engine.js.
import * as E from './engine.js';
import { chooseAction, botSaysUno } from './bot.js';

const $ = (id) => document.getElementById(id);
const VS = '︎'; // text style, not emoji
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const SYM = { skip: '⊘', reverse: '⇄', draw2: '+2', wild: 'W', wild4: '+4' };
const SAVE_KEY = 'chuno-save-v1';
const COLOR_ORDER = { red: 0, yellow: 1, green: 2, blue: 3 };

let G = null; // { st, mode: 'bot' | 'local', human: 'w' | 'b' }
let ui = freshUi();
let side = 'w';
let msgTimer = null;

function freshUi() {
  return { cardId: null, info: null, from: null, color: null, cover: false, busy: false, msg: '', fresh: false, overHidden: false };
}

// ---------- helpers ----------
const st = () => G.st;
const botColor = () => E.other(G.human);
const name = (c) => (G.mode === 'bot' ? (c === G.human ? 'You' : 'Bot') : c === 'w' ? 'White' : 'Black');
// Whose cards are on screen (bottom).
const viewer = () => (G.mode === 'bot' ? G.human : st().turn);
const myTurn = () => !st().winner && !ui.busy && !ui.cover && (G.mode === 'local' || st().turn === G.human);
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function save() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G)); } catch { /* private mode */ }
}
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
function cardHTML(c, cls = '', tag = 'span', attrs = '') {
  const piece = E.cardPiece(c);
  const wild = E.isWild(c);
  const corner = c.kind === 'num' ? c.n : SYM[c.kind];
  let center, lab;
  if (piece && piece !== 'any') { center = `<span class="g">${GLYPH[piece]}${VS}</span>`; lab = E.PIECE_NAME[piece]; }
  else if (piece === 'any') { center = `<span class="g sym">${c.kind === 'wild' ? 'W' : '⇄'}</span>`; lab = 'Any piece'; }
  else { center = `<span class="g sym">${SYM[c.kind]}</span>`; lab = 'Go again'; }
  return `<${tag} class="card ${wild ? 'wild' : ''} ${cls}" data-color="${c.color || ''}" ${attrs} aria-label="${esc(E.cardName(c) + ', ' + lab)}">
    <span class="oval"></span>${center}<span class="k tl">${corner}</span><span class="k br">${corner}</span><span class="lab">${lab}</span></${tag}>`;
}
const backHTML = () => `<span class="card back"><span class="back-logo">CHUNO</span></span>`;

// ---------- render ----------
function render() {
  if (!G) return;
  renderBoard();
  renderPanel();
  renderStatus();
  $('cover').hidden = !ui.cover;
  if (ui.cover) $('cover-title').textContent = `${name(st().turn)}'s turn`;
}

function renderBoard() {
  const s = st(), v = viewer();
  const order = [...Array(64).keys()];
  if (v === 'b') order.reverse();
  const sel = ui.cardId !== null && ui.info?.needsMove;
  const froms = new Set(sel ? ui.info.moves.map((m) => m.from) : []);
  const tgts = new Map(sel && ui.from !== null ? ui.info.moves.filter((m) => m.from === ui.from).map((m) => [m.to, m]) : []);
  const bottomRow = v === 'w' ? 7 : 0, leftFile = v === 'w' ? 0 : 7;
  $('board').innerHTML = order.map((sq) => {
    const r = sq >> 3, f = sq & 7, p = s.board[sq];
    const cls = ['sq', (r + f) % 2 ? 'd' : 'l'];
    if (s.lastMove && (s.lastMove.from === sq || s.lastMove.to === sq)) cls.push('last');
    if (sel && ui.from === null && froms.has(sq)) cls.push('can');
    if (sel && froms.has(sq) && ui.from !== null) cls.push('can');
    if (ui.from === sq) cls.push('sel');
    if (tgts.has(sq)) cls.push('tgt', p || tgts.get(sq).ep ? 'cap' : '');
    const piece = p ? `<span class="pc ${p.c}">${GLYPH[p.t]}${VS}</span>` : '';
    const coords = (r === bottomRow ? `<span class="coord f">${'abcdefgh'[f]}</span>` : '') + (f === leftFile ? `<span class="coord r">${8 - r}</span>` : '');
    const label = E.sqName(sq) + (p ? ' ' + (p.c === 'w' ? 'white ' : 'black ') + E.PIECE_NAME[p.t] : '');
    return `<button class="${cls.join(' ')}" data-sq="${sq}" aria-label="${label}" tabindex="${sel ? 0 : -1}">${coords}${piece}</button>`;
  }).join('');
}

function sortedHand(hand) {
  return [...hand].sort((a, b) => (COLOR_ORDER[a.color] ?? 9) - (COLOR_ORDER[b.color] ?? 9) || (a.n ?? 10) - (b.n ?? 10) || a.kind.localeCompare(b.kind));
}

function renderPanel() {
  const s = st(), me = viewer(), opp = E.other(me);
  $('me-name').textContent = name(me);
  $('opp-name').textContent = name(opp);
  $('me-dot').className = 'dot ' + me;
  $('opp-dot').className = 'dot ' + opp;
  const n = (k) => `${k} card${k === 1 ? '' : 's'}`;
  $('me-count').textContent = n(s.hands[me].length);
  $('opp-count').textContent = n(s.hands[opp].length);
  document.querySelector('.player.me').classList.toggle('turn', s.turn === me && !s.winner);
  document.querySelector('.player.opp').classList.toggle('turn', s.turn === opp && !s.winner);

  $('opp-hand').innerHTML = Array(Math.min(s.hands[opp].length, 14)).fill(0).map(backHTML).join('');

  const hand = s.hands[me];
  if (ui.cover) {
    $('hand').innerHTML = hand.map(backHTML).join('');
  } else {
    const live = myTurn() && s.turn === me;
    $('hand').innerHTML = sortedHand(hand).map((c) => {
      const ok = live && E.cardInfo(s, c).playable;
      const cls = [ok ? 'ok' : 'no', ui.cardId === c.id ? 'selc' : '', s.drawn === c.id ? 'drawn' : ''].join(' ');
      return cardHTML(c, cls, 'button', `data-id="${c.id}"`);
    }).join('');
  }

  const top = s.discard[s.discard.length - 1];
  const under = s.discard.length > 1 ? s.discard[s.discard.length - 2] : null;
  $('discard').innerHTML = (under ? cardHTML(under, '', 'span', 'style="transform:rotate(-8deg)"') : '') + cardHTML(top, ui.fresh ? 'fresh' : '', 'span', 'style="transform:rotate(4deg)"');
  ui.fresh = false;
  $('cur-color').style.background = `var(--${s.color})`;
  $('cur-color').title = s.color;
  $('pile-n').textContent = s.deck.length;

  const live = myTurn() && s.turn === me;
  const canDrawNow = live && s.drawn === null && ui.cardId === null;
  $('btn-draw').disabled = !canDrawNow;
  $('pile').disabled = !canDrawNow;
  $('btn-draw').hidden = s.drawn !== null && live;
  $('btn-pass').hidden = !(live && s.drawn !== null);
  $('btn-cancel').hidden = !(live && ui.cardId !== null);
  const uno = $('btn-uno');
  uno.disabled = !(live && hand.length === 2 && !s.uno[me]);
  uno.classList.toggle('said', !!s.uno[me]);
  uno.textContent = s.uno[me] ? 'UNO! ✓' : 'UNO!';

  const you = (l) => G.mode === 'bot' && l.who === G.human;
  const verb = (l) => (you(l) ? l.text.replace(/^Draws/, 'draw').replace(/^Passes/, 'pass').replace('draws', 'draw') : l.text);
  $('log').innerHTML = s.log.slice(-8).reverse().map((l) => `<li><b>${esc(name(l.who))}</b> ${esc(verb(l))}</li>`).join('');
}

function renderStatus() {
  if (!G) return;
  const s = st(), el = $('status');
  if (ui.msg) { el.textContent = ui.msg; return; }
  if (s.winner) { el.innerHTML = s.winner === 'draw' ? 'Draw. Nobody can move.' : `<span><b>${esc(name(s.winner))}</b> ${s.winner === 'w' || s.winner === 'b' ? (G.mode === 'bot' && s.winner === G.human ? 'win' : 'wins') : ''}: ${esc(s.reason)}.</span>`; return; }
  if (ui.cover) { el.textContent = `Hand the device to ${name(s.turn)}.`; return; }
  if (G.mode === 'bot' && s.turn !== G.human) { el.textContent = 'Bot is thinking…'; return; }
  if (ui.cardId !== null && ui.info?.needsMove) {
    const what = ui.info.piece === 'any' ? 'any piece' : `a ${E.PIECE_NAME[ui.info.piece]}`;
    el.innerHTML = ui.from === null ? `Pick ${what} to move.` : 'Pick a square. Tap the card again to cancel.';
    return;
  }
  if (s.drawn !== null) { el.innerHTML = 'You drew a card that fits. <b>Play it</b> or pass.'; return; }
  const top = s.discard[s.discard.length - 1];
  const sym = top.kind === 'num' ? top.n : E.KIND_NAME[top.kind];
  const who = G.mode === 'local' ? `${name(s.turn)}, play` : 'Your turn. Play';
  el.innerHTML = `${who} a <b>${s.color}</b> card or a <b>${esc(sym)}</b>, or draw.`;
}

// ---------- actions ----------
function clearSel() {
  ui.cardId = null; ui.info = null; ui.from = null; ui.color = null;
}

function onCard(id, el) {
  if (!myTurn()) return;
  const s = st();
  if (ui.cardId === id) { clearSel(); render(); return; }
  const card = s.hands[s.turn].find((c) => c.id === id);
  if (!card) return;
  const info = E.cardInfo(s, card);
  if (!info.playable) {
    el?.classList.remove('shake'); void el?.offsetWidth; el?.classList.add('shake');
    flash(info.why + '.');
    return;
  }
  clearSel();
  ui.cardId = id; ui.info = info;
  if (E.isWild(card)) { $('picker').hidden = false; $('picker').querySelector('.cbtn').focus(); return; }
  continueSel();
}

function continueSel() {
  if (!ui.info.needsMove) return doPlay(null);
  const froms = [...new Set(ui.info.moves.map((m) => m.from))];
  if (froms.length === 1) ui.from = froms[0];
  render();
}

function onSquare(sq) {
  if (!myTurn() || ui.cardId === null || !ui.info?.needsMove) return;
  const moves = ui.info.moves;
  if (ui.from !== null) {
    const m = moves.find((x) => x.from === ui.from && x.to === sq);
    if (m) return doPlay(m);
  }
  ui.from = moves.some((x) => x.from === sq) ? sq : null;
  render();
}

function doPlay(move) {
  const s = st(), prev = s.turn;
  try {
    E.play(s, { cardId: ui.cardId, move, color: ui.color });
  } catch (e) {
    clearSel(); flash(e.message); render(); return;
  }
  clearSel();
  ui.fresh = true;
  after(prev);
}

function after(prev) {
  const s = st();
  save();
  if (s.winner) { render(); showOver(); return; }
  if (G.mode === 'local' && s.turn !== prev) ui.cover = true;
  render();
  maybeBot();
}

function onDraw() {
  if (!myTurn() || st().drawn !== null || ui.cardId !== null) return;
  const s = st(), prev = s.turn;
  const res = E.draw(s);
  if (res.card && !res.playable) flash(`You drew ${E.cardName(res.card)}. It doesn't fit, turn over.`);
  else if (!res.card) flash('No cards left to draw. Turn passes.');
  after(prev);
}

function onPass() {
  if (!myTurn()) return;
  const prev = st().turn;
  clearSel();
  E.pass(st());
  after(prev);
}

function maybeBot() {
  if (G.mode !== 'bot' || st().winner || st().turn !== botColor()) return;
  ui.busy = true;
  render();
  setTimeout(botStep, 750);
}

function botStep() {
  if (!G || G.mode !== 'bot') return;
  const s = st();
  if (s.winner || s.turn !== botColor()) { ui.busy = false; render(); return; }
  if (s.hands[s.turn].length === 2 && botSaysUno()) E.sayUno(s);
  const a = chooseAction(s);
  if (a.type === 'play') { E.play(s, a); ui.fresh = true; }
  else if (a.type === 'draw') E.draw(s);
  else E.pass(s);
  save();
  if (s.winner) { ui.busy = false; render(); showOver(); return; }
  if (s.turn === botColor()) { render(); setTimeout(botStep, 850); return; }
  ui.busy = false;
  render();
}

function showOver() {
  const s = st();
  ui.overHidden = false;
  const youWon = G.mode === 'bot' && s.winner === G.human;
  $('over-k').textContent = s.winner === 'draw' ? 'Stalemate' : youWon ? 'Nice one' : 'Game over';
  $('over-title').textContent = s.winner === 'draw' ? 'Draw' : G.mode === 'bot' ? (youWon ? 'You win!' : 'Bot wins') : `${name(s.winner)} wins!`;
  $('over-text').textContent = s.winner === 'draw' ? 'Nobody could move.' : `${name(s.winner)} ${s.reason}.`;
  $('over').hidden = false;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

// ---------- screens ----------
function startGame(mode) {
  const human = mode === 'bot' ? (side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : side) : 'w';
  G = { st: E.newGame(), mode, human };
  ui = freshUi();
  if (mode === 'local') ui.cover = true;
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
  const fan = [{ color: 'red', kind: 'num', n: 9 }, { color: 'yellow', kind: 'num', n: 4 }, { color: null, kind: 'wild' }, { color: 'green', kind: 'num', n: 1 }, { color: 'blue', kind: 'num', n: 8 }];
  $('btn-continue').hidden = !loadSave();
  document.querySelector('.menu-fan').innerHTML = fan.map((c, i) => cardHTML({ id: -1, ...c }, '', 'span', `style="transform:translateX(-50%) rotate(${(i - 2) * 14}deg)"`)).join('');
}

// ---------- events ----------
$('btn-bot').onclick = () => startGame('bot');
$('btn-local').onclick = () => startGame('local');
$('btn-continue').onclick = () => { G = loadSave(); ui = freshUi(); if (G.mode === 'local') ui.cover = true; showGame(); };
document.querySelectorAll('.side-pick .chip').forEach((b) => (b.onclick = () => {
  side = b.dataset.side;
  document.querySelectorAll('.side-pick .chip').forEach((x) => x.classList.toggle('on', x === b));
}));
const openRules = () => { $('rules').hidden = false; $('btn-rules-close').focus(); };
$('btn-rules').onclick = openRules;
$('btn-help').onclick = openRules;
$('btn-rules-close').onclick = () => ($('rules').hidden = true);
$('btn-menu').onclick = () => { ui.busy = false; showMenu(); };

$('hand').addEventListener('click', (e) => {
  const el = e.target.closest('.card[data-id]');
  if (el) onCard(Number(el.dataset.id), el);
});
$('board').addEventListener('click', (e) => {
  const el = e.target.closest('.sq');
  if (el) onSquare(Number(el.dataset.sq));
});
$('btn-draw').onclick = onDraw;
$('pile').onclick = onDraw;
$('btn-pass').onclick = onPass;
$('btn-cancel').onclick = () => { clearSel(); render(); };
$('btn-uno').onclick = () => { if (myTurn() && E.sayUno(st())) { save(); flash('UNO!'); render(); } };
$('btn-reveal').onclick = () => { ui.cover = false; render(); };

document.querySelectorAll('.cbtn').forEach((b) => (b.onclick = () => {
  $('picker').hidden = true;
  ui.color = b.dataset.c;
  continueSel();
}));
$('btn-pick-cancel').onclick = () => { $('picker').hidden = true; clearSel(); render(); };

$('btn-again').onclick = () => startGame(G.mode);
$('btn-over-menu').onclick = showMenu;
$('btn-over-board').onclick = () => { $('over').hidden = true; };

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  for (const id of ['rules', 'picker']) if (!$(id).hidden) { $(id).hidden = true; if (id === 'picker') { clearSel(); render(); } return; }
  if (ui.cardId !== null) { clearSel(); render(); }
});

// ---------- boot (keeps a live game across page reloads) ----------
window.claude?.hot?.snapshot?.(() => ({ G }));
function boot(data) {
  if (data && data.G && data.G.st && !data.G.st.winner) { G = data.G; ui = freshUi(); if (G.mode === 'local') ui.cover = true; showGame(); }
  else showMenu();
}
if (window.claude?.hot?.ready) window.claude.hot.ready(boot);
else boot(window.claude?.hot?.data ?? {});
