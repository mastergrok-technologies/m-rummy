# Table voice chat: design

Date: 2026-12-22 · Status: approved for planning

## Intent

Friends seated at a table want to talk while they play instead of only typing, mostly from phone browsers. Voice should feel like a group call scoped to one table: tap to join, mute when needed, see who is talking, and have it just work on mobile data.

## Goals

- Seated human players at a table can join that table's voice call, mute or unmute, and leave.
- Each seat shows whether that player is in the call, muted or speaking.
- Calls connect on mobile data (carrier-grade NAT), not only home Wi-Fi.
- Works in iPhone Safari and Android Chrome. Everything stays usable on the one-screen phone table.
- Deployments without a configured relay behave exactly as today (no voice button).

## Non-goals (this version)

- Recording, push-to-talk, per-player volume, video, noise settings.
- Voice for people who are not seated, including invitees who have not joined. Bots never join.
- Being in two tables' calls at once.
- A self-hosted media server or relay on Hostinger. Shared hosting cannot run one.

## Anti-goals (failure even if it "works")

- A microphone turning on without an explicit tap.
- Audio, connection-setup messages or relay credentials reaching anyone not seated at that table.
- Voice traffic slowing turns, causing stale-version (409) errors on moves, or re-rendering the hand.
- Breaking the PHP + static files deployment: no WebSockets, Node runtime, Composer or build step.

## Constraints

- Runtime is PHP 8.2+ and static ES modules. Every request serializes through one `flock` and rewrites `data/state.json`.
- The client polls `/api/tables` about every 1.2s. Rate limits are 180 requests/min per user and 60 POSTs/min per user. POST bodies are capped at 8 KB today.
- CSP is `default-src 'self'` with `connect-src 'self'`. WebRTC media and ICE are not governed by CSP, so no CSP change is needed. No `Permissions-Policy` blocks the microphone.
- `app.js` owns state, timers and requests. `ui/**` stays pure. New static files must be added to `public/router.php`, the `check` script and the release file lists.

## Approaches considered

1. **Direct peer-to-peer only, no outside services.** Free and private, but often fails on mobile data.
2. **Add a public STUN server.** Connects more often, but is still unreliable on carrier NAT. Exposes IPs to a third party.
3. **STUN plus a hosted TURN relay (chosen).** Reliable on mobile data. Audio stays end-to-end encrypted (DTLS-SRTP), and the relay only forwards encrypted packets. It is the first external dependency, and it is configured by the operator.

**Chosen: 3.** Players are mostly on phones, where option 1 and 2 calls would frequently fail.

## Design

### Topology and media

- Full mesh WebRTC, audio only (Opus). Up to 5 peer connections per phone at a 6-player table.
- `getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}})`, called only from the Join voice tap.
- Remote audio plays through one hidden `<audio autoplay playsinline>` per peer, kept in a container outside `#app` so table re-renders never touch it.
- Muting disables the local track (`track.enabled = false`) and tells the server, so others see the muted icon.

### Signaling over the existing poll

- **Non-trickle ICE.** A peer waits for ICE gathering to complete (or 4s, whichever is first), then sends one complete SDP. Each pair costs one offer and one answer, with no per-candidate messages, which keeps within rate limits.
- **Glare-free roles.** For each pair, the player with the lexicographically smaller id sends the offer. The other answers.
- **Recovery.** If a connection is `failed`, stays `disconnected` for 5s, or is not connected 15s after starting, the offerer retries once with a fresh offer (ICE restart). After that the seat shows "can't connect" and the player can rejoin.

### Server state (per room, outside the game `version`)

- `room.voice.members[playerId] = {muted: bool, joinedAt, seenAt}`.
- `room.voice.signals = [{seq, from, to, kind: 'offer'|'answer', sdp, time}]`, plus `room.voice.seq` (a counter).
- Voice changes **never** bump `room.version`, so moves never get 409s from voice activity.
- Limits: SDP ≤ 12,000 chars; per room at most 60 queued signals and 256 KB of queued SDP, and at most 64 KB queued for any one recipient. A signal that would pass a cap is refused ("Voice is busy"), never made room for by dropping older ones, so an offer never loses its answer; the offerer treats the refusal as a failed attempt and retries after 3s through the usual one-restart path. Signals expire after 60s. A member whose `seenAt` is older than 25s is removed (closed tab or lost network).
- Leaving the table (`rummy_leave`) removes the player from voice. Expired or deleted rooms take their voice state with them.

### API

- `POST /api/action` with `action: 'voice'` and `op` set to one of:
  - `join`: requires voice enabled, a seated non-bot player, and the room existing. Adds a member, removes this player from voice in any other room, and returns `iceServers`, plus `iceTtl` (seconds) when Mode B mints credentials. Mode A's static credentials have no expiry, so they carry none.
  - `ice`: requires voice enabled and the caller to be a current voice member. Returns fresh `iceServers` (and `iceTtl`), and changes nothing: not membership, signals, `version` or `updatedAt`.
  - `leave`
  - `mute` with `muted: bool`
  - `signal` with `to`, `kind` and `sdp`. The recipient must be a current voice member.

  Voice ops bypass the version check (like `arrange`) and have their own limit, `voice:$id`, of 40/min. They still count toward the per-user and per-POST limits.
