const windows = process.platform === "win32"
export default {
  terminal: {
    title: "DemoScript   /   Interactive shell",
    command: windows ? ["cmd.exe", "/d", "/q", "/k", "prompt $G$S"] : ["/bin/sh", "-i"],
    env: { PS1: "> ", ENV: "" },
  },
  async run({ terminal, capture }) {
    await capture.caption("Type a command in the terminal")
    await terminal.type("echo Build completx")
    await terminal.press("Backspace")
    await terminal.type("e")
    await terminal.press("Enter")
    await terminal.waitFor(/^Build complete\s*$/m)
    await capture.caption("Check the output before continuing")
    const line = (await terminal.text()).split("\n").findIndex((row) => row.trim() === "Build complete") + 1
    const area = terminal.rows(line, line)
    await capture.zoom({ ...area, width: 240 }, { scale: 2.2, padding: 14 })
    await capture.wait(750)
    await capture.screenshot("terminal.png")
    await capture.resetZoom()
  },
}
