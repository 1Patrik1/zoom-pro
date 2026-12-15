#!/usr/bin/env bash
set -euo pipefail
umask 077

android_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
mobile_dir=$(dirname -- "$android_dir")
workspace=$(cd -- "$mobile_dir/../../.." && pwd -P)

export ANDROID_HOME=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$workspace/android-sdk}}
export ANDROID_SDK_ROOT=$ANDROID_HOME
export GRADLE_USER_HOME=${ZOOM_PRO_GRADLE_HOME:-$workspace/zoom-pro-android-gradle}
state_dir=${ZOOM_PRO_ANDROID_STATE:-$workspace/zoom-pro-android-debug}
export ANDROID_USER_HOME="$state_dir/android-user-home"

if [[ ! -f "$ANDROID_HOME/platforms/android-35/android.jar" || ! -x "$ANDROID_HOME/build-tools/34.0.0/aapt" ]]; then
  printf 'Android SDK packages required: platforms;android-35 and build-tools;34.0.0 (ANDROID_HOME=%s)\n' "$ANDROID_HOME" >&2
  exit 1
fi
if ! command -v jlink >/dev/null && [[ ! -x "${JAVA_HOME:-}/bin/jlink" ]]; then
  printf 'A full JDK with jlink is required, not just a Java runtime.\n' >&2
  exit 1
fi
mkdir -p -- "$state_dir" "$GRADLE_USER_HOME" "$ANDROID_USER_HOME"
state_dir=$(cd -- "$state_dir" && pwd -P)
keystore="$state_dir/zoom-pro-sandbox-debug.jks"
if [[ ! -f "$keystore" ]]; then
  keytool -genkeypair -keystore "$keystore" -storetype JKS \
    -storepass android -keypass android -alias androiddebugkey \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname 'CN=Zoom Pro Sandbox Debug,O=Android,C=US'
fi

cd -- "$mobile_dir"
# Disable dotenv discovery and do not pass inherited VITE_ variables into the build.
web_dir="$android_dir/.gradle/zoom-pro-web"
env -i PATH="$PATH" HOME="$HOME" ZOOM_PRO_WEB_DIR="$web_dir" node --input-type=module -e \
  'import { build } from "vite"; await build({ envFile: false, build: { outDir: process.env.ZOOM_PRO_WEB_DIR, emptyOutDir: true } });'
sync_log=$(node "$android_dir/sync-android.cjs" "$web_dir" 2>&1) || { printf '%s\n' "$sync_log" >&2; exit 1; }
printf '%s\n' "$sync_log"
# Capacitor 6 can log an update failure while exiting with status zero.
if [[ "$sync_log" != *'Sync finished in '* || "$sync_log" == *'[error]'* ]]; then
  printf 'Capacitor sync did not complete successfully; no APK was built.\n' >&2
  exit 1
fi

cd -- "$android_dir"
./gradlew --no-daemon --max-workers=2 -DzoomProDebugKeystore="$keystore" :app:assembleDebug "$@"
printf 'Debug APK: %s\n' "$android_dir/app/build/outputs/apk/debug/app-debug.apk"
