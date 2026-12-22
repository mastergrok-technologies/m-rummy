# Table Voice Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Seated players can join a per-table audio call (WebRTC mesh over a configured TURN relay), with signaling over the existing PHP poll.

**Architecture:**
- `server/voice.php` holds pure voice-state functions over the room array, with time passed in explicitly.
- `bootstrap.php` wires a `voice` action plus a poll extension, and voice changes never touch `room.version`.
- `public/voice.js` is a stateful WebRTC controller used only by `app.js`.
- `public/ui/voice.js` renders the call bar as a pure function. Seat indicators are updated in place, as presence is.

**Tech Stack:** PHP 8.2 (no deps), browser WebRTC + WebAudio, native ES modules, Node `node:test`, Playwright for browser tests.

**Spec:** `docs/superpowers/specs/2026-12-22-voice-chat-design.md`

## Global Constraints

- **Runtime:** PHP 8.2+ and static ES modules only. No WebSockets, Composer, npm runtime deps or build step.
- **Room version:** voice ops and voice polling must never change `room['version']` or `room['updatedAt']`.
- **Size and timing limits:**
  - SDP is at most 12000 characters.
  - At most 60 queued signals per room (oldest dropped). Signals expire after 60000 ms.
  - A member is stale after 25000 ms without `seenAt`.
  - The voice rate limit is `voice:$id`, 40 per 60000 ms.
- **Body size:** POST bodies for `route=action` may be up to 16384 bytes. All other routes stay at 8192.
- **Offer role:** of two player ids, the lexicographically smaller (`strcmp < 0`, JS `<`) sends the offer.
- **ICE:** non-trickle. Send the SDP after `icegatheringstate === 'complete'` or 4000 ms. Recovery is one ICE-restart offer after 15000 ms not connected or on `failed`.
- **Enabled when:** voice is on only if `config.voice.enabled === true` and at least one `turn:`/`turns:` URL exists in `ice_servers[*].urls` or `turn_urls`.
- **Mode B credentials:** username `(now/1000 + credential_ttl) . ':' . playerId`, credential `base64_encode(hash_hmac('sha1', username, turn_secret, true))`. `credential_ttl` defaults to 3600.
- **Privacy:** signals are only returned to their `to`, and relay credentials only in the `join` response.
- **New files:** every new browser module goes in the `check` script, `public/router.php` and the `tools/install-release.php` + `test/deploy.php` required lists. Every new PHP file goes in `check` and the required lists.

## Review Focus

1. **A player leaves the table mid-call.** Their voice membership and queued signals vanish, and others drop that peer. Test: T1 "leaving the table removes voice membership and their signals".
2. **A response is lost on a flaky mobile network.** Signals are deleted only after an ack, and are redelivered until then. Test: T1 "unacknowledged signals are redelivered; acknowledged ones are deleted".
3. **The microphone permission is denied.** The call bar returns to "Join voice", a toast explains it, and no join is sent. Test: T5 "denied microphone shows a toast and sends no join".
4. **A voice op arrives while a move is in flight.** The move's version check is unaffected. Test: T2 "voice actions keep the table version so a pending discard still succeeds".
5. **Someone tries to send a signal to a player who is not seated or not in voice.** It is rejected and nothing is stored. Test: T1 "signals to non-members are rejected".

---

### Task 1: Server voice state (`server/voice.php`)

**Files:**
- Create: `server/voice.php`
- Create: `test/voice.php`
- Modify: `server/game.php` (`rummy_leave` calls `rummy_voice_remove`)
- Modify: `package.json` (`check` gains `php -l server/voice.php`; `test` runs `php test/voice.php` after `test/presence.php`)

