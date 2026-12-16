#!/usr/bin/env bash
# Sign, package, notarize, staple, zip, and checksum BetterMac for macOS release.
# Usage: package-macos-release.sh <version> [build-number]
set -euo pipefail

VERSION="${1:?version required}"
BUILD_NUMBER="${2:-${GITHUB_RUN_NUMBER:-1}}"
OUT_DIR="${OUT_DIR:-dist}"
APP_PATH=".nsh/out/BetterMac.app"

KEYCHAIN_ARGS=()
if [[ -n "${RUNNER_TEMP:-}" && -f "$RUNNER_TEMP/developer-id.keychain-db" ]]; then
  KEYCHAIN_ARGS=(--keychain "$RUNNER_TEMP/developer-id.keychain-db")
fi

SIGN_IDENTITY="${MACOS_SIGN_IDENTITY:-}"
if [[ -z "$SIGN_IDENTITY" ]]; then
  if [[ ${#KEYCHAIN_ARGS[@]} -gt 0 ]]; then
    SIGN_IDENTITY="$(security find-identity -v -p codesigning "$RUNNER_TEMP/developer-id.keychain-db" | awk -F'"' '/Developer ID Application:/ { print $2; exit }')"
  else
    SIGN_IDENTITY="$(security find-identity -v -p codesigning | awk -F'"' '/Developer ID Application:/ { print $2; exit }')"
  fi
fi
if [[ -z "$SIGN_IDENTITY" ]]; then
  echo "Developer ID Application signing identity not found in keychain." >&2
  security find-identity -v -p codesigning >&2 || true
  exit 1
fi

echo "Packaging BetterMac ${VERSION} (build ${BUILD_NUMBER}) signed with: $SIGN_IDENTITY"
node scripts/nsh.mjs package --target macos \
  --app-version "$VERSION" \
  --build "$BUILD_NUMBER" \
  --sign "$SIGN_IDENTITY"

if [[ ! -d "$APP_PATH" ]]; then
  echo "App bundle not found: $APP_PATH" >&2
  exit 1
fi

codesign --verify --deep --strict --verbose=2 "$APP_PATH"
SIGN_INFO="$(codesign -dv --verbose=4 "$APP_PATH" 2>&1)"
if ! grep -q "Authority=Developer ID Application" <<< "$SIGN_INFO"; then
  echo "Error: expected a Developer ID Application signature" >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
ZIP_NAME="BetterMac-${VERSION}-macos-arm64.zip"
ZIP_PATH="$OUT_DIR/$ZIP_NAME"
rm -f "$ZIP_PATH" "$ZIP_PATH.sha256"

if [[ "${SKIP_NOTARIZE:-0}" != "1" ]]; then
  : "${APPLE_API_KEY:?APPLE_API_KEY path is required for notarization}"
  : "${APPLE_API_KEY_ID:?APPLE_API_KEY_ID is required for notarization}"
  : "${APPLE_API_ISSUER:?APPLE_API_ISSUER is required for notarization}"

  echo "Submitting BetterMac ZIP for notarization..."
  ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$ZIP_PATH"
  xcrun notarytool submit "$ZIP_PATH" \
    --key "$APPLE_API_KEY" \
    --key-id "$APPLE_API_KEY_ID" \
    --issuer "$APPLE_API_ISSUER" \
    --wait

  echo "Stapling notarization ticket to app bundle..."
  xcrun stapler staple "$APP_PATH"
  xcrun stapler validate "$APP_PATH"
  spctl --assess --type execute --verbose=4 "$APP_PATH"
fi

ditto -c -k --sequesterRsrc --keepParent "$APP_PATH" "$ZIP_PATH"
(cd "$OUT_DIR" && shasum -a 256 "$ZIP_NAME" > "$ZIP_NAME.sha256")
ls -lh "$ZIP_PATH" "$ZIP_PATH.sha256"

# In-app updater feed: nsh/updater reads latest.json from the latest GitHub Release.
# The archive must be rebuilt from the stapled .app and named <name>-<version>-<os>-<arch>.tar.gz.
UPDATE_ARCHIVE="BetterMac-${VERSION}-macos-aarch64.tar.gz"
rm -f "$OUT_DIR/$UPDATE_ARCHIVE" "$OUT_DIR/latest.json" "$OUT_DIR/latest.json.sig"
tar -czf "$OUT_DIR/$UPDATE_ARCHIVE" -C "$(dirname "$APP_PATH")" "$(basename "$APP_PATH")"

UPDATE_REPO="${GITHUB_REPOSITORY:-yee94/BetterMac}"
UPDATE_NOTES_ARGS=()
if [[ -n "${UPDATE_NOTES_FILE:-}" && -f "$UPDATE_NOTES_FILE" ]]; then
  UPDATE_NOTES_ARGS=(--notes "$UPDATE_NOTES_FILE")
fi
node scripts/nsh.mjs update-manifest "$OUT_DIR/$UPDATE_ARCHIVE" \
  ${UPDATE_NOTES_ARGS[@]+"${UPDATE_NOTES_ARGS[@]}"} \
  --base-url "https://github.com/${UPDATE_REPO}/releases/download/v${VERSION}" \
  -o "$OUT_DIR"
ls -lh "$OUT_DIR/$UPDATE_ARCHIVE" "$OUT_DIR/latest.json"
