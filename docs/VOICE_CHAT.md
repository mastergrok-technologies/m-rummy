# Voice chat: setup guide

The voice code is already in the app, but it stays **off** until you give it a relay server. Your to-do list:

1. [Choose a relay](#3-choose-a-relay) and get its details.
2. [Add them to `server/config.php`](#4-edit-serverconfigphp).
3. [Deploy](#5-deploy) over HTTPS.
4. [Test on two phones](#6-test-on-two-phones).

## 1. What players get

Players seated at a table see **🎙 Join voice**. After joining they can **Mute**/**Unmute** and **Leave voice**, and seats show who is in the call, muted or talking. The microphone only turns on after a tap.

At a **friends table** (a table made for a set number of players), everyone joins the call by themselves when the cards are dealt. They start **muted** and have only a Mute/Unmute button, no Leave voice. The browser asks for the microphone the first time.

Limits:

- No recording and no push-to-talk (the mic stays open until muted).
- One call at a time. Joining another table's call leaves the first.
- Up to 6 people (one table). Only seated players can join; bots never do.
- Audio may pause when an iPhone locks or the app goes to the background.
- Going to **Home**, switching to another table, or opening or joining another table ends the call, as do leaving the table, signing out and closing the page.

## 2. Why you need a relay

Voice travels directly from phone to phone when it can. Mobile carriers make many customers share one internet address, so a direct call between phones on 4G/5G often cannot find its way in. A **relay** (called a TURN server) is a public meeting point: both phones connect to it and it passes the audio along. Without one, calls would frequently fail, so the app does not offer voice until a relay is configured.

## 3. Choose a relay

Pick **one** of these.

**A. A TURN provider with a fixed username and password** (simplest). Examples: Metered.ca's TURN server / Open Relay, or ExpressTURN.

1. Sign up with the provider.
2. Copy the TURN URLs, username and credential (password) from its dashboard.
3. Use the **Mode 1** block below.

Note: with this kind of login, the username and password are sent to each seated player's browser when they join voice, so a seated player could read and reuse them. This is normal for such providers. If it matters to you, use B, and change the password at your provider if you suspect misuse.

**B. Your own relay ([coturn](https://github.com/coturn/coturn)) with a shared secret.** The app creates a temporary login for each player, and the secret never reaches browsers. You need a small VPS: **Hostinger shared hosting cannot run coturn.**

1. Install coturn on the VPS and enable it.
2. In its configuration (usually `/etc/turnserver.conf`), set `use-auth-secret`, `static-auth-secret=` followed by a long random string, and `realm=` your domain.
3. Give your server a hostname: add a DNS A record pointing to the VPS's public IP, and use that hostname in `turn_urls`. Do this first: the TLS certificate in the next step is issued for this hostname.
4. For `turns:` on port 443, also set `tls-listening-port=443` with a TLS certificate (`cert=` and `pkey=`) for that hostname. Nothing else on that server may be using port 443.
5. Open the VPS firewall for UDP and TCP 3478, TCP 443, and coturn's relay ports (UDP 49152–65535 by default). Follow coturn's documentation to secure the server.
   If your VPS shows a private IP on its network interface (common on AWS, Google Cloud, Azure, Oracle and similar), set `external-ip=PUBLIC_IP/PRIVATE_IP` in the same configuration file. Without it, coturn advertises the private address and relaying fails.
6. Restart coturn so the changes take effect (`sudo systemctl restart coturn`), then check `systemctl status coturn`. On some distributions you must also set `TURNSERVER_ENABLED=1` in `/etc/default/coturn`. If coturn can't bind port 443 or read the certificate files, check its log for permission errors.
7. Use the **Mode 2** block below with the same secret.

**Not supported in this version:** Cloudflare's TURN service (called "Calls TURN" or "Realtime TURN") and Twilio Network Traversal. They create logins through a call to their API, which the app does not make.

### Cost

Check your provider's current pricing and free allowance. For a rough budget:

- Voice (Opus) uses about 30–50 kbps per stream in each direction.
- One relayed link between two players is relayed in both directions: a few tens of MB per hour (roughly 30–45 MB sent out by the relay, and about as much received). Providers differ in what they count.
- Links that connect directly use no relay data. Many do, especially on Wi-Fi, but links involving mobile data often need the relay.
- Worst case, a full 6-player call has 15 links, or about 0.4–0.7 GB per hour sent out by the relay.

## 4. Edit `server/config.php`

This is the private file in `server/`, **beside** `public_html`, not inside it. Never commit it to Git. If you don't have it yet, follow [HOSTINGER.md step 4](HOSTINGER.md#4-set-private-configuration). Its settings are merged over the app's defaults.

Add **one** `'voice'` entry inside the existing `return [ ... ];`, keeping your other settings. Replace every example value.

**Mode 1: provider username and password**

```php
'voice' => [
    'enabled' => true,
    'ice_servers' => [
        ['urls' => ['stun:stun.example.com:3478']],
        ['urls' => ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp'],
            'username' => 'relay-user', 'credential' => 'relay-password'],
    ],
],
```

**Mode 2: your own coturn with a shared secret**

```php
'voice' => [
    'enabled' => true,
    'ice_servers' => [['urls' => ['stun:stun.example.com:3478']]],
    'turn_urls' => ['turn:turn.example.com:3478', 'turns:turn.example.com:443?transport=tcp'],
    'turn_secret' => 'long-random-shared-secret',
    'credential_ttl' => 14400,
],
```

- Use the exact URLs your relay gives you. The `stun:` line helps direct calls connect; use your provider's STUN address (or your coturn server's), or delete that entry (in Mode 2, delete `'ice_servers'`).
- At least one address must start with `turn:` or `turns:`. In Mode 1, that entry also needs both `username` and `credential`, or it is ignored. In Mode 2, `turn_secret` must not be empty.
- `credential_ttl` is how long a temporary login lasts, in seconds (14400 = four hours, the default). A player gets a new one when they join voice, and long calls renew it by themselves: when a connection has to reconnect or a player joins within 10 minutes of the login expiring, the app fetches a fresh one first. Keep it well above 10 minutes.

## 5. Deploy

1. Upload or deploy the whole release as usual: see [HOSTINGER.md](HOSTINGER.md) (manual upload) or [GITHUB_ACTIONS.md](GITHUB_ACTIONS.md) (automatic).
2. Put the `'voice'` entry in the `server/config.php` **on the server**. Deployment never uploads or replaces your existing one.
3. Make sure the site opens with `https://`. Browsers only allow the microphone on secure pages.

No security-header (CSP) or `.htaccess` change is needed for voice. The offline-page cache version was already bumped in this release; you don't need to do anything.

## 6. Test on two phones

Use phone A on Wi-Fi and phone B on **mobile data with Wi-Fi turned off**, signed in as different players. Use headphones, or go to separate rooms, to avoid echo.

- [ ] Both phones sit at the same table.
- [ ] Both tap **Join voice** and allow the microphone.
- [ ] A hears B, and B hears A.
- [ ] Mute on one phone: the other shows the 🔇 icon on that seat and hears nothing. Unmute again.
- [ ] While one person talks, a ring appears around their avatar.
- [ ] Lock one phone for a minute, then unlock and return to the game: audio comes back. If not, tap **Leave voice**, then **Join voice**.
- [ ] Tap **Home**: the call ends for you and the other phone's count drops.
- [ ] One player leaves the table (between rounds): their voice stops and the call count drops.
- [ ] Repeat joining and talking with one desktop browser.

A successful test does not always prove the relay was used, because some networks connect directly. Trying both phones on mobile data is a stronger check.

To test a Mode 1 relay directly, open the WebRTC [Trickle ICE page](https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/), enter your `turn:` URL, username and credential, and gather candidates. A line of type `relay` means the relay works.

## 7. Microphone permission

If someone tapped "Don't allow", they can change it, then reload the page and join again.

| Browser | Where to allow it |
| --- | --- |
| iPhone Safari | Settings › Safari › Microphone (newer iOS: Settings › Apps › Safari), or the **aA** menu in the address bar › Website Settings |
| Android Chrome | Lock icon (or settings icon) left of the address › Permissions › Microphone. Also check that Android lets Chrome use the microphone. |
| Desktop Chrome | Icon left of the address › Microphone › Allow |
| Desktop Firefox | Permissions icon left of the address: clear the blocked microphone setting, then join again |

## 8. Privacy

- Audio is encrypted end to end between players (DTLS-SRTP). The relay only forwards encrypted packets.
- The relay provider can see players' IP addresses and how much data they send. Players connected directly can learn each other's IP addresses.
- The M Rummy server stores only who is in the call, their mute setting and timing, and short-lived connection setup messages (which include network addresses). Setup messages are removed once received, or expire after 60 seconds. A player who stops polling for 25 seconds is dropped from the call. Expired items are cleared on the next voice activity at that table.
- No audio passes through the M Rummy server, and nothing is recorded by the app.

## 9. Troubleshooting

| Problem | What to check |
| --- | --- |
| The whole site shows an error after editing `config.php` | The app loads this file on every request, so a missing comma or bracket breaks everything. Check the PHP error log, or undo the edit. |
| No **Join voice** button | `'enabled' => true`; at least one `turn:`/`turns:` URL; Mode 1 also needs `username` and `credential` in the same entry; Mode 2 needs a non-empty `turn_secret`. Check you edited the live `server/config.php` and deployed this release. |
| "Voice chat is not set up on this server." | The configuration was turned off or became incomplete after the page showed the button. Check the same settings. |
| "Microphone access is off. Allow it in your browser settings to talk." | See section 7. |
| "No microphone found on this device." | Plug in or enable a microphone and close other apps using it. This message also appears if the page is not on `https://`. |
| "Couldn't join voice. Try again." | Check the internet connection and try again. |
| Call shows "1 can't connect", or nobody can be heard | Check the relay URLs, username/password or secret, and that the provider account is active with data allowance left. Some networks block UDP: include a `turns:` URL on port 443 with `?transport=tcp`. Then both players tap **Leave voice** and **Join voice**. |
| Works on Wi-Fi but not on mobile data | The relay is not working: check the line above. |
| One-way audio | Check the silent player isn't muted, has the right microphone selected and that the listener's volume and headset/Bluetooth output are correct. Then both leave and rejoin. |
| iPhone audio stops in the background or when locked | Expected on some phones. Return to the game; the app reopens the microphone and rejoins by itself. If it can't, it shows "Tap Join voice to reconnect". |
| "Voice moved to another device" | The same account joined voice on another phone or browser. Only one device per account can be in a call. |
| Mode 2 calls fail to reconnect after a long call | Long calls renew the temporary login by themselves, so check the VPS clock is correct (the relay rejects logins it thinks have expired) and that `credential_ttl` is well above 10 minutes. Leaving and rejoining also gets a new login. |

## 10. How it works (for developers)

- Audio-only WebRTC full mesh: each phone connects to every other one (at most 5 peers).
- Setup is non-trickle ICE: each side gathers its addresses (up to 4 s), then sends one complete offer or answer through `POST /api/action` (`action: 'voice'`). The recipient gets it on the ~1.2 s `/api/tables` poll and acknowledges it on the next one.
- For each pair, the player with the lexicographically smaller ID makes the offer. It retries once if a connection fails or isn't up within 15 s.
- Voice changes never bump the game's room version, so they cannot make a move stale.
- Code: [`server/voice.php`](../server/voice.php) (membership, signals, credentials), `rummy_voice_action` in [`server/bootstrap.php`](../server/bootstrap.php), [`public/voice.js`](../public/voice.js) (microphone and connections), [`public/ui/voice.js`](../public/ui/voice.js) (markup).
- Tests: [`test/voice.php`](../test/voice.php), [`test/http.test.mjs`](../test/http.test.mjs), [`test/ui-modules/`](../test/ui-modules/), [`test/ui/`](../test/ui.test.mjs) (optional browser test).
- Design: [voice chat spec](superpowers/specs/2026-12-22-voice-chat-design.md).
