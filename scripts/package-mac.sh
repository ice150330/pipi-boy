#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ARCH="$(uname -m)"
VERSION="$(bun -e 'console.log(JSON.parse(require("fs").readFileSync("package.json","utf8")).version)' 2>/dev/null || echo '0.2.0')"
CREATE_DMG=1

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)
      VERSION="${2#v}"
      shift 2
      ;;
    --arch)
      ARCH="$2"
      shift 2
      ;;
    --no-dmg)
      CREATE_DMG=0
      shift
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

VERSION="${VERSION#v}"
DIST_DIR="$ROOT/dist"
STAGE_DIR="$DIST_DIR/stage"
APP_DIR="$STAGE_DIR/FanSoule.app"
RES_DIR="$APP_DIR/Contents/Resources"
ICONSET_DIR="$DIST_DIR/AppIcon.iconset"

echo "🍷 Packaging standalone FanSoule v${VERSION} (${ARCH})..."
rm -rf "$STAGE_DIR" "$ICONSET_DIR"
mkdir -p "$DIST_DIR" "$STAGE_DIR"

# 1. Build native Swift shell
FAN_SOULE_ARCH="$ARCH" FAN_SOULE_VERSION="$VERSION" bash "$ROOT/macos/build.sh"
cp -R "$ROOT/build/FanSoule.app" "$APP_DIR"
mkdir -p "$RES_DIR/config"

# 2. Compile standalone Bun daemon executable into Contents/Resources/fan-soule-daemon
BUN_TARGET="bun-darwin-arm64"
if [[ "$ARCH" == "x86_64" ]]; then
  BUN_TARGET="bun-darwin-x64"
fi
echo "📦 Compiling standalone daemon (${BUN_TARGET})..."
bun build "$ROOT/daemon/server.ts" \
  --compile \
  --target="$BUN_TARGET" \
  --outfile="$RES_DIR/fan-soule-daemon"
chmod +x "$RES_DIR/fan-soule-daemon"

# 3. Copy runtime web UI, GIF assets, default state catalog, and optional CLI integrations
echo "🎨 Bundling web UI, 63 GIF assets, and configs..."
cp -R "$ROOT/web" "$RES_DIR/web"
cp -R "$ROOT/assets" "$RES_DIR/assets"
cp "$ROOT/config/states.json" "$RES_DIR/config/states.json"
cp -R "$ROOT/integrations" "$RES_DIR/integrations"

# 4. Generate native macOS AppIcon.icns from Fan Soule sprite (using built-in sips + iconutil)
SRC_ICON="$ROOT/assets/gifs/fan_33.gif"
if [[ -f "$SRC_ICON" ]] && command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
  echo "✨ Generating native AppIcon.icns..."
  mkdir -p "$ICONSET_DIR"
  BASE_PNG="$DIST_DIR/icon_base.png"
  sips -s format png "$SRC_ICON" --out "$BASE_PNG" >/dev/null 2>&1 || true
  if [[ -f "$BASE_PNG" ]]; then
    # Pad to 1024x1024 square canvas with subtle dark pandemonium backdrop so Finder icon looks crisp
    sips -Z 860 "$BASE_PNG" >/dev/null 2>&1 || true
    sips -p 1024 1024 --padColor 1E142C "$BASE_PNG" >/dev/null 2>&1 || true
    for sz in 16 32 128 256 512; do
      sips -z "$sz" "$sz" "$BASE_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}.png" >/dev/null 2>&1 || true
      sz2=$((sz * 2))
      sips -z "$sz2" "$sz2" "$BASE_PNG" --out "$ICONSET_DIR/icon_${sz}x${sz}@2x.png" >/dev/null 2>&1 || true
    done
    iconutil -c icns "$ICONSET_DIR" -o "$RES_DIR/AppIcon.icns" >/dev/null 2>&1 || true
    rm -f "$BASE_PNG"
  fi
  rm -rf "$ICONSET_DIR"
fi

# 5. Re-sign complete standalone bundle (Developer ID / Apple Development if set, otherwise clean ad-hoc)
SIGN_ID="${FAN_SOULE_SIGN_ID:-}"
if [[ -z "$SIGN_ID" ]]; then
  SIGN_ID="$(security find-identity -v -p codesigning 2>/dev/null | awk -F'"' '/Developer ID Application:|Apple Development:/{print $2; exit}' || true)"
fi

if [[ -n "$SIGN_ID" ]]; then
  echo "🔐 Signing standalone bundle with: $SIGN_ID"
  codesign --force --deep --options runtime --identifier dev.wkk.fan-soule --sign "$SIGN_ID" "$APP_DIR"
else
  echo "🔐 Ad-hoc signing standalone bundle..."
  codesign --force --deep --identifier dev.wkk.fan-soule --sign - "$APP_DIR"
fi

# 6. Produce ZIP archive
ZIP_NAME="FanSoule-v${VERSION}-macos-${ARCH}.zip"
ZIP_PATH="$DIST_DIR/$ZIP_NAME"
rm -f "$ZIP_PATH"
echo "🗜️ Creating $ZIP_NAME..."
ditto -c -k --keepParent "$APP_DIR" "$ZIP_PATH"

# 7. Produce drag-to-Applications DMG
DMG_NAME="FanSoule-v${VERSION}-macos-${ARCH}.dmg"
DMG_PATH="$DIST_DIR/$DMG_NAME"
if [[ "$CREATE_DMG" == "1" ]]; then
  DMG_STAGE="$DIST_DIR/dmg-stage"
  rm -rf "$DMG_STAGE" "$DMG_PATH"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_DIR" "$DMG_STAGE/FanSoule.app"
  ln -s /Applications "$DMG_STAGE/Applications"
  echo "💿 Creating $DMG_NAME..."
  hdiutil create \
    -volname "FanSoule v${VERSION}" \
    -srcfolder "$DMG_STAGE" \
    -ov \
    -format UDZO \
    "$DMG_PATH" >/dev/null
  rm -rf "$DMG_STAGE"
fi

# 8. Generate SHA256SUMS.txt
(
  cd "$DIST_DIR"
  rm -f SHA256SUMS.txt
  for f in "$ZIP_NAME" "$DMG_NAME"; do
    if [[ -f "$f" ]]; then
      shasum -a 256 "$f" >> SHA256SUMS.txt
    fi
  done
)

echo "✅ Standalone release artifacts ready in $DIST_DIR:"
ls -lh "$DIST_DIR"
