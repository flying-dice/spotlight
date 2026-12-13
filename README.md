# DemoScript

Record a website, a REST API in Scalar, or a real terminal with a short TypeScript file. DemoScript writes silent **1440 × 1080 (4:3)** WebM video and PNG screenshots. Cursor movement, clicks, typing counts, keyboard shortcuts, captions and zoom are illustrated as the script runs.

## Watch the demos

Select a preview to open its full-resolution WebM. These recordings use local fixtures and a shell echo command.

| [Browser](media/web.webm) | [Scalar API](media/books.webm) | [Terminal](media/terminal.webm) |
| --- | --- | --- |
| [![Search the market and focus on stock](media/web.gif)](media/web.webm) | [![Send a GET request and show the response](media/books.gif)](media/books.webm) | [![Correct a command and highlight its output](media/terminal.gif)](media/terminal.webm) |
| [Web script](examples/web.ts) | [OpenAPI and script](examples/books.ts) | [Terminal script](examples/terminal.ts) |

## Install

Download a [standalone release](https://github.com/flying-dice/demoscript/releases/latest) or use one of the installers. Each selects the native executable, verifies its SHA-256 against the matching release checksum, and installs into `~/.local/bin`. Add that directory to your PATH if needed. No administrator access or Bun installation is required for the native build. Linux needs standard Chromium system libraries and fonts.

### Linux x64 and macOS (Apple Silicon or Intel)

```bash
curl -fsSLo install.sh https://github.com/flying-dice/demoscript/releases/latest/download/install.sh
bash install.sh
```

### Windows x64 · PowerShell

```powershell
Invoke-WebRequest -UseBasicParsing https://github.com/flying-dice/demoscript/releases/latest/download/install.ps1 -OutFile install.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

### Windows x64 · Command Prompt

```bat
curl.exe -fsSLo install.cmd https://github.com/flying-dice/demoscript/releases/latest/download/install.cmd
install.cmd
```

Review downloaded scripts before running them. CMD checks the pinned PowerShell installer before invoking it. For a specific release, pass `--version v0.1.0` to Bash or `-Version v0.1.0` to either Windows installer. Change the destination with `--install-dir DIR` or `-InstallDir DIR`.

## Update the standalone CLI

```sh
demoscript --version
demoscript self-update --check
demoscript self-update
```

The updater checks the latest published stable GitHub release, verifies the checksum and executable version, and refuses downgrades. It needs write access to the installation directory. Windows keeps the previous executable as `demoscript.exe.previous`. Bun users can pin a release with `bunx github:flying-dice/demoscript#v0.1.0 my-demo.ts`.

## Sign in before recording

```sh
demoscript --interactive my-demo.ts
```

For an HTTP or HTTPS web demo, start with the page that requires sign-in. Open the private loopback link printed in the terminal on the same machine. Verify the site origin, use the live browser view to sign in, then select **Resume** once the desired page has loaded. The script can also opt in with `interactive: true` beside `url`.

The sign-in view runs before video capture. On Resume, the viewer closes and the recorder loads the final URL in a new context with cookies, local storage, IndexedDB and that origin's session storage transferred in memory. The page reloads. Unsaved form state, separate popups and hardware passkeys are outside this flow. Keep the viewer link private, use a demo account, and check the recorded page for sensitive data.

## Run with Bun

On Windows x64, Linux x64 (including Ubuntu in WSL) or macOS (Intel and Apple Silicon), install Bun 1.4.5 or newer and run this from the folder containing your script.

```sh
bunx github:flying-dice/demoscript my-demo.ts
```

Bun fetches the package and its pinned dependencies on first use. The package includes Playwright, Scalar and xterm.js. Linux x64 uses packaged Chromium and FFmpeg. On Windows and macOS the source CLI automatically fetches the matching browser and encoder into the Playwright cache on first recording or build. Internet access is required for that step. Use a standard Linux desktop or WSL installation with Chromium system libraries and fonts. Allow several hundred MB of free space. A second argument sets the output path. Existing files are protected.

Save this as **my-demo.ts** for a first run with no external website.

```ts
export default {
  url: "data:text/html,<h1>Shopping list</h1><input placeholder='Add an item'>",
  async run({ page, capture }) {
    await capture.caption("Add an item to the list")
    const item = page.getByRole("textbox")
    await item.fill("Oranges")
    await item.press("Tab")
    if (await item.inputValue() !== "Oranges") throw Error("Missing item")
    await capture.screenshot("list.png")
    await item.screenshot({ path: "item.png" })
  }
}
```

## Capture controls

Use `page` for scoped DOM locators, input, navigation and inspection. Use `capture` for captions, delays and PNGs. Screenshots omit the input overlays by default. Pass `{ overlays: true }` to include them, or `{ fullPage: true }` for the entire document. Set `video: false` beside `run` to skip video. Paths resolve beside the WebM. The output directory is created automatically.

The [web example](examples/web.ts) captures a result element. The [bookshop example](examples/books.ts) uses `scalar.request("/books")`, `scalar.send()` and DOM queries to verify a live response. The [market example](examples/api.ts) retains the legacy steps syntax. Choose either `run` or `steps`. The bundled help lists the supported methods.

For editor completion with a locally installed package, use `import type { Demo } from "demoscript"` and end the exported object with `satisfies Demo`. No runtime import is needed.

See [the agent skill](skills/demoscript/SKILL.md) for the command reference and target syntax. Scripts export data for the interpreter and can optionally use dispose() to close a test fixture. The driver translates locator queries and actions to Playwright. A future driver can implement the same interface.

## Bundled help and skill installer

Run the same commands with the standalone binary by replacing `bunx github:flying-dice/demoscript` with `./dist/demoscript`. Help includes web and Scalar examples and the full command reference. Both commands work offline once the package or binary is available.

```sh
bunx github:flying-dice/demoscript --help
bunx github:flying-dice/demoscript install-skill claude --dry-run
bunx github:flying-dice/demoscript install-skill claude
bunx github:flying-dice/demoscript install-skill codex --project
bunx github:flying-dice/demoscript install-skill --dir ./other-agent/skills
```

| Tool | User default | Project (current directory) |
| --- | --- | --- |
| codex | ~/.agents/skills | .agents/skills |
| claude | ~/.claude/skills | .claude/skills |
| gemini | ~/.gemini/skills | .gemini/skills |
| copilot | ~/.copilot/skills | .github/skills |

Each command installs `demoscript/SKILL.md` under the selected directory. Repeat for other tools. Identical copies stay unchanged. Use `--force` to replace a modified copy. When running in WSL, user paths refer to the Linux home directory.

## Record a REST API

[Market inventory](examples/api.ts) and [Bookshop](examples/books.ts) include disposable local APIs. The recorder starts Scalar on a temporary loopback port, loads the OpenAPI object and routes browser requests to the first server's origin and base path. Use an absolute URL. Redirects outside that scope are blocked. Every API demo must send a request and wait for its result. HTTP error responses can be demonstrated. Transport errors fail the recording.

```sh
bun install --frozen-lockfile
./demoscript.ts examples/web.ts
./demoscript.ts examples/api.ts
./demoscript.ts examples/books.ts
```

## Focus the recording

```ts
await capture.zoom(page.getByRole("textbox"), {
  scale: 2, duration: 550, dim: 0.5, padding: 16
})
await page.getByRole("textbox").fill("Oranges")
await capture.wait(700)
await capture.resetZoom()
```

Start wide. Focus a locator or viewport rectangle { x, y, width, height } in CSS pixels. Scale is a maximum and the target stays in view. Set dim to 0 for zoom alone or scale to 1 for a spotlight alone. Duration is milliseconds. Leave the focus in place until the result is clear, then reset before navigation, scrolling or full-page screenshots. The spotlight is visual. It does not trap keyboard focus or prevent interaction. Captured PNGs retain the focus effect.

## Terminal

```ts
export default {
  terminal: {
    command: process.platform === "win32"
      ? ["cmd.exe", "/d", "/q", "/k", "prompt $G$S"]
      : ["/bin/sh", "-i"],
    env: { PS1: "> ", ENV: "" },
    title: "Command line"
  },
  async run({ terminal, capture }) {
    await capture.caption("Print a message")
    await terminal.run("echo Hello")
    await terminal.waitFor(/^Hello\s*$/m)
    const line = (await terminal.text()).split("\n").findIndex(x => x.trim() === "Hello") + 1
    await capture.zoom({ ...terminal.rows(line, line), width: 220 })
    await capture.screenshot("hello.png")
    await capture.wait(900)
    await capture.resetZoom()
  }
}
```

Use an executable and arguments in terminal.command. Optional cwd and env configure the child. Select an actual shell if the demo uses shell syntax. terminal.type(text) enters input, terminal.press("Enter") sends a key, and terminal.run(text) does both. Wait for distinctive output with terminal.waitFor(stringOrRegex, timeoutMs). Match a line of output, since the echoed command can contain the same text. terminal.text() reads the visible screen. terminal.rows(first,last) returns a rectangle for 1-based inclusive rows 1–22. Start the CLI itself with terminal.command to record a full-screen interactive program.

Use Bun 1.4.5 or newer or a current standalone build. Commands run locally with the agent's permissions and inherited environment. Use a clean working directory. Never enter credentials or display secret environment values. No audio is recorded.

See [the interactive terminal demo](examples/terminal.ts) for a correction with Backspace. DemoScript uses Bun.Terminal with ConPTY on Windows and a POSIX PTY on Linux and macOS. It renders the session in a 94-column, 22-row xterm.js viewport.

## Releases

A stable `vMAJOR.MINOR.PATCH` tag matching package.json starts the [GitHub workflow](.github/workflows/native.yml). It opens a draft, builds all four native binaries, exercises the source and compiled recorder, tests the installers against the staged binaries and verifies self-update. The Windows runner exercises install.ps1 on PowerShell 7 and 5.1 and runs install.cmd. Only a green matrix can upload the tested files and publish the draft. A failed or cancelled installer run leaves the release unpublished.

## Build and verify

```sh
bun test
bun run build
DEMOSCRIPT="$PWD/dist/demoscript" bun test
./dist/demoscript my-demo.ts output.webm
```

Build on the target operating system and architecture. On Windows use `bun demoscript.ts` for source scripts and `dist\demoscript.exe` for the binary. The native binary bundles Bun and the runtime assets. It unpacks into a private temporary directory on each run. That filesystem must allow execution. No package installation or browser download is needed on the destination machine. Third-party components retain their respective licenses. Check their redistribution terms before sharing a compiled build.

Only run trusted TypeScript and trusted sites. Scripts execute locally with your account's permissions. The browser is automated in headless mode. Use isolated test data and review the recording before sharing it. Page contents, including field values and API responses, remain visible. Browser chrome, other tabs, audio and OS dialogs are outside the recording. A page navigation clears captions. Use the provided page and locator methods for illustrated actions.