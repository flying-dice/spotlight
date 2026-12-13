![Spotlight — Delightful Web, API and Terminal demos](brand/banner.jpg)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/dark.jpg">
  <img align="right" width="88" height="88" src="brand/light.jpg" alt="Spotlight">
</picture>

Record a website, an HTTP, GraphQL or OpenAPI walkthrough, or a real terminal with a short TypeScript file. Spotlight writes silent **1440 × 1080 (4:3)** WebM video and PNG screenshots. Cursor movement, clicks, typing counts, keyboard shortcuts, captions and zoom are illustrated as the script runs.

## Moving from DemoScript

The command is now `spotlight`. Run `bunx github:flying-dice/spotlight my-demo.ts` with Bun 1.4.5 or newer. Your existing TypeScript demos work unchanged. Run the installer below to get the new command, then use `spotlight install-skill` for your agent. If you use a type-only package import, update it to `import type { Demo } from "spotlight"`. The original v0.1.0 release is preserved. Its self-updater updates the binary in place under the old command name.

## Watch the demos

Select a preview to open its full-resolution WebM. These recordings use local fixtures and a shell echo command.

| [Browser](media/web.webm) | [OpenAPI](media/books.webm) | [Terminal](media/terminal.webm) |
| --- | --- | --- |
| [![Search the market and focus on stock](media/web.gif)](media/web.webm) | [![Change the library branch and highlight available copies](media/books.gif)](media/books.webm) | [![Correct a command and highlight its output](media/terminal.gif)](media/terminal.webm) |
| [Web script](examples/web.ts) | [OpenAPI and script](examples/books.ts) | [Terminal script](examples/terminal.ts) |

## Install

