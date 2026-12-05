#!/usr/bin/env bash
set -euo pipefail

adb wait-for-device
./android/gradlew -p android :app:installRelease --no-daemon
adb shell am start -n com.coobyk.goonchess/.MainActivity
sleep 20
adb shell pidof com.coobyk.goonchess

for attempt in 1 2 3 4 5 6; do
  adb shell uiautomator dump /sdcard/goonchess-ui.xml
  adb exec-out cat /sdcard/goonchess-ui.xml > android-ui.xml
  if grep -q "Play" android-ui.xml; then
    break
  fi
  if grep -q "Pixel Launcher isn't responding" android-ui.xml; then
    wait_tap=$(python3 - <<'PYTAP'
import re
import xml.etree.ElementTree as ET

try:
    root = ET.parse("android-ui.xml").getroot()
except Exception:
    raise SystemExit
for node in root.iter("node"):
    if node.attrib.get("text") == "Wait":
        bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.attrib.get("bounds", ""))
        if bounds:
            x1, y1, x2, y2 = map(int, bounds.groups())
            print((x1 + x2) // 2, (y1 + y2) // 2)
        break
PYTAP
)
    if [ -n "$wait_tap" ]; then
      echo "$wait_tap" | xargs adb shell input tap || true
    fi
  fi
  sleep 4
done

adb shell dumpsys gfxinfo com.coobyk.goonchess reset >/dev/null 2>&1 || true

python3 - <<'PY' > board-taps.txt
import re
import xml.etree.ElementTree as ET

root = ET.parse("android-ui.xml").getroot()
squares = {}
for node in root.iter("node"):
    desc = node.attrib.get("content-desc", "")
    match = re.fullmatch(r"square-(\d+)-(\d+)", desc)
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.attrib.get("bounds", ""))
    if match and bounds:
        x, y = map(int, match.groups())
        x1, y1, x2, y2 = map(int, bounds.groups())
        squares[(x, y)] = ((x1 + x2) // 2, (y1 + y2) // 2)
print(f"semantic-board-squares {len(squares)}")
for point in ((4, 6), (4, 4)):
    if point in squares:
        print(*squares[point])
PY

cat board-taps.txt
if [ "$(wc -l < board-taps.txt | tr -d ' ')" = "3" ]; then
  sed -n '2p' board-taps.txt | xargs adb shell input tap
  sleep 1
  sed -n '3p' board-taps.txt | xargs adb shell input tap
  sleep 3
fi

adb exec-out screencap -p > android-emulator.png
adb shell uiautomator dump /sdcard/goonchess-ui.xml
adb exec-out cat /sdcard/goonchess-ui.xml > android-ui.xml
adb logcat -d > android-logcat.txt
adb shell dumpsys gfxinfo com.coobyk.goonchess framestats > android-gfxinfo.txt || true
adb shell ps -A | grep com.coobyk.goonchess > android-processes.txt || true

python3 - <<'PY'
import xml.etree.ElementTree as ET

root = ET.parse("android-ui.xml").getroot()
texts = [node.attrib.get("text", "") for node in root.iter("node") if node.attrib.get("text")]
print("Visible Android UI text:")
print("\n".join(texts[:100]))
PY

if grep -q "Couldn't start Goonchess" android-ui.xml; then
  echo "Goonchess engine failed to initialize" >&2
  exit 1
fi

grep -q "Play" android-ui.xml
grep -q "e4" android-ui.xml

if grep -q "FATAL EXCEPTION" android-logcat.txt; then
  echo "Android app crashed during emulator smoke test" >&2
  exit 1
fi
