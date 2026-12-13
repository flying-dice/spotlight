const fruit = ["Apples", "Oranges", "Pears", "Plums"]
const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{margin:0;min-height:100dvh;background:#f6f5ee;color:#152d30;font:18px system-ui}
  h1{margin:0;padding:104px 20px 12px;font-size:30px}
  li{display:flex;align-items:center;justify-content:space-between;margin:10px 16px;padding:14px 18px;background:#fff;border-radius:16px;list-style:none}
  ul{padding:0}
  button{font:600 17px system-ui;border:0;border-radius:12px;padding:12px 20px;background:#108775;color:#fff}
  nav{position:fixed;left:0;right:0;bottom:0;display:flex;justify-content:space-around;padding:14px 0 30px;background:#152d30;color:#fff}
</style>
<h1>Fruit market</h1>
<ul>${fruit.map((name) => `<li>${name}<button aria-label="Add ${name}">Add</button></li>`).join("")}</ul>
<nav><span>Shop</span><span id="cart">Basket · 0</span></nav>
<script>
  let count = 0
  for (const button of document.querySelectorAll("button"))
    button.onclick = () => { document.querySelector("#cart").textContent = "Basket · " + ++count; button.textContent = "Added" }
</script>`

export default {
  url: "data:text/html;charset=utf-8," + encodeURIComponent(html),
  viewport: { width: 402, height: 874, deviceScaleFactor: 3, mobile: true },
  async run({ page, capture }) {
    // The tab bar sits at the bottom, so captions go to the top.
    await capture.caption("Add oranges to the basket", { placement: "top" })
    await page.getByRole("button", { name: "Add Oranges" }).click()
    const basket = page.getByText("Basket · 1", { exact: true })
    await basket.waitFor()
    await capture.caption(await basket.innerText(), { placement: "top" })
    await capture.screenshot("phone-basket.png")
    await capture.wait(1200)
  },
}
