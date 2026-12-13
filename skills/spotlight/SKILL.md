---
name: spotlight
description: Record captioned desktop or phone-sized website, terminal and API walkthroughs with focus zoom, interact with page elements, take PNG screenshots, and demonstrate OpenAPI, HTTP and GraphQL requests with focused responses.
---

Write one trusted my-demo.ts with a default export. Run on Windows x64, Linux x64, WSL or macOS with Bun 1.4.5 or newer. Use fresh paths for each take.

    bunx github:flying-dice/spotlight my-demo.ts
    spotlight my-demo.ts walkthrough.webm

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

Use the injected Spotlight API. No browser imports are required. When the package is installed locally, use `import type { Demo } from "spotlight"` and `satisfies Demo` for type hints.

- Chain page or locator queries: locator(css), getByRole(role, { name }), getByLabel(text), getByText(text), getByPlaceholder(text), getByTestId(id). Use first(), last(), nth(index) or filter({ hasText }) to narrow a match.
- Await locator actions: hover(), click(), fill(value), type(text), press(key), dragTo(other), scrollIntoViewIfNeeded(). Fill clicks, clears and types progressively. Use page.keyboard.press("Control+a"), page.keyboard.type(text) or page.scroll(pixels) for page input.
- Await waitFor({ state: "visible", timeout: 12000 }), isVisible(), count(), innerText(), textContent(), inputValue() or getAttribute(name). Use TypeScript control flow and throw on unexpected results.
- Use page.goto(url), page.waitForURL(pattern), page.title(), page.waitForTimeout(ms) and synchronous page.url(). Only the first tab is recorded. Clear captions with capture.caption("") or by navigating.

## Embedded apps

Open the app from its launcher and keep the host page in view. Use a CSS selector that matches exactly one iframe. Call frameLocator on a page, locator or frame. Query the controls inside the frame and verify the result there. Captions stay on the host page. Clicks show a ring at the control, including after scrolling and in mobile mode.

```ts
const books = page.frameLocator('iframe[title="Books"]')
await books.getByRole("button", { name: "Select" }).click()
await books.getByTestId("save").click()
await books.getByText("Saved").waitFor()
```

## Screenshots

Use await page.screenshot({ path: "view.png" }) for the viewport, fullPage: true for the document, or locator.screenshot({ path: "detail.png" }) for an element. All return PNG bytes. Omit path for in-memory use. capture.screenshot(path, options) is the page shorthand. Pass overlays: true to include captions and cursor. Relative paths resolve beside the output video. Existing files are protected. Set video: false beside run to take only screenshots.

## Phone and tablet

```ts
export default {
  url: "http://localhost:3000",
  viewport: { width: 402, height: 874, deviceScaleFactor: 3, mobile: true },
  async run({ page, capture }) {
    await capture.caption("Add oranges to the basket", { placement: "top" })
    await page.getByRole("button", { name: "Add Oranges" }).click()
    await page.getByText("Basket · 1").waitFor()
    await capture.screenshot("basket.png")
  }
}
```

Set viewport beside url to change the browser size. Web demos only. width and height are even integers from 240 to 3840 CSS pixels. deviceScaleFactor is 1 to 4, default 1. mobile: true emulates a phone: the page's viewport meta tag applies, touch is reported (pointer: coarse) and click() taps with a fingertip ring instead of a cursor. Omit viewport for the 1440 × 1080 desktop default. Invalid values stop before the browser starts.

The WebM is width × height. PNGs are multiplied by deviceScaleFactor, so 402 × 874 at 3 gives a 402 × 874 video and 1206 × 2622 screenshots. On narrow screens captions span the width. Pass { placement: "top" } to capture.caption to keep it clear of bottom navigation. hover() only scrolls in mobile mode and dragTo() still uses the mouse. --interactive sign-in uses the same viewport and touch.

## API

Build the recording around one question and one observable answer. Choose one target. The built-in view keeps the inputs beside the live result and reserves the bottom for captions.

- For OpenAPI, use `openapi` with an OpenAPI 3 object. Include info.title, version, an absolute servers[0].url, a concise summary, operationId, typed parameters, examples and meaningful responses. Set path, query or header inputs with parameter examples. Supply an application/json example for a request body.
- For HTTP without a spec, use `api: { title, baseUrl, operations: [{ id, summary, path, method, params, query, headers, body }] }`. Only id, summary and path are required per operation. Method defaults to GET. Use a leading slash, `params` for path placeholders, string values for inputs, and a JSON object or literal string for body.
- For GraphQL, set `graphql` to a query string and `variables` to an object on the operation. Spotlight posts JSON to the given path. Use the Query and Variables labels to edit them. Check the response for errors even when the status is 200.

```ts
export default {
  api: {
    title: "Market inventory",
    baseUrl: "http://127.0.0.1:3000",
    operations: [{ id: "stock", summary: "Check orange stock", path: "/oranges", query: { store: "East" } }],
  },
  async run({ api, page, capture }) {
    await api.request("stock")
    await page.getByLabel("store").fill("West")
    await capture.caption("Check stock at the west branch")
    await api.send()
    await api.focus("/stock")
    await capture.screenshot("stock.png")
    await capture.zoom(api.field("/stock"), { padding: 50 })
    await capture.wait(900)
    await capture.resetZoom()
    await api.focus()
  },
}
```

Use a running service. For a requested fixture, create a top-level Bun.serve on 127.0.0.1 and port 0, use its url.origin, and provide dispose() { service.stop(true) } beside run. Select the first operation with api.request() or supply a unique ID, path or method and path such as "POST /books". Edit inputs by name and JSON via the Body label. api.send() waits for the response. Read page.getByTestId("api-status") and verify the actual data. Use JSON Pointer, e.g. /data/books/0/title, to focus an exact row or get its locator. Escape ~ as ~0 and / as ~1 inside a key. Clear the highlight with api.focus(). Use page.getByTestId("api-response") for plain text.

Use only authorized requests and disposable data. Inputs, headers and results can appear on screen. Inspect recordings before sharing. Report paths, fixtures and limitations. Use either a run callback or a steps string per file.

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

The default viewport and WebM are 1440 × 1080 (4:3). Sign-in uses the demo's viewport. For an HTTP or HTTPS web demo use `spotlight --interactive my-demo.ts` or set `interactive: true` beside url. Keep the printed loopback link private. Let the user open it on the same machine, verify the displayed origin and sign in. Wait until the destination is visible before selecting Resume. Do not ask for passwords, record the login viewer or automate real credentials.

The viewer stops on Resume. Recording starts in a fresh tab at the final URL with cookies, local storage, IndexedDB and the current origin's session storage transferred in memory. The page reloads. Unsaved forms, popup authentication and device passkeys are not supported. Check that the resumed screen contains no private information.
