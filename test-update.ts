import assert from "node:assert/strict"
import { copyFileSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

const release = resolve(Bun.argv[2] ?? "dist")
const version = (await Bun.file("package.json").json()).version
const windows = process.platform === "win32"
const suffix = windows ? ".exe" : ""
const asset = `demoscript-${windows ? "windows" : process.platform}-${process.arch}${suffix}`
const work = mkdtempSync(join(tmpdir(), "demoscript update & "))
const installed = join(work, "demoscript" + suffix)
const run = (...args: string[]) => Bun.spawnSync([installed, ...args], { timeout: 120000 })
function checkVersion() {
  const result = run("--version")
  assert.equal(result.exitCode, 0, result.stderr.toString())
  assert.equal(result.stdout.toString().trim(), version)
}
try {
  copyFileSync(join(release, asset), installed)
  checkVersion()
  const original = statSync(installed, { bigint: true }).ino
  copyFileSync(installed, join(work, asset))
  writeFileSync(join(work, asset + ".sha256"), "0".repeat(64))
  const corrupt = run("self-update", "--from-dir", work, "--reinstall")
  assert.notEqual(corrupt.exitCode, 0)
  assert.match(corrupt.stderr.toString(), /checksum/i)
  assert.equal(statSync(installed, { bigint: true }).ino, original)
  checkVersion()
  const good = run("self-update", "--from-dir", release, "--reinstall")
  assert.equal(good.exitCode, 0, good.stderr.toString())
  assert.notEqual(statSync(installed, { bigint: true }).ino, original)
  checkVersion()
  console.log("Verified checksum rejection and self-update for", asset)
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 5 })
}