**Interfaces (produces; all take `int $now` in ms where time matters):**
- `rummy_voice_config(array $config): array`. Returns `['enabled' => bool, 'iceServers' => list]`. `iceServers` comes without Mode B credentials minted.
- `rummy_voice_ice(array $config, string $playerId, int $now): array`. The list of `{urls, username?, credential?}`, with Mode B credentials minted.
- `rummy_voice_join(array &$room, string $id, int $now): void`. The player must be seated and not a bot, otherwise it throws `RuntimeException('Only seated players can join voice.')`.
- `rummy_voice_leave(array &$room, string $id): void` and `rummy_voice_remove(array &$room, string $id): void`. Both remove the member and every signal from or to them. `remove` is the alias `rummy_leave` uses.
- `rummy_voice_mute(array &$room, string $id, bool $muted): void`. Requires membership.
- `rummy_voice_signal(array &$room, string $from, string $to, string $kind, string $sdp, int $now): void`. `kind` is `offer` or `answer`. Both players must be members. SDP must be at most 12000 characters, valid UTF-8 and contain `v=0`.
- `rummy_voice_poll(array &$room, string $id, int $ack, int $now): array`. Sets `seenAt`, prunes stale members and expired signals, deletes the caller's signals with `seq <= ack`, and returns `['members' => [['id','muted']...], 'signals' => [['seq','from','kind','sdp']...]]`, limited to signals addressed to `$id`.
- `rummy_voice_roster(array $room, int $now): array`. A public `[['id','muted']...]` excluding stale members.
- Room storage: `$room['voice'] = ['members' => [id => ['muted','joinedAt','seenAt']], 'signals' => [...], 'seq' => int]`. The key is absent until first use. Every function treats a missing key as empty.

- [ ] **Step 1: Write the failing tests in `test/voice.php`**

  The file requires `server/bootstrap.php` and `helpers.php`, like `test/presence.php`, and uses `table(3)`. Tests, by name and assertion:
  - `join adds a seated member and bots or strangers are rejected`: `rejects(fn() => rummy_voice_join($r,'nobody',1000), 'seated')`. A bot added via `rummy_bot` is rejected.
  - `voice functions never change version or updatedAt`: `same($r['version'], $before)` after join, mute, signal and poll.
  - `signals reach only their addressee`: p0 signals p1. `rummy_voice_poll($r,'p2',0,t)['signals'] === []`, and p1 receives one with `from = 'p0'`.
  - `unacknowledged signals are redelivered; acknowledged ones are deleted`: two polls with `ack=0` both return it. A poll with `ack=seq` returns `[]`, and the signal is removed from `$r['voice']['signals']`.
  - `signals to non-members are rejected`: the recipient is not in voice. Also rejected: SDP of 12001 characters, SDP without `v=0`, and kind `candidate`.
  - `queue caps at 60 and signals expire after 60 seconds`: after 61 signals, 60 remain and the first seq is gone. A poll at `t+60001` returns none.
  - `stale members are pruned after 25 seconds`: a member last seen at `t` is gone from `rummy_voice_roster($r, t+25001)`, and their signals are deleted.
  - `leaving the table removes voice membership and their signals`: `rummy_leave($r,'p1')` in the lobby, then p1 is not in the roster and no signal has from or to p1.
  - `mute is reflected in the roster`: `[['id'=>'p0','muted'=>true]]`.
  - `voice config is enabled only with a TURN url`: STUN-only means disabled, `enabled=false` means disabled, and a static `turn:` entry means enabled.
  - `shared-secret credentials follow the TURN REST format`: with `turn_secret='s'`, `credential_ttl=60` and now `1000000`, username is `'1060:p0'` and credential is `base64_encode(hash_hmac('sha1','1060:p0','s',true))`.

- [ ] **Step 2: Run it to verify it fails.** Run `php test/voice.php`. Expected: fatal error, undefined function `rummy_voice_join`.
- [ ] **Step 3: Implement `server/voice.php`.** Require it from `server/game.php`, so `helpers.php` and `bootstrap.php` both see it. Add the `rummy_voice_remove` call inside `rummy_leave`.
- [ ] **Step 4: Run the tests to verify they pass.** Run `php test/voice.php && php test/run.php && php test/tables.php`. Expected: all ✓ and exit code 0.
- [ ] **Step 5: Commit** with `feat(voice): server voice state, signaling queue and relay credentials`.

