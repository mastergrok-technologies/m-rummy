# Alerts on the phone app

While the app is closed or in the background, a player's phone shows: it's your turn, someone declared (submit your cards),
a friend invited you to a table, someone wants to be friends. Nobody is alerted while they are looking at the game.
The website has no alerts.

## Turning it on

1. In the [Firebase console](https://console.firebase.google.com), create a project (no Analytics needed) and add an Android
   app with the package name `com.mastergrok.mrummy.trial`.
2. Save the `google-services.json` it offers as `MobileNative/google-services.json`, then build the app.
3. Project settings → Service accounts → Generate new private key. Upload that file to the server as **`data/firebase.json`**
   (beside `state.json`, never in `public_html`).

Without `data/firebase.json` nothing is sent. The key can send alerts to every player: never commit it or share it.

## How it works

- `POST /api/push {token, on}` remembers or forgets this phone (`$store['push']`, five for each player).
- After each request `rummy_push_news` compares the state before and after it. The alerts go out after the reply has been sent
  and the storage lock is free (`rummy_push_send`), so Google being slow never holds up a game.
- There is no background process: a turn passes when some player's app or page asks. If everyone is away, so are the alerts.
- Google sees the alert's words: a player's name or a table code, never cards.
