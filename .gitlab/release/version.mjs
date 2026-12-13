import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import semanticRelease, { getLogger, resolveEnvCi } from "@semantic-release/core"
import { analyzeCommits } from "@semantic-release/commit-analyzer"
import * as git from "@semantic-release/git"

function rewriteMarker(file, pattern, replacement) {
  const source = readFileSync(file, "utf8")
  if (!pattern.test(source)) throw Error("Missing release marker in " + file)
  writeFileSync(file, source.replace(pattern, replacement))
}

function prepare(_, { nextRelease: { version } }) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error("Expected a stable version")
  const digest = createHash("sha256").update(readFileSync("install.ps1")).digest("hex").toUpperCase()
  rewriteMarker("package.json", /"version": "[^"]+"/, `"version": "${version}"`)
  rewriteMarker("spotlight.ts", /^const VERSION = ".*"$/m, `const VERSION = "${version}"`)
  rewriteMarker("install.cmd", /download\/v[\d.]+\/install.ps1/, `download/v${version}/install.ps1`)
  rewriteMarker("install.cmd", /set "digest=[\da-f]+"/i, `set "digest=${digest}"`)
}

const { stdout, stderr, env } = process
if (!env.CI_PROJECT_URL || env.CI_COMMIT_BRANCH !== "main" || env.CI_PIPELINE_SOURCE !== "push")
  throw Error("Only run in the main branch push job")
const options = { branches: ["main"], repositoryUrl: env.CI_PROJECT_URL + ".git", tagFormat: "v${version}" }
const context = {
  cwd: process.cwd(), env, stdout, stderr, options,
  logger: getLogger({ stdout, stderr }), envCi: resolveEnvCi(),
}
await semanticRelease({
  context,
  plugins: [
    { analyzeCommits },
    { prepare },
    [{ ...git }, {
      assets: ["package.json", "spotlight.ts", "install.cmd"],
      message: "chore(release): v${nextRelease.version}",
    }],
  ],
})
