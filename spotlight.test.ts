import { test, expect, afterAll } from "bun:test"
import { mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
const scratch = mkdtempSync(join(tmpdir(), "recording-tests-"))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
const launch = process.env.SPOTLIGHT
  ? [process.env.SPOTLIGHT]
  : [process.execPath, join(import.meta.dir, "spotlight.ts")]
async function run(...args: string[]) {
  const p = Bun.spawn([...launch, ...args], { cwd: scratch, stderr: "pipe", stdout: "ignore" })
  const error = await new Response(p.stderr).text()
  return { status: await p.exited, error }
}
// Matroska PixelWidth and PixelHeight, unsigned big-endian, within the first header bytes.
async function expectWebmSize(path: string, width: number, height: number) {
  const file = Bun.file(path)
  expect(await file.slice(0, 4).bytes()).toEqual(new Uint8Array([26, 69, 223, 163]))
  const header = Buffer.from(await file.slice(0, 4096).arrayBuffer())
  expect(header.includes(Buffer.from([0xb0, 0x82, width >> 8, width & 255]))).toBe(true)
  expect(header.includes(Buffer.from([0xba, 0x82, height >> 8, height & 255]))).toBe(true)
}
async function pngSize(path: string) {
  const data = Buffer.from(await Bun.file(path).arrayBuffer())
  expect(data.readUInt32BE(0)).toBe(0x89504e47)
  return [data.readUInt32BE(16), data.readUInt32BE(20)]
}
test("missing argument or target fails", async () => {
  expect((await run()).status).not.toBe(0)
  await Bun.write(join(scratch, "bad.ts"), "export default {run(){}}")
  const result = await run("bad.ts")
  expect(result.status).not.toBe(0)
  expect(result.error).toContain("target")
})
test("never replace an existing recording", async () => {
  const path = join(scratch, "taken.webm")
  await Bun.write(path, "original")
  expect((await run(join(import.meta.dir, "examples/web.ts"), path)).status).not.toBe(0)
  expect(await Bun.file(path).text()).toBe("original")
})
for (const name of ["web", "api", "books"]) {
  test(
    name + " reaches the asserted result and writes WebM",
    async () => {
      const path = join(scratch, name + ".webm")
      const result = await run(join(import.meta.dir, "examples", name + ".ts"), path)
      expect(result.error).toBe("")
      expect(result.status).toBe(0)
      expect(Bun.file(path).size).toBeGreaterThan(10000)
      await expectWebmSize(path, 1440, 1080)
      if (name === "books") expect(await Bun.file(join(scratch, "books.png")).size).toBeGreaterThan(1000)
    },
    60000,
  )
}
async function apiDemo(name: string, target: object, actions: string) {
  const script = name + ".ts"
  await Bun.write(
    join(scratch, script),
    `export default {
      ...${JSON.stringify(target)}, video: false,
      async run({api, scalar, page, capture}) { ${actions} }
    }`,
  )
  return run(script)
}

test("HTTP edits reach the server and focus picks one exact JSON row", async () => {
  const requests: { method: string; url: string; edition: string | null; body: unknown }[] = []
  const service = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      requests.push({
        method: req.method,
        url: req.url,
        edition: req.headers.get("X-Edition"),
        body: await req.json(),
      })
      const book = { "title/~": "Dune" }
      return Response.json({ books: [book, book] }, { status: 201 })
    },
  })
  try {
    const baseUrl = service.url.origin + "/v1"
    const path = "/books/{id}"
    const operations = [
      { id: "read", summary: "Find a book", path, params: { id: "1" } },
      {
        id: "save",
        summary: "Save a book",
        method: "POST",
        path,
        params: { id: "1" },
        query: { shelf: "old", cursor: "" },
        headers: { "X-Edition": "second" },
        body: { stock: 1 },
      },
    ]
    const result = await apiDemo(
      "save",
      { api: { title: "Library", baseUrl, operations } },
      `
      await api.request("POST /books/{id}")
      await page.getByLabel("id").fill("42")
      await page.getByLabel("shelf").fill("A&B")
      await page.getByLabel("Body").fill('{"stock":7}')
      await api.send()
      const status = page.getByTestId("api-status")
      if (!(await status.innerText()).includes("201")) throw Error("Missing 201")
      const pointer = "/books/1/title~1~0"
      const row = api.field(pointer)
      const text = await row.innerText()
      if (!text.includes("title/~") || !text.includes("Dune")) throw Error("Wrong row: " + text)
      await api.focus(pointer)
      const focused = page.locator('[data-focused="true"]')
      if (await focused.count() !== 1 || await row.getAttribute("data-focused") !== "true" ||
          await focused.getAttribute("data-testid") !== "api-field:" + pointer)
        throw Error("Expected exactly the second title to be focused")
      if (!(await page.getByTestId("api-field:/books/0/title~1~0").isVisible()))
        throw Error("Missing sibling title")
      await capture.zoom(row, {duration:100})
      await capture.screenshot("focused.png")
      await capture.resetZoom()
      await api.focus()
      if (await focused.count()) throw Error("Focus still active")
      await api.request("read")
      if (await row.count() || (await status.innerText()).includes("201") ||
          (await page.getByTestId("api-method").innerText()).trim() !== "GET")
        throw Error("Operation did not change cleanly")
    `,
    )
    expect(result.error).toBe("")
    expect(result.status).toBe(0)
    expect(requests).toEqual([
      { method: "POST", url: baseUrl + "/books/42?shelf=A%26B", edition: "second", body: { stock: 7 } },
    ])
    expect(Bun.file(join(scratch, "focused.png")).size).toBeGreaterThan(1000)
  } finally {
    service.stop(true)
  }
}, 60000)

