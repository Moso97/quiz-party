# Quiz Party 🎉

Live multiplayer quiz game. The host builds a quiz, shows a QR code on the big screen, players scan it with their phones, pick a cartoon monster avatar and a nickname, and answer on their phones while a live leaderboard runs on the big screen. Most correct answers wins; faster correct answers earn more points (used as the tie-breaker).

## Run it (2 minutes)

1. Install Node.js 18+ from https://nodejs.org
2. In this folder:
   ```
   npm install
   npm start
   ```
3. Open **http://localhost:3000** on the laptop connected to the projector/TV.
4. Phones must be on the **same Wi-Fi** as that laptop. They scan the QR code (or open the printed address and type the 6-digit PIN).

If the QR code shows the wrong address (e.g. the laptop has several network cards), start it with the right one:
```
PUBLIC_URL=http://192.168.1.25:3000 npm start
```

## How a game goes

1. **Create** — write questions (4 answers each, tick the correct one, choose a time limit per question). Your draft saves automatically in the browser. "Load sample quiz" gives 10 ready questions. You can export/import a quiz as JSON.
2. **Lobby** — press *Create game & QR code*. Players appear on screen as they join. Hover a player to remove them.
3. **Play** — press *Start game*. Each question shows on the big screen and on every phone. The answer is revealed when time runs out or everyone has answered (or press *Show answer now*). Phones turn green or red and show points and rank.
4. **Winners** — after the last question you get a podium + full ranking. *Play again* restarts with the same players.

Scoring: correct answer = 500 points + up to 500 more for speed. The ranking sorts by number of correct answers first, then points.

Players who refresh or lose Wi-Fi rejoin automatically with the same score.

## Put it online (optional)

To play over the internet instead of local Wi-Fi, deploy to any Node host that supports WebSockets (Render, Railway, Fly.io, a VPS) and set `PUBLIC_URL` to the site's https address so the QR code points there.

## Files

- `server.js` — rooms, players, timers, scoring (Express + Socket.IO)
- `public/index.html` — host screen: quiz editor, QR lobby, live game, podium
- `public/play.html` — player phone screen
- `public/avatar.js` — the cartoon monster avatars (12 colours × 4 bodies × 5 eyes × 4 mouths × 6 tops)
- `public/style.css` — shared look

Games live in memory: restarting the server ends running games (quizzes stay saved in the host's browser).
