#!/usr/bin/env bash
# One-time setup on a Mac: Java 21, the Android SDK and the Capacitor packages, all inside Mobile/.
# Safe to run again. --accept-licenses accepts Google's Android SDK licences without asking.
set -euo pipefail
source "$(dirname "$0")/env.sh"

[ "$(uname -s)" = Darwin ] || die 'this setup is for macOS.'
command -v node >/dev/null || die 'install Node.js 24 or newer first (https://nodejs.org).'
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || die "Node.js 24 or newer is needed; this is $(node -v)."

JDK_BASE='https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2'
SDK_BASE='https://dl.google.com/android/repository'
if [ "$(uname -m)" = arm64 ]; then
  JDK=OpenJDK21U-jdk_aarch64_mac_hotspot_21.0.13.1_2.tar.gz JDK_SUM=48067f2b7c958ed104a9d8a5749be7d25220b0a356b4d2d1bcfaab3e16ad0b14
  CLT=commandlinetools-mac_arm64-17093898_latest.zip CLT_SUM=5b48dd166df0f8c1fd468a2420f1b763df069a9c
else
  JDK=OpenJDK21U-jdk_x64_mac_hotspot_21.0.13.1_2.tar.gz JDK_SUM=1b5eff1741bb83d32e2e19aade71452bb42e40f047c01d3e178d438304c9a26d
  CLT=commandlinetools-mac_x86_64-17093898_latest.zip CLT_SUM=cb496b3939f2e07eb999cf766d5201641c485d2f
fi
mkdir -p "$TOOLS"; WORK="$(mktemp -d "$TOOLS/download.XXXXXX")"; trap 'rm -rf "$WORK"' EXIT

if [ ! -x "$JAVA_HOME/bin/java" ]; then
  say 'Downloading Java 21'
  curl -fL --retry 3 -sS -o "$WORK/jdk.tgz" "$JDK_BASE/$JDK"
  echo "$JDK_SUM  $WORK/jdk.tgz" | shasum -a 256 -c - >/dev/null || die 'the Java download is damaged. Run setup again.'
  mkdir "$WORK/jdk"; tar -xzf "$WORK/jdk.tgz" -C "$WORK/jdk" --strip-components 1
  rm -rf "$TOOLS/jdk"; mv "$WORK/jdk" "$TOOLS/jdk"
fi
if [ ! -x "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" ]; then
  say 'Downloading the Android command-line tools'
  curl -fL --retry 3 -sS -o "$WORK/clt.zip" "$SDK_BASE/$CLT"
  echo "$CLT_SUM  $WORK/clt.zip" | shasum -a 1 -c - >/dev/null || die 'the Android tools download is damaged. Run setup again.'
  unzip -q "$WORK/clt.zip" -d "$WORK/clt"; mkdir -p "$ANDROID_HOME/cmdline-tools"
  rm -rf "$ANDROID_HOME/cmdline-tools/latest"; mv "$WORK/clt/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
fi
if [ "${1:-}" = --accept-licenses ]; then
  set +o pipefail; yes | sdkmanager --licenses >/dev/null; set -o pipefail
else
  say "Google's Android SDK licences: read them and answer y to accept"
  sdkmanager --licenses
fi
say 'Installing the Android SDK packages'
sdkmanager --install 'platform-tools' 'platforms;android-37.0' 'build-tools;36.0.0' >/dev/null

say 'Installing the Capacitor packages'
(cd "$MOBILE" && npm ci --no-fund --no-audit)
say 'Ready. Build with: npm run build:mobile (from the repository root)'
