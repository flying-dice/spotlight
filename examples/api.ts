const api = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    console.log(req.method, req.url)
    return Response.json({ fruit: "Orange", stock: 42 })
  },
})
export default {
  openapi: {
    openapi: "3.0.3",
    info: {
      title: "Market inventory",
      version: "1.0.0",
      description: "Look up fresh produce before placing an order.",
    },
    servers: [{ url: api.url.origin }],
    paths: {
      "/oranges": {
        get: {
          summary: "Check orange stock",
          operationId: "getOranges",
          tags: ["Produce"],
          responses: {
            "200": {
              description: "Today's inventory",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: { fruit: { type: "string" }, stock: { type: "integer" } },
                  },
                  example: { fruit: "Orange", stock: 12 },
                },
              },
            },
          },
        },
      },
    },
  },
  steps: `
    caption Check orange stock
    request /oranges
    caption Send a GET request
    send
    expect text=42
    caption The API reports 42 oranges in stock
  `,
  dispose() {
    api.stop(true)
  },
}
