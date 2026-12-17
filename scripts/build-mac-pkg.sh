#!/bin/bash
# Run as a non-root user on macOS: bash scripts/build-mac-pkg.sh <official extension ZIP>
# Requires Go, Python 3, Xcode command line tools. Bash 3.2 compatible.
# Optional: MAC_APPLICATION_IDENTITY + MAC_INSTALLER_IDENTITY (Developer ID names),
# MAC_NOTARY_PROFILE (notarytool store-credentials), MAC_SIGNING_KEYCHAIN (path).
# Release jobs must set MAC_REQUIRE_NOTARIZED=1 AND gate publishing on publishable=true.
set -euo pipefail
umask 022
export COPYFILE_DISABLE=1

die() { printf 'Error: %s\n' "$*" >&2; exit 1; }
[[ $# == 1 && -f "$1" && -s "$1" ]] || die 'Usage: bash scripts/build-mac-pkg.sh <official extension ZIP>'
[[ $(uname -s) == Darwin && $EUID != 0 ]] || die 'Use a non-root macOS runner.'
app=${MAC_APPLICATION_IDENTITY:-}
installer=${MAC_INSTALLER_IDENTITY:-}
profile=${MAC_NOTARY_PROFILE:-}
keychain=${MAC_SIGNING_KEYCHAIN:-}
required=${MAC_REQUIRE_NOTARIZED:-0}
[[ "$required" == 0 || "$required" == 1 ]] || die 'MAC_REQUIRE_NOTARIZED must be 0 or 1.'
if [[ -n "$app$installer$profile" || "$required" == 1 ]]; then
  [[ "$app" == 'Developer ID Application: '* && "$installer" == 'Developer ID Installer: '* ]] ||
    die 'Both Developer ID signing identities are required.'
fi
[[ "$required" == 0 || -n "$profile" ]] || die 'Release builds need MAC_NOTARY_PROFILE.'
if [[ -n "$keychain" ]]; then
  [[ -f "$keychain" ]] || die 'Signing keychain not found.'
  if [[ "$keychain" != /* ]]; then keychain="$PWD/$keychain"; fi
fi

root=$(cd "$(dirname "$0")/.." && pwd -P)
mac="$root/native-updater/mac"
tools="$mac/packaging"
temp=$(cd "${TMPDIR:-/tmp}" && pwd -P)
work=$(mktemp -d "$temp/better-gmgn-pkg.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
payload="$work/payload"
mkdir "$payload" "$work/scripts" "$work/resources"
target='/Library/Application Support/Better GMGN Installer'
updater="$payload/better-gmgn-updater"
zip="$payload/extension.zip"
cp -X -- "$1" "$zip"
chmod 0644 "$zip"
version=$(python3 "$tools/verify.py" zip "$root/manifest.json" "$zip")
ziphash=$(shasum -a 256 "$zip")
ziphash=${ziphash%% *}
[[ "$ziphash" =~ ^[0-9a-f]{64}$ ]] || die 'Unable to hash the extension ZIP.'
if [[ -f "$1.sha256" ]]; then
  expected=$(awk 'NR==1 {print $1}' "$1.sha256")
  [[ "$expected" == "$ziphash" ]] || die 'The supplied ZIP checksum does not match.'
fi
filename="985gmgn-helper-setup-v$version.pkg"
pkg="$work/$filename"

(
  cd "$mac"
  for arch in amd64 arm64; do
    CGO_ENABLED=0 GOOS=darwin GOARCH=$arch go build -trimpath \
      -ldflags="-s -w -X main.installSHA256=$ziphash" -o "$work/$arch" .
  done
)
lipo -create "$work/amd64" "$work/arm64" -output "$updater"
chmod 0755 "$updater"
lipo "$updater" -verify_arch arm64 x86_64
if [[ -n "$app" ]]; then
  set -- --force --options runtime --timestamp --identifier com.xuezhang985.gmgn_helper --sign "$app"
  if [[ -n "$keychain" ]]; then set -- "$@" --keychain "$keychain"; fi
  codesign "$@" "$updater"
  codesign --verify --strict --all-architectures "$updater"
fi

# Both phases perform the same root-volume, console-user and path checks.
for phase in preinstall postinstall; do
  install -m 0755 "$tools/install-phase.sh" "$work/scripts/$phase"
done
install -m 0644 "$tools/conclusion.html" "$work/resources/conclusion.html"
pkgbuild --root "$payload" --install-location "$target" --ownership recommended \
  --identifier com.xuezhang985.gmgn-helper.installer --version "$version" \
  --scripts "$work/scripts" "$work/BetterGMGN.pkg"
set -- --distribution "$tools/Distribution.xml" --package-path "$work" --resources "$work/resources"
if [[ -n "$installer" ]]; then
  set -- "$@" --sign "$installer" --timestamp
  if [[ -n "$keychain" ]]; then set -- "$@" --keychain "$keychain"; fi
fi
# productbuild also searches its current directory. Avoid picking up a stale
# component with the same name from the checkout or the caller's directory.
(cd "$work" && productbuild "$@" "$pkg")

# Exercise the actual archived files, not a development binary or the caller's HOME.
pkgutil --expand-full "$pkg" "$work/expanded"
python3 "$tools/verify.py" smoke "$work" "$target" "$version"

publishable=false
if [[ -n "$profile" ]]; then
  set -- --keychain-profile "$profile" --wait --output-format json
  if [[ -n "$keychain" ]]; then set -- "$@" --keychain "$keychain"; fi
  xcrun notarytool submit "$pkg" "$@" > "$work/notary.json"
  python3 - "$work/notary.json" <<'PY'
import json, sys
with open(sys.argv[1], encoding="utf-8") as f:
    result = json.load(f)
print("Apple notarization:", result.get("status"), result.get("id"))
if result.get("status") != "Accepted":
    sys.exit("Apple did not accept this package.")
PY
  xcrun stapler staple "$pkg"
  xcrun stapler validate "$pkg"
  spctl --assess --type install --verbose=2 "$pkg"
  publishable=true
else
  printf '%s\n' 'TEST ONLY / 仅供测试：未通过 Apple 公证，禁止公开发布。' >&2
fi
if [[ -n "$installer" ]]; then pkgutil --check-signature "$pkg"; fi

mkdir -p "$root/dist"
(cd "$work" && shasum -a 256 "$filename" > "$filename.sha256")
mv -f "$pkg" "$pkg.sha256" "$root/dist/"
(cd "$root/dist" && shasum -a 256 -c "$filename.sha256")
printf 'package=dist/%s\npublishable=%s\n' "$filename" "$publishable"
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
  printf 'package=dist/%s\npublishable=%s\n' "$filename" "$publishable" >> "$GITHUB_OUTPUT"
fi
