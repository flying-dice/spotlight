#!/usr/bin/env bun
import { chmodSync, mkdtempSync, rmSync, existsSync, copyFileSync, constants } from "node:fs"
import { join, resolve, basename, dirname } from "node:path"
import { tmpdir } from "node:os"
import { brotliDecompressSync } from "node:zlib"

// The compiler replaces this line with file imports. Keep Playwright's on-disk layout.
const embedded: Record<string, string> = {}
const root = import.meta.dir
const browserFile = "@sparticuz/chromium/bin/chromium.br"
const scalarFile = "@scalar/api-reference/dist/browser/standalone.js"
const encoder = "@ffmpeg-installer/linux-x64/ffmpeg"

async function compile() {
  const files = [browserFile, scalarFile, encoder]
  for await (const file of new Bun.Glob("playwright-core/**/*").scan({
    cwd: join(root, "node_modules"),
    onlyFiles: true,
  }))
    files.push(file)
  const imports = files.map(
    (file, i) => `import asset${i} from "./node_modules/${file}" with { type: "file" }`,
  )
  const entries = files.map((file, i) => JSON.stringify(file) + ":asset" + i)
  const source = await Bun.file(import.meta.path).text()
  const temp = join(root, ".bundle-" + crypto.randomUUID() + ".ts")
  try {
    await Bun.write(
      temp,
      source.replace(
        /^const embedded:.*$/m,
        () => imports.join("\n") + "\nconst embedded = {" + entries.join(",") + "}",
      ),
    )
    const result = Bun.spawnSync(
      [process.execPath, "build", "--compile", temp, "--outfile", join(root, "dist/demoscript")],
      { stdout: "inherit", stderr: "inherit" },
    )
    if (!result.success) throw Error("Compilation failed")
  } finally {
    rmSync(temp, { force: true })
  }
}

