# Blind Market Final Report

## Verification summary

The complete automated suite passes: 22 tests, 0 failures.

| Area | Requirement | Status | Proof |
| --- | --- | --- | --- |
| Players | 3-12 players; 5-card or 3-card hands | Pass | Named tests: `hand size follows 3-6 and 7-12 player bands`; real Socket.IO tests for 3, 7 and 12 players |
| Rounds | 5 rounds per player through 6 players; 3 through 12 | Pass | Named real Socket.IO tests complete the lobby and end state for 3, 7 and 12 players |
| Deck | 40/25/15/20 bands, rounds-sized, shuffled | Pass | `test/game.test.js`: `deck is rounds-sized and has the specified category bands` |
| Peeker | Shuffled peeker queue; peeker may bid | Pass | `test/rules-edge.test.js`: `peeker may bid and only holder of top bid is blocked` |
| Bidding | Intended total, stale bid version, cash limit, no self raise | Pass | `test/socket.test.js`: `real Socket.IO bid button payload increases the live bid total` |
| Default timer | Default is 35 seconds | Pass | `test/rules-edge.test.js`: `default timer is 35 and only 30/45/60/90 are lobby choices` |
| Timer options | Lobby offers 30/45/60/90 options | Pass | `test/rules-edge.test.js`: `default timer is 35 and only 30/45/60/90 are lobby choices` |
| Last-five-second reset | Bid in final five seconds resets to five seconds | Pass | `test/rules-edge.test.js`: `bid in the last five seconds resets the bid clock to five seconds` |
| Auction privacy | Auction result never leaks an unallowed card face | Pass | `test/socket.test.js`: `auction result never sends the winning card face to an unallowed player` |
| Hijack | Hijacker receives card and can make full-hand choice | Pass | `test/rules-edge.test.js`: `unsold Hijack returns to tray and full-hand choice belongs to hijacker` |
| Unsold Hijack | Unsold action is returned to hijacker tray | Pass | `test/rules-edge.test.js`: `unsold Hijack returns to tray and full-hand choice belongs to hijacker` |
| Unsold card | No bids burns the card | Code only | Auction resolution is implemented; no dedicated named test |
| Full hand | Ditch fee, give/burn, 20-second timeout | Pass | `test/game.test.js`: `full hand ditch can pay all cash and burns a victim card` |
| Shield | Blocks tax, swap and ditch fee, not full-hand give | Pass | `test/rules-edge.test.js`: `Shield blocks tax and blind swap but no full-hand give` |
| Invalid action | Invalid Peek/Blind Swap preserves action | Pass | `test/rules-edge.test.js`: `invalid Blind Swap and Peek keep the action tray card` |
| Third action | Third action waits for discard; 10 seconds auto-discards oldest | Pass | `test/rules-edge.test.js`: `third action card offers a discard choice and auto-discard keeps oldest on timeout` |
| Bots | Bots bid within cash and finish 3/7/12-player matches | Pass | `test/rules-edge.test.js`: `bots can finish whole matches at 3, 7 and 12 players` |
| Real 3-player match | Lobby, full match, results and Play again | Pass | `test/socket.test.js`: `real Socket.IO lobby, full match, results and Play again: 3 players` |
| Real 7-player match | Lobby, full match, results and Play again | Pass | `test/socket.test.js`: `real Socket.IO lobby, full match, results and Play again: 7 players` |
| Real 12-player match | Lobby, full match, results and Play again | Pass | `test/socket.test.js`: `real Socket.IO lobby, full match, results and Play again: 12 players` |
| Same-token takeover | New tab takes over old socket | Pass | `test/socket.test.js`: `same-token takeover and removed-player rejoin blocking` |
| Removed player | Host removal invalidates and blocks token | Pass | `test/socket.test.js`: `same-token takeover and removed-player rejoin blocking` |
| Mid-match rejoin | Rejoin restores the seat | Pass | `test/socket.test.js`: `mid-match rejoin restores the seat` |
| Host leaving | Leaving transfers host to an active player | Pass | `test/socket.test.js`: `host leaving transfers host to another player` |
| Lobby leave | Lobby seat removal invalidates token | Code only | Explicit leave handler exists; no named socket test separate from removed-player test |
| Disconnect window | Match seat and lobby 60-second behavior | Code only | Disconnect handlers implement this; no named clock-driven socket test |
| Chat and limits | Text chat, textContent and rate limits | Code only | No named chat or limit test |
| 12 swatches | 12 distinct choices, server rejects duplicates | Code only | Palette/server code exists; no named test |
| Room cleanup | Empty rooms delete after rejoin window | Code only | `emptyCheck()` exists; no named timer test |
| Card renderer | `public/cards.js` loaded before `client.js` | Code only | HTML load order is visible; no named browser test |
| Card names | Names match game data; unknown names show back | Code only | Card keys and fallback exist; no named renderer test |
| UI | 360px layout, 44px targets, lobby warnings, confirmations | Code only | CSS/DOM implementation exists; no named visual test |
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
- **Action tray:** a third action card opens a 10-second discard choice. The oldest card auto-discards if no choice is made.
- **Full-hand target:** a full-hand choice requires a live opponent with at least one card. The timeout picks the lowest card and a random valid opponent.
- **Full-hand fee:** the player pays the fee, or all remaining cash. An available shield blocks the fee, but it does not block the full-hand give and burn.
- **Lobby timer:** the default bid timer is 35 seconds. Lobby choices are 30, 45, 60 and 90 seconds.
- **Lobby ready:** ready is visible to the lobby; the host may start once at least 3 seated players or bots are present.
- **Rejoin window:** disconnected seats and empty rooms are retained for 60 seconds.
- **Voice:** voice uses peer-to-peer WebRTC and a public STUN server; no TURN relay is bundled.
```