### Task 2: API wiring (`bootstrap.php`, HTTP test)

**Files:**
- Modify: `server/bootstrap.php`
  - Add `'voice' => [...]` to the `$config` defaults.
  - Raise the body limit to 16384 when `$route === 'action'`.
  - Add a `voice` action before the version check.
  - Extend the `tables` route.
  - Add `voiceEnabled` and `voice` (roster) to `rummy_room_view`.
- Modify: `server/config.example.php` (commented `voice` block copied from the spec)
- Test: `test/http.test.mjs`

**Interfaces:**
- **Consumes:** Task 1 functions.
- **Produces, request:** `POST /api/action {code, action:'voice', op:'join'|'leave'|'mute'|'signal', muted?, to?, kind?, sdp?}`.
- **Produces, response:**
  - `join` returns `{iceServers}`.
  - `leave`, `mute` and `signal` return `{ok:true}`.
  - `join` first calls `rummy_voice_leave` on every other joined room.
  - When voice is disabled, the action fails with 400 `Voice chat is not set up on this server.`.
- **Produces, poll:** `GET /api/tables?...&voice=<12-hex>&voiceAck=<int>` adds a top-level `voice: {code, members, signals}`. When not seated, it returns `voice: null`.
- **Produces, room view:** gains `voiceEnabled: bool` and `voice: [['id','muted']...]`.

- [ ] **Step 1: Write the failing HTTP test** `voice signaling delivers offers only to the addressee and survives until acked`.
  - Start the server with `RUMMY_TEST_VOICE=1` in its env, alongside the existing `RUMMY_TEST_DATA_DIR`. The harness configures the server only through env vars and never writes `server/config.php`.
  - In `rummy_api`, when `getenv('RUMMY_TEST_DATA_DIR') && getenv('RUMMY_TEST_VOICE') === '1'`, merge `['voice' => ['enabled' => true, 'ice_servers' => [['urls' => ['turn:127.0.0.1:3478'], 'username' => 'test', 'credential' => 'test']]]]` into the config. Both env vars are required, so production never takes this path.
  - Players A and B are seated and both `join`. The response has an `iceServers` list containing a `turn:` url.
  - A signals B with a 9000-character SDP that starts `v=0`, so the 16 KB body is accepted.
  - A third player C polls and gets no signals. B polls twice with ack 0 and gets the same seq twice. B polls with `ack=seq` and gets none.
  - `room.version` before and after the voice actions is equal.
- [ ] **Step 2: Write the failing HTTP test** `voice actions keep the table version so a pending discard still succeeds`. Take the version, send a `mute`, then send a `draw` with the old version. Expected: 200.
- [ ] **Step 3: Run them to verify they fail.** Run `node --test --test-name-pattern=voice test/http.test.mjs`. Expected: FAIL with an unknown table action.
- [ ] **Step 4: Implement the wiring** with `rummy_limit($store, "voice:$id", 40)` on every voice op.
- [ ] **Step 5: Run the tests to verify they pass.** Run `node --test test/http.test.mjs && php test/voice.php`. Expected: all pass.
- [ ] **Step 6: Commit** with `feat(voice): voice API action and poll signaling`.

### Task 3: Offer-role helper and call bar markup (`public/ui/voice.js`)

**Files:**
- Create: `public/ui/voice.js`
- Test: `test/ui-modules.test.mjs`
- Modify: `package.json` (`check` adds `node --check public/ui/voice.js`)

