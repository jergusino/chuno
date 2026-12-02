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

Tests (engine rules + 200 bot-vs-bot games):

```bash
npm test
```

## Rules

Normal chessboard and a shuffled UNO deck **without wild cards** (100 cards). White starts. On your turn, draw the top card:

| Card | What happens |
|---|---|
| 1–9 | Make that many moves. Any pieces; the same piece more than once is fine. |
| 0 | No moves. Turn over. |
| Skip | Your opponent loses their turn. Draw again. |
| Reverse | The board turns around: you swap armies with your opponent. |
| +2 | Bring back up to 2 of your lost pieces onto empty squares in your first two rows. |

1. Normal chess moves. You may never leave your own king in check.
2. Giving check ends your turn right away.
3. Checkmate wins. If your opponent stays in check (they drew a 0), you take the king and win.
4. You can end your turn early, unless the "Must use every move" option is on.
5. Castling and en passant work as normal. Pawns that reach the end become queens.

Rules 1–3 are our addition: without them a 4+ card lets you take the king on turn one.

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
