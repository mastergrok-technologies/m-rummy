#!/usr/bin/env bash
# "Build mobile": makes the installable Android and iPhone files in Mobile/output.
#   npm run build:mobile                       both (iPhone is skipped, with the reason, until it can be signed)
#   npm run build:mobile -- android | ios      one platform
#   npm run build:mobile -- --version 1.1.0    set the version people see
set -euo pipefail
source "$(dirname "$0")/env.sh"
cd "$MOBILE"

WHAT=all VERSION=''
while [ $# -gt 0 ]; do case "$1" in
  android|ios|all) WHAT=$1 ;;
  --version) VERSION="${2:-}"; [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || die 'use a version like 1.1.0'; shift ;;
  *) die "unknown option: $1" ;;
esac; shift; done

# Why an iPhone build is not possible yet; empty when it is.
ios_blocker() {
  [ "$(uname -s)" = Darwin ] || { echo 'it needs a Mac'; return; }
  xcodebuild -version >/dev/null 2>&1 || { echo 'Xcode is not installed (README, "iPhone setup")'; return; }
  [ -f signing/ios.env ] || { echo 'your Apple team ID is not set in Mobile/signing/ios.env (README, "iPhone setup")'; return; }
}
BLOCKED=''; [ "$WHAT" = android ] || BLOCKED="$(ios_blocker)"
if [ "$WHAT" = ios ] && [ -n "$BLOCKED" ]; then die "no iPhone build: $BLOCKED"; fi
if [ "$WHAT" != ios ]; then
  [ -x "$JAVA_HOME/bin/java" ] && [ -d "$ANDROID_HOME/build-tools" ] || die 'run the one-time setup first: npm run setup:mobile'
fi
[ -d node_modules/@capacitor/cli ] || npm ci --no-fund --no-audit

# Stores and phones only accept an update whose build number is higher than the last one.
[ -n "$VERSION" ] || VERSION="$(node -p 'require("./version.json").version')"
BUILD=$(( $(node -p 'require("./version.json").build') + 1 ))
printf '{\n  "version": "%s",\n  "build": %s\n}\n' "$VERSION" "$BUILD" > version.json
NAME="M-Rummy-$VERSION-$BUILD"; mkdir -p output signing; chmod 700 signing
say "M Rummy $VERSION (build $BUILD)"

if [ "$WHAT" != ios ]; then
  if [ ! -f signing/android.properties ]; then
    [ ! -f signing/android.jks ] || die 'signing/android.jks exists but android.properties is missing. Restore both from your backup.'
    say 'Creating your Android signing key (first build only)'
    PASS="$(openssl rand -hex 24)"
    KEY_PASS="$PASS" keytool -genkeypair -keystore signing/android.jks -storetype PKCS12 -alias mrummy -keyalg RSA -keysize 4096 \
      -validity 10950 -dname 'CN=M Rummy' -storepass:env KEY_PASS -keypass:env KEY_PASS 2>/dev/null
    (umask 077; printf 'storeFile=android.jks\nkeyAlias=mrummy\npassword=%s\n' "$PASS" > signing/android.properties); chmod 600 signing/android.jks
  fi
  say 'Building Android'
  npx cap sync android >/dev/null
  (cd android && ./gradlew --console=plain -q assembleRelease bundleRelease -PappVersion="$VERSION" -PappBuild="$BUILD")
  "$ANDROID_HOME/build-tools/36.0.0/apksigner" verify android/app/build/outputs/apk/release/app-release.apk || die 'the APK is not signed correctly.'
  cp android/app/build/outputs/apk/release/app-release.apk "output/$NAME.apk"
  cp android/app/build/outputs/bundle/release/app-release.aab "output/$NAME.aab"
fi

if [ "$WHAT" != android ] && [ -z "$BLOCKED" ]; then
  say 'Building iPhone'
  # shellcheck disable=SC1091
  source signing/ios.env   # IOS_TEAM_ID, and optionally IOS_EXPORT_METHOD
  : "${IOS_TEAM_ID:?set IOS_TEAM_ID in Mobile/signing/ios.env}"
  npx cap sync ios >/dev/null
  WORK="$MOBILE/ios/App/output"; rm -rf "$WORK"; mkdir -p "$WORK"
  cat > "$WORK/export.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>${IOS_EXPORT_METHOD:-app-store-connect}</string>
  <key>teamID</key><string>$IOS_TEAM_ID</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
  xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release -destination 'generic/platform=iOS' \
    -archivePath "$WORK/App.xcarchive" -allowProvisioningUpdates DEVELOPMENT_TEAM="$IOS_TEAM_ID" \
    MARKETING_VERSION="$VERSION" CURRENT_PROJECT_VERSION="$BUILD" archive
  xcodebuild -quiet -exportArchive -archivePath "$WORK/App.xcarchive" -exportPath "$WORK/ipa" \
    -exportOptionsPlist "$WORK/export.plist" -allowProvisioningUpdates
  cp "$WORK"/ipa/*.ipa "output/$NAME.ipa"
fi

say 'Done'
ls -lh output/"$NAME".* | awk '{print $5 "  " $NF}'
[ -z "$BLOCKED" ] || printf '\niPhone build skipped: %s.\n' "$BLOCKED"
[ "$WHAT" = ios ] || printf '\nBack up the Mobile/signing folder somewhere private. Without that key, installed apps cannot be updated.\n'