**Interfaces (produces):**
- `export const shouldOffer = (myId, peerId) => myId < peerId`
- `export function voiceBarMarkup(v, esc)`. The argument is `v = {enabled, inCall, joining, muted, members: number, talking: number, failed: number}`. The function returns an HTML string:
  - `''` when `!enabled`.
  - Not in call: `<button type="button" class="button secondary small voice-join" data-voice="join" aria-pressed="false">🎙 Join voice</button>`. While joining, it is `disabled` and its text is `Connecting…`.
  - In call: `<div class="voice-bar" role="group" aria-label="Voice chat">` containing:
    - a mute button, `data-voice="mute"`, `aria-pressed=${muted}`, with text `Unmute`/`Mute`
    - `<span class="voice-count">${members} in call${talking ? ` · ${talking} talking` : ''}</span>`
    - when `failed` is greater than 0, `<span class="voice-warning">${failed} can't connect</span>`
    - a `data-voice="leave"` button with text `Leave voice`
- `export function seatVoiceState(memberIds, mutedIds, talkingIds, id)`. Returns `''`, `'in'`, `'muted'` or `'talking'`, in that order of precedence: muted beats talking.

- [ ] **Step 1: Write the failing tests** `voice bar renders join, in-call and failure states without unescaped input` and `offer role and seat voice state are deterministic`.
  - Assertions: `voiceBarMarkup({enabled:false}, esc) === ''`. The join text is present. The in-call markup contains `aria-pressed="true"` when muted, `3 in call · 1 talking` and `1 can't connect`.
  - `shouldOffer('a','b') === true` and `shouldOffer('b','a') === false`.
  - `seatVoiceState(['x'],['x'],['x'],'x') === 'muted'`.
- [ ] **Step 2: Run them to verify they fail.** Run `node --test test/ui-modules.test.mjs`. Expected: FAIL because the module isn't found.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the tests to verify they pass.** Same command; all pass.
- [ ] **Step 5: Commit** with `feat(voice): call bar markup and offer role`.

### Task 4: WebRTC controller (`public/voice.js`)

**Files:**
- Create: `public/voice.js`
- Modify: `public/router.php` (allow `/voice.js`), `package.json` (`check`), `tools/install-release.php` and `test/deploy.php` (required `public/voice.js` and `server/voice.php`)
- Test: browser, in Task 5

**Interfaces (produces):**
- `export function createVoice({ request, csrf, onChange, myId })`. `request(path, body)` is the existing app request helper, and `csrf()` returns the current CSRF token. `onChange(snapshot)` fires on every state change. The function returns an object with:
  - `join(code)`, async. Inside the tap, it calls `getUserMedia`, then POSTs `op:'join'` and stores `iceServers`. It throws `Error('mic-denied')` on permission failure, without POSTing.
  - `leave()`, async. POSTs `op:'leave'` and closes every connection and track.
  - `setMuted(bool)`, async.
  - `pollParams()`. Returns `''` when not in a call, otherwise `&voice=${code}&voiceAck=${ack}`.
  - `accept(voicePayload)`:
    - diffs `members`
    - for each new peer with `shouldOffer(myId, peer)`, creates an offer
    - applies incoming signals in `seq` order, ignoring any `seq` already handled
    - closes peers that left
    - advances `ack` to the highest handled `seq`
  - `snapshot()`. Returns `{code, inCall, joining, muted: bool, members: Set, mutedIds: Set, talking: Set, failed: Set}`. The Sets hold player ids. The bar and seats render from it.
  - `destroy()`.
- **Internals the plan pins:**
  - Non-trickle: wait for `icegatheringstate === 'complete'` or 4000 ms, then send `pc.localDescription.sdp`.
  - Recovery: one restart via `pc.restartIce()` and a new offer if not `connected` after 15000 ms or on `connectionstatechange` to `failed`. After that the peer is put in `failed`.
  - Speaking: an `AnalyserNode` per remote stream. RMS over `getFloatTimeDomainData`, with the threshold left to the builder, checked every 200 ms.
  - Audio elements are appended to `#voice-audio`, which is created once as a `body` child outside `#app`, with `autoplay` and `playsInline = true`.
  - On `pagehide`, send `leave` with `fetch('/api/action', {method:'POST', keepalive:true, headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body})`.
  - On `visibilitychange` to visible, call `audioContext.resume()` and replay paused audio elements.

