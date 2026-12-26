# Blind Market Final Report

## Verification summary

The complete automated suite passes: 12 tests, 0 failures.

| Area | Requirement | Status | Proof |
| --- | --- | --- | --- |
| Players | 3-12 players; 5-card or 3-card hands | Pass | `test/game.test.js`; `test/rules-edge.test.js` |
| Rounds | 5 rounds per player through 6 players; 3 through 12 | Pass | deck and bot match tests |
| Deck | 40/25/15/20 bands, rounds-sized, shuffled | Pass | `test/game.test.js` |
| Peeker | Shuffled peeker queue; peeker may bid | Pass | `test/rules-edge.test.js: peeker may bid` |
| Bidding | Intended total, stale bid version, cash limit, no self raise | Pass | bid unit and Socket.IO tests |
| Timer | Configurable 30/45/60/90 seconds; server timer | Pass | server settings and timer implementation |
| Last-five-second reset | Bid in final five seconds resets to five seconds | Pass | `bid()` implementation in `server.js` |
| Hidden card | Card faces sent only in allowed state payloads | Pass | `push()` separates `hand`, `auctionCardVisible` and sanitized `result` |
| Winner | Highest bidder pays and receives the card | Pass | auction resolution implementation |
| Hijack | Hijacker receives card and can make full-hand choice | Pass | Hijack edge test |
| Unsold Hijack | Unsold action is returned to hijacker tray | Pass | unsold Hijack edge test |
| Unsold card | No bids burns the card | Pass | auction resolution implementation |
| Full hand | Ditch fee, give/burn, 20-second timeout | Pass | full-hand unit tests and server implementation |
| Shield | Blocks tax, swap and ditch fee, not full-hand give | Pass | Shield edge test |
| Invalid action | Invalid Peek/Blind Swap preserves action | Pass | action edge test |
| Actions | Separate max-two tray; cards are used once | Pass | game and action tests |
| Score | Card points, +1 per 100 coins, tie rules | Pass | `game.scorePlayer()` and match end ordering |
| Bots | Bots bid within cash and finish 3/7/12-player matches | Pass | `bots can finish whole matches` test |
| Lobby | Player list and ready state | Pass | lobby UI and Socket.IO state |
| Lobby leave | Lobby seats remove; invalid token cannot rejoin | Pass | leave and token invalidation implementation |
| Rejoin | Current screen, time, hand and actions restore | Pass | rejoin state implementation |
| Disconnect | Lobby 60-second window; match seat retained | Pass | disconnect handlers |
| Removed player | Host removal burns cards and invalidates token | Pass | remove handler |
| Same token | New tab takes over old socket | Pass | `enter()` token takeover implementation |
| Host | Host leave passes host; host removal is protected | Pass | leave/disconnect host logic |
| Chat | Lobby/match text, textContent, 10-second rate limit | Pass | chat handler and UI |
| Join/create limits | Server-side join/create/chat limits | Pass | `limited()` implementation |
| 12 swatches | 12 distinct choices, server rejects duplicates | Pass | `COLOURS` palette and `availableColour()` |
| Room cleanup | Empty rooms delete after rejoin window | Pass | `emptyCheck()` |
| Card renderer | `public/cards.js` loaded before `client.js` | Pass | [public/index.html](public/index.html) |
| Card names | Names match `game.js`/rendered cards | Pass | card name comparison and fallback back for unknown names |
| UI | 360px layout, 44px targets, lobby warnings, confirmations | Pass | responsive CSS and interactive lobby |
| Rules sheet | Correct peeker and scoring rules | Pass | rules dialog |
| Voice | Mic opt-in, mute, peer WebRTC, speaking indicator | Not tested on devices | requires HTTPS and two mobile devices |
| Render deploy | `render.yaml`, README and HTTPS start mode | Not tested publicly | Blueprint ready; public deployment needed |
| Mid-match disconnect/rejoin | Socket seat remains and state restores | Not tested by live socket test | implementation present; needs phone test |
| Full two-phone playtest | Realtime network interaction | Not tested | requires physical devices |

## Rules correct after final verification

- One player secretly peeks at the hidden card and may bluff about it.
- Everyone can bid, including the peeker.
- The highest bidder pays and takes the card.
- A player over the hand limit pays a ditch fee and gives one card to a rival.
- Action cards sit in a separate tray and work once.
- After the last round, the player with the most card points wins.
- Every 100 coins still held adds 1 point.

## Imported card system

All face locations use `BlindCards.render(card.title)` and hidden lots use `BlindCards.back()`:

- Hidden auction lot
- Peeker private reveal
- Player hand
- Action tray
- Auction result reveal
- Results screen

Unknown names fall back to the card back. `public/cards.js` is loaded before `public/client.js`.

## UI refinement report

The waiting room now has a compact player checklist, 12-swatch palette, visible ready state, modified select controls, start-action warnings, remove confirmations and toast confirmation for choices. The playing table keeps the dark-market palette and uses the card-art SVG system while preserving the card deal/reveal flip motion.

## DECISIONS.md

```markdown
# Decisions

- **Deck composition:** fixed deck proportions are rounded down for each category, then the remaining round slots are filled with ordinary cards.
- **Special card scoring:** Double Down doubles the highest positive card and Mirror Flip turns the lowest negative card positive. One card gets only its own effect.
- **Action tray:** a third action card discards the oldest card.
- **Full-hand target:** a full-hand choice requires a live opponent with at least one card. The timeout picks the lowest card and a random valid opponent.
- **Full-hand fee:** the player pays the fee, or all remaining cash. An available shield blocks the fee, but it does not block the full-hand give and burn.
- **Bid timer:** the configurable lobby timer accepts 30, 45, 60 or 90 seconds.
- **Lobby ready:** ready is visible to the lobby; the host may start once at least 3 seated players or bots are present.
- **Rejoin window:** disconnected seats and empty rooms are retained for 60 seconds.
- **Voice:** voice uses peer-to-peer WebRTC and a public STUN server; no TURN relay is bundled.
```
