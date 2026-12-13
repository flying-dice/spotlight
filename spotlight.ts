#!/usr/bin/env bun
import { chmodSync, mkdtempSync, rmSync, existsSync, copyFileSync, constants } from "node:fs"
import { join, resolve, basename, dirname } from "node:path"
import { tmpdir } from "node:os"
import { brotliDecompressSync } from "node:zlib"

// The compiler replaces this line with file imports. Keep Playwright's on-disk layout.
const embedded: Record<string, string> = {}
import lightLogo from "./brand/light.jpg" with { type: "file" }
import darkLogo from "./brand/dark.jpg" with { type: "file" }
const VERSION = "0.4.0"
const amber = "#ffb53e"
const cyan = "#4acaff"
function accent(text: string, color: string) {
  if (
    process.env.NO_COLOR ||
    process.env.FORCE_COLOR === "0" ||
    (!process.stdout.isTTY && !process.env.FORCE_COLOR)
  )
    return text
  const rgb = color
    .slice(1)
    .match(/../g)!
    .map((pair) => parseInt(pair, 16))
    .join(";")
  return "\x1b[38;2;" + rgb + "m" + text + "\x1b[0m"
}
const root = import.meta.dir
const browserFile = "@sparticuz/chromium/bin/chromium.br"

const encoder = "@ffmpeg-installer/linux-x64/ffmpeg"

const linuxBundle = process.platform === "linux" && process.arch === "x64"
const termJs = "@xterm/xterm/lib/xterm.js"
const termCss = "@xterm/xterm/css/xterm.css"
const bundled = !!embedded[termJs]
const normalize = (value: string) => value.replaceAll("\\", "/")

// Playwright's pinned registry selects the native shell and video encoder for this host.
async function nativeTools(pw: string) {
  const {
    registry: { registry },
  } = require(join(pw, "lib", "coreBundle.js"))
  const tools = ["chromium-headless-shell", "ffmpeg"].map((name) => registry.findExecutable(name))
  if (!tools.every((tool) => tool?.executablePath()))
    throw Error("Unsupported recording platform: " + process.platform + " " + process.arch)
  if (!tools.every((tool) => existsSync(tool.executablePath()))) {
    if (bundled) throw Error("Native assets missing from this build")
    await registry.install(tools, false)
  }
  return tools
}

async function compile() {
  const assets = new Map<string, string>()
  const modules = join(root, "node_modules")
  const common = [termJs, termCss]
  if (linuxBundle) common.push(browserFile, encoder)
  for (const name of common) assets.set(name, join(modules, name))
  async function tree(dir: string, prefix: string) {
    for await (const file of new Bun.Glob("**/*").scan({ cwd: dir, onlyFiles: true, dot: true }))
      assets.set(prefix + "/" + normalize(file), join(dir, file))
  }
  const pw = join(modules, "playwright-core")
  await tree(pw, "playwright-core")
  if (!linuxBundle) {
    for (const tool of await nativeTools(pw)) await tree(tool.directory, "native/" + basename(tool.directory))
  }
  const imports = Array.from(
    assets.values(),
    (path, i) => `import asset${i} from ${JSON.stringify(normalize(path))} with { type: "file" }`,
  )
  const entries = Array.from(assets.keys(), (name, i) => JSON.stringify(name) + ":asset" + i)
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
      [
        process.execPath,
        "build",
        "--compile",
        temp,
        ...(process.platform === "win32" ? ["--windows-icon=" + join(root, "brand/spotlight.ico")] : []),
        "--outfile",
        join(root, "dist/spotlight"),
      ],
      { stdout: "inherit", stderr: "inherit" },
    )
    if (!result.success) throw Error("Compilation failed")
  } finally {
    rmSync(temp, { force: true })
  }
}