test("GraphQL sends the edited query and variables as JSON", async () => {
  const requests: { method: string; url: string; type: string | null; body: unknown }[] = []
  const service = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      requests.push({
        method: req.method,
        url: req.url,
        type: req.headers.get("content-type")?.split(";")[0] ?? null,
        body: await req.json(),
      })
      return Response.json({ data: { stock: 84 } })
    },
  })
  try {
    const api = {
      title: "Inventory",
      baseUrl: service.url.origin,
      operations: [
        { id: "stock", summary: "Count items", path: "/graphql", graphql: "{ stock }", variables: { n: 1 } },
      ],
    }
    const result = await apiDemo(
      "graphql",
      { api },
      `
      await api.request()
      await page.getByLabel("Query").fill("query($n:Int!){stock(id:$n)}")
      await page.getByLabel("Variables").fill('{"n":2}')
      await api.send()
      if (!(await api.field("/data/stock").innerText()).includes("84")) throw Error("Missing stock")
    `,
    )
    expect(result.error).toBe("")
    expect(result.status).toBe(0)
    expect(requests).toEqual([
      {
        method: "POST",
        url: api.baseUrl + "/graphql",
        type: "application/json",
        body: { query: "query($n:Int!){stock(id:$n)}", variables: { n: 2 } },
      },
    ])
  } finally {
    service.stop(true)
  }
}, 60000)

test("OpenAPI alias shows live HTTP errors as text and leaves redirects unfollowed", async () => {
  const requests: string[] = []
  const service = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname
      requests.push(path)
      if (path === "/v1/moved") return Response.redirect(new URL("/v1/destination", req.url), 302)
      return new Response("<b>Out of stock</b>", { status: 409, headers: { "Content-Type": "text/html" } })
    },
  })
  try {
    const openapi = {
      openapi: "3.0.3",
      info: { title: "Shop", version: "1" },
      servers: [{ url: service.url.origin + "/v1/" }],
      paths: {
        "/moved": { get: { summary: "Find store", responses: { 302: { description: "Moved" } } } },
        "/stock": {
          get: {
            operationId: "check",
            summary: "Check stock",
            responses: { 409: { description: "Unavailable" } },
          },
        },
      },
    }
    const result = await apiDemo(
      "shop",
      { openapi },
      `
      const status = page.getByTestId("api-status")
      await scalar.request("/moved")
      await scalar.send()
      if (!(await status.innerText()).includes("302")) throw Error("Missing redirect")
      await api.request("check")
      await api.send()
      if (!(await status.innerText()).includes("409")) throw Error("Missing HTTP error")
      const response = page.getByTestId("api-response")
      if (!(await response.innerText()).includes("<b>Out of stock</b>") || await response.locator("b").count())
        throw Error("Response was interpreted as HTML")
    `,
    )
    expect(result.error).toBe("")
    expect(result.status).toBe(0)
    expect(requests).toEqual(["/v1/moved", "/v1/stock"])
  } finally {
    service.stop(true)
  }
}, 60000)