async function record(input: string, output?: string) {
  const script = resolve(input)
  const destination = resolve(output ?? basename(input).replace(/\.ts$/, "") + ".webm")
  if (!existsSync(script)) throw Error("Missing demo script " + script)

  const work = mkdtempSync(join(tmpdir(), "demoscript-"))
  let browser, site, demo, verifyApi
  try {
    demo = (await import(script)).default
    if (!demo || !!demo.url === !!demo.openapi)
      throw Error("Export a default object with one target (url or openapi) and async run({page, capture})")
    if (demo.run !== undefined && (typeof demo.run !== "function" || demo.steps !== undefined))
      throw Error("Supply either async run or legacy steps")
    const play = demo.run === undefined ? parse(demo.steps, !!demo.openapi) : undefined
    const videoEnabled = demo.video !== false
    if (videoEnabled && existsSync(destination)) throw Error("Output already exists: " + destination)
    if (videoEnabled) mkdirSync(dirname(destination), { recursive: true })
    const modules = embedded[browserFile]
      ? work
      : dirname(dirname(require.resolve("playwright-core/package.json", { paths: [root] })))
    const asset = (file: string) => Bun.file(embedded[file] ?? join(modules, file))
    let pw = join(modules, "playwright-core")
    if (embedded[browserFile]) {
      pw = join(work, "playwright-core")
      for (const [name, path] of Object.entries(embedded))
        if (name.startsWith("playwright-core/")) await Bun.write(join(work, name), Bun.file(path))
    }
    const revision = (await Bun.file(join(pw, "browsers.json")).json()).browsers.find(
      (b: any) => b.name === "ffmpeg",
    ).revision
    process.env.PLAYWRIGHT_BROWSERS_PATH = work
    const ff = join(work, "ffmpeg-" + revision, "ffmpeg-linux")
    const chrome = join(work, "chromium")
    await Bun.write(ff, asset(encoder))
    await Bun.write(chrome, brotliDecompressSync(await asset(browserFile).arrayBuffer()))
    chmodSync(chrome, 0o700)
    chmodSync(ff, 0o700)
    const { chromium } = require(pw)
    browser = await chromium.launch({ executablePath: chrome, args: ["--disable-gpu"] })
    const size = { width: 1280, height: 720 }
    const context = await browser.newContext({
      viewport: size,
      recordVideo: videoEnabled ? { dir: work, size } : undefined,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    const helpers = await controls(page)
    if (demo.openapi) {
      site = scalarSite(demo.openapi, new Uint8Array(await asset(scalarFile).arrayBuffer()))
      verifyApi = await routeApi(page, demo.openapi, site.url.href)
    }
    await page.goto(site?.url.href ?? demo.url, { waitUntil: "domcontentloaded" })
    if (site) await page.locator("#app h1").first().waitFor()
    if (videoEnabled) await helpers.wait(800)
    const driver = playwrightDriver(page, helpers)
    if (play) await play(driver)
    else await demo.run(domAdapter(page, helpers, driver, destination, !!demo.openapi))
    if (videoEnabled) await helpers.wait(1500)
    verifyApi?.()
    const video = page.video()
    await context.close()
    if (!videoEnabled) return
    const path = await video.path()
    if (!(await Bun.file(path).size)) throw Error("Empty recording")
    copyFileSync(path, destination, constants.COPYFILE_EXCL)
    console.log(destination)
  } finally {
    site?.stop(true)
    try {
      await browser?.close()
    } finally {
      rmSync(work, { recursive: true, force: true })
      await demo?.dispose?.()
    }
  }
}

import skill from "./skills/demoscript/SKILL.md" with { type: "text" }
import { homedir } from "node:os"
import { mkdirSync, lstatSync, readFileSync, writeFileSync, renameSync } from "node:fs"

const destinations = new Map([
  ["codex", ".agents"],
  ["claude", ".claude"],
  ["gemini", ".gemini"],
  ["copilot", ".copilot"],
])

const usage = `DemoScript — record a browser or Scalar API walkthrough
  demoscript my-demo.ts [output.webm]
  demoscript install-skill TOOL [--project] [--dry-run] [--force]
  demoscript install-skill --dir PATH [--dry-run] [--force]
  demoscript help | -h | --help

Tool        User (default)         Project (--project)
codex       ~/.agents/skills       .agents/skills
claude      ~/.claude/skills       .claude/skills
gemini      ~/.gemini/skills       .gemini/skills
copilot     ~/.copilot/skills      .github/skills

The installer adds demoscript/SKILL.md to the selected skills directory.
--project uses the current directory. --dir specifies a custom skills root.
Preview with --dry-run. Use --force only to replace an edited skill.
Example: bunx github:flying-dice/demoscript install-skill claude --project`

function installSkill(args: string[]) {
  const flags = new Set(args.filter((arg) => ["--project", "--dry-run", "--force"].includes(arg)))
  const [tool, path, ...rest] = args.filter((arg) => !flags.has(arg))
  let base: string
  if (tool === "--dir" && path && !path.startsWith("-") && !flags.has("--project") && !rest.length) {
    base = resolve(path)
  } else {
    const name = destinations.get(tool)
    if (!name || path !== undefined || rest.length) throw Error(usage)
    const project = flags.has("--project")
    base = join(
      project ? process.cwd() : homedir(),
      project && tool === "copilot" ? ".github" : name,
      "skills",
    )
  }
  const dir = join(base, "demoscript")
  const target = join(dir, "SKILL.md")
  if (flags.has("--dry-run")) return console.log("Destination:", target)
  if (lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink())
    throw Error("Refusing linked directory " + dir)
  mkdirSync(dir, { recursive: true })
  const existing = lstatSync(target, { throwIfNoEntry: false })
  if (existing) {
    if (!existing.isFile()) throw Error("Refusing non-regular file " + target)
    if (readFileSync(target, "utf8") === skill) return console.log("Already installed:", target)
    if (!flags.has("--force")) throw Error("Local skill differs. Use --force to replace " + target)
    const temp = join(dir, ".skill-" + crypto.randomUUID())
    writeFileSync(temp, skill, { flag: "wx" })
    try {
      renameSync(temp, target)
    } finally {
      rmSync(temp, { force: true })
    }
  } else writeFileSync(target, skill, { flag: "wx" })
  console.log("Installed:", target)
}

const args = Bun.argv.slice(2)
const [input, output] = args
try {
  if (input === "--compile" && !embedded[browserFile]) await compile()
  else if (["help", "--help", "-h"].includes(input))
    console.log(usage + "\n\n" + skill.replace(/^---[\s\S]*?\n---\s*/, ""))
  else if (input === "install-skill") {
    if (["--help", "-h"].includes(output)) console.log(usage)
    else installSkill(args.slice(1))
  } else if (!input || input.startsWith("-") || args.length > 2) throw Error(usage)
  else await record(input, output)
} catch (error) {
  console.error(error)
  process.exitCode = 1
}

// Playwright is loaded at runtime by the standalone recorder.
async function controls(page: any) {
  type Target = string | import("playwright-core").Locator
  const locate = (target: Target) => (typeof target === "string" ? page.locator(target) : target)
  const wait = async (ms: number) => {
    await page.waitForTimeout(ms)
  }
  // Keep the browser script independent of Bun's bundler helpers.
  await page.addInitScript({
    content: `(() => {
    if (window !== top) return
    const host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    host.setAttribute('data-demoscript-overlay','')
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important'
    host.popover = 'manual'
    host.style.cssText += ';visibility:var(--demoscript-visibility,visible)!important;margin:0!important;padding:0!important;width:100vw!important;height:100vh!important;background:transparent!important;border:none!important'
    const root = host.attachShadow({mode:'closed'})
    root.innerHTML = '<style>' +
      'div{position:absolute;bottom:5%;font:600 19px/1.35 system-ui;color:white;background:#11182cf5;border:1px solid #ffffff40;border-radius:14px;padding:11px 19px;box-shadow:0 5px 22px #0003;overflow-wrap:anywhere}' +
      'div:empty{display:none}#caption{left:4%;max-width:57%}#key{right:4%;color:#86f7df;max-width:26%}' +
      'svg{position:absolute;left:-3px;top:-3px;filter:drop-shadow(0 2px 3px #0006)}' +
      'i{position:absolute;left:-23px;top:-23px;width:40px;height:40px;border:3px solid #16dfbb;border-radius:50%;background:#16dfbb40;opacity:0}' +
      '</style><div id="caption"></div><div id="key"></div><i></i>' +
      '<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 3L26 19L16 20L22 31L16 34L10 22L3 29Z" fill="#101934" stroke="white" stroke-width="2.4" stroke-linejoin="round"/></svg>'
    const pointer = root.querySelector('svg'), ring = root.querySelector('i')
    let timeout
    function position(x, y) {
      pointer.style.transform = 'translate('+x+'px,'+y+'px)'
      if (!host.isConnected && document.documentElement) document.documentElement.append(host)
    }
    function lift() {
      if (!host.isConnected) return
      if (host.matches(':popover-open')) host.hidePopover()
      host.showPopover()
    }
    addEventListener('toggle', e => { if (e.target instanceof HTMLDialogElement) lift() }, true)
    addEventListener('pointermove', e => position(e.clientX, e.clientY), true)
    addEventListener('pointerdown', e => {
      position(e.clientX, e.clientY)
      ring.style.translate = e.clientX+'px '+e.clientY+'px'
      ring.animate([{opacity:1, transform:'scale(.4)'},{opacity:0, transform:'scale(1.8)'}], 550)
    }, true)
    addEventListener('demo-cue', e => {
      const {kind, text, x, y} = e.detail
      position(x, y)
      lift()
      const badge = root.getElementById(kind)
      badge.textContent = text
      if (kind === 'key') {
        clearTimeout(timeout)
        timeout = setTimeout(() => badge.textContent = '', 1100)
      }
    })
  })()`,
  })
  let x = 48,
    y = 48
  const cue = async (kind: "caption" | "key", text: string) => {
    await page.evaluate(
      (detail: object) => {
        window.dispatchEvent(new CustomEvent("demo-cue", { detail }))
      },
      { kind, text, x, y },
    )
  }
  async function move(target: Target) {
    const element = locate(target)
    await element.scrollIntoViewIfNeeded()
    const box = await element.boundingBox()
    if (!box) throw new Error("Cannot move to a hidden target")
    const dx = box.x + box.width / 2 - x,
      dy = box.y + box.height / 2 - y
    const frames = Math.min(36, Math.ceil(Math.hypot(dx, dy) / 23) + 9)
    for (let i = 1; i <= frames; i++) {
      const t = (1 - Math.cos((Math.PI * i) / frames)) / 2
      await page.mouse.move(x + dx * t, y + dy * t)
      await wait(12)
    }
    x += dx
    y += dy
  }
  async function down() {
    await page.mouse.down()
    await wait(220)
  }
  async function click(target: Target) {
    await move(target)
    await locate(target).click({ delay: 220 })
    await wait(330)
  }
  async function drag(from: Target, to: Target) {
    await move(from)
    await down()
    try {
      await move(to)
    } finally {
      await page.mouse.up()
    }
    await wait(330)
  }
  async function type(text: string) {
    let count = 0
    for (const char of text) {
      await page.keyboard.type(char)
      await cue("key", ++count === 1 ? "1 character" : count + " characters")
      await wait(95)
    }
  }
  async function press(key: string) {
    await cue("key", key.replaceAll("+", " + "))
    await wait(360)
    await page.keyboard.press(key)
    await wait(420)
  }
  async function scroll(dy: number) {
    for (let i = 0; i < 16; i++) {
      await page.mouse.wheel(0, dy / 16)
      await wait(14)
    }
  }
  return { move, click, type, press, caption: (text: string) => cue("caption", text), wait, scroll, drag }
}

function apiTarget(spec: any) {
  const url = spec?.servers?.[0]?.url
  if (typeof url !== "string" || !/^https?:\/\//i.test(url) || !URL.canParse(url))
    throw new Error("OpenAPI servers[0].url must be an absolute HTTP or HTTPS URL")
  return new URL(url)
}

function scalarSite(spec: any, js: Uint8Array) {
  apiTarget(spec)
  const content = JSON.stringify(spec).replaceAll("<", "\\u003c")
  const html = `<!doctype html><meta charset="utf-8"><title>API reference</title>
<div id="app"></div><script src="/scalar.js"></script>
<script type="application/json" id="spec">${content}</script>
<script>Scalar.createApiReference('#app', {
  content: JSON.parse(document.getElementById('spec').textContent),
  showDeveloperTools: "never", hideSearch: true, telemetry: false, withDefaultFonts: false
})</script>`
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/":
          return new Response(html, { headers: { "Content-Type": "text/html" } })
        case "/scalar.js":
          return new Response(js, { headers: { "Content-Type": "text/javascript" } })
        default:
          return new Response(null, { status: 404 })
      }
    },
  })
}

