import type { Demo } from "../spotlight"

// A sandboxed app with its own scrolling area. No server or external assets.
const app = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;height:600px;background:#112133;color:white;font:16px system-ui}
  p{position:absolute;top:330px;left:24px}
  button{position:absolute;width:120px;height:48px;border:0;border-radius:12px;background:#283f58;color:white;font:inherit}
  #pick{left:20px;top:56px}
  #save{left:170px;top:526px}
</style>
<button id="pick" onclick="this.textContent='Selected'">Select</button>
<p>Scroll to confirm your selection</p>
<button id="save" data-testid="save" onclick="this.textContent='Saved'">Save</button>`

const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;background:#ecf2f6;font:16px system-ui;color:#112133}
  main{position:absolute;top:132px;left:40px;width:320px;background:#fff;border-radius:12px;box-shadow:0 16px 36px #11213326}
  header{display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 14px}
  button{background:#12624e;padding:6px 14px;border:0;border-radius:8px;color:white;font:inherit}
  iframe{width:312px;height:320px;border:4px solid #12624e;border-radius:0 0 12px 12px;vertical-align:top}
</style>
<main><header>Reading list <button onclick="document.querySelector('iframe').hidden=false">Open</button></header>
<iframe hidden title="Books" sandbox="allow-scripts" srcdoc="${app.replaceAll('"', '&quot;')}"></iframe></main>`

export default {
  url: "data:text/html;charset=utf-8," + encodeURIComponent(html),
  viewport: { width: 640, height: 640 },
  async run({ page, capture }) {
    await page.getByRole("button", { name: "Open" }).click()
    const books = page.frameLocator('iframe[title="Books"]')
    await capture.caption("Choose a book", { placement: "top" })
    await books.getByRole("button", { name: "Select" }).click()
    await books.getByText("Selected", { exact: true }).waitFor()
    await capture.wait(450)
    const save = books.getByTestId("save")
    await save.scrollIntoViewIfNeeded()
    await capture.caption("Save the selection", { placement: "top" })
    await save.click()
    await books.getByText("Saved", { exact: true }).waitFor()
    await page.getByText("Reading list").waitFor()
    await capture.wait(750)
  },
} satisfies Demo
