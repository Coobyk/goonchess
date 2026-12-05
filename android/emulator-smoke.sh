#!/usr/bin/env bash
set -euo pipefail

adb wait-for-device
./android/gradlew -p android :app:installDebug --no-daemon
adb shell am start -n com.coobyk.goonchess/.MainActivity
sleep 20
adb shell pidof com.coobyk.goonchess

for attempt in 1 2 3 4 5 6; do
  adb shell input keyevent KEYCODE_BACK || true
  sleep 4
  adb shell uiautomator dump /sdcard/goonchess-ui.xml
  adb exec-out cat /sdcard/goonchess-ui.xml > android-ui.xml
  if grep -q "Play" android-ui.xml; then
    break
  fi
done

python3 - <<'PY' > board-taps.txt
import re
import xml.etree.ElementTree as ET

root = ET.parse("android-ui.xml").getroot()
cells = []
for node in root.iter("node"):
    if node.attrib.get("clickable") != "true":
        continue
    match = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.attrib.get("bounds", ""))
    if not match:
        continue
    x1, y1, x2, y2 = map(int, match.groups())
    width, height = x2 - x1, y2 - y1
    if width == height and width > 70:
        cells.append((x1, y1, width))
if cells:
    size = max(cell[2] for cell in cells)
    cells = [cell for cell in cells if abs(cell[2] - size) <= 2]
    xs = sorted({cell[0] for cell in cells})
    ys = sorted({cell[1] for cell in cells})
    print(f"board-grid-cells {len(cells)} x-files {len(xs)} y-ranks {len(ys)}")
    if len(xs) == 8 and len(ys) == 8:
        half = size // 2
        for x_index, y_index in ((4, 6), (4, 4)):
            print(f"{xs[x_index] + half} {ys[y_index] + half}")
PY

if [ -s board-taps.txt ]; then
  cat board-taps.txt
  sed -n '2p' board-taps.txt | xargs adb shell input tap
  sleep 1
  sed -n '3p' board-taps.txt | xargs adb shell input tap
  sleep 3
fi

adb exec-out screencap -p > android-emulator.png
adb shell uiautomator dump /sdcard/goonchess-ui.xml
adb exec-out cat /sdcard/goonchess-ui.xml > android-ui.xml
adb logcat -d > android-logcat.txt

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
