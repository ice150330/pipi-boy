#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$ROOT/build/FanSoule.app"
CONTENTS="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS/MacOS"

mkdir -p "$MACOS_DIR"

ARCH="$(uname -m)"
echo "Compiling FanSoule macOS app ($ARCH)..."
swiftc -O \
  -module-cache-path /tmp/fan-soule-module-cache \
  -target "${ARCH}-apple-macosx14.2" \
  "$ROOT/macos/main.swift" \
  -o "$MACOS_DIR/FanSoule" \
  -framework Cocoa \
  -framework WebKit \
  -framework CoreGraphics \
  -framework Carbon \
  -framework CoreAudio \
  -framework AudioToolbox

cat > "$CONTENTS/Info.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>FanSoule</string>
  <key>CFBundleDisplayName</key>
  <string>梵醺儿桌宠</string>
  <key>CFBundleIdentifier</key>
  <string>dev.wkk.fan-soule</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleExecutable</key>
  <string>FanSoule</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSMinimumSystemVersion</key>
  <string>14.2</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSAudioCaptureUsageDescription</key>
  <string>用于实时感应系统音乐音量与鼓点节奏，让醺儿随着高潮一起摇摆（仅本地分析能量，不录音不保存）。</string>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
PLIST

SIGN_ID="${FAN_SOULE_SIGN_ID:-}"
if [[ -z "$SIGN_ID" ]]; then
  SIGN_ID="$(security find-identity -v -p codesigning 2>/dev/null | awk -F'"' '/Apple Development:/{print $2; exit}' || true)"
fi

if [[ -n "$SIGN_ID" ]] && codesign --force --deep --identifier dev.wkk.fan-soule --sign "$SIGN_ID" "$APP_DIR" >/dev/null 2>&1; then
  echo "Signed $APP_DIR with $SIGN_ID (persistent TCC identity)"
else
  codesign --force --deep --identifier dev.wkk.fan-soule --sign - "$APP_DIR" >/dev/null 2>&1 || true
  echo "Signed $APP_DIR with ad-hoc signature"
fi

echo "Built $APP_DIR"