test("operation IDs, query overrides and large response IDs stay exact", async () => {
  const calls: string[] = []
  const service = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      calls.push(req.url)
      return new Response("[" + "0,".repeat(300) + "9007199254740993]", {
        headers: { "content-type": "application/json" },
      })
    },
  })
  try {
    const baseUrl = service.url.origin
    const result = await apiDemo(
      "ids",
      {
        api: {
          title: "List",
          baseUrl,
          operations: [
            { id: "other", summary: "Other", path: "/other" },
            { id: "first", summary: "IDs", path: "/ids?sort=asc", query: { sort: "desc" } },
          ],
        },
      },
      `
      await api.request("first")
      if(await page.getByTestId("api-path").innerText()!=="/ids?sort=desc")throw Error("Wrong preview")
      await api.send()
      await api.focus("/300")
      if((await api.field("/300").innerText()).trim()!=="9007199254740993")throw Error("Value changed")
    `,
    )
    expect(result.error).toBe("")
    expect(calls).toEqual([baseUrl + "/ids?sort=desc"])
    const cookie = await apiDemo(
      "cookie",
      {
        openapi: {
          openapi: "3.0.3",
          info: { title: "Required cookie" },
          servers: [{ url: baseUrl }],
          paths: { "/books": { get: { parameters: [{ in: "cookie", name: "view", required: true }] } } },
        },
      },
      "await api.send()",
    )
    expect(cookie.status).not.toBe(0)
    expect(cookie.error).toContain("cookie")
    expect(calls.length).toBe(1)
  } finally {
    service.stop(true)
  }
}, 60000)

test("reject unsafe paths, ambiguous selectors and missing inputs before making a request", async () => {
  const requests: string[] = []
  const service = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      requests.push(req.url)
      return Response.json({})
    },
  })
  try {
    const baseUrl = service.url.origin + "/v1"
    const read = { id: "read", summary: "Find a book", path: "/books" }
    const save = { id: "save", summary: "Add a book", path: "/books", method: "POST" }
    for (const [name, operations, selector, diagnostic] of [
      ["outside", [{ ...read, path: "/../v10/books" }], "read", /path|base/i],
      ["absolute", [{ ...read, path: service.url.origin + "/outside" }], "read", /path|base/i],
      ["required", [{ ...read, path: "/books/{id}" }], "read", /required.*id/i],
      ["ambiguous", [read, save], "/books", /ambiguous|multiple|more than one/i],
    ] as const) {
      const result = await apiDemo(
        name,
        { api: { title: "Library", baseUrl, operations } },
        `await api.request(${JSON.stringify(selector)}); await api.send()`,
      )
      expect(result.status).not.toBe(0)
      expect(result.error).toMatch(diagnostic)
    }
    expect(requests).toEqual([])
  } finally {
    service.stop(true)
  }
}, 90000)

test("transport failure does not publish a video", async () => {
  const fixture = await Bun.file(join(import.meta.dir, "examples/api.ts")).text()
  await Bun.write(
    join(scratch, "offline.ts"),
    fixture.replace("api.url.origin", '"http://127.0.0.1:1"').replace("expect text=42", "wait 500"),
  )
  const result = await run("offline.ts")
  expect(result.status).not.toBe(0)
  expect(result.error).toContain("API request failed")
  expect(existsSync(join(scratch, "offline.webm"))).toBe(false)
}, 60000)
test("DSL errors include the line number", async () => {
  await Bun.write(
    join(scratch, "syntax.ts"),
    `export default {url:"about:blank",steps:"caption Start\\nunknown step"}`,
  )
  const result = await run("syntax.ts")
  expect(result.status).not.toBe(0)
  expect(result.error).toContain("line 2")
  expect(existsSync(join(scratch, "syntax.webm"))).toBe(false)
})

