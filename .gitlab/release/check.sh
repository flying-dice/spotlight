#!/bin/sh
# Exercise the release engine against temporary local remotes with no publication.
set -eu
root=$PWD
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
export GIT_AUTHOR_NAME="$GITLAB_USER_NAME" GIT_AUTHOR_EMAIL="$GITLAB_USER_EMAIL"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
# Simulate a branch push even when the parent pipeline is a merge request.
unset CI_MERGE_REQUEST_ID CI_MERGE_REQUEST_IID CI_MERGE_REQUEST_SOURCE_BRANCH_NAME CI_MERGE_REQUEST_TARGET_BRANCH_NAME
export CI_COMMIT_BRANCH=main CI_COMMIT_REF_NAME=main CI_PIPELINE_SOURCE=push
git init -q --bare -b main "$scratch/source.git"
git init -q -b main "$scratch/demo"
cp package.json spotlight.ts install.ps1 install.cmd "$scratch/demo"
cd "$scratch/demo"
CI_PROJECT_URL=$(node -p 'require("node:url").pathToFileURL("../source").href')
export CI_PROJECT_URL
git remote add origin "$CI_PROJECT_URL.git"
git add .
git commit -qm 'chore: baseline'
git tag v0.2.0
release_and_expect() {
  git push -q --tags origin main
  node "$root/.gitlab/release/version.mjs"
  test "$(git describe --tags --abbrev=0)" = "v$1"
  test "$(node -p 'require("./package.json").version')" = "$1"
  grep -Fq "const VERSION = \"$1\"" spotlight.ts
  grep -Fq "download/v$1/install.ps1" install.cmd
  grep -Fiq "$(sha256sum < install.ps1 | cut -d' ' -f1)" install.cmd
}
git commit -q --allow-empty -m 'feat: add a recording option'
release_and_expect 0.3.0
# A retry without new commits must leave the release commit unchanged.
before=$(git rev-parse HEAD)
release_and_expect 0.3.0
test "$(git rev-parse HEAD)" = "$before"
git commit -q --allow-empty -m 'fix: correct the recording'
release_and_expect 0.3.1