async function routeApi(page: any, spec: any, origin: string) {
  const target = apiTarget(spec)
  const base = target.pathname.replace(/\/$/, "")
  const local = new URL(origin).origin
  let failure: unknown
  let sent = 0,
    completed = 0
  await page.route("**/*", async (route: any) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === local) return route.continue()
    if (url.origin !== target.origin || !(url.pathname === base || url.pathname.startsWith(base + "/")))
      return route.abort("blockedbyclient")
    sent++
    try {
      const response = await route.fetch({ maxRedirects: 0, maxRetries: 0 })
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          "access-control-allow-origin": local,
          "access-control-allow-credentials": "true",
        },
      })
      completed++
    } catch (error) {
      failure = error
      await route.abort().catch(() => {})
    }
  })
  return () => {
    if (failure) throw new Error("API request failed", { cause: failure })
    if (!sent)
      throw Error("No request reached the configured API. Use Scalar Send and wait for the response.")
    if (sent !== completed) throw Error("API request still pending. Wait for the response in run().")
  }
}
// Scripts and the interpreter depend on this port, never on browser objects.
interface Driver {
  caption(text: string): Promise<void>
  move(target: string): Promise<void>
  click(target: string): Promise<void>
  drag(from: string, to: string): Promise<void>
  type(text: string): Promise<void>
  press(key: string): Promise<void>
  scroll(dy: number): Promise<void>
  wait(ms: number): Promise<void>
  expect(target: string): Promise<void>
  request(operation: string): Promise<void>
  send(): Promise<void>
}

