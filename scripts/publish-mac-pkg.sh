#!/bin/bash
# Run explicitly on a provisioned Mac only after approval to publish.
set -euo pipefail
[[ $(uname -s) == Darwin && $EUID != 0 ]] || { echo 'Use a non-root macOS account.' >&2; exit 1; }
cd "$(dirname "$0")/.."
tag="v$(python3 -c 'import json; print(json.load(open("manifest.json"))["version"])')"
[[ $# == 2 && "$1" == "--publish" && "$2" == "$tag" ]] || { echo "Usage: bash scripts/publish-mac-pkg.sh --publish $tag" >&2; exit 1; }
[[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ -z $(git status --porcelain) && $(git rev-list -n 1 "$tag") == "$(git rev-parse HEAD)" ]] ||
  { echo 'Use a clean checkout of the exact release tag.' >&2; exit 1; }
repo=0xuezhang985/985gmgn-helper
name="985gmgn-helper-$tag.zip"
pkg="dist/985gmgn-helper-setup-$tag.pkg"
mkdir -p dist
gh release download "$tag" -R "$repo" --pattern "$name" --pattern "$name.sha256" --dir dist --clobber
[[ -s "dist/$name.sha256" ]]
export BGM_RELEASE_ZIP="$PWD/dist/$name"
(cd native-updater/mac && go mod verify && go vet ./... && go test -count=1 ./...)
MAC_REQUIRE_NOTARIZED=1 bash scripts/build-mac-pkg.sh "$BGM_RELEASE_ZIP"
# Never upload an unsigned test package or overwrite a published binary.
xcrun stapler validate "$pkg"
spctl --assess --type install "$pkg"
gh release upload "$tag" -R "$repo" "$pkg" "$pkg.sha256"
