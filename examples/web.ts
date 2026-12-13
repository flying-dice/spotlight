export default {
  url:
    "data:text/html;charset=utf-8," +
    encodeURIComponent(
      `<!doctype html><style>body{background:#f6f5ee;color:#152d30;font:24px system-ui;padding:18% 23%}input{font:inherit;border:2px solid #108775;border-radius:14px;padding:18px;width:100%}</style><h1>Fruit market</h1><form onsubmit="event.preventDefault();document.querySelector('p').textContent='In stock · '+this.q.value"><input name=q placeholder="Search fruit"></form><p style="width:fit-content"></p>`,
    ),
  async run({ page, capture }) {
    await capture.caption("Search the market by name")
    const search = page.getByRole("textbox")
    await capture.zoom(search, { scale: 1.7 })
    await search.fill("oranges")
    await search.press("Enter")
    const result = page.getByText("In stock · oranges", { exact: true })
    await result.waitFor()
    await capture.zoom(result)
    await capture.caption(await result.innerText())
    await capture.screenshot("market-focus.png")
    await capture.wait(1400)
    await capture.resetZoom()
    await result.screenshot({ path: "orange-stock.png" })
  },
}