- [ ] **Step 1:** Implement the module. Its browser test is written in Task 5, together with the app wiring it needs.
- [ ] **Step 2:** Run `npm run check`. Expected: no syntax errors.
- [ ] **Step 3: Commit** with `feat(voice): WebRTC mesh controller`.

### Task 5: App wiring, UI and browser test

**Files:**
- Modify: `public/app.js`
  - Create the controller after the session.
  - Append `voice.pollParams()` to the poll URL, and call `voice.accept(result.voice)`.
  - Render `voiceBarMarkup` into `#voice-slot` in the room chrome. The game table and waiting room share `roomChrome`.
  - Handle `[data-voice]` clicks.
  - After each render and on every `onChange`, set `data-voice` on `[data-player-seat]` and `.waiting-seat` through `seatVoiceState`.
  - Call `voice.leave()` when leaving that table or signing out.
- Modify: `public/style.css`:
  - The voice bar is one 40px row under the toolbar.
  - Seat indicators: `[data-voice="in"]` shows a small mic glyph, `muted` a muted glyph, and `talking` an accent ring on the avatar.
  - Put the rules in the existing phone section, so the one-screen table absorbs the row.
- Test: `test/ui.test.mjs`

**Interfaces:** consumes Task 3 and Task 4 exports. The room view's `voiceEnabled` and `voice` come from Task 2.

- [ ] **Step 1: Write the failing browser tests.**
  - `two players join voice, connect and see each other's mute state`:
    - Two contexts are launched with `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`.
    - The route mock relays `op:'signal'` between the two pages' poll responses and sets `voiceEnabled:true` with `iceServers: []`. Host candidates are enough on localhost.
    - Both click Join voice. `window.__voicePeers` is a test hook exposed when `localStorage.voiceDebug === '1'`. Wait until it reports `connected` on both.
    - A mutes. B's seat for A gets `data-voice="muted"`. A leaves, and B's bar shows `1 in call`.
  - `denied microphone shows a toast and sends no join`: `getUserMedia` is overridden to reject. Expect the toast `Microphone access is off` and zero `op:'join'` requests.
  - `voice bar fits phones`: at 360×740 and 844×390 in a call, `document.documentElement.scrollWidth <= innerWidth`, and the `discard` and `declare` buttons are still fully inside the viewport.
- [ ] **Step 2: Run them to verify they fail.** Run `CHROMIUM_PATH=... node --test --test-name-pattern=voice test/ui.test.mjs`. Expected: FAIL because there is no Join voice button.
- [ ] **Step 3: Implement the wiring and styles.**
- [ ] **Step 4: Run the tests to verify they pass.** Same command, then the full `node --test test/ui.test.mjs` and `node --test test/board-state.test.mjs test/ui-modules.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit** with `feat(voice): join, mute and talking indicators at the table`.

### Task 6: Operator guide and docs

**Files:**
- Create: `docs/VOICE_CHAT.md`
- Modify: `README.md` (a "Voice chat" line in "What you can do", linking the guide)
- Modify: `docs/frontend-modules.md` (`voice.js` is a controller owned by `app.js`, `ui/voice.js` is pure)
- Modify: `docs/HOSTINGER.md` (a pointer to the guide in the configuration step)

`VOICE_CHAT.md` must cover:
- what voice does and doesn't do
- choosing a relay: static-credential providers vs shared-secret (coturn), and why Cloudflare/Twilio aren't supported yet
- the exact `config.php` block for both modes
- deploy steps, HTTPS requirement and microphone permission per browser
- a two-phone mobile-data test checklist
- cost and privacy notes: the relay sees IPs and traffic volume, not audio content; static credentials are visible to seated players
- troubleshooting: no button, mic denied, stuck on connecting, one-way audio, iPhone backgrounding

- [ ] **Step 1:** Write the docs.
- [ ] **Step 2:** Run `npm run check` and `npm test`, where PHP is available. Expected: all pass.
- [ ] **Step 3: Commit** with `docs(voice): operator setup guide`.
