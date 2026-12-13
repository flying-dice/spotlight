import { test, expect, afterAll } from "bun:test"
import { mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
const scratch = mkdtempSync(join(tmpdir(), "recording-tests-"))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
const launch = process.env.DEMOSCRIPT
  ? [process.env.DEMOSCRIPT]
  : [process.execPath, join(import.meta.dir, "demoscript.ts")]
async function run(...args: string[]) {
  const p = Bun.spawn([...launch, ...args], { cwd: scratch, stderr: "pipe", stdout: "ignore" })
  const error = await new Response(p.stderr).text()
  return { status: await p.exited, error }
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
      const file = Bun.file(path)
      expect(file.size).toBeGreaterThan(10000)
      if (name === "books") expect(await Bun.file(join(scratch, "books.png")).size).toBeGreaterThan(1000)
      expect(await file.slice(0, 4).bytes()).toEqual(new Uint8Array([26, 69, 223, 163]))
    },
    60000,
  )
}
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
  for (const term of [
    "install-skill",
    "caption",
    "openapi",
    "scalar.request",
    "screenshot",
    "getByRole",
    "capture.zoom",
    "terminal.run",
  ])
    expect(help).toContain(term)
  const expected = await Bun.file(join(import.meta.dir, "skills/demoscript/SKILL.md")).text()
  for (const [tool, dir] of [
    ["codex", ".agents"],
    ["claude", ".claude"],
    ["gemini", ".gemini"],
    ["copilot", ".copilot"],
  ]) {
    const path = join(scratch, dir, "skills/demoscript/SKILL.md")
    const args = ["install-skill", tool]
    expect(invoke(...args, "--dry-run").stdout.toString()).toContain(path)
    expect(existsSync(path)).toBe(false)
    expect(invoke(...args).exitCode).toBe(0)
    expect(await Bun.file(path).text()).toBe(expected)
    expect(invoke(...args).exitCode).toBe(0)
  }
  const args = ["install-skill", "copilot", "--project"]
  const path = join(scratch, ".github/skills/demoscript/SKILL.md")
  expect(invoke(...args).exitCode).toBe(0)
  await Bun.write(path, "edited")
  expect(invoke(...args).exitCode).not.toBe(0)
  expect(await Bun.file(path).text()).toBe("edited")
  expect(invoke(...args, "--force").exitCode).toBe(0)
  expect(await Bun.file(path).text()).toBe(expected)
  expect(invoke("install-skill", "--dir", "custom").exitCode).toBe(0)
  expect(await Bun.file(join(scratch, "custom/demoscript/SKILL.md")).text()).toBe(expected)
  expect(invoke("install-skill", "unknown").exitCode).not.toBe(0)
  const fs = await import("node:fs")
  fs.unlinkSync(path)
  fs.symlinkSync(join(scratch, "custom/demoscript"), path, process.platform === "win32" ? "junction" : "dir")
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
  const dimensions = async (name: string) => {
    const data = Buffer.from(await Bun.file(join(scratch, "recordings", name + ".png")).arrayBuffer())
    expect(data.readUInt32BE(0)).toBe(0x89504e47)
    return [data.readUInt32BE(16), data.readUInt32BE(20)]
  }
  expect(await dimensions("shots/view")).toEqual([1280, 720])
  expect((await dimensions("full"))[1]).toBeGreaterThan(720)
  expect((await dimensions("field"))[0]).toBeLessThan(1280)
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
