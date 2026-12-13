#!/bin/sh
set -eu

# The job token pushes to this GitLab project only. Never put credentials in a remote URL.
git remote set-url origin "$CI_PROJECT_URL.git"
git config "credential.https://$CI_SERVER_HOST.helper" '!f() { echo username=gitlab-ci-token; echo "password=$CI_JOB_TOKEN"; }; f'
git fetch origin refs/heads/main:refs/remotes/origin/main --tags
git checkout -B main origin/main
export GIT_AUTHOR_NAME="$GITLAB_USER_NAME" GIT_AUTHOR_EMAIL="$GITLAB_USER_EMAIL"
export GIT_COMMITTER_NAME="$GITLAB_USER_NAME" GIT_COMMITTER_EMAIL="$GITLAB_USER_EMAIL"

umask 077
key=$(mktemp)
trap 'rm -f "$key"' EXIT
base64 -d "$GITHUB_DEPLOY_KEY_B64" > "$key"
export GIT_SSH_COMMAND="ssh -i $key -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$CI_PROJECT_DIR/.gitlab/release/known_hosts"
mirror=git@github.com:flying-dice/spotlight.git
git push --dry-run "$mirror" HEAD:refs/heads/main
node .gitlab/release/version.mjs

# Reconcile even on a retry after GitLab was tagged but the GitHub push failed.
tag="v$(node -p 'require("./package.json").version')"
git merge-base --is-ancestor "refs/tags/$tag" HEAD
git push --atomic "$mirror" HEAD:refs/heads/main "refs/tags/$tag"
