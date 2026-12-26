# Blind Market: build spec

Build "Blind Market", a mobile-first multiplayer bluffing auction game (Node.js, Express, socket.io, in-memory, no accounts). Read the existing code first and reuse what works. Build in the phase order at the end.

## Game rules

- Players: 3-12. Room: 4-letter code. Start: 1000 coins.
- 3-6 players: hand 5, rounds = players x 5.
- 7-12 players: hand 3, rounds = players x 3.
- The hand limit counts scoring, special, and action cards together. A player may hold at most 2 action cards.
- The match ends after players x hand-limit auctions (sold or unsold), or earlier when every player is at their limit and has no action card left.
- A player at the hand limit cannot bid. The server rejects the bid and the bid controls are disabled with "Hand full". This applies to bots too. A full peeker can still peek.
- Using an action card frees its slot immediately, so that player may bid again. Recheck capacity after any hand change.
- A full player cannot use Auction Hijack. If playing Hijack would cause its user to fill their hand when the stolen lot is awarded, return Hijack to their tray and cancel the effect.

### Round

1. Players under 100 coins are topped up to 100.
2. 10s window to play action cards.
3. One hidden card. One peeker, from a shuffled queue that shares peeks evenly. The peeker may bid.
4. Timer 35s (options 30/45/60/90). Bid buttons +10 +25 +50 +100, starting at 0. No raising your own top bid. A bid in the last 5s resets the clock to 5s.
5. Highest bidder pays and gets the card. Only the winner and peeker see it. No bids: the card is burned.

### Deck (size = rounds)

About 40% ordinary, 25% negative, 15% special, 20% action. Round down, fill the rest with ordinary. Shuffle.

### Scoring cards (points)

| Card | Points |
| --- | --- |
| Golden Spoon | 40 |
| Silver Watch | 30 |
| Vintage Coin | 20 |
| Diamond Ring | 60 |
| Broken Router | -40 |
| Spoiled Milk | -20 |
| Debt Notice | -60 |

**Special cards** (count toward the hand limit):

- Double Down: doubles your highest positive card.
- Mirror Flip: turns your lowest negative card positive.
- One card can't get both effects, or either one twice.

**Action cards** (separate tray, max 2; each counts toward the total hand limit and is used once):

- Peek Token: see 1 random card of a chosen opponent.
- Tax Collector: take 300 total, split evenly among opponents (round down).
- Blind Swap: swap 1 of your scoring cards with a random card of an opponent, no fee.
- Auction Hijack: play before bidding; take the card from the winner. One hijack per round, first one counts. A full player cannot use it; if taking the lot would fill the hijacker's hand, cancel Hijack and return it to their tray.
- Shield: blocks one Tax Collector or Blind Swap.
- If an auction awards a third action card, choose which action to discard; if no choice is made within 10 seconds, discard the oldest action.

### Score

Card points after specials, +1 per full 100 coins. Ties: first to fill their hand, then most coins, then shared win.

## Safety and reliability

- The server owns the timer, cash, deck, hands and all validation.
- Send card faces only to sockets allowed to see them.
- A bid sends its intended total; reject stale bids.
- Secret player token in localStorage for rejoining.
- Disconnect: show "Reconnecting". Lobby: remove after 60s. Match: keep the seat and auto-pass. If the peeker is gone, nobody peeks.
- A highest bidder who disconnects still wins the card.
- Rejoining restores the current screen, time left, hand and action cards.
- If the server restarts and a room is lost, clear the saved token and show "This table has closed".
- Host can remove players (their cards are burned). If the host is gone for 60s, pass host to the oldest player.
- "Leave table" confirmation plus beforeunload warning.
- Render names, chat and card text with textContent only.

## UI and features

- "Create room", "Join with code", "Practise with bots".
- 12 colour swatches (no duplicates), invite link ?room=ABCD.
- Host lobby settings: player limit (3-12) and timer.
- Text chat in the lobby and match.
- Rules sheet, and a results screen with all hands.
- "Play again" returns everyone to the same room, with coins, hands, deck and match state reset.
- Fits 360px width, 44px tap targets. Always show cash, bid, leader, timer, your hand and sound toggle.

## Edge cases (test these in Phase 1)

- Hijack: the hijacker receives the card. The hijacker and peeker may see it; the original bidder may not.
- If the card is unsold, Hijack is returned to the tray.
- Reject Blind Swap or Peek Token when there is no valid target or card. The action card stays in the tray.
- Log each match: unsold cards.

## Phases

1. Game rules on the server, with tests
2. Hidden cards, bidding, timer
3. Rejoin, leave, remove
4. UI and rules sheet
5. Voice chat over HTTPS, then playtest