function parse(steps: string, api: boolean) {
  if (typeof steps !== "string") throw Error("Expected a steps string")
  const commands: Array<(driver: Driver) => Promise<void>> = []
  for (const [i, line] of steps.split(/\r?\n/).entries()) {
    const text = line.trim()
    if (!text || text.startsWith("#")) continue
    const [, op, arg = ""] = text.match(/^(\S+)(?:\s+(.*))?$/)!
    const label = "line " + (i + 1) + " (" + op + ")"
    const invalid = () => {
      throw Error("Invalid command or arguments at " + label)
    }
    if (!arg && !["send", "clear"].includes(op)) invalid()
    let action: (d: Driver) => Promise<void>
    switch (op) {
      case "move":
      case "click":
      case "caption":
      case "type":
      case "press":
      case "expect":
        action = (d) => d[op](arg)
        break
      case "clear":
        if (arg) invalid()
        action = (d) => d.caption("")
        break
      case "wait":
      case "scroll":
        if (
          !/^-?\d+$/.test(arg) ||
          !Number.isSafeInteger(+arg) ||
          (op === "wait" && (+arg < 0 || +arg > 600000))
        )
          invalid()
        action = (d) => d[op](+arg)
        break
      case "drag": {
        const parts = arg.split(/\s+->\s+/)
        if (parts.length !== 2 || !parts.every(Boolean)) invalid()
        action = (d) => d.drag(parts[0], parts[1])
        break
      }
      case "request":
        if (!api) invalid()
        action = (d) => d.request(arg)
        break
      case "send":
        if (arg || !api) invalid()
        action = (d) => d.send()
        break
      default:
        throw Error("Unknown command at " + label)
    }
    commands.push(async (driver) => {
      try {
        await action(driver)
      } catch (cause) {
        throw Error("Failed at " + label, { cause })
      }
    })
  }
  if (!commands.length) throw Error("No demo steps")
  return async (driver: Driver) => {
    for (const command of commands) await command(driver)
  }
}

