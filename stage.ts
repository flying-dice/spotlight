// Stage the exact native executable that the installer checks and the draft release consume.
import { copyFileSync, chmodSync } from "node:fs"
const win = process.platform === "win32"
const suffix = win ? ".exe" : ""
const source = "dist/demoscript" + suffix
const file = "dist/demoscript-" + (win ? "windows" : process.platform) + "-" + process.arch + suffix
const result = Bun.spawnSync([source, "--version"])
const version = (await Bun.file("package.json").json()).version
if (!result.success || result.stdout.toString().trim() !== version) throw Error("Unexpected binary version")
copyFileSync(source, file)
if (!win) chmodSync(file, 0o755)
const hash = new Bun.CryptoHasher("sha256")
for await (const bytes of Bun.file(file).stream()) hash.update(bytes)
await Bun.write(file + ".sha256", hash.digest("hex") + "\n")
console.log("Staged", file, version)