Download a [standalone release](https://github.com/flying-dice/spotlight/releases/latest) or use one of the installers. Each selects the native executable, verifies its SHA-256 against the matching release checksum, and installs into `~/.local/bin`. Add that directory to your PATH if needed. No administrator access or Bun installation is required for the native build. Linux needs standard Chromium system libraries and fonts.

### Linux x64 and macOS (Apple Silicon or Intel)

```bash
curl -fsSLo install.sh https://github.com/flying-dice/spotlight/releases/latest/download/install.sh
bash install.sh
```

### Windows x64 · PowerShell

```powershell
Invoke-WebRequest -UseBasicParsing https://github.com/flying-dice/spotlight/releases/latest/download/install.ps1 -OutFile install.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

### Windows x64 · Command Prompt

```bat
curl.exe -fsSLo install.cmd https://github.com/flying-dice/spotlight/releases/latest/download/install.cmd
install.cmd
```

Review downloaded scripts before running them. CMD checks the pinned PowerShell installer before invoking it. For a specific release, pass `--version v0.2.0` to Bash or `-Version v0.2.0` to either Windows installer. Change the destination with `--install-dir DIR` or `-InstallDir DIR`.

## Update the standalone CLI

```sh
spotlight --version
spotlight self-update --check
spotlight self-update
```

The updater checks the latest published stable GitHub release, verifies the checksum and executable version, and refuses downgrades. It needs write access to the installation directory. Windows keeps the previous executable as `spotlight.exe.previous`. Bun users can pin a release with `bunx github:flying-dice/spotlight#v0.2.0 my-demo.ts`.

## Sign in before recording

```sh
spotlight --interactive my-demo.ts
```

For an HTTP or HTTPS web demo, start with the page that requires sign-in. Open the private loopback link printed in the terminal on the same machine. Verify the site origin, use the live browser view to sign in, then select **Resume** once the desired page has loaded. The script can also opt in with `interactive: true` beside `url`.

The sign-in view runs before video capture. On Resume, the viewer closes and the recorder loads the final URL in a new context with cookies, local storage, IndexedDB and that origin's session storage transferred in memory. The page reloads. Unsaved form state, separate popups and hardware passkeys are outside this flow. Keep the viewer link private, use a demo account, and check the recorded page for sensitive data.

## Run with Bun

On Windows x64, Linux x64 (including Ubuntu in WSL) or macOS (Intel and Apple Silicon), install Bun 1.4.5 or newer and run this from the folder containing your script.

```sh
bunx github:flying-dice/spotlight my-demo.ts
```

Bun fetches the package and its pinned dependencies on first use. The package includes Playwright and xterm.js. Linux x64 uses packaged Chromium and FFmpeg. On Windows and macOS the source CLI automatically fetches the matching browser and encoder into the Playwright cache on first recording or build. Internet access is required for that step. Use a standard Linux desktop or WSL installation with Chromium system libraries and fonts. Allow several hundred MB of free space. A second argument sets the output path. Existing files are protected.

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

The [web example](examples/web.ts) captures a result element. The [library example](examples/books.ts) uses `api.send()` and `api.focus()` to highlight a live result. The [market example](examples/api.ts) retains the legacy steps syntax. Choose either `run` or `steps`. The bundled help lists the supported methods.

For editor completion with a locally installed package, use `import type { Demo } from "spotlight"` and end the exported object with `satisfies Demo`. No runtime import is needed.

See [the agent skill](skills/spotlight/SKILL.md) for the command reference and target syntax. Scripts export data for the interpreter and can optionally use dispose() to close a test fixture. The driver translates locator queries and actions to Playwright. A future driver can implement the same interface.

## Bundled help and skill installer

Run the same commands with the standalone binary by replacing `bunx github:flying-dice/spotlight` with `./dist/spotlight`. Help includes web and API examples and the full command reference. Both commands work offline once the package or binary is available.

```sh
bunx github:flying-dice/spotlight --help
bunx github:flying-dice/spotlight install-skill claude --dry-run
bunx github:flying-dice/spotlight install-skill claude
bunx github:flying-dice/spotlight install-skill codex --project
bunx github:flying-dice/spotlight install-skill --dir ./other-agent/skills
```

| Tool | User default | Project (current directory) |
| --- | --- | --- |
| codex | ~/.agents/skills | .agents/skills |
| claude | ~/.claude/skills | .claude/skills |
| gemini | ~/.gemini/skills | .gemini/skills |
| copilot | ~/.copilot/skills | .github/skills |

Each command installs `spotlight/SKILL.md` under the selected directory. Repeat for other tools. Identical copies stay unchanged. Use `--force` to replace a modified copy. When running in WSL, user paths refer to the Linux home directory.

## Record an API

Spotlight opens one operation at a time. The left pane shows editable inputs. The right pane shows the live status, elapsed time and response. Focus a row to keep its siblings in view, or zoom in for a close-up. The recorder hosts this view privately inside Chromium. Only the requests you send go to the service.

| [HTTP · reserve a copy](media/http.webm) | [GraphQL · count editions](media/graphql.webm) |
| --- | --- |
| [![JSON request and highlighted reservation state](media/reservation.png)](media/http.webm) | [![GraphQL query and highlighted edition count](media/editions.png)](media/graphql.webm) |
| [HTTP script](examples/http.ts) | [GraphQL script](examples/graphql.ts) |

Run any of these self-contained demos from the checkout. Each starts a temporary local service, records the result and shuts the service down.

```sh
bun install --frozen-lockfile
bun spotlight.ts examples/books.ts
bun spotlight.ts examples/http.ts
bun spotlight.ts examples/graphql.ts
```

### Start from a request

Use an `api` target with an absolute HTTP(S) base URL and one or more operations. This example expects a running service that returns a JSON object with an `available` count.

```ts
export default {
  api: {
    title: "Library API",
    baseUrl: "http://127.0.0.1:3000",
    operations: [{
      id: "getBook",
      summary: "Check book availability",
      path: "/books/{bookId}",
      params: { bookId: "482" },
      query: { branch: "Central" },
    }],
  },
  async run({ api, page, capture }) {
    await api.request("getBook")
    await page.getByLabel("branch").fill("Riverside")
    await api.send()
    await api.focus("/available")
    await capture.screenshot("stock.png")
    await capture.zoom(api.field("/available"), { padding: 60 })
    await capture.wait(1000)
    await capture.resetZoom()
    await api.focus()
  },
}
```

- **HTTP** defaults to GET. Set `method`, `params`, `query`, `headers` and `body` as needed. Inputs are strings. An object body becomes JSON. A string body is sent literally. Set a Content-Type header for other formats.
- **GraphQL** uses `graphql` for the query or mutation and `variables` for a JSON object. The recorder sends a JSON POST to the operation path. The query and variables stay editable. Check for GraphQL errors even on HTTP 200. The [example](examples/graphql.ts) serves a fixture for one query.
- **OpenAPI 3** uses the top-level `openapi` object instead of `api`. The [library example](examples/books.ts) shows path and query parameters. Spotlight reads the first server URL, operation summaries, path, query and header parameters, and JSON request examples. Use inline definitions or direct local component references. External references, cookie parameters and multipart forms are outside this view.

### Direct the viewer’s attention

| Script | Result |
| --- | --- |
| `await api.request()` | Select the first operation. Pass a unique ID, path or `"POST /books"` to choose another. |
| `await page.getByLabel("Body").fill(json)` | Edit the request with illustrated typing. Use parameter names, `Query` or `Variables` for other inputs. |
| `await api.send()` | Send once and wait for the result. Inspect `page.getByTestId("api-status")` and `page.getByTestId("api-response")`. |
| `await api.focus("/data/books/0/title")` | Scroll to and highlight one row by JSON Pointer. Escape a tilde as `~0` and a slash as `~1` within a key. |
| `api.field("/data/books/0/title")` | Get a row locator for reading, screenshots or zoom. |
| `await api.focus()` | Clear the highlight. |

Use disposable inputs. Header values, variables and results are visible. Requests stay within the configured origin and base path. Redirect responses are shown without being followed. HTTP errors can be part of a demo. Transport failures stop the recording.

The old `scalar.request()` and `scalar.send()` calls and [legacy steps](examples/api.ts) still work. Replace selectors tied to Scalar’s interface with the labels and locators above.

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

See [the interactive terminal demo](examples/terminal.ts) for a correction with Backspace. Spotlight uses Bun.Terminal with ConPTY on Windows and a POSIX PTY on Linux and macOS. It renders the session in a 94-column, 22-row xterm.js viewport.

## Releases

A stable `vMAJOR.MINOR.PATCH` tag matching package.json starts the [GitHub workflow](.github/workflows/native.yml). It opens a draft, builds all four native binaries, exercises the source and compiled recorder, tests the installers against the staged binaries and verifies self-update. The Windows runner exercises install.ps1 on PowerShell 7 and 5.1 and runs install.cmd. Only a green matrix can upload the tested files and publish the draft. A failed or cancelled installer run leaves the release unpublished.

## Build and verify

```sh
bun test
bun run build
SPOTLIGHT="$PWD/dist/spotlight" bun test
./dist/spotlight my-demo.ts output.webm
```

Build on the target operating system and architecture. On Windows use `bun spotlight.ts` for source scripts and `dist\spotlight.exe` for the binary. The native binary bundles Bun and the runtime assets. It unpacks into a private temporary directory on each run. That filesystem must allow execution. No package installation or browser download is needed on the destination machine. Third-party components retain their respective licenses. Check their redistribution terms before sharing a compiled build.

Only run trusted TypeScript and trusted sites. Scripts execute locally with your account's permissions. The browser is automated in headless mode. Use isolated test data and review the recording before sharing it. Page contents, including field values and API responses, remain visible. Browser chrome, other tabs, audio and OS dialogs are outside the recording. A page navigation clears captions. Use the provided page and locator methods for illustrated actions.
