import { test, expect, afterAll } from "bun:test"
import { mkdtempSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
const scratch = mkdtempSync(join(tmpdir(), "recording-tests-"))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))
const cli = process.env.DEMOSCRIPT || join(import.meta.dir, "demoscript.ts")
async function run(...args: string[]) {
  const p = Bun.spawn([cli, ...args], { cwd: scratch, stderr: "pipe", stdout: "ignore" })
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