test("offline help and safe skill installation", async () => {
  const invoke = (...args: string[]) =>
    Bun.spawnSync([...launch, ...args], {
      cwd: scratch,
      env: { ...process.env, HOME: scratch, USERPROFILE: scratch },
    })
  const help = invoke("--help").stdout.toString()
  const tinted = Bun.spawnSync([...launch, "--help"], {
    env: { ...process.env, NO_COLOR: "", FORCE_COLOR: "1" },
  }).stdout.toString()
  expect(tinted).toContain("\x1b[38;2;255;181;62m")
  expect(tinted).toContain("\x1b[38;2;74;202;255m")
  expect(
    Bun.spawnSync([...launch, "--help"], { env: { ...process.env, NO_COLOR: "1" } }).stdout.toString(),
  ).not.toContain("\x1b[")

  for (const term of [
    "install-skill",
    "caption",
    "openapi",
    "api.request",
    "screenshot",
    "getByRole",
    "capture.zoom",
    "terminal.run",
    "viewport",
    "deviceScaleFactor",
    "placement",
  ])
    expect(help).toContain(term)
  const expected = await Bun.file(join(import.meta.dir, "skills/spotlight/SKILL.md")).text()
  for (const [tool, dir] of [
    ["codex", ".agents"],
    ["claude", ".claude"],
    ["gemini", ".gemini"],
    ["copilot", ".copilot"],
  ]) {
    const path = join(scratch, dir, "skills/spotlight/SKILL.md")
    const args = ["install-skill", tool]
    expect(invoke(...args, "--dry-run").stdout.toString()).toContain(path)
    expect(existsSync(path)).toBe(false)
    expect(invoke(...args).exitCode).toBe(0)
    expect(await Bun.file(path).text()).toBe(expected)
    expect(invoke(...args).exitCode).toBe(0)
  }
  const args = ["install-skill", "copilot", "--project"]
  const path = join(scratch, ".github/skills/spotlight/SKILL.md")
  expect(invoke(...args).exitCode).toBe(0)
  await Bun.write(path, "edited")
  expect(invoke(...args).exitCode).not.toBe(0)
  expect(await Bun.file(path).text()).toBe("edited")
  expect(invoke(...args, "--force").exitCode).toBe(0)
  expect(await Bun.file(path).text()).toBe(expected)
  expect(invoke("install-skill", "--dir", "custom").exitCode).toBe(0)
  expect(await Bun.file(join(scratch, "custom/spotlight/SKILL.md")).text()).toBe(expected)
  expect(invoke("install-skill", "unknown").exitCode).not.toBe(0)
  const fs = await import("node:fs")
  fs.unlinkSync(path)
  fs.symlinkSync(join(scratch, "custom/spotlight"), path, process.platform === "win32" ? "junction" : "dir")
  expect(invoke(...args, "--force").exitCode).not.toBe(0)
}, 30000)
test("DOM callback captures full pages, viewport and elements", async () => {
  await Bun.write(
    join(scratch, "dom.ts"),
    `export default {
    url:"data:text/html,"+encodeURIComponent('<form><input aria-label="Fruit" value="old"><button type="button">Save</button></form><div style="height:1400px"></div>'),
    async run({page,capture}){
      const form=page.locator("form")
      const field=form.getByLabel("Fruit")
      await capture.zoom(field,{duration:150}); await field.fill("Pear");await capture.resetZoom()
      if(await field.inputValue()!=="Pear")throw Error("wrong input")
      await form.getByRole("button",{name:"Save"}).click()
      await capture.caption("Saved")
      const data=await page.screenshot({path:"shots/view.png"})
      const marked=await page.screenshot({overlays:true}); if(Buffer.from(data).equals(marked))throw Error("overlay absent"); if(data.length<100)throw Error("missing bytes")
      await capture.screenshot("full.png",{fullPage:true})
      await field.screenshot({path:"field.png"})
      try{await field.screenshot({path:"shots/view.png"})}catch(e){if(e.code==="EEXIST")return;throw e}
      throw Error("overwrote screenshot")
    }
  }`,
  )
  const result = await run("dom.ts", "recordings/dom.webm")
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  expect(existsSync(join(scratch, "recordings/dom.webm"))).toBe(true)
  const dimensions = (name: string) => pngSize(join(scratch, "recordings", name + ".png"))
  expect(await dimensions("shots/view")).toEqual([1440, 1080])
  expect((await dimensions("full"))[1]).toBeGreaterThan(1080)
  expect((await dimensions("field"))[0]).toBeLessThan(1440)
}, 60000)
test("screenshot only and ambiguous input", async () => {
  await Bun.write(
    join(scratch, "still.ts"),
    `export default {url:"about:blank",video:false,async run({capture}){await capture.screenshot("still.png")}}`,
  )
  expect((await run("still.ts")).status).toBe(0)
  expect(existsSync(join(scratch, "still.png"))).toBe(true)
  expect(existsSync(join(scratch, "still.webm"))).toBe(false)
  await Bun.write(join(scratch, "both.ts"), `export default {url:"about:blank",steps:"wait 1",run(){}}`)
  expect((await run("both.ts")).status).not.toBe(0)
}, 30000)

