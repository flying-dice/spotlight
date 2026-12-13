---
name: demoscript
description: Record captioned website and REST API walkthroughs, interact with page elements, take PNG screenshots, author OpenAPI specs and demonstrate requests in local Scalar.
---

Write one trusted my-demo.ts with a default export. Run on Linux x64 or WSL with Bun. Use fresh paths for each take.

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