# Chuno

Chess + UNO. The cards decide which piece you move.

Play in the browser vs a simple bot, or pass & play with a friend on one device.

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

1. **Setup.** Normal chessboard. Shuffle a 108-card UNO deck, deal 7 to each player, flip a number card to start the pile. White goes first.
2. **Your turn.** Play a card that matches the pile by colour, number or symbol. Then move the piece the card names:

   | Card | Piece |
   |---|---|
   | 0 | King |
   | 1, 2, 3 | Pawn |
   | 4, 5 | Knight |
   | 6, 7 | Bishop |
   | 8 | Rook |
   | 9 | Queen |
   | Reverse | Any piece |
   | Wild | Pick colour, any piece |

3. **Action cards.** Skip: no move, you go again. Draw Two: opponent draws 2, you go again. Wild Draw Four: pick a colour, opponent draws 4, you go again.
4. **A card only counts if its piece can move.** No legal knight move? Your 4s and 5s are dead for now.
5. **Can't or won't play?** Draw one card. If it fits you may play it, otherwise your turn ends.
6. **No check.** Win by capturing the enemy king, or by playing your last card.
7. **Say UNO** before playing your second-to-last card, or draw 2.
8. Castling and en passant work as in chess. Pawns that reach the end become queens.

The rules are our own take on the "chess uno" idea; the mapping lives in `NUM_PIECE` in `js/engine.js`, so it is easy to change.

## Code

| File | What |
|---|---|
| `js/engine.js` | All rules. Pure JS, no DOM, JSON state. Reusable in mobile apps. |
| `js/bot.js` | Simple bot: tries every card + move, scores material, threats and hand size, looks one play ahead after action cards. |
| `js/ui.js` | Web UI: board, hand, pile, pass & play cover screen, saves the game in the browser. |
| `css/style.css` | Felt table look, responsive down to phone width. |
| `tests/engine.test.mjs` | Node tests. |

## Next: iPhone + Android

Plan: wrap this web app with [Capacitor](https://capacitorjs.com) (`npx cap add ios`, `npx cap add android`). The engine stays the same; only store icons, splash screen and haptics are new. Online multiplayer would need a small server that runs `engine.js` as the source of truth.