const phone = { width: 402, height: 874, deviceScaleFactor: 3, mobile: true }
test("reject invalid viewports before launching the browser", async () => {
  const size = "width:402,height:874"
  for (const viewport of [
    `"phone"`,
    `{height:874}`,
    `{width:0,height:874}`,
    `{width:401,height:874}`,
    `{width:402.5,height:874}`,
    `{width:"402",height:874}`,
    `{width:402,height:10000}`,
    `{${size},deviceScaleFactor:0}`,
    `{${size},deviceScaleFactor:NaN}`,
    `{${size},deviceScaleFactor:5}`,
    `{${size},mobile:"yes"}`,
    `{${size},hasTouch:true}`,
    `{${size},"":true}`,
  ]) {
    await Bun.write(join(scratch, "bad-viewport.ts"), `export default {url:"about:blank",viewport:${viewport},steps:"wait 1"}`)
    const result = await run("bad-viewport.ts")
    expect(result.status).not.toBe(0)
    expect(result.error).toContain("viewport")
  }
  await Bun.write(
    join(scratch, "bad-viewport.ts"),
    `export default {terminal:{command:["sh"]},viewport:{${size}},async run(){}}`,
  )
  expect((await run("bad-viewport.ts")).error).toContain("viewport applies to url demos only")
  expect(existsSync(join(scratch, "bad-viewport.webm"))).toBe(false)
}, 30000)

// Serve the recorded bytes locally and inspect decoded pixels with the recorder’s own Chromium.
async function decodeRecording(video: string, probe: string) {
  const report = join(scratch, "frames-" + crypto.randomUUID() + ".json")
  const script = join(scratch, "decode-" + crypto.randomUUID() + ".ts")
  await Bun.write(
    script,
    `const page = \`<video muted playsinline src="video.webm"></video><script>
      const video = document.querySelector("video")
      ${probe}
    <\/script>\`
    const service = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: (request) =>
      new URL(request.url).pathname === "/video.webm"
        ? new Response(Bun.file(${JSON.stringify(video)}), { headers: { "Content-Type": "video/webm" } })
        : new Response(page, { headers: { "Content-Type": "text/html" } }) })
    export default {
      url: service.url.href, video: false,
      async run({ page }) {
        for (let i = 0; i < 300 && !(await page.title()); i++) await page.waitForTimeout(100)
        await Bun.write(${JSON.stringify(report)}, await page.title())
      },
      dispose() { service.stop(true) },
    }`,
  )
  const result = await run(script)
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  return JSON.parse(await Bun.file(report).text())
}

// Corner marks expose padding even when metadata is correct.
async function decodeCorners(video: string) {
  return await decodeRecording(video, `
      video.play().then(() => new Promise(done => {
        const next = (_, frame) => frame.mediaTime > 1 ? done() : video.requestVideoFrameCallback(next)
        video.requestVideoFrameCallback(next)
      })).then(() => {
        video.pause()
        const canvas = document.createElement("canvas"), W = canvas.width = video.videoWidth, H = canvas.height = video.videoHeight
        const g = canvas.getContext("2d")
        g.drawImage(video, 0, 0)
        const at = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3))
        document.title = JSON.stringify({ width: W, height: H, corners: [at(12, 12), at(W - 13, 12), at(12, H - 13), at(W - 13, H - 13)] })
      }, error => document.title = "error " + error)
  `) as { width: number; height: number; corners: number[][] }
}

test("phone viewport records the full portrait frame with touch taps", async () => {
  await Bun.write(
    join(scratch, "portrait.ts"),
    `const html = \`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0;height:100vh;background:#fff;font:18px system-ui}b{position:fixed;width:48px;height:48px}
      #tl{left:0;top:0;background:#f00}#tr{right:0;top:0;background:#0f0}#bl{left:0;bottom:0;background:#00f}#br{right:0;bottom:0;background:#ff0}
      button{display:block;margin:300px auto 0;font:inherit;padding:16px}</style>
    <b id=tl></b><b id=tr></b><b id=bl></b><b id=br></b><button>Tap</button><output></output>
    <script>document.querySelector("button").onpointerdown = e => document.querySelector("output").textContent =
      [innerWidth, innerHeight, devicePixelRatio, e.pointerType, navigator.maxTouchPoints > 0, matchMedia("(pointer:coarse)").matches].join(" ")
    <\/script>\`
    export default {
      url: "data:text/html," + encodeURIComponent(html),
      viewport: ${JSON.stringify(phone)},
      async run({ page, capture }) {
        await capture.caption("Tap above the bottom controls", { placement: "top" })
        await page.getByRole("button").click()
        const seen = await page.locator("output").innerText()
        if (seen !== "402 874 3 touch true true") throw Error("Unexpected device: " + seen)
        try { await capture.caption("Sideways", { placement: "left" }); throw Error("invalid option was accepted") }
        catch (error) { if (!/placement/.test(error.message)) throw error }
        await capture.caption("")
        await capture.wait(700)
        const clean = await page.screenshot(), marked = await page.screenshot({ overlays: true })
        if (!Buffer.from(clean).equals(Buffer.from(marked))) throw Error("Touch mode drew a cursor")
        await capture.screenshot("portrait.png")
      },
    }`,
  )
  const result = await run("portrait.ts", "portrait/portrait.webm")
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  const video = join(scratch, "portrait/portrait.webm")
  await expectWebmSize(video, 402, 874)
  expect(await pngSize(join(scratch, "portrait/portrait.png"))).toEqual([1206, 2622])
  const frame = await decodeCorners(video)
  expect([frame.width, frame.height]).toEqual([402, 874])
  const marks = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 0],
  ]
  frame.corners.forEach((pixel, i) =>
    pixel.forEach((channel, c) => expect(Math.abs(channel - marks[i][c])).toBeLessThan(48)),
  )
}, 90000)

