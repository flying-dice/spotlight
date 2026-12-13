// A real HTTP fixture. The OpenAPI example deliberately differs from the live count.
const library = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const url = new URL(request.url)
    if (url.pathname !== "/books/482") return Response.json({ error: "Unknown book" }, { status: 404 })
    const branch = url.searchParams.get("branch")
    return Response.json({
      id: 482,
      title: "The Tempest",
      author: "William Shakespeare",
      branch,
      available: branch === "Riverside" ? 37 : 8,
      reserved: 6,
    })
  },
})

export default {
  openapi: {
    openapi: "3.0.3",
    info: { title: "Library API", version: "1.0.0", description: "Look up books across city branches." },
    servers: [{ url: library.url.origin }],
    paths: {
      "/books/{bookId}": {
        get: {
          operationId: "getBook",
          summary: "Check book availability",
          description: "Find a title and see how many copies are ready to borrow.",
          parameters: [
            { name: "bookId", in: "path", required: true, schema: { type: "integer" }, example: 482 },
            { name: "branch", in: "query", required: true, schema: { type: "string" }, example: "Central" },
          ],
          responses: {
            "200": {
              description: "Stock at this branch",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      title: { type: "string" },
                      available: { type: "integer", minimum: 0 },
                    },
                  },
                  example: { title: "The Tempest", available: 5 },
                },
              },
            },
          },
        },
      },
    },
  },
  async run({ api, page, capture }) {
    await api.request("getBook")
    await capture.caption("Look up The Tempest at Riverside")
    await page.getByLabel("branch").fill("Riverside")
    await capture.wait(500)
    await api.send()
    const copies = api.field("/available")
    if (!(await copies.innerText()).includes("37")) throw Error("Unexpected stock")
    await capture.wait(500)
    await api.focus("/available")
    await capture.caption("Riverside has 37 copies ready to borrow")
    await capture.screenshot("books.png")
    await capture.wait(950)
    await capture.zoom(copies, { scale: 1.65, padding: 65, dim: 0.42 })
    await capture.wait(1200)
    await capture.resetZoom()
  },
  dispose() {
    library.stop(true)
  },
}
