#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.rustup/toolchains/stable-aarch64-apple-darwin/bin:$HOME/.cargo/bin:/opt/homebrew/bin:$PATH"

if [[ -n "${NSH_BIN:-}" && -x "$NSH_BIN" ]]; then
  BIN="$NSH_BIN"
elif command -v nsh >/dev/null 2>&1; then
  BIN="$(command -v nsh)"
elif [[ -x "$HOME/Code/apps/ceshiwa-app/.deps/nsh-0.9.0/bin/nsh" ]]; then
  BIN="$HOME/Code/apps/ceshiwa-app/.deps/nsh-0.9.0/bin/nsh"
else
  echo "未找到 nsh 可执行文件，请安装 nsh 或设置 NSH_BIN。" >&2
  exit 1
fi

cd "$(dirname "$0")/.."
exec "$BIN" "$@"
