# Decisions

- **Deck composition:** fixed deck proportions are rounded down for each category, then the remaining round slots are filled with ordinary cards.
- **Special card scoring:** Double Down doubles the highest positive card and Mirror Flip turns the lowest negative card positive. One card gets only its own effect.
- **Action tray:** a third action card opens a 10-second discard choice. The oldest card auto-discards if no choice is made.
- **Lobby timer:** the default bid timer is 35 seconds. Lobby choices are 30, 45, 60 and 90 seconds.
- **Full-hand target:** a full-hand choice requires a live opponent with at least one card. The timeout picks the lowest card and a random valid opponent.
- **Full-hand fee:** the player pays the fee, or all remaining cash. An available shield blocks the fee, but it does not block the full-hand give and burn.
- **Bid timer:** the configurable lobby timer accepts 30, 45, 60 or 90 seconds.
- **Lobby ready:** ready is visible to the lobby; the host may start once at least 3 players are seated and every human player is ready. Practice bots count as ready.
- **Rejoin window:** disconnected seats and empty rooms are retained for 60 seconds.
- **Voice:** voice uses peer-to-peer WebRTC and a public STUN server; no TURN relay is bundled.