async function record(input: string, output?: string, interactive = false) {
  const script = resolve(input)
  const destination = resolve(output ?? basename(input).replace(/\.ts$/, "") + ".webm")
  if (!existsSync(script)) throw Error("Missing demo script " + script)

  const work = mkdtempSync(join(tmpdir(), "spotlight-"))
  let browser, demo, verifyApi, session, context
  try {
    demo = (await import(script)).default
    if (!demo || [demo.url, demo.api, demo.openapi, demo.terminal].filter(Boolean).length !== 1)
      throw Error(
        "Export a default object with one target (url, api, openapi or terminal) and async run({page, capture})",
      )
    if (demo.run !== undefined && (typeof demo.run !== "function" || demo.steps !== undefined))
      throw Error("Supply either async run or legacy steps")
    interactive ||= demo.interactive === true
    if (interactive && (!demo.url || !/^https?:\/\//i.test(demo.url)))
      throw Error("Interactive login requires an HTTP or HTTPS web demo")
    if (demo.terminal) {
      validateTerminal(demo.terminal)
      if (typeof Bun.Terminal !== "function") throw Error("Terminal demos require Bun 1.4.5 or later")
      if (!demo.run) throw Error("Terminal demos require async run")
    }
    if (demo.viewport !== undefined && !demo.url) throw Error("viewport applies to url demos only")
    const view = validateViewport(demo.viewport)
    const plan = demo.api || demo.openapi ? prepareApi(demo) : undefined
    const play = demo.run === undefined ? parse(demo.steps, !!plan) : undefined
    const videoEnabled = demo.video !== false
    if (videoEnabled && existsSync(destination)) throw Error("Output already exists: " + destination)
    if (videoEnabled) mkdirSync(dirname(destination), { recursive: true })
    const modules = bundled
      ? work
      : dirname(dirname(require.resolve("playwright-core/package.json", { paths: [root] })))
    const asset = (file: string) => Bun.file(embedded[file] ?? join(modules, file))
    const pw = join(modules, "playwright-core")
    if (bundled) {
      for (const [name, path] of Object.entries(embedded)) {
        if (name.startsWith("playwright-core/") || name.startsWith("native/"))
          await Bun.write(join(work, name), Bun.file(path))
      }
    }
    let chrome: string
    if (linuxBundle) {
      const revision = (await Bun.file(join(pw, "browsers.json")).json()).browsers.find(
        (b: any) => b.name === "ffmpeg",
      ).revision
      process.env.PLAYWRIGHT_BROWSERS_PATH = work
      const ff = join(work, "ffmpeg-" + revision, "ffmpeg-linux")
      chrome = join(work, "chromium")
      await Bun.write(ff, asset(encoder))
      await Bun.write(chrome, brotliDecompressSync(await asset(browserFile).arrayBuffer()))
      chmodSync(chrome, 0o700)
      chmodSync(ff, 0o700)
    } else {
      if (bundled) process.env.PLAYWRIGHT_BROWSERS_PATH = join(work, "native")
      const tools = await nativeTools(pw)
      chrome = tools[0].executablePath()
      if (bundled && process.platform !== "win32")
        for (const tool of tools) chmodSync(tool.executablePath(), 0o700)
    }
    const { chromium } = require(pw)
    browser = await chromium.launch({ executablePath: chrome, args: ["--disable-gpu"] })
    const size = { width: view.width, height: view.height }
    // Sign-in and recording share one emulation so the site sees the same device throughout.
    const emulation = {
      viewport: size,
      deviceScaleFactor: view.deviceScaleFactor,
      isMobile: view.mobile,
      hasTouch: view.mobile,
    }
    // Sign-in happens before a video context or illustration hooks exist.
    let start = demo.url
    let storageState, sessionOrigin, tabStorage
    if (interactive) {
      const login = await browser.newContext(emulation)
      try {
        const tab = await login.newPage()
        await tab.goto(start, { waitUntil: "domcontentloaded" })
        await interactiveLogin(tab, view.mobile)
        await tab.waitForLoadState("domcontentloaded")
        start = tab.url()
        const location = new URL(start)
        if (!["https:", "http:"].includes(location.protocol)) throw Error("Resume from a web page")
        sessionOrigin = location.origin
        tabStorage = await tab.evaluate(() => Object.entries(sessionStorage))
        storageState = await login.storageState({ indexedDB: true })
      } finally {
        await login.close()
      }
    }
    context = await browser.newContext({
      storageState,
      ...emulation,
      // CSS-pixel video size. Device-pixel sizes pad a scaled frame into the upper left.
      recordVideo: videoEnabled ? { dir: work, size } : undefined,
    })
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    if (interactive) {
      // Seed this tab only once, before the application reads its storage.
      const init = await page.addInitScript(
        ({ origin, entries }) => {
          if (window === window.top && location.origin === origin)
            for (const [key, value] of entries) sessionStorage.setItem(key, value)
        },
        { origin: sessionOrigin, entries: tabStorage },
      )
      page.once("domcontentloaded", () => init?.dispose?.().catch(() => {}))
    }
    const helpers = await controls(page, view.mobile)
    if (plan) verifyApi = await openApiView(page, plan)
    else if (demo.terminal)
      session = await openTerminal(
        page,
        helpers,
        demo.terminal,
        await asset(termJs).text(),
        await asset(termCss).text(),
      )
    else await page.goto(start, { waitUntil: "domcontentloaded" })
    if (videoEnabled) await helpers.wait(800)
    const driver = playwrightDriver(page, helpers, plan)
    if (play) await play(driver)
    else
      await demo.run({
        ...domAdapter(page, helpers, driver, destination, !!plan),
        terminal: session?.terminal,
      })
    if (videoEnabled) await helpers.wait(1500)
    verifyApi?.()
    if (session) {
      const closing = session
      session = undefined
      await closing.close()
    }
    const video = page.video()
    await context.close()
    context = undefined
    if (!videoEnabled) return
    const path = await video.path()
    if (!(await Bun.file(path).size)) throw Error("Empty recording")
    copyFileSync(path, destination, constants.COPYFILE_EXCL)
    console.log(destination)
  } finally {
    try {
      try {
        await session?.close()
      } finally {
        try {
          await context?.close()
        } finally {
          await browser?.close()
        }
      }
    } finally {
      try {
        // Windows can hold handles briefly after Chromium and its encoder exit.
        for (let attempt = 0; ; attempt++) {
          try {
            rmSync(work, { recursive: true, force: true })
            break
          } catch (error: any) {
            if (
              process.platform !== "win32" ||
              attempt >= 8 ||
              !["EPERM", "EBUSY", "ENOTEMPTY", "EACCES"].includes(error.code)
            )
              throw error
            await Bun.sleep(125 * (attempt + 1))
          }
        }
      } finally {
        await demo?.dispose?.()
      }
    }
  }
}

import skill from "./skills/spotlight/SKILL.md" with { type: "text" }
import { homedir } from "node:os"
import { mkdirSync, lstatSync, readFileSync, writeFileSync, renameSync } from "node:fs"

const destinations = new Map([
  ["codex", ".agents"],
  ["claude", ".claude"],
  ["gemini", ".gemini"],
  ["copilot", ".copilot"],
])

const usage = `${accent("Spotlight", amber)} — ${accent("Web, API and terminal demos", cyan)}
  ${accent("spotlight", cyan)} [--interactive] my-demo.ts [output.webm]
  spotlight --version
  spotlight self-update [--check]
  spotlight install-skill TOOL [--project] [--dry-run] [--force]
  spotlight install-skill --dir PATH [--dry-run] [--force]
  spotlight help | -h | --help

Set viewport: { width, height, deviceScaleFactor, mobile } beside url for phone sizes.
Embedded apps: await page.frameLocator('iframe[title="Books"]').getByRole("button", { name: "Select" }).click()

Tool        User (default)         Project (--project)
codex       ~/.agents/skills       .agents/skills
claude      ~/.claude/skills       .claude/skills
gemini      ~/.gemini/skills       .gemini/skills
copilot     ~/.copilot/skills      .github/skills

The installer adds spotlight/SKILL.md to the selected skills directory.
--project uses the current directory. --dir specifies a custom skills root.
Preview with --dry-run. Use --force only to replace an edited skill.
Example: bunx github:flying-dice/spotlight install-skill claude --project`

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
  const dir = join(base, "spotlight")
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
const interactive = args[0] === "--interactive"
if (interactive) args.shift()
const [input, output] = args
try {
  if (input === "--version" || input === "-v") console.log(VERSION)
  else if (input === "self-update") await selfUpdate(args.slice(1))
  else if (input === "--compile" && !bundled) await compile()
  else if (["help", "--help", "-h"].includes(input))
    console.log(usage + "\n\n" + skill.replace(/^---[\s\S]*?\n---\s*/, ""))
  else if (input === "install-skill") {
    if (["--help", "-h"].includes(output)) console.log(usage)
    else installSkill(args.slice(1))
  } else if (!input || input.startsWith("-") || args.length > 2) throw Error(usage)
  else await record(input, output, interactive)
} catch (error) {
  console.error(error)
  process.exit(1)
}

// Playwright is loaded at runtime by the standalone recorder.
async function controls(page: any, touch = false) {
  type Target = string | import("playwright-core").Locator
  const locate = (target: Target) => (typeof target === "string" ? page.locator(target) : target)
  const wait = async (ms: number) => {
    await page.waitForTimeout(ms)
  }
  // Keep the browser script independent of Bun's bundler helpers.
  await page.addInitScript({
    content: `(() => {
    // Pointer events stop at a frame boundary. Relay only geometry, one parent
    // at a time, including for sandboxed and cross-origin documents.
    const channel = '${crypto.randomUUID()}'
    function relay(x, y, down) {
      if (window === top) return illustrate(x, y, down)
      parent.postMessage({ channel, x, y, down }, '*')
    }
    // Playwright selectors pierce open shadow roots. Match the same frames
    // here and reuse the element while its browsing context is unchanged.
    const frames = new WeakMap()
    function findFrame(root, source) {
      for (const frame of root.querySelectorAll('iframe,frame')) {
        if (frame.contentWindow === source) return frame
      }
      for (const element of root.querySelectorAll('*')) {
        if (!element.shadowRoot) continue
        const match = findFrame(element.shadowRoot, source)
        if (match) return match
      }
    }
    addEventListener('message', event => {
      if (event.data?.channel !== channel) return
      // Consume only our private relay messages before application listeners.
      event.stopImmediatePropagation()
      if (!event.source) return
      const { x, y, down } = event.data
      if (!Number.isFinite(x) || !Number.isFinite(y) || typeof down !== 'boolean') return
      let frame = frames.get(event.source)
      if (!frame?.isConnected || frame.contentWindow !== event.source) {
        frame = findFrame(document, event.source)
        if (frame) frames.set(event.source, frame)
      }
      if (!frame || !frame.offsetWidth || !frame.offsetHeight) return
      const bounds = frame.getBoundingClientRect(), style = getComputedStyle(frame)
      relay(
        bounds.left + (frame.clientLeft + parseFloat(style.paddingLeft) + x) * bounds.width / frame.offsetWidth,
        bounds.top + (frame.clientTop + parseFloat(style.paddingTop) + y) * bounds.height / frame.offsetHeight,
        down,
      )
    }, true)
    addEventListener('pointermove', e => relay(e.clientX, e.clientY, false), true)
    addEventListener('pointerdown', e => relay(e.clientX, e.clientY, true), true)
    if (window !== top) return
    const host = document.createElement('div')
    host.setAttribute('aria-hidden', 'true')
    host.setAttribute('data-spotlight-overlay','')
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important'
    host.popover = 'manual'
    host.style.cssText += ';visibility:var(--spotlight-visibility,visible)!important;margin:0!important;padding:0!important;width:100vw!important;height:100vh!important;background:transparent!important;border:none!important'
    const root = host.attachShadow({mode:'closed'})
    root.innerHTML = '<style>' +
      'div{position:absolute;bottom:5%;font:600 19px/1.35 system-ui;color:white;background:#0e1017f5;border:1px solid #ffffff36;border-radius:10px;padding:11px 19px;box-shadow:0 5px 22px #0003;overflow-wrap:anywhere}' +
      'div:empty{display:none}#caption{border-left:5px solid ${amber};left:4%;max-width:57%}#key{right:4%;color:${cyan};border-color:${cyan}80;max-width:26%}' +
      '#caption[data-placement=top]{top:5%;bottom:auto}' +
      // Narrow screens: full-width caption, key badge on the opposite edge.
      '@media (max-width:720px){div{font-size:17px;padding:10px 15px}#caption{right:4%;max-width:none}#key{max-width:60%}' +
      '#caption:not(:empty):not([data-placement=top])~#key{top:5%;bottom:auto}}' +
      'svg{position:absolute;left:-3px;top:-3px;filter:drop-shadow(0 2px 3px #0006)}' +
      'i{position:absolute;left:-23px;top:-23px;width:40px;height:40px;border:3px solid ${amber};border-radius:50%;background:${amber}40;opacity:0}' +
      // Touch: no cursor, a larger fingertip ring.
      '.touch svg{display:none}.touch i{left:-31px;top:-31px;width:56px;height:56px;background:${amber}70}' +
      '</style><section class="${touch ? "touch" : ""}"><div id="caption"></div><div id="key"></div><i></i>' +
      '<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 3L26 19L16 20L22 31L16 34L10 22L3 29Z" fill="#10121a" stroke="${cyan}" stroke-width="2.4" stroke-linejoin="round"/></svg></section>'
    const pointer = root.querySelector('svg'), ring = root.querySelector('i')
    let timeout
    function position(x, y) {
      pointer.style.transform = 'translate('+x+'px,'+y+'px)'
      if (!host.isConnected && document.documentElement) {document.documentElement.append(host);lift()}
    }
    function lift() {
      if (!host.isConnected) return
      if (host.matches(':popover-open')) host.hidePopover()
      host.showPopover()
    }
    addEventListener('toggle', e => { if (e.target instanceof HTMLDialogElement) lift() }, true)
    function illustrate(x, y, down) {
      position(x, y)
      if (!down) return
      ring.style.translate = x+'px '+y+'px'
      ring.animate([{opacity:1, transform:'scale(.4)'},{opacity:0, transform:'scale(1.8)'}], 550)
    }
    addEventListener('demo-cue', e => {
      const {kind, text, x, y, placement} = e.detail
      position(x, y)
      lift()
      const badge = root.getElementById(kind)
      badge.textContent = text
      if (kind === 'caption') badge.dataset.placement = placement
      if (kind === 'key') {
        clearTimeout(timeout)
        timeout = setTimeout(() => badge.textContent = '', 1100)
      }
    })
  })()`,
  })
  let x = 48,
    y = 48
  const cue = async (kind: "caption" | "key", text: string, placement?: CaptionOptions["placement"]) => {
    await page.evaluate(
      (detail: object) => {
        window.dispatchEvent(new CustomEvent("demo-cue", { detail }))
      },
      { kind, text, x, y, placement },
    )
  }
  async function caption(text: string, options: CaptionOptions = {}) {
    const { placement = "bottom" } = options
    if (placement !== "top" && placement !== "bottom")
      throw TypeError('Caption placement must be "top" or "bottom"')
    await cue("caption", text, placement)
  }
  // Scroll the target into view and return its midpoint in viewport coordinates.
  async function center(target: Target) {
    const element = locate(target)
    await element.scrollIntoViewIfNeeded()
    const box = await element.boundingBox()
    if (!box) throw new Error("Cannot move to a hidden target")
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  async function move(target: Target) {
    if (!touch) return glide(target)
    // Touch has no hovering pointer. Remember where the finger lands.
    const point = await center(target)
    x = point.x
    y = point.y
    await wait(160)
  }
  async function glide(target: Target) {
    const point = await center(target)
    const dx = point.x - x, dy = point.y - y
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
    if (touch) await locate(target).tap()
    else await locate(target).click({ delay: 220 })
    await wait(330)
  }
  // Playwright has no touch drag, so drags use the mouse in every mode.
  async function drag(from: Target, to: Target) {
    await glide(from)
    await down()
    try {
      await glide(to)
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
    // A tap leaves the mouse at its initial position. Aim the wheel at the last touch.
    if (touch) await page.mouse.move(x, y)
    for (let i = 0; i < 16; i++) {
      await page.mouse.wheel(0, dy / 16)
      await wait(14)
    }
  }
  return { move, click, type, press, caption, wait, scroll, drag }
}

export interface ApiConfig {
  title: string
  baseUrl: string
  operations: ApiOperation[]
}
export interface ApiOperation {
  id: string
  summary: string
  description?: string
  method?: string
  path: string
  params?: Record<string, string>
  query?: Record<string, string>
  headers?: Record<string, string>
  body?: unknown // A JSON value chosen by the demo, or literal request text.
  graphql?: string
  variables?: Record<string, unknown>
}
type ApiField = { name: string; kind: "path" | "query" | "header"; value: string; required: boolean }
type PreparedOperation = {
  id: string
  summary: string
  description: string
  method: string
  path: string
  fields: ApiField[]
  body?: string
  bodyRequired?: boolean
  graphql?: string
  variables?: string
}
type ApiEdits = { values: string[]; body?: string; graphql?: string; variables?: string }

function apiObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
function apiUrl(base: URL, path: string) {
  const prefix = base.pathname.replace(/\/$/, "")
  const invalid = () => new TypeError("Invalid API path outside the configured base")
  if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//") || /[\\#\r\n\t]/.test(path))
    throw invalid()
  const route = path.split("?")[0]
  // Reject dot segments and escaped separators before URL parsing can normalize them.
  if (/(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)|%2f|%5c|%25(?:2e|2f|5c)/i.test(route)) throw invalid()
  const url = new URL(base.origin + prefix + path)
  if (url.origin !== base.origin || !url.pathname.startsWith(prefix + "/")) throw invalid()
  return url
}

function supportedApiMethod(method: string) {
  return ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"].includes(method)
}

function httpOperation(op: ApiOperation): PreparedOperation {
  const method = op.graphql !== undefined ? "POST" : (op.method ?? "GET").toUpperCase()
  if (!supportedApiMethod(method)) throw new TypeError("Unsupported API method: " + method)
  if (!op.id?.trim() || !op.summary?.trim()) throw new TypeError("API operations need an id and summary")
  const fields: ApiField[] = []
  for (const [kind, inputs] of [
    ["path", op.params],
    ["query", op.query],
    ["header", op.headers],
  ] as const)
    for (const [name, value] of Object.entries(inputs ?? {}))
      fields.push({ name, kind, value: String(value), required: kind === "path" })
  const result = {
    id: op.id,
    summary: op.summary,
    description: op.description ?? "",
    method,
    path: op.path,
    fields,
  }
  if (op.graphql !== undefined)
    return { ...result, graphql: op.graphql, variables: JSON.stringify(op.variables ?? {}) }
  return { ...result, body: typeof op.body === "string" ? op.body : JSON.stringify(op.body, null, 2) }
}

function openApiOperations(spec: object): PreparedOperation[] {
  // Resolve local component pointers only. Never fetch a referenced document.
  function read(value: unknown): Record<string, unknown> {
    if (!apiObject(value)) return {}
    const ref = value.$ref
    if (typeof ref !== "string") return value
    if (!ref.startsWith("#/")) throw new TypeError("Expected a local OpenAPI reference: " + ref)
    let node: unknown = spec
    for (const token of ref.slice(2).split("/")) {
      const key = token.replaceAll("~1", "/").replaceAll("~0", "~")
      if (!apiObject(node) || !Object.hasOwn(node, key))
        throw new TypeError("Unknown OpenAPI reference: " + ref)
      node = node[key]
    }
    return apiObject(node) ? node : {}
  }
  function example(input: Record<string, unknown>) {
    const schema = read(input.schema)
    const first = Object.values(read(input.examples))[0]
    if ("example" in input) return input.example
    return (
      read(first).value ??
      schema.example ??
      schema.default ??
      (Array.isArray(schema.examples) ? schema.examples[0] : undefined)
    )
  }
  const operations: PreparedOperation[] = []
  for (const [path, entry] of Object.entries(read(read(spec).paths))) {
    const item = read(entry)
    for (const [verb, definition] of Object.entries(item)) {
      const method = verb.toUpperCase()
      if (!supportedApiMethod(method)) continue
      const op = read(definition)
      const fields = new Map<string, ApiField>()
      for (const list of [item.parameters, op.parameters]) {
        if (!Array.isArray(list)) continue
        for (const parameter of list) {
          const input = read(parameter)
          const { name, in: kind } = input
          if (typeof name !== "string" || (kind !== "path" && kind !== "query" && kind !== "header")) {
            if (input.required)
              throw TypeError("Unsupported required OpenAPI parameter: " + kind + " " + name)
            continue
          }
          const required = kind === "path" || input.required === true
          fields.set(kind + ":" + name, { name, kind, required, value: String(example(input) ?? "") })
        }
      }
      const request = read(op.requestBody)
      const media = read(request.content)["application/json"]
      const label = method + " " + path
      operations.push({
        id: String(op.operationId ?? label),
        summary: String(op.summary ?? op.operationId ?? label),
        description: String(op.description ?? item.description ?? ""),
        method,
        path,
        fields: [...fields.values()],
        body: media ? (JSON.stringify(example(read(media)), null, 2) ?? "") : undefined,
        bodyRequired: request.required === true,
      })
    }
  }
  return operations
}

function prepareApi(demo: { api?: ApiConfig; openapi?: object }) {
  const { api, openapi } = demo
  const spec = apiObject(openapi) ? openapi : {}
  const server = Array.isArray(spec.servers) ? spec.servers[0] : undefined
  const baseUrl = api ? api.baseUrl : apiObject(server) ? server.url : undefined
  const source = api ? "API baseUrl" : "OpenAPI servers[0].url"
  if (typeof baseUrl !== "string" || !/^https?:\/\//i.test(baseUrl) || !URL.canParse(baseUrl))
    throw new TypeError(source + " must be an absolute HTTP or HTTPS URL")
  const base = new URL(baseUrl)
  if (base.username || base.password || base.search || base.hash)
    throw new TypeError(source + " cannot contain credentials, a query or a fragment")
  if (!api && (typeof spec.openapi !== "string" || !spec.openapi.startsWith("3.")))
    throw new TypeError("Expected an OpenAPI 3 document")
  const title = api ? api.title : apiObject(spec.info) ? spec.info.title : undefined
  if (typeof title !== "string" || !title.trim()) throw new TypeError("Expected an API title")
  const operations = api
    ? Array.isArray(api.operations)
      ? api.operations.map(httpOperation)
      : []
    : openApiOperations(spec)
  if (!operations.length) throw new TypeError("Expected at least one API operation")
  for (const { path, fields } of operations) {
    apiUrl(base, path)
    for (const [, name] of path.matchAll(/\{([^{}]+)\}/g))
      if (!fields.some((field) => field.kind === "path" && field.name === name))
        fields.push({ name, kind: "path", value: "", required: true })
  }
  const format = !api
    ? "OpenAPI " + spec.openapi
    : operations.every((op) => op.graphql !== undefined)
      ? "GraphQL"
      : "HTTP"
  return { title, baseUrl, format, operations }
}

async function executeApi(baseUrl: string, op: PreparedOperation, edits: ApiEdits) {
  const headers = new Headers()
  const query = new URLSearchParams()
  let path = op.path
  for (const [index, field] of op.fields.entries()) {
    const { name, kind, required } = field
    const value = edits.values[index]
    if (typeof value !== "string" || (required && !value.trim()))
      throw new TypeError("Missing required " + kind + ": " + name)
    if (kind === "path") path = path.replaceAll("{" + name + "}", encodeURIComponent(value))
    if (kind === "query" && value) query.set(name, value)
    if (kind === "header" && value) {
      if (/^(host|connection|content-length|transfer-encoding|upgrade)$/i.test(name))
        throw new TypeError("Unsupported API header: " + name)
      headers.set(name, value)
    }
  }
  const url = apiUrl(new URL(baseUrl), path)
  for (const [key, value] of query) url.searchParams.set(key, value)
  let body = op.body === undefined ? undefined : edits.body
  if (op.bodyRequired && !body?.trim()) throw new TypeError("Missing required request body")
  if (op.graphql !== undefined) {
    if (!edits.graphql?.trim()) throw new TypeError("Missing required GraphQL query")
    let variables: unknown
    try {
      variables = JSON.parse(edits.variables?.trim() || "{}")
    } catch (cause) {
      throw new TypeError("Invalid JSON in GraphQL variables", { cause })
    }
    if (!apiObject(variables)) throw new TypeError("GraphQL variables must be a JSON object")
    body = JSON.stringify({ query: edits.graphql, variables })
  }
  if (body !== undefined && !headers.has("content-type")) headers.set("content-type", "application/json")
  const start = performance.now()
  try {
    const response = await fetch(url, { method: op.method, headers, body, redirect: "manual" })
    const text = await response.text()
    return {
      status: response.status,
      statusText: response.statusText,
      elapsed: Math.round(performance.now() - start),
      text,
      contentType: response.headers.get("content-type") ?? "",
    }
  } catch (cause) {
    throw new Error("API request failed", { cause })
  }
}

function apiMarkup() {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Spotlight API</title>
<style>
*{box-sizing:border-box} :root{color-scheme:dark;--ink:#f4f6fc;--muted:#a2adc1;--line:#303747;--cyan:#62d3ff;--gold:#ffba50;--mint:#70e2bc;--mono:Consolas,"Liberation Mono",monospace}
body{min-height:100vh;margin:0;background:radial-gradient(ellipse at 94% 13%,#16314788,transparent 53%),radial-gradient(ellipse at 0% 0%,#40291a6b,transparent 42%),#0a0e16;color:var(--ink);font:21px system-ui,sans-serif}
main{margin:0 5%;height:88vh;display:flex;flex-direction:column}
header,nav,h2,.bar,.endpoint,button,footer,label,.signal{display:flex;align-items:center;gap:16px}
header{height:110px;flex:none;font-weight:600;border-bottom:1px solid #ffffff20}
svg{flex:none}header svg{color:var(--gold)}header span{font-size:22px}
#title{font-weight:500;color:#dce3ef;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#title:before{content:"/";margin-right:18px;color:#718099}
nav{margin-left:auto;white-space:nowrap;color:#bbcada;font-size:18px;position:relative}
button,input,textarea{font:inherit;border:1px solid #414b60;border-radius:10px;background:#1a2231;color:inherit;padding:12px 18px}
button{cursor:pointer;justify-content:center;font-weight:600}
button:hover{filter:brightness(1.15)}button:disabled{opacity:.65}
:focus-visible{outline:3px solid var(--cyan);outline-offset:2px}
[hidden]{display:none!important}
#menu{position:absolute;right:0;top:58px;z-index:4;padding:8px;background:#171f2e;border:1px solid #434c61;border-radius:15px;box-shadow:0 18px 70px #0009;max-height:62vh;overflow:auto;max-width:860px}
#menu button{width:100%;border:0;justify-content:start;background:none;text-align:left;white-space:normal;overflow-wrap:anywhere}
#menu button:hover,#menu button:focus-visible{background:#2a374c}
h1{font-size:53px;line-height:1.14;letter-spacing:-1.8px;margin:38px 0 10px;overflow-wrap:anywhere}
p{margin:0;color:#b3bdcf;font-size:23px;line-height:1.45;overflow-wrap:anywhere}
h1,p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex:none}
.bar{margin:32px 0 20px;padding:13px 14px 13px 24px;background:linear-gradient(112deg,#1d2635,#151d2a);border:1px solid #3b465a;border-radius:18px;box-shadow:0 12px 45px #0002;gap:22px}
#method{color:var(--mint);background:#163733;border:1px solid #2f6559;letter-spacing:1px;font:bold 22px var(--mono);border-radius:8px;padding:10px 15px}
#method.post{color:var(--gold);background:#392e1f;border-color:#685131}
.endpoint{font: bold 26px var(--mono);overflow:auto;white-space:nowrap;scrollbar-width:thin;gap:0}
#send{margin-left:auto;flex:none;background:var(--gold);color:#171308;font-size:21px;padding:16px 26px;border:0;border-radius:11px;font-weight:700}
section{flex:1;min-height:0;display:grid;grid-template-columns:40% minmax(0,1fr);grid-template-rows:minmax(0,1fr);background:#111722;border:1px solid #333c4d;border-radius:19px;overflow:hidden;box-shadow:0 28px 65px #0004}
article{min-height:0;min-width:0;display:flex;flex-direction:column}
article+article{background:#0e141f;border-left:1px solid var(--line)}
h2{height:78px;flex:none;margin:0;padding:0 30px;font-size:23px;letter-spacing:-.3px;font-weight:600;background:#ffffff03;border-bottom:1px solid var(--line);gap:13px}
h2 svg{color:#8597ad}#status{margin-left:auto;color:var(--mint);font: bold 20px var(--mono)}
#status.bad{color:#ff928f}#time{font:18px var(--mono);color:var(--muted)}
form,#response{overflow:auto;scrollbar-color:#39465a transparent;scrollbar-width:thin;min-height:0}
form{padding:25px 30px}label{font-weight:550;margin:0 0 11px;font-size:20px;overflow-wrap:anywhere}
small{color:var(--muted);font: 16px var(--mono);text-transform:uppercase;letter-spacing:1.2px;margin-left:auto}
input,textarea{background:#0b101a;width:100%;font:21px/1.45 var(--mono);border:1px solid #343e51;border-radius:9px;padding:13px 16px;display:block;margin-bottom:24px;tab-size:2}
form>:last-child{margin-bottom:0}textarea{resize:vertical;font-size:19px;color:#c2e9ff}
footer{max-height:86px;overflow:auto;margin-top:auto;padding:21px 30px;border-top:1px solid #262e3b;font:17px var(--mono);color:var(--muted);overflow-wrap:anywhere}
#response{flex:1;padding:24px 0;counter-reset:line;font:22px/1.65 var(--mono)}
.row{position:relative;padding:1px 22px 1px 79px;white-space:pre-wrap;overflow-wrap:anywhere;color:#bfc9db;transition:background .24s}
.row:before{counter-increment:line;content:counter(line);position:absolute;left:0;width:48px;text-align:right;color:#708096;font-size:18px;line-height:36px}
.key{color:#8bd9ff}.string{color:#93e5c6}.number{color:#ffca7b}.literal{color:#ddaaff}
.row[data-focused]{background:linear-gradient(90deg,#ffb53e35,#ffb53e14);box-shadow:inset 4px 0 var(--gold)}
.row[data-focused]:before{color:var(--gold)}
.empty{height:100%;display:grid;place-content:center;justify-items:center;text-align:center;color:var(--muted);gap:20px;font:21px system-ui}
.signal{gap:5px;height:54px}
.signal i{height:var(--h);width:5px;background:var(--cyan);opacity:.5;border-radius:9px}
.busy i{animation:pulse .6s ease-in-out infinite alternate;animation-delay:var(--d)}
@keyframes pulse{to{height:12px;opacity:1}}
</style>
<main id="app">
<header><svg viewBox="0 0 36 36" width="36" height="36" fill="none" stroke="currentColor" stroke-width="3"><circle cx="18" cy="18" r="16"/><path d="M13 3l9 15M28 6l-9 15M34 18H16M23 33l-9-15M8 30l9-15M2 18h18"/></svg><span>Spotlight</span><div id="title"></div>
<nav><div id="format"></div><button id="picker" data-testid="api-picker" aria-expanded="false" hidden>Operations <svg width="16" height="10" viewBox="0 0 16 10"><path d="M1 1l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2"/></svg></button><div id="menu" hidden></div></nav></header>
<h1></h1><p></p>
<div class="bar"><span id="method" data-testid="api-method"></span><div class="endpoint" id="path" data-testid="api-path"></div>
<button id="send" data-testid="api-send">Send request <svg width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 10L21 3l-7 18-3-8-8-3ZM11 13L21 3"/></svg></button></div>
<section><article><h2><svg width="24" height="24" stroke="currentColor" stroke-width="2" fill="none"><path d="M3 6h18M3 12h12M3 18h15"/></svg>Request</h2><form></form><footer></footer></article>
<article><h2><svg width="26" height="24" stroke="currentColor" stroke-width="2" fill="none"><path d="M10 4C3 4 10 12 2 12c8 0 1 8 8 8M16 4c7 0 0 8 8 8-8 0-1 8-8 8"/></svg>Response<span id="status" data-testid="api-status" role="status"></span><span id="time"></span></h2>
<div id="response" data-testid="api-response"></div></article></section></main></html>`
}
type ApiPlan = ReturnType<typeof prepareApi>
type ApiResult = Awaited<ReturnType<typeof executeApi>>

// This function runs in the recording page. Everything from the spec and response stays text.
function mountApi(plan: ApiPlan) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
  const make = (name: string, text = "", css = "") => {
    const node = document.createElement(name)
    node.textContent = text
    node.className = css
    return node
  }
  const picker = get<HTMLButtonElement>("#picker"),
    menu = get("#menu"),
    send = get<HTMLButtonElement>("#send")
  const form = get<HTMLFormElement>("form"),
    response = get("#response"),
    status = get("#status"),
    time = get("#time")
  get("#title").textContent = plan.title
  document.title = plan.title
  get("#format").textContent = plan.format
  get("footer").textContent = plan.baseUrl
  function message(text: string, busy = false) {
    const box = make("div", "", "empty"),
      wave = make("div", "", busy ? "signal busy" : "signal")
    for (const [i, height] of [6, 12, 20, 12, 31, 52, 24, 14, 32, 21, 10, 6].entries()) {
      const line = make("i")
      line.style.setProperty("--h", height + "px")
      line.style.setProperty("--d", i * -0.13 + "s")
      wave.append(line)
    }
    box.append(wave, make("span", text))
    response.replaceChildren(box)
    status.textContent = time.textContent = ""
  }
  function render(result: ApiResult) {
    status.textContent = [result.status, result.statusText].join(" ").trim()
    status.classList.toggle("bad", result.status >= 400)
    time.textContent = result.elapsed + " ms"
    const fragment = document.createDocumentFragment()
    function row(depth: number, pointer?: string) {
      const line = make("div", "  ".repeat(depth), "row")
      if (pointer !== undefined) line.dataset.testid = "api-field:" + pointer
      fragment.append(line)
      return line
    }
    // Chromium exposes the original numeric spelling, including integers wider than 53 bits.
    class NumericToken {
      constructor(readonly source: string) {}
    }
    function json(value: unknown, pointer = "", depth = 0, key?: string, comma = false) {
      let line = row(depth, pointer)
      if (key !== undefined) line.append(make("span", JSON.stringify(key), "key"), ": ")
      if (value instanceof NumericToken) line.append(make("span", value.source, "number"))
      else if (value !== null && typeof value === "object") {
        const list = Array.isArray(value),
          entries = Object.entries(value)
        line.append(list ? "[" : "{")
        entries.forEach(([name, item], i) =>
          json(
            item,
            pointer + "/" + name.replaceAll("~", "~0").replaceAll("/", "~1"),
            depth + 1,
            list ? undefined : name,
            i < entries.length - 1,
          ),
        )
        if (entries.length) line = row(depth)
        line.append(list ? "]" : "}")
      } else {
        const token = typeof value === "number" ? "number" : typeof value === "string" ? "string" : "literal"
        line.append(make("span", JSON.stringify(value), token))
      }
      if (comma) line.append(",")
    }
    if (!result.text) fragment.append(make("div", "No response body", "empty"))
    else {
      let data: unknown
      if (/json/i.test(result.contentType) || /^\s*[{[]/.test(result.text)) {
        try {
          data = JSON.parse(result.text, (_key: string, item: unknown, context?: { source?: string }) =>
            typeof item === "number" && context?.source ? new NumericToken(context.source) : item,
          )
        } catch {}
      }
      if (data !== undefined) json(data)
      else for (const text of result.text.split("\n")) row(0).append(text)
    }
    response.replaceChildren(fragment)
    response.scrollTop = 0
  }
  function toggle(show: boolean) {
    menu.hidden = !show
    picker.setAttribute("aria-expanded", String(show))
  }
  function select(index: number) {
    toggle(false)
    const op = plan.operations[index]
    get("h1").textContent = op.summary
    get("p").textContent = op.description
    get("p").hidden = !op.description
    get("#method").textContent = op.method
    get("#method").classList.toggle("post", op.method !== "GET")
    message("Ready to send")
    form.replaceChildren()
    function input(id: string, name: string, value: string, kind: string, multi = false) {
      const label = make("label", name)
      const field = multi ? document.createElement("textarea") : document.createElement("input")
      field.id = "input-" + id
      field.dataset.testid = "api-" + field.id
      label.setAttribute("for", field.id)
      label.append(make("small", kind))
      field.setAttribute("aria-label", name)
      field.spellcheck = false
      field.value = value
      if (field instanceof HTMLTextAreaElement)
        field.rows = Math.min(10, Math.max(1, value.split("\n").length))
      form.append(label, field)
      return field
    }
    const inputs = op.fields.map((f, i) => input(String(i), f.name, f.value, f.kind))
    const body = op.body === undefined ? undefined : input("body", "Body", op.body, "", true)
    const graphql =
      op.graphql === undefined ? undefined : input("graphql", "Query", op.graphql, "GraphQL", true)
    const variables = graphql
      ? input("variables", "Variables", op.variables ?? "{}", "JSON", true)
      : undefined
    if (!form.childElementCount) form.append(make("p", "No parameters required."))
    form.onsubmit = (e) => e.preventDefault()
    function update() {
      let path = op.path
      const query = new URLSearchParams()
      op.fields.forEach((field, i) => {
        const value = inputs[i].value
        if (field.kind === "path" && value)
          path = path.replaceAll("{" + field.name + "}", encodeURIComponent(value))
        if (field.kind === "query" && value) query.set(field.name, value)
      })
      const endpoint = get("#path")
      const url = new URL(path, "https://spotlight.invalid")
      for (const [key, value] of query) url.searchParams.set(key, value)
      endpoint.textContent = path.split("?")[0] + url.search
      endpoint.scrollLeft = endpoint.scrollWidth
      if (status.textContent) message("Ready to send")
    }
    form.oninput = update
    update()
    send.onclick = async () => {
      toggle(false)
      picker.disabled = send.disabled = true
      form.inert = true
      response.dataset.state = "pending"
      message("Sending request…", true)
      try {
        const edits: ApiEdits = {
          values: inputs.map((input) => input.value),
          body: body?.value,
          graphql: graphql?.value,
          variables: variables?.value,
        }
        const res = await fetch("/send", { method: "POST", body: JSON.stringify({ index, edits }) })
        if (!res.ok) throw Error(await res.text())
        render(await res.json())
        response.dataset.state = "done"
      } catch (error) {
        message(error instanceof Error ? error.message : "Request failed")
        response.dataset.state = "error"
      } finally {
        picker.disabled = send.disabled = false
        form.inert = false
      }
    }
  }
  picker.hidden = plan.operations.length < 2
  picker.onclick = () => toggle(menu.hidden)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") toggle(false)
  })
  plan.operations.forEach((op, index) => {
    const button = make("button", op.method + "  " + op.summary)
    button.dataset.testid = "api-op-" + index
    button.onclick = () => select(index)
    menu.append(button)
  })
  select(0)
}

async function openApiView(page: import("playwright-core").Page, plan: ApiPlan) {
  const url = "https://spotlight.invalid/"
  let pending = 0,
    completed = 0,
    failure: unknown
  // A page-local route keeps the editor private. No listening port or CORS setup.
  await page.route("**/*", async (route) => {
    const request = route.request()
    if (request.url() === url && request.method() === "GET")
      return route.fulfill({ contentType: "text/html", body: apiMarkup() })
    if (request.url() !== url + "send" || request.method() !== "POST") return route.abort()
    pending++
    try {
      const { index, edits } = request.postDataJSON()
      const result = await executeApi(plan.baseUrl, plan.operations[index], edits)
      await route.fulfill({ json: result })
      completed++
    } catch (error) {
      failure = error
      await route
        .fulfill({ status: 400, body: error instanceof Error ? error.message : "API request failed" })
        .catch(() => {})
    } finally {
      pending--
    }
  })
  await page.goto(url)
  await page.evaluate(mountApi, plan)
  return () => {
    if (failure) throw failure
    if (pending) throw Error("API request still pending. Await api.send().")
    if (!completed) throw Error("No request reached the configured API. Use api.send().")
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
  request(operation?: string): Promise<void>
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
        action = (d) => d.request(arg === "first" ? undefined : arg)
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

function playwrightDriver(page: any, helpers: Awaited<ReturnType<typeof controls>>, plan?: ApiPlan): Driver {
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
      if (!plan) throw Error("API controls require an openapi or api target")
      const matches =
        operation === undefined
          ? [plan.operations[0]]
          : plan.operations.filter((op) => [op.id, op.path, op.method + " " + op.path].includes(operation))
      if (!matches.length) throw Error("Unknown API operation: " + operation)
      if (matches.length !== 1) throw Error("Ambiguous API operation, select by ID: " + operation)
      if (plan.operations.length > 1) {
        await helpers.click(page.getByTestId("api-picker"))
        await helpers.click(page.getByTestId("api-op-" + plan.operations.indexOf(matches[0])))
      } else await helpers.move(page.getByTestId("api-path"))
    },
    send: async () => {
      const response = page.getByTestId("api-response")
      await helpers.click(page.getByTestId("api-send"))
      await page
        .locator('[data-testid="api-response"]:is([data-state="done"],[data-state="error"])')
        .waitFor()
      if ((await response.getAttribute("data-state")) === "error") throw Error(await response.innerText())
    },
  }
}

export type ScreenshotOptions = { path?: string; fullPage?: boolean; overlays?: boolean }
type TextMatch = string | RegExp
type MatchOptions = { exact?: boolean }
export interface DemoFrame {
  frameLocator(css: string): DemoFrame
  locator(css: string): DemoLocator
  getByRole(role: string, options?: MatchOptions & { name?: TextMatch }): DemoLocator
  getByText(text: TextMatch, options?: MatchOptions): DemoLocator
  getByLabel(text: TextMatch, options?: MatchOptions): DemoLocator
  getByPlaceholder(text: TextMatch, options?: MatchOptions): DemoLocator
  getByTestId(id: TextMatch): DemoLocator
}
interface Queries extends DemoFrame {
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
export type CaptionOptions = { placement?: "top" | "bottom" }
export interface DemoContext {
  page: DemoPage
  capture: {
    zoom(target: DemoLocator | ZoomRect, options?: ZoomOptions): Promise<void>
    resetZoom(): Promise<void>
    caption(text: string, options?: CaptionOptions): Promise<void>
    wait(ms: number): Promise<void>
    screenshot(path: string, options?: Omit<ScreenshotOptions, "path">): Promise<Uint8Array>
  }
  api: DemoApi
  /** @deprecated Use api instead. */
  scalar: Pick<DemoApi, "request" | "send">
}
export interface DemoApi {
  request(operation?: string): Promise<void>
  send(): Promise<void>
  field(pointer: string): DemoLocator
  focus(pointer?: string): Promise<void>
}
/** Browser size in CSS pixels. mobile enables phone emulation: the viewport meta tag, touch input and taps. */
export type Viewport = { width: number; height: number; deviceScaleFactor?: number; mobile?: boolean }

// record() calls this during top-level await. Use local values and hoisted functions here
// because later module constants are still uninitialized.
function validateViewport(value: unknown): Required<Viewport> {
  if (value === undefined) return { width: 1440, height: 1080, deviceScaleFactor: 1, mobile: false }
  if (!apiObject(value)) throw TypeError("viewport must be an object with width and height")
  const options = ["width", "height", "deviceScaleFactor", "mobile"]
  const extra = Object.keys(value).find((key) => !options.includes(key))
  if (extra !== undefined) throw TypeError("Unknown viewport option: " + extra)
  const { width, height, deviceScaleFactor = 1, mobile = false } = value
  const [minPixels, maxPixels, maxScale] = [240, 3840, 4]
  function pixels(name: string, size: unknown) {
    if (typeof size !== "number" || !Number.isInteger(size) || size < minPixels || size > maxPixels || size % 2)
      throw RangeError(`viewport.${name} must be an even integer from ${minPixels} to ${maxPixels} CSS pixels`)
    return size
  }
  if (typeof deviceScaleFactor !== "number" || !(deviceScaleFactor >= 1 && deviceScaleFactor <= maxScale))
    throw RangeError(`viewport.deviceScaleFactor must be a number from 1 to ${maxScale}`)
  if (typeof mobile !== "boolean") throw TypeError("viewport.mobile must be true or false")
  return { width: pixels("width", width), height: pixels("height", height), deviceScaleFactor, mobile }
}

export type Demo = { video?: boolean; dispose?(): void | Promise<void> } & (
  | ((
      | { url: string; interactive?: boolean; viewport?: Viewport; openapi?: never; api?: never }
      | { openapi: object; url?: never; api?: never; viewport?: never }
      | { api: ApiConfig; openapi?: never; url?: never; viewport?: never }
    ) & {
      terminal?: never
      run(context: DemoContext): Promise<void>
    })
  | {
      terminal: TerminalConfig
      url?: never
      viewport?: never
      openapi?: never
      api?: never
      run(context: DemoContext & { terminal: DemoTerminal }): Promise<void>
    }
)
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
      style: overlays ? undefined : "[data-spotlight-overlay]{--spotlight-visibility:hidden!important}",
    })
    if (out) {
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, bytes, { flag: "wx" })
      console.log(out)
    }
    return bytes
  }
  function selectors(scope: any): DemoFrame {
    return {
      frameLocator: (css) => selectors(scope.frameLocator("css=" + css)),
      locator: (css) => wrap(scope.locator("css=" + css)),
      getByRole: (role, options) => wrap(scope.getByRole(role, options)),
      getByText: (text, options) => wrap(scope.getByText(text, options)),
      getByLabel: (label, options) => wrap(scope.getByLabel(label, options)),
      getByPlaceholder: (text, options) => wrap(scope.getByPlaceholder(text, options)),
      getByTestId: (id) => wrap(scope.getByTestId(id)),
    }
  }
  function queries(scope: any): Queries {
    return { ...selectors(scope), screenshot: (options) => shot(scope, options) }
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
  function requireApi() {
    if (!api) throw Error("API controls require an openapi or api target")
  }
  const apiControls: DemoApi = {
    async request(operation) {
      requireApi()
      await driver.request(operation)
    },
    async send() {
      requireApi()
      await driver.send()
    },
    field(pointer) {
      requireApi()
      return wrap(browserPage.getByTestId("api-field:" + pointer))
    },
    async focus(pointer) {
      requireApi()
      await browserPage
        .locator("[data-focused]")
        .evaluateAll((rows: HTMLElement[]) => rows.forEach((row) => delete row.dataset.focused))
      if (pointer === undefined) return
      const field = browserPage.getByTestId("api-field:" + pointer)
      if (!(await field.count())) throw Error("No response field at JSON Pointer: " + pointer)
      await field.evaluate(async (row: HTMLElement) => {
        const panel = row.parentElement!
        const start = panel.scrollTop
        const distance =
          row.getBoundingClientRect().top -
          panel.getBoundingClientRect().top +
          (row.clientHeight - panel.clientHeight) / 2
        const began = performance.now()
        await new Promise<void>((resolve) => {
          function frame(now: number) {
            const progress = Math.min(1, Math.max(0, (now - began) / 360))
            panel.scrollTop = start + (distance * (1 - Math.cos(progress * Math.PI))) / 2
            if (progress < 1) requestAnimationFrame(frame)
            else resolve()
          }
          requestAnimationFrame(frame)
        })
        row.dataset.focused = "true"
      })
      await h.wait(260)
    },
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
      ...camera(browserPage, handles),
      caption: h.caption,
      wait: h.wait,
      screenshot: (path, options) => shot(browserPage, { ...options, path }),
    },
    api: apiControls,
    scalar: {
      request: (operation) => apiControls.request(operation === "first" ? undefined : operation),
      send: apiControls.send,
    },
  }
}

export type ZoomOptions = { scale?: number; duration?: number; dim?: number; padding?: number }
type ZoomRect = { x: number; y: number; width: number; height: number }

// The browser adapter is loaded dynamically, like the handles in controls().
function camera(page: any, handles: WeakMap<DemoLocator, any>) {
  const resetZoom = async () => {
    await page.evaluate(() => (window as Window & { demoResetZoom?: () => Promise<void> }).demoResetZoom?.())
  }

  async function zoom(target: DemoLocator | ZoomRect, options: ZoomOptions = {}) {
    const { scale = 2.5, duration = 550, dim = 0.48, padding = 12 } = options
    if (
      ![scale, duration, dim, padding].every(Number.isFinite) ||
      scale < 1 ||
      duration < 0 ||
      dim < 0 ||
      dim > 1 ||
      padding < 0
    )
      throw RangeError("Zoom requires scale >= 1, nonnegative duration and padding, and dim between 0 and 1")

    await resetZoom()
    let rect: ZoomRect
    if ("x" in target) {
      rect = target
    } else {
      const element = handles.get(target)
      if (!element) throw TypeError("Zoom target must belong to this page")
      await element.scrollIntoViewIfNeeded()
      rect = await element.boundingBox()
    }
    if (
      !rect ||
      ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
      rect.width <= 0 ||
      rect.height <= 0
    )
      throw RangeError("Zoom requires a visible target or finite rectangle with positive width and height")

    await page.evaluate(
      ({ rect, scale, duration, dim, padding }: Required<ZoomOptions> & { rect: ZoomRect }) => {
        // Top-layer dialogs escape transforms on the document root.
        const surface = Array.from(document.querySelectorAll(":modal")).pop() ?? document.documentElement
        const bounds = surface.getBoundingClientRect()
        const origin = getComputedStyle(surface).transformOrigin.split(" ").map(parseFloat)
        const ox = bounds.left + (origin[0] ?? 0),
          oy = bounds.top + (origin[1] ?? 0)
        const cx = rect.x + rect.width / 2,
          cy = rect.y + rect.height / 2
        const w = rect.width + padding * 2,
          h = rect.height + padding * 2
        const factor = Math.max(1, Math.min(scale, innerWidth / w, innerHeight / h))
        // Keep the viewport filled when the focus is near an edge.
        const pan = (center: number, size: number) =>
          Math.max(size * (1 - factor), Math.min(0, size / 2 - center * factor))
        const dx = pan(cx, innerWidth),
          dy = pan(cy, innerHeight)
        const shade = document.createElement("div")
        shade.popover = "manual"
        shade.setAttribute("aria-hidden", "true")
        shade.style.cssText =
          "all:initial;position:fixed;inset:auto;margin:0;pointer-events:none;border-radius:8px"
        document.documentElement.append(shade)
        shade.showPopover()
        const cues = document.querySelector<HTMLElement>("[data-spotlight-overlay]:popover-open")
        cues?.hidePopover()
        cues?.showPopover()

        // Cancelling these animations restores the application's own styles.
        const timing: KeyframeAnimationOptions = {
          duration: duration || 1,
          easing: "ease-in-out",
          fill: "both",
        }
        const frame = (s: number, x: number, y: number, alpha: number) => ({
          left: (rect.x - padding) * s + x + "px",
          top: (rect.y - padding) * s + y + "px",
          width: w * s + "px",
          height: h * s + "px",
          boxShadow: "0 0 0 200vmax rgba(0,0,0," + alpha + ")",
        })
        const motion = surface.animate(
          [
            { scale: "1", translate: "0px 0px" },
            {
              scale: String(factor),
              translate: dx + (factor - 1) * ox + "px " + (dy + (factor - 1) * oy) + "px",
            },
          ],
          timing,
        )
        const light = shade.animate([frame(1, 0, 0, 0), frame(factor, dx, dy, dim)], timing)
        const effects = [motion, light]
        const state = window as Window & { demoResetZoom?: () => Promise<void> }
        state.demoResetZoom = async () => {
          delete state.demoResetZoom
          if (duration && surface.isConnected) {
            for (const effect of effects) effect.reverse()
            await Promise.all(effects.map((effect) => effect.finished))
          }
          for (const effect of effects) effect.cancel()
          shade.remove()
        }
        if (!duration) for (const effect of effects) effect.finish()
        return Promise.all(effects.map((effect) => effect.finished)).then(() => undefined)
      },
      { rect, scale, duration, dim, padding },
    )
  }
  return { zoom, resetZoom }
}

export interface TerminalConfig {
  command: string[]
  cwd?: string
  env?: Record<string, string>
  title?: string
}

export interface DemoTerminal {
  type(text: string): Promise<void>
  press(key: string): Promise<void>
  run(command: string): Promise<void>
  waitFor(text: string | RegExp, timeout?: number): Promise<void>
  text(): Promise<string>
  rows(first: number, last: number): { x: number; y: number; width: number; height: number }
}

function validateTerminal(config: TerminalConfig) {
  const valid = (value: unknown) => typeof value === "string" && !value.includes("\0")
  if (!Array.isArray(config?.command) || !config.command[0] || !config.command.every(valid))
    throw TypeError("terminal.command must be a non-empty array of strings starting with an executable")
  if (config.cwd !== undefined && (!valid(config.cwd) || !config.cwd))
    throw TypeError("terminal.cwd must be a non-empty path")
  if (config.title !== undefined && !valid(config.title)) throw TypeError("terminal.title must be text")
  const env = config.env
  if (
    env !== undefined &&
    (!env ||
      typeof env !== "object" ||
      Array.isArray(env) ||
      Object.entries(env).some(([k, v]) => !k || k.includes("=") || !valid(k) || !valid(v)))
  )
    throw TypeError("terminal.env must map environment variable names to strings")
}

// Playwright is loaded dynamically from disk in the standalone recorder.
async function openTerminal(
  page: any,
  helpers: Awaited<ReturnType<typeof controls>>,
  config: TerminalConfig,
  js: string,
  css: string,
): Promise<{ terminal: DemoTerminal; close(): Promise<void> }> {
  validateTerminal(config)
  const html = `<!doctype html><meta charset="utf-8"><title>Terminal</title>
    <style>
      body { margin:0; height:100vh; display:grid; place-items:center;
        background:radial-gradient(ellipse at 65% 0%,#563915,transparent 52%),radial-gradient(ellipse at 0% 100%,#10364b,transparent 50%),#0d0f15; color:#e3e9f4 }
      main { background:#0d1017; border:1px solid #ffffff30; border-radius:16px;
        box-shadow:0 28px 60px #0007; overflow:hidden }
      header { color:${amber};background:#191d28; padding:14px; text-align:center; position:relative;
        font:600 16px/22px system-ui; max-width:960px; margin:auto; white-space:nowrap;
        overflow:hidden; text-overflow:ellipsis }
      header::before { content:""; position:absolute; left:22px; top:20px; width:11px; height:11px;
        background:#f78986; border-radius:50%; box-shadow:19px 0 ${amber},38px 0 ${cyan} }
      section { padding:20px 24px }
    </style>
    <main data-testid="terminal"><header></header><section aria-label="Terminal session"></section></main>`
  await page.goto("data:text/html;charset=utf-8," + encodeURIComponent(html))
  await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: js })
  await page.locator("header").evaluate(
    (el: HTMLElement, title: string) => {
      el.textContent = title
      document.title = title
    },
    config.title || basename(config.command[0]!),
  )

  // Only this document's private handle can exchange bytes. No page-wide host binding survives navigation.
  const screen = await page.evaluateHandle(`(() => {
    const term = new Terminal({
      cols: 94, rows: 22, fontSize: 19, lineHeight: 1.13, fontFamily: 'Consolas, monospace',
      cursorStyle: 'bar', cursorWidth: 3, screenReaderMode: true,
      theme: { background:'#0d1017', foreground:'#e3e9f4', cursor:'${amber}',
        green:'#76ebc6', blue:'#82b7ff', cyan:'${cyan}', red:'#ff858c', yellow:'${amber}' }
    })
    term.open(document.querySelector('section'))
    term.focus()
    const input = new ReadableStream({
      start(controller) { term.onData(data => controller.enqueue(data)) }
    }).getReader()
    const { x, y, width, height } = document.querySelector('.xterm-screen').getBoundingClientRect()
    return {
      layout: { x, y, width, height, rows: term.rows, cols: term.cols },
      read: () => input.read(),
      write: data => new Promise(done => term.write(data, () => done())),
      focus: () => term.focus(),
      text: () => {
        const buffer = term.buffer.active
        return Array.from({length: term.rows}, (_, i) =>
          buffer.getLine(buffer.viewportY + i)?.translateToString(true) ?? '').join('\\n').trimEnd()
      },
      dispose: () => { input.cancel(); term.dispose() }
    }
  })()`)
  interface Screen {
    layout: ReturnType<DemoTerminal["rows"]> & { rows: number; cols: number }
    read(): Promise<ReadableStreamReadResult<string>>
    write(data: string): Promise<void>
    focus(): void
    text(): string
    dispose(): void
  }
  const layout: Screen["layout"] = await screen.evaluate((s: Screen) => s.layout)
  const decoder = new TextDecoder()
  let pending = Promise.resolve()
  let failure: unknown
  const fail = (error: unknown) => {
    failure ??= error
  }
  const child = Bun.spawn(config.command, {
    cwd: config.cwd,
    env: { ...process.env, TERM: "xterm-256color", ...config.env },
    terminal: {
      cols: layout.cols,
      rows: layout.rows,
      data(_, bytes) {
        const chunk = decoder.decode(bytes, { stream: true })
        if (chunk)
          pending = pending
            .then(() => screen.evaluate((s: Screen, data: string) => s.write(data), chunk))
            .catch(fail)
      },
    },
  })
  const pty = child.terminal!
  async function relayInput() {
    while (!pty.closed) {
      const { done, value } = await screen.evaluate((s: Screen) => s.read())
      if (done || pty.closed) return
      pty.write(value)
    }
  }
  const input = relayInput().catch(fail)
  async function focus() {
    if (failure) throw failure
    if (pty.closed || child.exitCode !== null) throw Error("Terminal process exited")
    await screen.evaluate((s: Screen) => s.focus())
  }
  async function text(): Promise<string> {
    await pending
    if (failure) throw failure
    return screen.evaluate((s: Screen) => s.text())
  }
  const terminal: DemoTerminal = {
    async type(value) {
      await focus()
      await helpers.type(value)
    },
    async press(key) {
      await focus()
      await helpers.press(key)
    },
    async run(command) {
      await terminal.type(command)
      await terminal.press("Enter")
    },
    text,
    async waitFor(pattern, timeout = 12000) {
      if (typeof pattern !== "string" && !(pattern instanceof RegExp))
        throw TypeError("terminal.waitFor expects text or a regular expression")
      if (!Number.isFinite(timeout) || timeout < 0) throw RangeError("Invalid terminal timeout")
      const deadline = performance.now() + timeout
      const match = typeof pattern === "string" ? pattern : new RegExp(pattern)
      for (;;) {
        const visible = await text()
        if (typeof match === "string" ? visible.includes(match) : match.test(visible)) return
        if (performance.now() >= deadline) throw Error("Timed out waiting for terminal output: " + pattern)
        await Bun.sleep(40)
      }
    },
    rows(first, last) {
      const { x, y, width, height, rows } = layout
      if (!Number.isInteger(first) || !Number.isInteger(last) || first < 1 || last < first || last > rows)
        throw RangeError("Expected inclusive terminal rows from 1 to " + rows)
      return { x, y: y + ((first - 1) * height) / rows, width, height: ((last - first + 1) * height) / rows }
    },
  }
  return {
    terminal,
    async close() {
      if (child.exitCode === null) child.kill("SIGKILL")
      pty.close()
      await child.exited
      await pending
      await screen.evaluate((s: Screen) => s.dispose()).catch(fail)
      await input
      await screen.dispose()
    },
  }
}

// Playwright is loaded dynamically from disk in the standalone recorder.
async function interactiveLogin(page: any, touch: boolean): Promise<void> {
  const path = "/" + crypto.randomUUID() + "/"
  const viewer = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Spotlight · Sign in</title>
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link rel="icon" href="light.jpg" type="image/jpeg">
  <style>
    *{box-sizing:border-box}
    body{margin:0;display:grid;height:100dvh;grid-template-rows:auto minmax(0,1fr);background:#0d0f15;color:#f9fafb;font:16px system-ui}
    header{display:flex;align-items:center;gap:18px;padding:12px 3vw;border-bottom:1px solid #343943}
    strong{display:flex;align-items:center;gap:8px;font-size:21px;color:${amber}}
    strong img{width:54px;height:54px;border-radius:50%}
    output{color:${cyan};overflow-wrap:anywhere;font-size:15px}
    small{color:#f3f4fa;display:block;margin-bottom:3px;font-size:15px}
    button{margin-left:auto;padding:11px 21px;border:0;border-radius:8px;background:${amber};color:#0d0f15;font:600 16px system-ui;cursor:pointer}
    button:disabled{opacity:.5;cursor:wait}
    button:focus-visible{outline:3px solid ${cyan};outline-offset:3px}
    main{min-height:0;display:grid;place-items:center;grid-template-rows:minmax(0,1fr);padding:16px}
    #screen{display:block;max-width:100%;max-height:100%;outline:1px solid #414958;box-shadow:0 10px 40px #0007}
    #screen:focus{outline-color:${cyan}}
    @media(max-width:680px){header{flex-wrap:wrap;gap:6px}header div{order:3;width:100%}strong img{width:40px;height:40px}}
  </style>
  <header><strong><img src="dark.jpg" alt="">Spotlight</strong>
    <div><small>Recording paused</small><output>Sign in, then select Resume.</output></div>
    <button data-testid="resume" disabled>Resume</button></header>
  <main><img id="screen" tabindex="0" draggable="false" data-testid="screen" alt="Sign in here. Press Escape to focus Resume."></main>
  <script>
    const image = document.querySelector("#screen"), resume = document.querySelector("button")
    const statusLine = document.querySelector("output")
    let queue = Promise.resolve(), finished = false
    function finish(message) {
      finished = true
      URL.revokeObjectURL(image.src)
      document.body.textContent = message
    }
    async function frame() {
      try {
        const response = await fetch("frame")
        if (!response.ok) throw Error()
        const data = await response.blob()
        if (finished) return
        URL.revokeObjectURL(image.src)
        image.src = URL.createObjectURL(data)
        statusLine.textContent = "Sign in at " + response.headers.get("X-Site") + ", then select Resume."
        resume.disabled = false
        setTimeout(frame, 180)
      } catch { if (!finished) finish("Viewer disconnected. Refresh to reconnect.") }
    }
    function send(event) {
      queue = queue.then(async () => {
        const response = await fetch("input", {method:"POST", headers:{"Content-Type":"application/json"},
          body:JSON.stringify(event)})
        if (!response.ok) throw Error()
        if (event.type === "resume") finish("Resumed. You can close this tab.")
      }).catch(() => finish("Input failed. Refresh to reconnect."))
    }
    const point = e => ({x:e.offsetX * image.naturalWidth / image.width, y:e.offsetY * image.naturalHeight / image.height})
    image.onclick = e => { image.focus(); send({type:"click", ...point(e)}) }
    image.onwheel = e => { e.preventDefault(); send({type:"wheel", ...point(e), dx:e.deltaX, dy:e.deltaY}) }
    image.onpaste = e => { e.preventDefault(); send({type:"text", value:e.clipboardData.getData("text/plain")}) }
    image.onkeydown = e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") return
      e.preventDefault()
      if (e.key === "Escape") return resume.focus()
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === "a") send({type:"key", value:"ControlOrMeta+a"})
      } else if (e.key.length === 1) send({type:"text", value:e.key})
      else if (["Tab","Enter","Backspace","Delete","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key))
        send({type:"key", value:e.shiftKey && e.key === "Tab" ? "Shift+Tab" : e.key})
    }
    resume.onclick = () => { finished = true; resume.disabled = true; send({type:"resume"}) }
    image.focus()
    frame()
  </script></html>`
  const done = Promise.withResolvers<void>()
  const closed = () => done.reject(Error("Login page closed before Resume"))
  page.once("close", closed)
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    maxRequestBodySize: 65536,
    async fetch(request, host) {
      const route = new URL(request.url).pathname
      if (request.headers.get("host") !== host.url.host || !route.startsWith(path))
        return new Response(null, { status: 404 })
      const headers = {
        "Cache-Control": "no-store",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy":
          "default-src 'none'; frame-ancestors 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' blob:; connect-src 'self'",
      }
      try {
        if (request.method === "GET" && route === path)
          return new Response(viewer, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } })
        if (request.method === "GET" && (route === path + "light.jpg" || route === path + "dark.jpg"))
          return new Response(Bun.file(route === path + "light.jpg" ? lightLogo : darkLogo), {
            headers: { ...headers, "Content-Type": "image/jpeg" },
          })
        if (request.method === "GET" && route === path + "frame")
          // CSS-scale frames keep viewer coordinates in CSS pixels at any device scale factor.
          return new Response(await page.screenshot({ type: "jpeg", quality: 80, scale: "css" }), {
            headers: { ...headers, "Content-Type": "image/jpeg", "X-Site": new URL(page.url()).origin },
          })
        if (request.method !== "POST" || route !== path + "input") return new Response(null, { status: 404 })
        if (request.headers.get("origin") !== host.url.origin) return new Response(null, { status: 403 })
        const { type, value, x, y, dx, dy } = await request.json()
        if (type === "resume") done.resolve()
        else if (type === "text" && typeof value === "string") await page.keyboard.insertText(value)
        else if (type === "key" && typeof value === "string") await page.keyboard.press(value)
        else if (type === "click" && [x, y].every(Number.isFinite))
          await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
        else if (type === "wheel" && [x, y, dx, dy].every(Number.isFinite)) {
          await page.mouse.move(x, y)
          await page.mouse.wheel(dx, dy)
        } else return new Response(null, { status: 400 })
        return new Response(null, { status: 204 })
      } catch {
        // Playwright diagnostics can include sensitive input.
        return new Response(null, { status: 400 })
      }
    },
  })
  try {
    console.log(
      accent("Open this private link to sign in, then select Resume:", amber),
      accent(server.url.origin + path, cyan),
    )
    await done.promise
  } finally {
    page.off("close", closed)
    await server.stop()
  }
}

async function selfUpdate(args: string[]): Promise<void> {
  const local = args.length === 3 && args[0] === "--from-dir" && !!args[1] && args[2] === "--reinstall"
  const checking = args.length === 1 && args[0] === "--check"
  if (!local && !checking && args.length)
    throw Error("Usage: spotlight self-update [--check | --from-dir PATH --reinstall]")
  if (!bundled)
    throw Error(
      "Self-update requires the standalone executable. Update the source with your package manager.",
    )

  const windows = process.platform === "win32"
  const platform = (windows ? "windows" : process.platform) + "-" + process.arch
  if (!["linux-x64", "windows-x64", "darwin-x64", "darwin-arm64"].includes(platform))
    throw Error("No release for " + platform)
  const name = "spotlight-" + platform + (windows ? ".exe" : "")
  const project = "flying-dice/spotlight"
  const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
  async function download(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(300000) })
    if (!response.ok) throw Error(`Cannot download ${url} (HTTP ${response.status})`)
    return response
  }
  function validateVersion(value: string) {
    if (!stable.test(value)) throw Error("Expected a stable release version")
    if (Bun.semver.order(value, VERSION) < 0) throw Error(`Refusing to downgrade from ${VERSION} to ${value}`)
  }

  let latest: string | undefined
  if (!local) {
    const metadata: unknown = await (
      await download(`https://api.github.com/repos/${project}/releases/latest`)
    ).json()
    if (
      !metadata ||
      typeof metadata !== "object" ||
      !("tag_name" in metadata) ||
      typeof metadata.tag_name !== "string" ||
      !metadata.tag_name.startsWith("v")
    )
      throw Error("Expected a GitHub release tagged vMAJOR.MINOR.PATCH")
    latest = metadata.tag_name.slice(1)
    validateVersion(latest)
    console.log(`Installed ${VERSION}, latest stable ${latest}`)
    if (checking || latest === VERSION) return
  }

  const url = `https://github.com/${project}/releases/download/v${latest}/${name}`
  const checksum = local ? Bun.file(join(args[1], name + ".sha256")) : await download(url + ".sha256")
  const expected = (await checksum.text()).trim().split(/\s+/)[0].toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(expected)) throw Error("Invalid SHA-256 checksum for " + name)

  const { realpathSync, renameSync } = await import("node:fs")
  const installed = realpathSync(process.execPath)
  const stage = mkdtempSync(join(dirname(installed), ".spotlight-update-"))
  const candidate = join(stage, name)
  try {
    if (local) copyFileSync(join(args[1], name), candidate)
    else await Bun.write(candidate, await download(url))
    const hash = new Bun.CryptoHasher("sha256")
    for await (const chunk of Bun.file(candidate).stream()) hash.update(chunk)
    if (hash.digest("hex") !== expected) throw Error("SHA-256 checksum mismatch for " + name)
    if (!windows) chmodSync(candidate, 0o755)
    const probe = Bun.spawnSync([candidate, "--version"], { timeout: 30000 })
    if (!probe.success) throw Error("Verified release failed to start")
    const version = probe.stdout.toString().trim()
    validateVersion(version)
    if (latest && version !== latest) throw Error("Executable version does not match release " + latest)

    // Windows locks the running image. Keep one previous version and restore it if promotion fails.
    const backup = installed + ".previous"
    if (windows) renameSync(installed, backup)
    try {
      renameSync(candidate, installed)
    } catch (error) {
      if (windows) renameSync(backup, installed)
      throw error
    }
    console.log("Installed spotlight " + version)
  } finally {
    rmSync(stage, { recursive: true, force: true })
  }
}
