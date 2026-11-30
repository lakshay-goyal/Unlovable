#!/bin/bash
set -euo pipefail
umask 077

repo=$(cd -- "$(dirname -- "$0")/.." && pwd)
state_dir=${UNLOVABLE_DEPLOY_STATE_DIR:-"$HOME/.config/unlovable-deploy"}
label=in.lakshaygoyal.unlovable-deploy
domain="gui/$(id -u)"
agent="$HOME/Library/LaunchAgents/$label.plist"

mkdir -p "$state_dir" "$(dirname "$agent")"
if [[ $(git -C "$repo" remote get-url origin) != https://github.com/lakshay-goyal/Unlovable.git ]]; then
  echo "Run from the dedicated deployment clone of lakshay-goyal/Unlovable." >&2
  exit 1
fi

plist=$(mktemp "$state_dir/launch-agent.XXXXXX")
trap 'rm -f "$plist"' EXIT
plutil -create xml1 "$plist"
plutil -insert Label -string "$label" "$plist"
plutil -insert ProgramArguments -array "$plist"
plutil -insert ProgramArguments.0 -string /bin/bash "$plist"
plutil -insert ProgramArguments.1 -string "$repo/scripts/deploy-mac.sh" "$plist"
plutil -insert EnvironmentVariables -xml '<dict/>' "$plist"
plutil -insert EnvironmentVariables.PATH -string '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin' "$plist"
plutil -insert EnvironmentVariables.UNLOVABLE_DEPLOY_STATE_DIR -string "$state_dir" "$plist"
plutil -insert StartInterval -integer 300 "$plist"
plutil -insert RunAtLoad -bool true "$plist"
plutil -insert StandardOutPath -string "$state_dir/deploy.log" "$plist"
plutil -insert StandardErrorPath -string "$state_dir/deploy.error.log" "$plist"
plutil -lint "$plist"

if launchctl print "$domain/$label" >/dev/null 2>&1; then
  echo "Unload $domain/$label before reinstalling the LaunchAgent." >&2
  exit 1
fi
install -m 600 "$plist" "$agent"
launchctl bootstrap "$domain" "$agent"
launchctl print "$domain/$label"