function playwrightDriver(page: any, helpers: Awaited<ReturnType<typeof controls>>): Driver {
  function locate(target: string) {
    const [kind, ...rest] = target.split("=")
    const value = rest.join("=")
    if (kind === "text") return page.getByText(value, { exact: true }).last()
    if (kind === "label") return page.getByLabel(value, { exact: true })
    if (kind === "placeholder") return page.getByPlaceholder(value, { exact: true })
    if (kind === "role") {
      const [role, ...name] = value.split("|")
      return page.getByRole(role, name.length ? { name: name.join("|"), exact: true } : {})
    }
    return page.locator(kind === "css" ? value : target)
  }
  return {
    ...helpers,
    move: (t) => helpers.move(locate(t)),
    click: (t) => helpers.click(locate(t)),
    drag: (a, b) => helpers.drag(locate(a), locate(b)),
    expect: (t) => locate(t).waitFor({ state: "visible" }),
    request: async (operation) => {
      const buttons = page.getByRole("button", { name: /test request/i })
      const button = operation === "first" ? buttons.first() : buttons.filter({ hasText: operation })
      await helpers.click(button)
      await helpers.wait(750)
    },
    send: () => helpers.click(page.getByRole("button", { name: /send request/i }).last()),
  }
}

// The script sees this interface only. Browser handles stay inside the adapter.
export type ScreenshotOptions = { path?: string; fullPage?: boolean; overlays?: boolean }
type TextMatch = string | RegExp
type MatchOptions = { exact?: boolean }
interface Queries {
  locator(css: string): DemoLocator
  getByRole(role: string, options?: MatchOptions & { name?: TextMatch }): DemoLocator
  getByText(text: TextMatch, options?: MatchOptions): DemoLocator
  getByLabel(text: TextMatch, options?: MatchOptions): DemoLocator
  getByPlaceholder(text: TextMatch, options?: MatchOptions): DemoLocator
  getByTestId(id: TextMatch): DemoLocator
  screenshot(options?: ScreenshotOptions | string): Promise<Uint8Array>
}
export interface DemoLocator extends Queries {
  first(): DemoLocator
  last(): DemoLocator
  nth(index: number): DemoLocator
  filter(options: { hasText: TextMatch }): DemoLocator
  count(): Promise<number>
  isVisible(): Promise<boolean>
  textContent(): Promise<string | null>
  innerText(): Promise<string>
  inputValue(): Promise<string>
  getAttribute(name: string): Promise<string | null>
  waitFor(options?: {
    state?: "attached" | "detached" | "visible" | "hidden"
    timeout?: number
  }): Promise<void>
  hover(): Promise<void>
  click(): Promise<void>
  fill(value: string): Promise<void>
  type(text: string): Promise<void>
  press(key: string): Promise<void>
  dragTo(target: DemoLocator): Promise<void>
  scrollIntoViewIfNeeded(): Promise<void>
}
export interface DemoPage extends Queries {
  goto(url: string): Promise<void>
  url(): string
  title(): Promise<string>
  waitForTimeout(ms: number): Promise<void>
  waitForURL(url: TextMatch, options?: { timeout?: number }): Promise<void>
  keyboard: { type(text: string): Promise<void>; press(key: string): Promise<void> }
  scroll(dy: number): Promise<void>
}
export interface DemoContext {
  page: DemoPage
  capture: {
    caption(text: string): Promise<void>
    wait(ms: number): Promise<void>
    screenshot(path: string, options?: Omit<ScreenshotOptions, "path">): Promise<Uint8Array>
  }
  scalar: { request(operation?: string): Promise<void>; send(): Promise<void> }
}
export type Demo = ({ url: string; openapi?: never } | { openapi: object; url?: never }) & {
  video?: boolean
  run(context: DemoContext): Promise<void>
  dispose?(): void | Promise<void>
}