test("phone example records portrait video and screenshot-only mode keeps device pixels", async () => {
  const example = join(import.meta.dir, "examples/phone.ts")
  const result = await run(example, "phone/phone.webm")
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  await expectWebmSize(join(scratch, "phone/phone.webm"), 402, 874)
  expect(await pngSize(join(scratch, "phone/phone-basket.png"))).toEqual([1206, 2622])

  await Bun.write(
    join(scratch, "phone-still.ts"),
    `import demo from ${JSON.stringify(example)}\nexport default { ...demo, video: false }`,
  )
  const still = await run("phone-still.ts", "still/phone.webm")
  expect(still.error).toBe("")
  expect(still.status).toBe(0)
  expect(existsSync(join(scratch, "still/phone.webm"))).toBe(false)
  expect(await pngSize(join(scratch, "still/phone-basket.png"))).toEqual([1206, 2622])
}, 90000)

test("terminal input, correction, focus and PNG", async () => {
  const result = await run(join(import.meta.dir, "examples/terminal.ts"))
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  for (const name of ["terminal.png", "terminal.webm"])
    expect(Bun.file(join(scratch, name)).size).toBeGreaterThan(5000)
}, 90000)
test("reject empty terminal command", async () => {
  await Bun.write(join(scratch, "bad-terminal.ts"), "export default {terminal:{command:[]},async run(){}}")
  expect((await run("bad-terminal.ts")).error).toContain("terminal.command")
})
test("terminal timeout closes session without a video", async () => {
  const command = process.platform === "win32" ? ["cmd.exe", "/d", "/q"] : ["/bin/sh", "-i"]
  await Bun.write(
    join(scratch, "timeout.ts"),
    `export default {terminal:{command:${JSON.stringify(command)}},async run({terminal}){await terminal.waitFor("absent text",100)}}`,
  )
  const result = await run("timeout.ts")
  expect(result.status).not.toBe(0)
  expect(result.error).toContain("Timed out waiting for terminal output")
  expect(existsSync(join(scratch, "timeout.webm"))).toBe(false)
}, 30000)

