#!/usr/bin/env bash
set -euo pipefail

fail() { echo "demoscript: $*" >&2; exit 1; }

version=latest
bin="$HOME/.local/bin"
source_dir=
while (( $# )); do
    [[ $# -ge 2 && -n $2 ]] || fail "expected a value for $1"
    case "$1" in
        --version) version=$2 ;;
        --install-dir) bin=$2 ;;
        --source-dir) source_dir=$2 ;;
        *) fail "unknown option $1" ;;
    esac
    shift 2
done

case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) asset=demoscript-linux-x64 ;;
    Darwin-x86_64) asset=demoscript-darwin-x64 ;;
    Darwin-arm64) asset=demoscript-darwin-arm64 ;;
    *) fail "supported platforms are Linux x64 and macOS x64 or arm64" ;;
esac

base=https://github.com/flying-dice/demoscript/releases
if [[ $version == latest ]]; then
    base="$base/latest/download"
else
    [[ $version =~ ^v?[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "expected a version like v0.1.0"
    base="$base/download/v${version#v}"
fi
fetch() {
    if [[ -n $source_dir ]]; then
        cp -- "$source_dir/$1" "$stage/$1"
    else
        curl -q --proto '=https' --proto-redir '=https' -fsSL "$base/$1" -o "$stage/$1"
    fi
}

mkdir -p -- "$bin"
[[ ! -d $bin/demoscript ]] || fail "$bin/demoscript is a directory"
stage=$(mktemp -d "$bin/.demoscript.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
fetch "$asset.sha256"
fetch "$asset"
expected=$(<"$stage/$asset.sha256")
if command -v sha256sum >/dev/null; then
    actual=$(sha256sum < "$stage/$asset")
else
    actual=$(shasum -a 256 < "$stage/$asset")
fi
[[ $expected =~ ^[[:xdigit:]]{64}$ && ${actual%% *} == "$(printf '%s' "$expected" | tr A-F a-f)" ]] ||
    fail "SHA-256 checksum mismatch for $asset"

chmod 755 "$stage/$asset"
mv -f -- "$stage/$asset" "$bin/demoscript"
printf 'Installed %s/demoscript\nAdd %s to PATH if needed.\n' "$bin" "$bin"