function domAdapter(
  browserPage: any,
  h: Awaited<ReturnType<typeof controls>>,
  driver: Driver,
  destination: string,
  api: boolean,
): DemoContext {
  const handles = new WeakMap<DemoLocator, any>()
  async function shot(target: any, options: ScreenshotOptions | string = {}) {
    const {
      path,
      fullPage = false,
      overlays = false,
    } = typeof options === "string" ? { path: options } : options
    if (fullPage && target !== browserPage) throw Error("fullPage requires a page screenshot")
    if (path !== undefined && !/\.png$/i.test(path)) throw Error("Screenshot path must end in .png")
    const out = path && resolve(dirname(destination), path)
    if (out === destination) throw Error("Screenshot path conflicts with video")
    const bytes = await target.screenshot({
      type: "png",
      fullPage,
      style: overlays ? undefined : "[data-demoscript-overlay]{--demoscript-visibility:hidden!important}",
    })
    if (out) {
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, bytes, { flag: "wx" })
      console.log(out)
    }
    return bytes
  }
  function queries(scope: any): Queries {
    return {
      locator: (css) => wrap(scope.locator("css=" + css)),
      getByRole: (role, options) => wrap(scope.getByRole(role, options)),
      getByText: (text, options) => wrap(scope.getByText(text, options)),
      getByLabel: (label, options) => wrap(scope.getByLabel(label, options)),
      getByPlaceholder: (text, options) => wrap(scope.getByPlaceholder(text, options)),
      getByTestId: (id) => wrap(scope.getByTestId(id)),
      screenshot: (options) => shot(scope, options),
    }
  }
  function wrap(el: any): DemoLocator {
    const locator: DemoLocator = {
      ...queries(el),
      first: () => wrap(el.first()),
      last: () => wrap(el.last()),
      nth: (n) => wrap(el.nth(n)),
      filter: (options) => wrap(el.filter(options)),
      count: () => el.count(),
      isVisible: () => el.isVisible(),
      innerText: () => el.innerText(),
      textContent: () => el.textContent(),
      inputValue: () => el.inputValue(),
      getAttribute: (name) => el.getAttribute(name),
      waitFor: (options) => el.waitFor(options),
      scrollIntoViewIfNeeded: () => el.scrollIntoViewIfNeeded(),
      hover: () => h.move(el),
      click: () => h.click(el),
      fill: async (value) => {
        await h.click(el)
        await el.fill("")
        await h.type(value)
      },
      type: async (value) => {
        await el.focus()
        await h.type(value)
      },
      press: async (key) => {
        await el.focus()
        await h.press(key)
      },
      dragTo: async (target) => {
        if (!handles.has(target)) throw Error("Drag target must belong to this page")
        await h.drag(el, handles.get(target))
      },
    }
    handles.set(locator, el)
    return locator
  }
  function requireScalar() {
    if (!api) throw Error("Scalar controls require an openapi target")
  }
  return {
    page: {
      ...queries(browserPage),
      goto: async (url) => {
        await browserPage.goto(url, { waitUntil: "domcontentloaded" })
      },
      url: () => browserPage.url(),
      title: () => browserPage.title(),
      waitForTimeout: h.wait,
      waitForURL: (url, options) => browserPage.waitForURL(url, options),
      keyboard: { type: h.type, press: h.press },
      scroll: h.scroll,
    },
    capture: {
      caption: h.caption,
      wait: h.wait,
      screenshot: (path, options) => shot(browserPage, { ...options, path }),
    },
    scalar: {
      request: async (operation = "first") => {
        requireScalar()
        await driver.request(operation)
      },
      send: async () => {
        requireScalar()
        await driver.send()
      },
    },
  }
}
