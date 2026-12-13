![Spotlight — Delightful Web, API and Terminal demos](brand/banner.jpg)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/dark.jpg">
  <img align="right" width="84" height="84" src="brand/light.jpg" alt="">
</picture>

# Spotlight

Record a website, an API request or a terminal session from a short TypeScript file. Spotlight shows the cursor, clicks and keystrokes, adds captions and zooms in on the result. Run the same file again when your product changes.

**Output** · Silent 1440 × 1080 (4:3) WebM video and PNG screenshots, or any [phone or tablet size](#record-on-a-phone)

[Quickstart](#quickstart) · [Install](#install) · [Web](#record-a-website) · [API](#record-an-api) · [Terminal](#record-a-terminal) · [Agent skills](#agent-skills) · [Contributing](CONTRIBUTING.md)

| [Browser](media/web.webm) | [OpenAPI](media/books.webm) | [Terminal](media/terminal.webm) |
| --- | --- | --- |
| [<img src="media/web.gif" alt="Search for oranges and zoom in on the result" width="300">](media/web.webm) | [<img src="media/books.gif" alt="Change the library branch and highlight the available copies" width="300">](media/books.webm) | [<img src="media/terminal.gif" alt="Correct a command and zoom in on its output" width="300">](media/terminal.webm) |
| [View TypeScript](examples/web.ts) | [View TypeScript](examples/books.ts) | [View TypeScript](examples/terminal.ts) |

Select a preview to open the full recording. The [HTTP and GraphQL examples](#record-an-api) also include local test services.

## Quickstart

Save this as `my-demo.ts` in an empty directory. It opens a small page, clicks **Save draft** and zooms in on the confirmation. The page is part of the example, so you can try it without starting a server.

```ts
const html = `
  <body style="display:grid;place-items:center;background:#101722">
    <button style="font:600 32px system-ui;padding:20px 36px;border:0;border-radius:12px;background:#ffba50"
            onclick="this.textContent='Saved'">Save draft</button>
  </body>`

export default {
  url: "data:text/html," + encodeURIComponent(html),
  async run({ page, capture }) {
    const button = page.getByRole("button")
    await capture.caption("Save the draft")
    await button.click()
    await page.getByText("Saved", { exact: true }).waitFor()
    await capture.zoom(button, { scale: 2, padding: 32 })
    await capture.screenshot("saved.png")
    await capture.wait(1000)
    await capture.resetZoom()
  },
}
```

With [Bun](https://bun.sh/) 1.4.5 or newer, run the following command.

```sh
bunx github:flying-dice/spotlight my-demo.ts
```

With the [standalone CLI](#install), run `spotlight my-demo.ts`.

Open **`my-demo.webm`** and **`saved.png`** in the working directory. The screenshot keeps the zoom and hides the cursor and caption. For another take, choose a fresh output directory so neither file collides with an existing one.

```sh
spotlight my-demo.ts takes/second/my-demo.webm
```

Spotlight resolves relative screenshot paths beside the video and refuses to overwrite existing recordings or screenshots.

## Install

The [standalone downloads](https://github.com/flying-dice/spotlight/releases/latest) include the runtime, browser and video encoder. Each installer selects the build for your machine and checks its SHA-256 checksum. Run the commands for your platform in a fresh directory and review the installer before running it.

### Linux x64 (including WSL) and macOS (Intel or Apple Silicon)

```bash
curl -fsSLo install.sh https://github.com/flying-dice/spotlight/releases/latest/download/install.sh
bash install.sh
export PATH="$HOME/.local/bin:$PATH"
spotlight --version
```

### Windows x64

**PowerShell**

```powershell
Invoke-WebRequest -UseBasicParsing https://github.com/flying-dice/spotlight/releases/latest/download/install.ps1 -OutFile install.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
$env:Path = "$HOME\.local\bin;$env:Path"
spotlight --version
```

**Command Prompt**

```bat
curl.exe -fsSLo install.cmd https://github.com/flying-dice/spotlight/releases/latest/download/install.cmd
install.cmd
set "PATH=%USERPROFILE%\.local\bin;%PATH%"
spotlight --version
```

The PATH commands apply to the current shell. Add the install directory to your shell profile or user PATH to keep it available. To change the directory or pin a version, use `--install-dir DIR` and `--version v0.2.0` with Bash, or `-InstallDir DIR` and `-Version v0.2.0` with either Windows installer.

Linux needs Chromium's system libraries and fonts. The standalone CLI extracts tools into a temporary directory that must allow execution. With Bun, the first run downloads the package and dependencies. On Windows and macOS, the first recording or build also downloads the browser and encoder.

### Help and updates

```sh
spotlight --help
spotlight self-update --check
spotlight self-update
```

Help is bundled with the CLI. The standalone updater checks the latest stable release, verifies the checksum and version, and needs write access to the install directory. On Windows it keeps the previous binary as `spotlight.exe.previous`.

With Bun, use a tag for reproducible runs, for example `bunx github:flying-dice/spotlight#v0.2.0 my-demo.ts`. An unpinned command can reuse a cached copy.

## Record a website

Set `url` to your page and use the `run` callback from the [quickstart](#quickstart). Find controls by role, label, text, test ID or CSS. Wait for a visible result before capturing it. The [fruit market example](examples/web.ts) runs locally and saves both a focused frame and a cropped result.

| Inside `run({ page, capture })` | Effect |
| --- | --- |
| `await page.getByLabel("Search").fill("oranges")` | Click, clear and type progressively. |
| `await page.keyboard.press("Enter")` | Send a key to the focused control. |
| `await capture.caption("Check stock")` | Add a caption. Pass `""` to clear it. |
| `await capture.zoom(target, { scale: 2, dim: 0.5 })` | Focus a locator or a rectangle in CSS pixels. |
| `await capture.resetZoom()` | Restore the full view. |
| `await capture.screenshot("page.png", { fullPage: true })` | Save the whole page. Reset zoom first. |
| `await target.screenshot({ path: "detail.png" })` | Save a single element. |

Set `video: false` alongside `run` to capture only screenshots. Pass `overlays: true` to include the pointer and captions. For PNG bytes without a file, use `await page.screenshot()`.

### Record on a phone

Add `viewport` beside `url` to record a portrait phone or tablet layout. The [phone example](examples/phone.ts) taps **Add** in a mobile shop and keeps its caption above the bottom tab bar.

```ts
viewport: { width: 402, height: 874, deviceScaleFactor: 3, mobile: true },
```

| Option | Values |
| --- | --- |
| `width`, `height` | Even integers from 240 to 3840, in CSS pixels. Default 1440 × 1080. |
| `deviceScaleFactor` | 1 to 4. Default 1. |
| `mobile` | `true` applies the page's viewport meta tag, reports touch input and turns clicks into taps. No cursor is drawn. |

The video matches the CSS size and PNG screenshots are multiplied by the scale factor. The example writes a 402 × 874 WebM and a 1206 × 2622 PNG. Captions span narrow screens. Use `capture.caption(text, { placement: "top" })` to keep them clear of bottom navigation. Sign-in with `--interactive` uses the same viewport and touch input.

### Record an embedded app

Keep the launcher and window controls in view by querying the iframe from the host page. The [reading list example](examples/embedded.ts) opens a sandboxed app, selects a book and scrolls to **Save**.

```ts
await page.getByRole("button", { name: "Open" }).click()
const books = page.frameLocator('iframe[title="Books"]')
await books.getByRole("button", { name: "Select" }).click()
await books.getByTestId("save").click()
await books.getByText("Saved").waitFor()
```

Use a CSS selector that matches exactly one iframe. You can call `frameLocator()` on a page, a locator or another frame. Use `capture.caption()` for captions on the host page. The pointer and tap rings follow the controls inside the frame as it scrolls.

### Sign in before recording

For an HTTP or HTTPS page, run `spotlight --interactive my-demo.ts` or set `interactive: true` beside `url`. Open the private link on the same machine, verify the site origin and sign in. Select **Resume** when the destination is ready.

Recording starts after sign-in. Spotlight reloads the final URL with cookies, local storage, IndexedDB and that origin’s session storage transferred in memory. Unsaved form state, popup sign-in and hardware passkeys are unsupported.

## Record an API

Show the edited request and its live response side by side. Spotlight displays the HTTP status, elapsed time and response body. The view runs inside the recorder and needs no separate documentation server.

| [HTTP · create a reservation](media/http.webm) | [GraphQL · count editions](media/graphql.webm) |
| --- | --- |
| [![JSON request with a highlighted pickup status](media/reservation.png)](media/http.webm) | [![Query, variables and a highlighted edition count](media/editions.png)](media/graphql.webm) |
| [View TypeScript](examples/http.ts) | [View TypeScript](examples/graphql.ts) |

Choose one input. Each linked file starts its own local service and closes it on exit.

- **[HTTP](examples/http.ts)** uses `api` with a title, absolute `baseUrl` and an array of operations. Give each operation an `id`, `summary` and `path`. The default method is GET. Add `params`, `query`, `headers` or a `body` as needed.
- **[GraphQL](examples/graphql.ts)** adds `graphql` and `variables` to an operation. Spotlight sends a JSON POST to the specified path. Check the response for errors even on HTTP 200.
- **[OpenAPI 3](examples/books.ts)** uses a top-level `openapi` object. Spotlight reads the first server URL, operation summaries, path, query and header parameters, and JSON body examples. Use inline definitions or direct local component references.

Inside `run({ api, page, capture })`, these steps select a book, change its branch and highlight the stock count.

```ts
await api.request("getBook")
await page.getByLabel("branch").fill("Riverside")
await api.send()
await api.focus("/available")
await capture.screenshot("stock.png")
```

Use `api.request()` for the first operation, or select by unique ID, path or method and path. `api.send()` waits for the response. Use a JSON Pointer such as `/data/books/0/title` to highlight an exact row. `api.field(pointer)` returns a locator for zoom or screenshots. Clear the highlight with `await api.focus()`.

Spotlight restricts requests to the configured origin and base path. It displays redirects without following them. HTTP errors can be recorded. Transport failures stop the recording.

## Record a terminal

The [terminal example](examples/terminal.ts) starts a shell, corrects a typo with Backspace and focuses on the output. Set `terminal.command` to an array containing the executable and its arguments. Use a shell for shell syntax. Spotlight runs a real pseudoterminal with 94 columns and 22 rows.

```ts
await terminal.run("echo Hello")
await terminal.waitFor(/^Hello\s*$/m)
await capture.screenshot("hello.png")
```

Use these calls inside `run({ terminal, capture })`. Match the output line so the echoed command cannot satisfy the wait. Use `terminal.rows(first, last)` with 1-based row numbers as a zoom target.

## Agent skills

Install the [bundled skill](skills/spotlight/SKILL.md) to give an agent the recording instructions and examples. Preview the destination with `--dry-run`.

```sh
spotlight install-skill claude --dry-run
spotlight install-skill claude
spotlight install-skill codex --project
spotlight install-skill --dir ./other-agent/skills
```

| Tool | User directory | With `--project` |
| --- | --- | --- |
| `claude` | `~/.claude/skills` | `.claude/skills` |
| `codex` | `~/.agents/skills` | `.agents/skills` |
| `gemini` | `~/.gemini/skills` | `.gemini/skills` |
| `copilot` | `~/.copilot/skills` | `.github/skills` |

The installer writes `spotlight/SKILL.md` under the selected directory. Review local edits before using `--force` to replace a modified copy.

## Before sharing

Run trusted TypeScript and use disposable accounts and data. Scripts and terminal commands run with your permissions. Review the output for visible credentials, headers, API results and terminal history. Keep the sign-in link private.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, bug reports and proposed changes.

## License

Spotlight is available under the [MIT License](LICENSE). Bundled third-party components retain their own licenses.
