# DemoScript

Turn a short TypeScript file into a silent, captioned 1280 × 720 WebM. The same commands drive a website or a local Scalar API reference. Cursor travel, clicks, typing counts and keyboard shortcuts appear in the video.

## Run

On Linux x64 (including Ubuntu in WSL), install Bun and run this from the folder containing your script.

```sh
bunx github:flying-dice/demoscript my-demo.ts
```

Bun fetches the package and its pinned dependencies on first use. Chromium, FFmpeg, Playwright and the Scalar browser bundle are included. Use a standard Linux desktop or WSL installation with Chromium system libraries and fonts. Allow several hundred MB of free space. A second argument sets the output path. Existing files are protected.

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

## Build and verify

```sh
bun test
bun run build
DEMOSCRIPT="$PWD/dist/demoscript" bun test
./dist/demoscript my-demo.ts output.webm
```

The Linux binary bundles Bun and the runtime assets. It unpacks into a private temporary directory on each run. That filesystem must allow execution. No package installation or browser download is needed on the destination machine. Third-party components retain their respective licenses. Check their redistribution terms before sharing a compiled build.

Only run trusted TypeScript and trusted sites. Scripts execute locally with your account's permissions. The browser is automated in headless mode. Use isolated test data and review the recording before sharing it. Page contents, including field values and API responses, remain visible. Browser chrome, other tabs, audio and OS dialogs are outside the recording. A page navigation clears captions. Use the provided page and locator methods for illustrated actions.