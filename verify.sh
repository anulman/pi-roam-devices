#!/bin/sh
# Pass a built, clean checkout of the candidate. Nothing is installed.
set -eu
umask 077
host=$(cd "${1:?pass the built host repository root}" && pwd -P)
test "$(git -C "$host" rev-parse 'HEAD^{tree}')" = 12086c37a5b02e98c4f21f5054e5b9f76c3fbcf6
git -C "$host" diff --exit-code --quiet HEAD --
cd "$(dirname "$0")"
trial=$(mktemp -d "${TMPDIR:-/tmp}/devices.XXXXXXXX")
trial=$(cd "$trial" && pwd -P)
printf 'Synthetic trial: %s\n' "$trial"
mkdir "$trial/home" "$trial/tmp"
ln -s "$host/node_modules" "$trial/node_modules"
git clone --quiet --local --no-hardlinks . "$trial/devices"
cd "$trial/devices"
export HOME="$trial/home" TMPDIR="$trial/tmp"
node --version
git rev-parse HEAD 'HEAD^{tree}'
node ../node_modules/.bin/tsc --project tsconfig.json
node --conditions=source --import @earendil-works/pi-roam/v1/testing/register --test --test-concurrency=1 test/*.test.ts
