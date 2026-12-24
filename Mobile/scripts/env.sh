# Shared paths for the build tools. Everything lives in Mobile/.tools (not in git); nothing is installed system-wide.
MOBILE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$MOBILE/.tools"
export JAVA_HOME="$TOOLS/jdk/Contents/Home"
export ANDROID_HOME="$TOOLS/android-sdk" ANDROID_SDK_ROOT="$TOOLS/android-sdk"
export ANDROID_USER_HOME="$TOOLS/android-user" GRADLE_USER_HOME="$TOOLS/gradle"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$PATH"
export CAPACITOR_TELEMETRY_DISABLED=1
say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nStopped: %s\n' "$*" >&2; exit 1; }
