# M Rummy native trial

A trial of a native phone app (React Native with Expo): home, tables, friends, table chat and the game table. It uses the same
server, accounts and tables as the website. The current app in `../Mobile` is unaffected.

It installs as **M Rummy Trial** (`com.mastergrok.mrummy.trial`), beside the current app, so both can be tried on one phone.

## Build and install (Android)

```sh
npm run setup:mobile     # once, in the main folder: Android tools (shared with ../Mobile)
cd MobileNative
npm run build            # output/M-Rummy-Trial.apk, talks to https://m.trecx.us
```

The first build downloads Android's native compiler and takes a while. Copy the APK to the phone and open it.
It is signed with a public test key: fine for trying out, not for the Play Store.

GitHub also builds it after every change to the app on `feat/native-trial`: Actions, **Android trial app**, the newest run, then
`M-Rummy-Trial-apk` under Artifacts (sign in to GitHub; it is a zip with the APK inside, kept for 30 days).

There is no iPhone file yet. The same code is written to run on iPhone, but it has not been built or tried there. That
needs an Apple developer account, plus Xcode or Expo's cloud builds.

## What is in the trial

- Sign in or create an account, stay signed in, sign out.
- **Play**: Quick Play, private tables (points, pool, deals, password), joining by code, link or invite, practice against a
  bot, daily bonus. **Tables**: your table (one game at a time). **Friends**: add, accept, remove, who is online, table invites.
  **You**: picture, leaderboard, stats and badges, points history, past rounds with everyone's
  cards, changing your username or password, deleting your account, feedback, sound, vibration, how to play.
- **Inviting friends** without a code: tick them in Create a table, or tap Invite in the waiting room. A new invite pops up over any page
  (`src/social/InvitePopup.js`); at a table it is a short message. Admin messages show on the Play tab.
- **More games**: tiles on the Play tab choose the game; Tic Tac Toe, Ludo, Tambola, Teen Patti, Mafia and Antakshari ([GAMES.md](../docs/GAMES.md)). The practice server
  has only Tic Tac Toe: to try the others, run the website's server (`npm run dev` in the main folder) and point the app at it. These tables stay upright.
- **Waiting room**: seats, bots and their level, game choice, friends to invite, Quick Play countdown. A Pool host can start before everyone is there; late
  friends join at the next deal.
- **The table**: turns sideways by itself; drag cards to rearrange, to **Declare** (left) or **Discard** (right); or tap a card
  and then the place. Sort, Group (tap a group's name to break it up), Drop, group names, live hand score, the
  just-drawn card, 60 seconds to arrange and submit your cards after someone declares (Points), turn rings, last move, chat, scores, past rounds, sounds and a ten-second warning, round results.

- **Share points**: after a round, or any time from the table menu, the points go to WhatsApp or another app as a message.
- **No screenshots of the table**: Android keeps them (and screen recordings) black, on every phone that shows the table in
  this app. A website cannot do that, so it does not apply to friends who play in the browser. When you need pictures of the table for
  testing, take out `usePreventScreenCapture()` in `Table.js` for that build.

- **Voice**: at a friends table everyone joins the call when the cards are dealt, muted, with one button to mute and unmute;
  at other tables you join and leave it yourself. It plays on the loudspeaker. It runs the website's call code
  (`public/voice.js`, started by `src/voice.js`), so app and website players share one call. It appears only when the
  server has a relay set up ([VOICE_CHAT.md](../docs/VOICE_CHAT.md)). The mark on a
  player's picture turns green while they talk. Not yet: Bluetooth headsets.

- **Alerts** while the app is closed: your turn, a declaration, invites, friend requests. They need `google-services.json` in this
  folder at build time and a key on the server; without them the app works, with no alerts. Setup: `docs/ALERTS.md`. Android only.

- **How to play**: the website's six lessons, one at a time, each with a practice question.

Still to come: an iPhone version.

## How it is put together

| File | What it does |
|---|---|
| `src/voice.js`, `talking.js` | Starts the website's voice code on the phone: microphone, loudspeaker, who is talking |
| `src/client.js` | The API: cookie session, CSRF token, versions |
| `src/useGame.js` | All state, polling and moves |
| `src/game/hand.js`, `layout.js` | Grouping, card slots, drop targets, places on screen (no React) |
| `src/home/`, `src/social/` | The four tabs and table forms; friends, invites and chat |
| `src/you/` | The pages opened from the You tab; `Loaded.js` reads one from the server |
| `src/alerts.js` | Asks to send alerts, tells the server this phone's address, opens the table you tap |
| `src/feel.js`, `settings.js` | Sounds and vibration, and the choices kept on this phone |
| `src/games/` | Games besides rummy: picker, their shared table, one board each (`boards.js`) |
| `src/table/HandCard.js` | One card: dragging and gliding on the phone's animation thread |
| `src/table/Table.js` | The table screen and its rules for each touch |
| `../public/board-state.js`, `tutorial.js`, `ui/game-modes.js`, `ui/invite.js`, `ui/friends.js`, `ui/round-results.js`, `ui/round-history.js`, `ui/score-summary.js`, `ui/leaderboard.js`, `ui/account-pages.js` (password checks) | Shared with the website: turn guidance, game names, invite links, results wording, the shared points message |

Those shared files are used by both. Changing their exports affects this app too, so run `npm test` here as well.
The sounds are made by `scripts/make-sounds.mjs`; the pictures are smaller copies of the website's.
`android/` is generated from `app.config.js` on every build; do not edit it.

## Testing without the real server

```sh
npm test                 # card logic, layout and API client
npm run practice         # a small stand-in server on port 3177
EXPO_PUBLIC_SERVER=http://localhost:3177 ABIS=x86_64 npm run build    # an emulator build that uses it
adb reverse tcp:3177 tcp:3177
```

`/dev/say`, `/dev/invite` and `/dev/fail` on the stand-in make a bot talk, send an invite, or lose the next moves.
The stand-in checks sessions and turns like the PHP server, but it is not the full rules: every hand is the same and one
card from winning. The You pages show made-up figures (`dev/sample-pages.mjs`).
