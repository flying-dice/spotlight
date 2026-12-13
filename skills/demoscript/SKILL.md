---
name: demoscript
description: Record captioned website, terminal and REST API walkthroughs with focus zoom, interact with page elements, take PNG screenshots, author OpenAPI specs and demonstrate requests in local Scalar.
---

Write one trusted my-demo.ts with a default export. Run on Windows x64, Linux x64, WSL or macOS with Bun 1.4.5 or newer. Use fresh paths for each take.

    bunx github:flying-dice/demoscript my-demo.ts
    demoscript my-demo.ts walkthrough.webm

## Web

```ts
export default {
  url: "http://localhost:3000",
  async run({ page, capture }) {
    await capture.caption("Search the market")
    const search = page.getByRole("searchbox")
    await search.fill("oranges")
    await search.press("Enter")
    const result = page.getByText("In stock", { exact: true })
    await result.waitFor()
    await capture.caption(await result.innerText())
    await result.screenshot({ path: "result.png" })
    await capture.screenshot("market.png", { fullPage: true })
    await capture.wait(1000)
  }
}
```

Use the injected DemoScript API. No browser imports are required. When the package is installed locally, use `import type { Demo } from "demoscript"` and `satisfies Demo` for type hints.

- Chain page or locator queries: locator(css), getByRole(role, { name }), getByLabel(text), getByText(text), getByPlaceholder(text), getByTestId(id). Use first(), last(), nth(index) or filter({ hasText }) to narrow a match.
- Await locator actions: hover(), click(), fill(value), type(text), press(key), dragTo(other), scrollIntoViewIfNeeded(). Fill clicks, clears and types progressively. Use page.keyboard.press("Control+a"), page.keyboard.type(text) or page.scroll(pixels) for page input.
- Await waitFor({ state: "visible", timeout: 12000 }), isVisible(), count(), innerText(), textContent(), inputValue() or getAttribute(name). Use TypeScript control flow and throw on unexpected results.
- Use page.goto(url), page.waitForURL(pattern), page.title(), page.waitForTimeout(ms) and synchronous page.url(). Only the first tab is recorded. Clear captions with capture.caption("") or by navigating.

## Screenshots

Use await page.screenshot({ path: "view.png" }) for the viewport, fullPage: true for the document, or locator.screenshot({ path: "detail.png" }) for an element. All return PNG bytes. Omit path for in-memory use. capture.screenshot(path, options) is the page shorthand. Pass overlays: true to include captions and cursor. Relative paths resolve beside the output video. Existing files are protected. Set video: false beside run to take only screenshots.

## API

Replace url with openapi, a literal OpenAPI 3.0.3 object. Include info.title, version, description, absolute servers[0].url, tags, operationId, summary, typed parameters and responses, and realistic examples. The CLI serves Scalar locally and shuts it down on exit. Supply a running API. For a requested fixture use a top-level Bun.serve on 127.0.0.1 and port 0, set servers to [{ url: api.url.origin }], and provide dispose() { api.stop(true) } beside run.

```ts
async function run({ page, capture, scalar }) {
  await capture.caption("Check inventory")
  await scalar.request("/oranges")
  await scalar.send()
  await page.getByText("42", { exact: true }).last().waitFor()
  await capture.screenshot("response.png")
  await capture.caption("The API returned 42 items")
}
```

Use scalar.request() for the first operation or pass a unique path. Fill parameters through locators before sending. Check a real response distinct from the example. Use only authorized requests and disposable data. Inspect recordings and PNGs for legibility and private information. Report paths, fixtures and limitations.

Legacy scripts can still provide a steps string instead of run. Never combine both.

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

## Interactive login

The default viewport and WebM are 1440 × 1080 (4:3). For an HTTP or HTTPS web demo use `demoscript --interactive my-demo.ts` or set `interactive: true` beside url. Keep the printed loopback link private. Let the user open it on the same machine, verify the displayed origin and sign in. Wait until the destination is visible before selecting Resume. Do not ask for passwords, record the login viewer or automate real credentials.

The viewer stops on Resume. Recording starts in a fresh tab at the final URL with cookies, local storage, IndexedDB and the current origin's session storage transferred in memory. The page reloads. Unsaved forms, popup authentication and device passkeys are not supported. Check that the resumed screen contains no private information.