#!/usr/bin/env bash
set -euo pipefail

adb wait-for-device
./android/gradlew -p android :app:installDebug --no-daemon
adb shell am start -n com.coobyk.goonchess/.MainActivity
sleep 25
adb shell pidof com.coobyk.goonchess
adb exec-out screencap -p > android-emulator.png
adb logcat -d > android-logcat.txt

if grep -q "FATAL EXCEPTION" android-logcat.txt; then
  echo "Android app crashed during emulator smoke test" >&2
  exit 1
fi
