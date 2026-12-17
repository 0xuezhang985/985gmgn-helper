#!/bin/bash
# Installed by pkgbuild as both preinstall and postinstall. Never use the
# installer caller's HOME, username, source path or a shell command string.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
cd /
fail() { echo "Better GMGN: $*" >&2; exit 1; }
[[ $EUID == 0 && ${3:-} == / ]] || fail 'Install only on the active system volume.'
uid=$(/usr/bin/stat -f '%u' /dev/console)
[[ "$uid" =~ ^[1-9][0-9]*$ && "$uid" -ge 501 ]] || fail 'Log in to the Mac desktop first. / 请先登录 Mac 桌面。'
account=$(/usr/bin/id -nu "$uid") || fail 'Unknown console account.'
case "$account" in ''|root|loginwindow|_*|nobody) fail 'No active desktop user.' ;; esac

base='/Library/Application Support/Better GMGN Installer'
updater="$base/better-gmgn-updater"
zip="$base/extension.zip"
# Some Macs grant admin or wheel write access on the two shared system parents.
# Never extend that exception to the private installer directory or its files.
controlled() {
  local mode group
  [[ ! -L "$1" && $(/usr/bin/stat -f '%u' "$1") == 0 ]] || fail 'Unsafe installer path.'
  mode=$(/usr/bin/stat -f '%Lp' "$1")
  [[ "$mode" =~ ^[0-7]{3,4}$ ]] || fail 'Unknown installer path permissions.'
  (( (8#$mode & 0002) == 0 )) || fail 'Installer path is world writable.'
  if (( 8#$mode & 0020 )); then
    [[ "$1" == /Library || "$1" == '/Library/Application Support' ]] || fail 'Group-writable installer payload.'
    group=$(/usr/bin/stat -f '%Sg' "$1")
    [[ "$group" == wheel || "$group" == admin ]] || fail 'Untrusted system directory group.'
  fi
}
for parent in /Library '/Library/Application Support'; do
  controlled "$parent"
  [[ -d "$parent" ]] || fail 'Missing system Library.'
done
if [[ ${0##*/} == preinstall && ! -L "$base" && ! -e "$base" ]]; then
  /bin/mkdir -m 0755 "$base"
fi
controlled "$base"
[[ -d "$base" ]] || fail 'Invalid installer directory.'
for file in "$updater" "$zip"; do
  if [[ ${0##*/} == preinstall && ! -L "$file" && ! -e "$file" ]]; then continue; fi
  controlled "$file"
  [[ -f "$file" && ! -u "$file" && ! -g "$file" && $(/usr/bin/stat -f '%l' "$file") == 1 ]] || fail 'Invalid installer payload.'
done
if [[ ${0##*/} == preinstall ]]; then exit 0; fi
[[ ${0##*/} == postinstall && -x "$updater" ]] || fail 'Invalid install phase.'
[[ $(/usr/bin/stat -f '%u' /dev/console) == "$uid" ]] || fail 'The active desktop user changed.'
exec /usr/bin/env -i PATH=/usr/bin:/bin:/usr/sbin:/sbin \
  /usr/bin/sudo -n -H -u "#$uid" -- "$updater" --install "$zip" </dev/null