- POST bodies for `route=action` may be up to 16 KB, because SDP can exceed 8 KB on Safari. Other routes keep 8 KB.
- `GET /api/tables` gains `voice=<code>&voiceAck=<seq>`:
  - The server records `seenAt`.
  - It deletes this player's signals with `seq ≤ voiceAck`, so delivery is acknowledged and nothing is lost if a response drops.
  - It returns `voice: {code, enabled, members: [{id, muted}], signals: [only those addressed to me]}`.
- Each table view carries `voiceEnabled` and a public `voice.members` roster (ids and muted flags only), so seats can show icons for players who are not in your call.
- `rummy_public` is unchanged. Hands and stock stay hidden. Signals are only ever returned to their addressee.

### Relay configuration (`server/config.php`)

```php
'voice' => [
    'enabled' => true,
    // Mode A, static: the provider's long-lived username/credential (e.g. Metered, ExpressTURN).
    'ice_servers' => [
        ['urls' => ['stun:stun.example.com:3478']],
        ['urls' => ['turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:443?transport=tcp'],
         'username' => '…', 'credential' => '…'],
    ],
    // Mode B, shared secret (TURN REST API, e.g. coturn use-auth-secret): set these instead
    // of username/credential; the server mints per-player credentials valid for credential_ttl seconds.
    'turn_urls' => [],
    'turn_secret' => '',
    'credential_ttl' => 14400,
],
```

- Voice is enabled only when `enabled` is true and at least one TURN URL is configured, in either mode.
- Mode B credentials use the standard TURN REST format: username `expiry:playerId`, credential `base64(hmac-sha1(secret, username))`.
- Credentials go out only in the `join` and `ice` responses, and only to seated players (`ice`: current voice members).
- Long calls refresh Mode B credentials. The client records when they expire (`iceTtl` after receipt). Before an ICE restart, or before building a new connection, it fetches fresh ones with `op: 'ice'` if they expire within 10 minutes, then applies them to existing connections with `setConfiguration`. Concurrent refreshes share one request. A failed refresh keeps the old credentials, without a toast.
- Providers that need a server-side API call to mint credentials (Cloudflare, Twilio) are out of scope for v1. The setup guide says so.

### Client

- **`public/voice.js` (new, stateful controller).** Exposes `createVoice({request, onChange})`. It owns the microphone stream, peer connections, audio elements and speaking detection (WebAudio `AnalyserNode`, roughly every 200ms). It consumes `voice` poll payloads and tracks the ack. It also handles roles, recovery and cleanup on `pagehide`, by sending a `leave` with `fetch(..., {keepalive: true})`.
- **`app.js`.**
  - Wires the controller in: it passes `voice`/`voiceAck` on every poll while in a call and feeds results back.
  - It renders controls through the pure renderer, and applies seat indicators by updating `data-voice` attributes in place, as presence badges do. This preserves hand and chat focus.
  - It ends the call when you leave that table, sign out, or go Home / switch tables.
- **`public/ui/voice.js` (new, pure).** Markup for the call bar, from explicit inputs: enabled, inCall, muted, connecting/failed counts, number of people talking and permission state. Escapes all values.
- **UI.**
  - A **Join voice** button sits in the table heading row.
  - In a call, a compact bar under the table toolbar shows **Mute/Unmute**, **Leave voice** and "N in call".
  - Seat chips (game and waiting room) show an icon for in call, muted or speaking. The speaking state is an accent ring on the avatar.
  - Toasts cover microphone denied, relay not reachable and peer can't connect.
  - It all fits the one-screen phone table: the bar is one 40px row, and the game table rules absorb it.

### Phone specifics

- iOS needs `getUserMedia` and the first `audio.play()` inside the tap. Remote `<audio>` elements created later play because capture is active.
- If the browser suspends audio when backgrounded, a `visibilitychange` back to visible resumes playback and the `AudioContext`. If the server meanwhile removed the member for missing polls, the controller rejoins automatically, first reopening the microphone if the phone ended its track (if that fails the call ends with "Tap Join voice to reconnect"). If it vanishes from the roster within 20s of being listed, or its own session changes, the same account joined voice on another device: the call ends here with "Voice moved to another device" and no automatic rejoin.
- Bluetooth and headset routing is left to the OS.

## Testing

- **PHP (`test/voice.php`, added to `npm test`).** Covers:
  - join/leave/mute permissions: seated only, no bots, voice disabled, one call at a time
  - signal addressing, ack deletion, expiry and caps
  - stale-member pruning
  - leaving the table removes you from voice
  - voice actions do not change `version`
  - Mode B credential format and TTL
  - views never include other players' signals
- **HTTP (`test/http.test.mjs`).** A two-player flow: join, an offer delivered only to the addressee, the ack clears it, and a 16 KB action body is accepted.
- **Node (`test/ui-modules.test.mjs`).** Pure call-bar markup, escaping, and the offer-role helper.
- **Browser (`test/ui.test.mjs`).** Two Chrome pages with fake media devices and an in-memory signaling relay in the route mock. Both join, a peer connection reaches `connected`, mute shows on the other seat, leaving clears the roster, and the call bar fits 360px and 844×390.

## Left to the builder

- Exact icon glyphs and copy, within the existing tone.
- The analyser threshold for "speaking".
- Whether the call bar shares a row with the table switcher on sideways phones.

## Operator follow-up

See `docs/VOICE_CHAT.md`: choosing a relay provider, `config.php` settings, HTTPS and permission notes, testing on two phones on mobile data, cost and privacy notes, and troubleshooting.
