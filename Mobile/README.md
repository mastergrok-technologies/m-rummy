# M Rummy for Android and iPhone

This folder turns the M Rummy website into phone apps. It is separate from the web app: nothing here is deployed
to Hostinger, and the web app still has no npm dependencies.

## Build mobile

From the repository root:

```sh
npm run setup:mobile     # once per computer: downloads Java and the Android SDK into Mobile/.tools (about 2 GB)
npm run build:mobile     # every time you want a new version
```

In Claude Code you can just say **"build mobile"**.

The files appear in `Mobile/output/`, named with the version and build number:

| File | Use it for |
| --- | --- |
| `M-Rummy-1.0.0-1.apk` | Installing straight onto Android phones |
| `M-Rummy-1.0.0-1.aab` | Uploading to Google Play |
| `M-Rummy-1.0.0-1.ipa` | iPhone, through TestFlight or the App Store. Made only after the [iPhone setup](#iphone-setup) |

The build number goes up by itself (`version.json`; commit it). To change the version people see:
`npm run build:mobile -- --version 1.1.0`. To build one platform: `npm run build:mobile -- android` (or `ios`).

### When do I need a new build?

The app opens the live site, `https://m.trecx.us`, so **most changes need no new build**: deploy the website and every
phone has them the next time the app opens. Build again only when something in this folder changes: the app name, icon,
version, permissions, website address or Capacitor version.

## Installing

**Android.** Send the `.apk` to the phone (Drive, WhatsApp, USB), open it, and allow "Install unknown apps" for the app
you opened it from. Play Protect may warn because the app is not from the Play Store. Android 8 or newer is needed.
To update, install a newer `.apk` over the old one.

**iPhone.** An iPhone cannot install a file you send it. Apple requires a signed build, delivered through TestFlight or
the App Store. Until the setup below is done, friends can open the site in Safari and use **Share → Add to Home Screen**.

## iPhone setup

Everything in the project is ready; Apple's side is not. You need to:

1. Join the [Apple Developer Program](https://developer.apple.com/programs/) (US$99 a year).
2. Install Xcode 26 or newer from the Mac App Store and open it once. Check that it supports your macOS version:
   this Mac was on macOS 15.8 (Intel) when this was written, and the newest Xcode may need a newer macOS or Mac.
3. In Xcode → Settings → Accounts, sign in with the developer account.
4. Copy your team ID from developer.apple.com → Membership and create `Mobile/signing/ios.env`:
   ```sh
   IOS_TEAM_ID=ABCDE12345
   ```
5. In [App Store Connect](https://appstoreconnect.apple.com), create an app with the bundle ID `com.mastergrok.mrummy`.
6. Run `npm run build:mobile`. Upload the `.ipa` with Apple's **Transporter** app, then invite testers in TestFlight.

For registered test phones instead of TestFlight, add `IOS_EXPORT_METHOD=release-testing` to `ios.env`.
The iPhone build has not been run or tested yet, because it needs the steps above.

## Back up the signing key

The first Android build creates `Mobile/signing/android.jks` and `android.properties` (the password). They are not in
git on purpose. **Copy the `signing` folder somewhere private.** Without that key you cannot update the app on phones
that installed the `.apk`; people would have to uninstall it first. Every computer that builds must use the same key.

## How it works

[Capacitor](https://capacitorjs.com) 9 wraps the site in a native app (`capacitor.config.json`). The alternative was to copy `public/` into the app.
We load the live site because sign-in uses a `SameSite=Strict` cookie, the server accepts requests only from its own
address, and the files use absolute paths (`/app.js`, `/api/…`). Bundling would mean changing the server's sign-in and
security rules, and rebuilding the app for every web change. The trade-offs are that the app needs a connection
(so does the game), and that Apple looks harder at apps that wrap a website (see below).

| Path | What it is |
| --- | --- |
| `capacitor.config.json` | App ID, name, website address |
| `android/`, `ios/` | The native projects: permissions, icons, signing |
| `web/offline.html` | The page shown when the site cannot be reached |
| `scripts/setup.sh`, `scripts/build.sh` | The two commands above |
| `resources/` | Icon generator and the Play Store icon |
| `.tools/`, `signing/`, `output/` | Downloaded tools, private keys, finished files. Not in git |

**App ID:** `com.mastergrok.mrummy`. It is permanent once the app is in a store.

**Changing the icon:** edit the shapes in `resources/make-icons.mjs`, then run `node Mobile/resources/make-icons.mjs`
(needs Playwright, see "Browser" in the root `CLAUDE.md`; `CHROMIUM_PATH` picks a specific browser).

## What the code analysis found

| Area | In the app | Work needed |
| --- | --- | --- |
| Sign-in, play, polling | Same site, same cookie. The app has its own cookie store, so people sign in once more | None |
| Screen sizes, notches | Upright and sideways layouts and safe areas already exist | Check on real phones |
| Voice chat | Microphone permission is declared on both platforms | Test a real call. The phone may cut the call when the app goes to the background |
| Vibration, sound | Android works. iPhone has no web vibration | Optional: Capacitor Haptics |
| Full screen during play | The web full-screen request does nothing inside the app, and the phone does not turn sideways by itself | Optional: native immersive mode |
| Invite links | Links open in the browser, not the app. Pasting a link or code into Join works | Android App Links and iOS Universal Links: two files on the site plus app settings |
| Turn alerts | None while the app is closed, as on the web | Push needs Firebase, Apple keys and a sender. The server has no background process |
| "Add to your home screen" footer | Still shown, but pointless in the app | Small web change: hide it when the user agent contains `MRummyApp` |

## Before publishing in the stores

Not needed for sharing the `.apk` with friends.

- **Account deletion.** The app lets people register, and both stores then require a way to delete the account.
  The app has none today. This needs server and My Account work.
- **Privacy policy** at a public address, plus the stores' data forms (username, play points, chat, voice).
- **Chat safety.** Both stores expect a way to report and block people where users can chat.
- **Age rating.** Rummy with play points is likely to count as simulated gambling. Say clearly that there is no real money.
- **Apple guideline 4.2** (more than a website). A plain wrapper can be rejected. Turn alerts, invite links that open
  the app and haptics are what make the case. This is the biggest risk for the App Store.
- **Google Play:** a US$25 one-time account. New personal accounts must first run a closed test with at least
  [12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465). New apps must
  [target Android 16 (API 36) or newer](https://support.google.com/googleplay/android-developer/answer/11926878); this one targets 37.
- **Android developer verification.** Google is [phasing in identity checks](https://developer.android.com/developer-verification/guides/faq)
  that will also affect apps installed outside Play. Check whether your country is covered.
- **Store listing:** screenshots, description, and support contact. The Play icon is `resources/play-store-icon-512.png`.

Suggested order: share the `.apk` with friends, fix what they find, add account deletion and a privacy policy, publish on
Google Play, then add turn alerts and invite links before submitting to Apple.

## If a build fails

- *"run the one-time setup first"*: `npm run setup:mobile`.
- Tools look broken: delete `Mobile/.tools` and run the setup again. Never delete `Mobile/signing`.
- Phone says "App not installed": it has an app signed with a different key. Uninstall that one first.
- Blank or "Can't reach the table" screen: open `https://m.trecx.us` in the phone's browser to see if the site is up.
