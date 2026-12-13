---
name: demoscript
description: Create and record captioned WebM walkthroughs of websites and REST APIs. Write DemoScript actions for browser tutorials, author polished OpenAPI specs and demonstrate live requests through local Scalar.
---

Write one trusted my-demo.ts with a default export. Use Bun on Linux x64 or WSL and a fresh output name.

    bunx github:flying-dice/demoscript my-demo.ts
    demoscript my-demo.ts walkthrough.webm

Use the second command for an existing binary. Never run untrusted scripts. Use disposable data, authorized targets and no real secrets. The full viewport is recorded.

## Web

```ts
export default {
  url: "http://localhost:3000",
  steps: `
    caption Search the market
    click role=searchbox
    type oranges
    press Enter
    expect text=In stock
    caption Oranges are in stock
    wait 1200
  `
}
```

Use only the DemoScript language for browser interaction. Do not import a browser library or supply callbacks for steps. Write one command per line. Blank lines and lines beginning with # are ignored. Arguments are unquoted. Escape TypeScript template literals as necessary.

- move TARGET, click TARGET, drag TARGET -> TARGET, scroll PIXELS.
- type TEXT types into the focused field and shows a character count. press Control+a shows a keyboard shortcut.
- caption TEXT persists until clear or navigation. wait MILLISECONDS holds a result. expect TARGET waits for visibility.
- Targets are CSS selectors or css=SELECTOR, text=EXACT TEXT (last match), label=LABEL, placeholder=TEXT, role=ROLE or role=ROLE|ACCESSIBLE NAME. Prefer unique accessible targets. Only the first page is recorded.

## API

Replace url with openapi, a literal OpenAPI 3.0.3 object. Use the actual HTTP contract. Include info.title, version, description, absolute servers[0].url, tags, operationId, summary, typed parameters and responses, and realistic examples. The CLI serves Scalar on loopback and stops it on exit. Supply a running API. For an explicitly requested fixture, use a top-level const api = Bun.serve({hostname:"127.0.0.1",port:0,fetch(req){...}}), set servers to [{url:api.url.origin}], and export dispose(){api.stop(true)} beside steps.

```ts
steps: `
  caption Check the current inventory
  request /oranges
  caption Send a GET request
  send
  expect text=42
  caption The API returned 42 items
`
```

Use request first for the first operation, or request /path for a unique path. This opens Scalar's request panel. Fill any required parameters with click and type before send. Adapt the expected value to a live response distinct from the documentation example. Send only authorized requests. Verify the result, inspect the WebM for legibility, input cues and private details, and return its path. Disclose fixtures and missing evidence.