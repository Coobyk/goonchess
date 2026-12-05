#!/usr/bin/env bash
set -euo pipefail

adb wait-for-device
./android/gradlew -p android :app:installDebug --no-daemon
adb shell am start -n com.coobyk.goonchess/.MainActivity
sleep 25
adb shell pidof com.coobyk.goonchess
adb exec-out screencap -p > android-emulator.png
adb shell uiautomator dump /sdcard/goonchess-ui.xml
adb exec-out cat /sdcard/goonchess-ui.xml > android-ui.xml
adb logcat -d > android-logcat.txt

python3 - <<'PY'
import xml.etree.ElementTree as ET

root = ET.parse("android-ui.xml").getroot()
texts = [node.attrib.get("text", "") for node in root.iter("node") if node.attrib.get("text")]
print("Visible Android UI text:")
print("\n".join(texts[:80]))
PY

if grep -q "Couldn't start Goonchess" android-ui.xml; then
  echo "Goonchess engine failed to initialize" >&2
  exit 1
fi

grep -q "Play" android-ui.xml

if grep -q "FATAL EXCEPTION" android-logcat.txt; then
  echo "Android app crashed during emulator smoke test" >&2
  exit 1
fi
