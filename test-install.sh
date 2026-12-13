#!/usr/bin/env bash
set -euo pipefail

source_dir=${1:?usage: bash test-install.sh dist}
expected=$(bun -p 'require("./package.json").version')
installer="$(dirname "$0")/install.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export HOME="$work/test home"
installed="$HOME/.local/bin/demoscript"

bash "$installer" --version "v$expected" --source-dir "$source_dir"
version=$("$installed" --version)
[[ $version == "$expected" ]] || { echo "Unexpected installed version: $version" >&2; exit 1; }
before=$(cksum < "$installed")

mkdir "$work/broken"
for checksum in "$source_dir"/demoscript-*.sha256; do
    cp "$checksum" "$work/broken/"
    printf 'damaged' > "$work/broken/$(basename "${checksum%.sha256}")"
done
if bash "$installer" --source-dir "$work/broken" > "$work/log" 2>&1; then
    echo "Installed a damaged executable" >&2
    exit 1
fi
grep -i 'checksum mismatch' "$work/log"
[[ $(cksum < "$installed") == "$before" ]] || { echo "Replaced existing copy" >&2; exit 1; }
