# Decisions

- **Deck composition:** fixed deck proportions are rounded down for each category, then the remaining round slots are filled with ordinary cards.
- **Special card scoring:** Double Down doubles the highest positive card and Mirror Flip turns the lowest negative card positive. One card gets only its own effect.
- **Action tray:** a third action card opens a 10-second discard choice. The oldest card auto-discards if no choice is made.
- **Hand limit:** scoring, special, and action cards all count toward the 5-card or 3-card total. Full players cannot bid; playing an action frees its slot.
- **Hijack:** a full player cannot use Auction Hijack. Cancel and return Hijack if taking the lot would fill its player.
- **Match end:** after player count times hand limit auctions, or earlier when everyone is full and no actions remain.
- **Bid timer:** the configurable lobby timer accepts 30, 45, 60 or 90 seconds.
- **Lobby ready:** ready is visible to the lobby; the host may start once at least 3 players are seated and every human player is ready. Practice bots count as ready.
- **Rejoin window:** disconnected seats and empty rooms are retained for 60 seconds.
- **Voice:** voice uses peer-to-peer WebRTC and a public STUN server; no TURN relay is bundled.