// The site reports the device it saw while signing in and again after Resume.
async function interactiveLogin(name: string, viewport: typeof phone | undefined, expected: string) {
  const site = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () =>
      new Response(
        `<meta name="viewport" content="width=device-width,initial-scale=1">
      <form><input><input type="password"><button>Sign in</button></form>
      <script>
        const device = () => innerWidth + "x" + innerHeight + "@" + devicePixelRatio + " " +
          (matchMedia("(pointer:coarse)").matches ? "touch" : "mouse")
        addEventListener("pointerdown", event => sessionStorage.pointer = event.pointerType, true)
        const form = document.querySelector("form")
        form.onsubmit = event => {
          event.preventDefault()
          if (form[0].value === "Ada" && form[1].value === "test+pass") {
            document.cookie = "login=ok"
            localStorage.user = "Ada"
            localStorage.device = device() + " " + sessionStorage.pointer
            sessionStorage.active = "yes"
          }
        }
        if (document.cookie === "login=ok" && localStorage.user === "Ada" && sessionStorage.active === "yes")
          form.replaceWith("Welcome Ada · " + localStorage.device + " / " + device())
      </script>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } },
      ),
  })
  await Bun.write(
    join(scratch, name + ".ts"),
    `export default {url:"${site.url}",viewport:${JSON.stringify(viewport)},steps:"expect text=Welcome Ada · ${expected}"}`,
  )
  const proc = Bun.spawn([...launch, "--interactive", name + ".ts"], {
    cwd: scratch,
    stdout: "pipe",
    stderr: "pipe",
  })
  const errors = new Response(proc.stderr).text()
  try {
    let output = "",
      resumed = false
    for await (const chunk of proc.stdout) {
      output += new TextDecoder().decode(chunk)
      const url = output.match(/http:\/\/127\.0\.0\.1:\d+\/[\w-]+\//)?.[0]
      if (!url || resumed) continue
      expect((await fetch(new URL("/", url))).status).toBe(404)
      expect((await fetch(new URL("/wrong/frame", url))).status).toBe(404)
      expect(await (await fetch(url)).text()).toContain("Resume")
      for (const theme of ["light", "dark"]) {
        const icon = await fetch(url + theme + ".jpg")
        expect(icon.headers.get("Content-Type")).toBe("image/jpeg")
        expect((await icon.bytes()).length).toBeGreaterThan(10000)
      }
      expect((await fetch(new URL("/dark.jpg", url))).status).toBe(404)
      const frame = await fetch(url + "frame")
      expect(frame.headers.get("Cache-Control")).toContain("no-store")
      expect(frame.headers.get("Content-Type")).toBe("image/jpeg")
      expect((await frame.bytes()).length).toBeGreaterThan(1000)
      const send = (data: object, origin = new URL(url).origin) =>
        fetch(url + "input", {
          method: "POST",
          headers: { Origin: origin, "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
      expect((await send({ type: "resume" }, "https://invalid.example")).status).toBe(403)
      for (const event of [
        { type: "click", x: 20, y: 16 },
        { type: "text", value: "Ada" },
        { type: "key", value: "Tab" },
        { type: "text", value: "test+pass" },
        { type: "key", value: "Enter" },
        { type: "wheel", x: 20, y: 16, dx: 0, dy: 80 },
      ])
        expect((await send(event)).ok).toBe(true)
      expect(existsSync(join(scratch, name + ".webm"))).toBe(false)
      expect((await send({ type: "resume" })).ok).toBe(true)
      resumed = true
    }
    expect(await errors).toBe("")
    expect(await proc.exited).toBe(0)
    expect(resumed).toBe(true)
    expect(output).not.toContain("test+pass")
    await expectWebmSize(join(scratch, name + ".webm"), viewport?.width ?? 1440, viewport?.height ?? 1080)
  } finally {
    if (proc.exitCode === null) proc.kill()
    site.stop(true)
  }
}
test("interactive web login hands the session to the recording", () =>
  interactiveLogin("login", undefined, "1440x1080@1 mouse mouse / 1440x1080@1 mouse"), 60000)
test("interactive phone login taps with the recording's emulation", () =>
  interactiveLogin(
    "phone-login",
    phone,
    "402x874@3 touch touch / 402x874@3 touch",
  ), 60000)

test("CLI version matches package", async () => {
  const proc = Bun.spawnSync([...launch, "--version"])
  expect(proc.stdout.toString().trim()).toBe(
    (await Bun.file(join(import.meta.dir, "package.json")).json()).version,
  )
})

test("Spotlight package, help and skill use the same name", async () => {
  const pkg = await Bun.file(join(import.meta.dir, "package.json")).json()
  expect(pkg.name).toBe("spotlight")
  expect(pkg.bin.spotlight).toBe("./spotlight.ts")
  const help = Bun.spawnSync([...launch, "--help"]).stdout.toString()
  expect(help).toContain("Spotlight")
  expect(help).toContain("github:flying-dice/spotlight")
  expect(await Bun.file(join(import.meta.dir, "skills/spotlight/SKILL.md")).text()).toContain(
    "name: spotlight",
  )
})

test("README quickstart records a video and a screenshot", async () => {
  const readme = await Bun.file(join(import.meta.dir, "README.md")).text()
  const script = readme.match(/```ts\r?\n([\s\S]*?)\r?\n```/)?.[1]
  if (!script) throw Error("Missing TypeScript quickstart")
  await Bun.write(join(scratch, "my-demo.ts"), script)
  const result = await run("my-demo.ts")
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
  expect(Bun.file(join(scratch, "my-demo.webm")).size).toBeGreaterThan(10000)
  const header = await Bun.file(join(scratch, "saved.png")).slice(0, 24).arrayBuffer()
  expect(new DataView(header).getUint32(16)).toBe(1440)
  expect(new DataView(header).getUint32(20)).toBe(1080)
}, 60000)

test("phone scroll follows a tap into a nested panel", async () => {
  const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
    <style>
      body{margin:0;overflow:hidden}
      main{margin:140px 24px;height:260px;overflow:auto}
      button{height:80px;width:100%}
      section{height:1100px}
    </style>
    <header>Fixed header</header>
    <main onscroll="if(this.scrollTop>100) document.querySelector('output').textContent='Scrolled'">
      <button>Choose</button><section></section>
    </main><output>Ready</output>`
  await Bun.write(join(scratch, "scroll.ts"), `
    export default {
      url: ${JSON.stringify("data:text/html," + encodeURIComponent(html))},
      viewport: ${JSON.stringify(phone)}, video: false,
      async run({ page }) {
        await page.getByRole("button").click()
        await page.scroll(400)
        await page.getByText("Scrolled").waitFor({ timeout: 2000 })
      },
    }
  `)
  const result = await run("scroll.ts")
  expect(result.error).toBe("")
  expect(result.status).toBe(0)
}, 30000)

