#!/usr/bin/env bash
set -euo pipefail
[[ $(uname -s) == Darwin ]] || exit 0
native=ext/bettermac-native
out=$(mktemp -d "${TMPDIR:-/tmp}/bettermac-preview.XXXXXXXX")
trap 'rm -rf "$out"' EXIT
xcrun clang -fobjc-arc -fblocks -Wall -Werror \
  "$native/tests/PreviewTests.m" "$native/src/macos/preview/"{BMPreview,BMPreviewPanel,BMDock,BMThumbnails}.m \
  -framework AppKit -framework ApplicationServices -framework ScreenCaptureKit -framework QuartzCore \
  -o "$out/preview-tests"
"$out/preview-tests"
xcrun clang -fobjc-arc -fblocks -Wall -Werror "$native/tests/WindowOrderTests.m" \
  -framework AppKit -framework ApplicationServices -o "$out/window-order-tests"
"$out/window-order-tests"
xcrun clang -fobjc-arc -fblocks -Wall -Werror "$native/tests/PreviewPanelTests.m" \
  "$native/src/macos/preview/"{BMPreviewPanel,BMDock,BMThumbnails}.m \
  -framework AppKit -framework ApplicationServices -framework ScreenCaptureKit -framework QuartzCore -o "$out/panel-tests"
"$out/panel-tests"
xcrun clang -fobjc-arc -fblocks -Wall -Werror "$native/tests/ThumbnailTests.m" \
  -framework AppKit -framework ApplicationServices -framework ScreenCaptureKit -o "$out/thumbnail-tests"
"$out/thumbnail-tests"
