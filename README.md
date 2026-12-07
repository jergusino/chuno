# Chuno

Chess + UNO. The cards decide which piece you move.

Play in the browser vs a simple bot, or 2 players on one device.

## Deploy

Static site, no build. Point any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages) at the repo root; `index.html` is the entry.

## Run it

No build step. Any static server works:

```bash
python3 -m http.server 5173   # then open http://localhost:5173
# or
npm start
```

Tests (engine rules + 100 bot-vs-bot games):

```bash
npm test
```

## Rules

Normal chessboard and a shuffled UNO deck **without wild cards** (100 cards). White starts. On your turn, draw the top card:

| Card | What happens |
|---|---|
| 1–9 | Make that many moves, each with a different piece. |
| 0 | No moves. Turn over. |
| Skip | Your opponent loses their turn. Draw again. |
| Reverse | The board turns around: you swap armies with your opponent. |
| +2 | Bring back up to 2 of your lost pieces onto empty squares in your first two rows. Nothing lost? Make 2 moves instead. |

1. Normal chess moves. You may never leave your own king in check.
2. Giving check ends your turn right away.
3. Checkmate wins.
4. In check and drew a 0 or +2? You still get 1 move to get out.
5. Each piece moves once per turn (castling counts for king and rook). The "Wild" option turns this off.
6. You can end your turn early, but not while in check, and not if "Must use every move" is on.
7. Castling and en passant work as normal. Pawns that reach the end become queens.

Rules 1–5 are our addition: without them a 4+ card lets you take the king on turn one.

### Balance notes (bot-vs-bot, ~500 games per setup)

| Setup | Median game | Over by turn 4 | Winner's extra moves drawn | p1 / p2 wins |
|---|---|---|---|---|
| Before (same piece many times, no rescue) | 6 turns | 34% | +44% | 51% / 49% |
| Now (one move per piece, rescue, +2 fallback) | 16 turns | 5% | +15% | 50% / 50% |

Before, a third of all wins came from the loser drawing a 0 or +2 while in check. That can no longer happen.

## Code

| File | What |
|---|---|
| `js/engine.js` | All rules. Pure JS, no DOM, JSON state. Reusable in mobile apps. |
| `js/bot.js` | Simple bot: tries every move plus one follow-up, scores material, threats and king safety, hunts for mate. |
| `js/ui.js` | Web UI: board, deck, move counter, bring-back tray, board spin on Reverse. Saves the game in the browser. |
| `css/style.css` | Felt table look, responsive down to phone width. |
| `tests/engine.test.mjs` | Node tests. |

## Next: iPhone + Android

Plan: wrap this web app with [Capacitor](https://capacitorjs.com) (`npx cap add ios`, `npx cap add android`). The engine stays the same; only store icons, splash screen and haptics are new. Online multiplayer would need a small server that runs `engine.js` as the source of truth.