// Check both the example's normal frame and a launcher with an open shadow root.
const shadowLauncher = `<script>
  const frame = document.querySelector("iframe")
  const panel = document.createElement("div")
  frame.before(panel)
  const shadow = panel.attachShadow({ mode: "open" })
  shadow.append(document.querySelector("style").cloneNode(true), frame)
  document.querySelector("button").onclick = () => frame.hidden = false
</script>`
const hostMessages = `<script>
  addEventListener("message", event => {
    document.title = event.data === "ready" ? "Ready" : "Unexpected message"
  }, true)
  postMessage("ready", "*")
</script>`
for (const mobile of [false, true]) {
  test("embedded app shows " + (mobile ? "tap rings without a cursor" : "cursor and click rings"), async () => {
    const example = join(import.meta.dir, "examples/embedded.ts")
    const name = mobile ? "touch-frame" : "mouse-frame"
    await Bun.write(join(scratch, name + ".ts"), `
      import demo from ${JSON.stringify(example)}
      export default {
        ...demo, viewport: { ...demo.viewport, mobile: ${mobile} },
        url: demo.url + ${JSON.stringify(encodeURIComponent(mobile ? shadowLauncher : hostMessages))},
        async run(context) {
          await demo.run(context)
          if (!${mobile} && await context.page.title() !== "Ready") throw Error("Host message interference")
        },
      }
    `)
    const result = await run(name + ".ts")
    expect(result.error).toBe("")
    expect(result.status).toBe(0)
    const marks = await decodeRecording(join(scratch, name + ".webm"), `
      const canvas = document.createElement("canvas")
      const ctx = canvas.getContext("2d", { willReadFrequently: true })
      // Match examples/embedded.ts: host inset, header and border, then the
      // two button centers. The second scrolls up by the full overflow.
      const frameOrigin = [40 + 4, 132 + 48 + 4]
      const pick = [80, 80], save = [230, 550 - (600 - 320)]
      const targets = [pick, save].map(([x, y]) => [frameOrigin[0] + x, frameOrigin[1] + y])
      const hits = targets.map(() => ({ ring: false, cursor: false }))
      video.onended = () => document.title = JSON.stringify(hits)
      function inspect() {
        ctx.drawImage(video, 0, 0)
        targets.forEach(([x,y], i) => {
          const data = ctx.getImageData(x-40, y-40, 80, 80).data
          let left = 0, right = 0, cyan = 0
          for (let p = 0; p < data.length; p += 4) {
            const dx = (p / 4) % 80 - 40, dy = Math.floor(p / 320) - 40
            const r = data[p], g = data[p+1], b = data[p+2]
            if (Math.abs(dy) < 7 && r > 125 && g > 80 && r > b + 65) {
              if (dx < -8) left++
              if (dx > 8) right++
            }
            // Sample the arrow below the text to exclude blue fringes from video compression.
            if (dx >= -4 && dx < 25 && dy >= 8 && dy < 32 && b > 145 && g > r+45 && b > r+70) cyan++
          }
          const ring = left >= 3 && right >= 3
          if (ring) hits[i].ring = true
          if (cyan > 45 && (ring || ${mobile})) hits[i].cursor = true
        })
        video.requestVideoFrameCallback(inspect)
      }
      video.requestVideoFrameCallback(() => {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        inspect()
      })
      video.play().catch(error => document.title = "error " + error)
    `)
    expect(marks).toEqual([{ ring: true, cursor: !mobile }, { ring: true, cursor: !mobile }])
  }, 90000)
}
