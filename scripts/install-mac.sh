#!/bin/bash
# Build the current release for this Mac and install it for the current user only.
set -euo pipefail
[[ $(uname -s) == Darwin && $EUID != 0 ]] || { echo 'Run on macOS as your regular user. / 请在 Mac 使用普通账户运行。' >&2; exit 1; }
command -v go >/dev/null && command -v python3 >/dev/null || { echo 'Go 1.22+ and Python 3 are required. / 需要 Go 1.22+ 和 Python 3。' >&2; exit 1; }
root=$(cd "$(dirname "$0")/.." && pwd -P)
work=$(mktemp -d "${TMPDIR:-/tmp}/better-gmgn-install.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
cd "$root/native-updater/mac"
version=$(python3 packaging/verify.py build "$root/manifest.json" "$work/extension.zip")
echo "Building Better GMGN v$version / 正在为当前 Mac 编译更新器"
digest=$(shasum -a 256 "$work/extension.zip")
digest=${digest%% *}
[[ "$digest" =~ ^[0-9a-f]{64}$ ]]
CGO_ENABLED=0 go build -trimpath -buildvcs=false -mod=readonly \
  -ldflags="-s -w -X main.installSHA256=$digest" -o "$work/updater" .
"$work/updater" --install "$work/extension.zip"
echo 'Open chrome://extensions or edge://extensions and load the folder above.'
echo '在扩展管理页开启开发者模式，点击「加载已解压的扩展程序」，按 ⇧⌘G 选择上面的目录。'
