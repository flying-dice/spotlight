# Contributing to Spotlight

Spotlight records browser, API and terminal walkthroughs from TypeScript. A useful contribution can be as small as a clearer example, a reproducible bug report or a test for a missing interaction.

## Report a problem or propose a change

Search the [issue tracker](https://github.com/flying-dice/spotlight/issues) for an existing discussion. For a bug, include the following details.

- The output of `spotlight --version`, your OS and architecture, and whether you ran the standalone CLI or Bun. Include `bun --version` if applicable.
- The smallest TypeScript file and command that reproduce the problem, the expected result and what happened.
- A short recording, screenshot or error message if it helps. Use local test data and remove tokens, account names, private URLs, sign-in links and terminal history.

For a feature, describe what the viewer should see and show how you would like to write the TypeScript. For a public API change, explain how existing recordings would be affected.

## Set up a checkout

Fork [Spotlight](https://github.com/flying-dice/spotlight), clone your fork and open its root directory. Use Bun 1.4.5 to match [CI](.github/workflows/native.yml). Supported build hosts are Windows x64, Linux x64, and macOS on Intel or Apple Silicon. For Linux tests in WSL, use a separate checkout in the Linux filesystem.

```sh
git switch -c improve-recording
bun install --frozen-lockfile
bun spotlight.ts --help
bun spotlight.ts examples/web.ts out/web.webm
```

The last command records a self-contained example. Check `out/web.webm`, `out/market-focus.png` and `out/orange-stock.png`. Use a fresh output directory for each run. The first build or recording on Windows and macOS may download the browser and encoder. Linux needs Chromium's system libraries and fonts.

## Make a focused change

1. Check the relevant [requirements](requirements/index.md) and [scenarios](features/). For a behavior change, describe the expected outcome and add a regression test in [spotlight.test.ts](spotlight.test.ts) before implementing it.
2. Keep the CLI and recording logic in [spotlight.ts](spotlight.ts). A recording should work from both the TypeScript entry point and the compiled executable. Keep browser-specific objects out of the public callback API.
3. Use local fixtures for tests. Bind temporary services to `127.0.0.1` on port `0` and stop them in `dispose()`. Wait for the result being demonstrated, then check it. See the [OpenAPI example](examples/books.ts).
4. Update the [README](README.md), [examples](examples/) and [agent skill](skills/spotlight/SKILL.md) when their instructions change. The CLI embeds the skill in its help. The first TypeScript block in the README runs in the test suite.
5. For a visible change, inspect the video and screenshots at 1440 × 1080 and with the [phone example](examples/phone.ts). Check pointer alignment, caption placement, focus and the final result. Include only intentional, shareable samples in [media](media/).

## Run the checks

For a quick iteration, run a matching test such as `bun test -t "GraphQL"`. Before submitting a code change, run the full source suite and build for your current host.

```sh
bun test
bun run build
```

Next, exercise the compiled CLI, stage the executable and checksum in `dist/`, and check the installers and updater. These tests use temporary installation directories. A checksum rejection is expected during the corrupt-download test. Check that the commands exit successfully.

### Linux and macOS

```sh
SPOTLIGHT="$PWD/dist/spotlight" bun test
bun stage.ts
bash test-install.sh dist
bun test-update.ts dist
```

### Windows

Use PowerShell 7 with Windows PowerShell 5.1 and Command Prompt available. The installer test exercises both PowerShell versions and `install.cmd`.

```powershell
$env:SPOTLIGHT = (Resolve-Path .\dist\spotlight.exe).Path
try {
    bun test
    if ($LASTEXITCODE) { throw "Standalone tests failed" }
} finally {
    Remove-Item Env:SPOTLIGHT
}
bun stage.ts
pwsh -NoProfile -File .\test-install.ps1 dist
bun test-update.ts dist
```

## Submit your work

Open a pull request against `main` on the [GitHub mirror](https://github.com/flying-dice/spotlight/pulls) or a merge request on the primary GitLab project if you have access. Describe the user-visible change, link any related issue and list the checks you ran, including any platform you could not test. Keep unrelated changes and generated build files out of the diff.

## Releases

Maintainers merge into GitLab main. Use Conventional Commits. A `feat:` commit requests a minor release, a `fix:` requests a patch and a `BREAKING CHANGE:` footer requests a major release. Documentation and CI changes alone do not cut a release. Leave version files and tags to semantic-release.

On protected main pushes the serialized GitLab release job uses the project job token to commit the package, CLI and installer versions and tag the result. It fast-forwards GitHub main and pushes the matching tag atomically. GitHub Actions verifies all four native builds, installers, updater and checksums before publishing. Retry the GitLab job if the mirror push failed. If the tag arrived but a native check failed, rerun the failed GitHub Actions jobs for that tag.

For maintainers, allow this project's CI job token to push to the repository. Set `GITHUB_DEPLOY_KEY_B64` as a protected file variable scoped to `github-release` containing the base64-encoded private key for a write deploy key on the GitHub mirror. The SSH host key is pinned in [`.gitlab/release/known_hosts`](.gitlab/release/known_hosts). Merge request pipelines exercise versioning on a temporary repository without release credentials.

Spotlight uses the [MIT License](LICENSE). Only contribute code and media you have permission to share.
