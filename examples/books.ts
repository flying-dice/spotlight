const cors: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
}

const api = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(req) {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors })
    }
    const { pathname } = new URL(req.url)
    if (req.method === "GET" && pathname === "/books") {
      return Response.json({ available: 37 }, { headers: cors })
    }
    return Response.json({ error: "Not Found" }, { status: 404, headers: cors })
  },
})

export default {
  openapi: {
    openapi: "3.0.3",
    info: {
      title: "Library Inventory API",
      version: "1.0.0",
      description: "A local fixture API that reports how many books are currently available to borrow.",
    },
    servers: [{ url: api.url.origin, description: "Local fixture server" }],
    tags: [{ name: "Books", description: "Book availability" }],
    paths: {
      "/books": {
        get: {
          tags: ["Books"],
          operationId: "getBookAvailability",
          summary: "Get available book count",
          description: "Returns the number of books currently available to borrow.",
          responses: {
            "200": {
              description: "Current book availability",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["available"],
                    properties: {
                      available: {
                        type: "integer",
                        format: "int32",
                        minimum: 0,
                        description: "Number of books available to borrow",
                        example: 5,
                      },
                    },
                  },
                  example: { available: 5 },
                },
              },
            },
          },
        },
      },
    },
  },
  steps: `
    caption Check how many books are available
    request first
    caption Send a GET request to /books
    send
    expect text=37
    caption The live API reports 37 books available
    wait 1500
  `,
  dispose() {
    api.stop(true)
  },
}
