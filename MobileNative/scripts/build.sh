#!/usr/bin/env bash
# Builds the installable Android trial: MobileNative/output/M-Rummy-Trial.apk
#   npm run build                                    talks to the live site
#   EXPO_PUBLIC_SERVER=http://localhost:3177 \
#     npm run build                                  the same app against dev/practice-server.mjs
# One file runs on phones and on Intel emulators. Uses the Android tools that `npm run setup:mobile` puts in Mobile/.tools.
set -euo pipefail
NATIVE="$(cd "$(dirname "$0")/.." && pwd)"
source "$NATIVE/../Mobile/scripts/env.sh"
cd "$NATIVE"
export EXPO_NO_TELEMETRY=1 CI=1 NODE_ENV=production
[ -x "$JAVA_HOME/bin/java" ] || die 'run the one-time setup first, from the main folder: npm run setup:mobile'
[ -d node_modules/expo ] || npm ci --no-fund --no-audit
npx expo prebuild --platform android --no-install
say "Building Android (${EXPO_PUBLIC_SERVER:-https://m.trecx.us})"
(cd android && ./gradlew --console=plain -q assembleRelease -PreactNativeArchitectures="${ABIS:-arm64-v8a,armeabi-v7a,x86_64}")
mkdir -p output
OUT="output/M-Rummy-Trial${EXPO_PUBLIC_SERVER:+-practice}.apk"
cp android/app/build/outputs/apk/release/app-release.apk "$OUT"
say 'Done'; ls -lh "$OUT" | awk '{print $5 "  " $NF}'
