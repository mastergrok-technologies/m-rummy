# M Rummy native trial

A trial of a native phone app (React Native with Expo) for **sign-in and the game table only**. It uses the same
server, accounts and tables as the website, with no server changes. The current app in `../Mobile` is unaffected.

It installs as **M Rummy Trial** (`com.mastergrok.mrummy.trial`), beside the current app, so both can be tried on one phone.

## Build and install (Android)

```sh
npm run setup:mobile     # once, in the main folder: Android tools (shared with ../Mobile)
cd MobileNative
npm run build            # output/M-Rummy-Trial.apk, talks to https://m.trecx.us
```

The first build downloads Android's native compiler and takes a while. Copy the APK to the phone and open it.
It is signed with a public test key: fine for trying out, not for the Play Store.

There is no iPhone file yet. The same code is written to run on iPhone, but it has not been built or tried there. That
needs an Apple developer account, plus Xcode or Expo's cloud builds.

## What is in the trial

- Sign in or create an account, stay signed in, sign out.
- Practise against a bot, open a new table, join one with its code, return to a table you already sit at.
- The table: turns sideways by itself; drag cards to rearrange, to **Declare** (left) or **Discard** (right); or tap a card
  and then the place. Sort, Arrange, Group, Drop, turn clock, joker marks, vibration, round results.

Not included: chat, voice, friends, invites, Quick Play, Pool/Deals setup, sounds, turn alerts, tutorial, profile and stats.

## How it is put together

| File | What it does |
|---|---|
| `src/client.js` | The API: cookie session, CSRF token, versions |
| `src/useGame.js` | All state, polling and moves |
| `src/game/hand.js`, `layout.js` | Grouping, card slots, drop targets, places on screen (no React) |
| `src/table/HandCard.js` | One card: dragging and gliding on the phone's animation thread |
| `src/table/Table.js` | The table screen and its rules for each touch |
| `../public/board-state.js` | Shared with the website: turn guidance, moving cards, drop costs |

`public/board-state.js` is used by both. Changing its exports affects this app too, so run `npm test` here as well.
`android/` is generated from `app.config.js` on every build; do not edit it.

## Testing without the real server

```sh
npm test                 # card logic, layout and API client
npm run practice         # a small stand-in server on port 3177
EXPO_PUBLIC_SERVER=http://localhost:3177 ABIS=x86_64 npm run build    # an emulator build that uses it
adb reverse tcp:3177 tcp:3177
```

The stand-in checks sessions and turns like the PHP server, but it is not the full rules: every hand is the same and one
card from winning.
