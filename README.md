# Blind Market

Blind Market is a mobile-first multiplayer bluffing auction game for 3-12 players.

## Local run

Requires Node.js 18 or newer.

```bash
npm install
npm start
```

Open `http://localhost:3000`. The terminal also prints a LAN URL for phones on the same Wi-Fi.

## Test

```bash
npm test
```

## Deploy to Render

1. Push this repository to GitHub or GitLab.
2. In Render, choose **New > Blueprint** and select the repository.
3. Render will read `render.yaml`, install dependencies, and start `npm start`.
4. Use the generated HTTPS URL. It is required for microphone access.

The room state is intentionally in memory. Re-deploying or restarting the service closes all rooms. `render.yaml` uses a single web service with sticky-free in-memory Socket.IO traffic.

## Voice chat

Press **Join voice** only when you want microphone access. Browsers ask for permission at that point. Voice uses WebRTC with a public STUN server and falls back to no relay on networks that cannot connect peer-to-peer. Voice is not available reliably over plain HTTP outside localhost.

## Game

- 3-6 players receive 5-card hands and play 5 rounds per player.
- 7-12 players receive 3-card hands and play 3 rounds per player.
- Scoring, special and action cards all count toward that hand limit; players at the limit cannot bid.
- The game can end early when every player is full and has no unused action card.
- Players start with 1000 coins. A player below 100 coins is topped up at round start.
- A peeker is chosen from a shuffled queue that shares peeks evenly.
- The peeker may bid with everyone else.
- The host can start the match once at least 3 players are seated and every human player is ready. Practice bots count as ready.
- Each bid sends an increment of 10, 25, 50 or 100. Raising in the final 5 seconds resets the bid clock to 5 seconds.
- The match ends after player count times hand limit auctions, or earlier when everyone is full and has no unused action card.
- The server owns timers, cash, deck, cards and validation.

## Rejoin

The browser stores a secret seat token. Reopening the page rejoins the current room and screen. Opening the same token in another tab transfers the seat to the newest tab. A host removal invalidates that player's token.