// A local fixture for one GraphQL operation. No schema server or introspection needed.
const service = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { query, variables } = await request.json()
    if (query !== bookQuery || variables.id !== 482)
      return Response.json({ errors: [{ message: "Unknown query or book" }] })
    return Response.json({ data: { book: { title: "The Tempest", editions: 12 } } })
  },
})
const bookQuery = `query Book($id: Int!) {
  book(id: $id) {
    title
    editions
  }
}`
export default {
  api: {
    title: "Library API",
    baseUrl: service.url.origin,
    operations: [
      {
        id: "book",
        summary: "Count published editions",
        description: "Ask for the title and edition count in one query.",
        path: "/graphql",
        graphql: bookQuery,
        variables: { id: 482 },
      },
    ],
  },
  async run({ api, capture }) {
    await api.request("book")
    await capture.caption("Request two fields for book 482")
    await api.send()
    await api.focus("/data/book/editions")
    await capture.screenshot("editions.png")
    await capture.wait(1200)
  },
  dispose() {
    service.stop(true)
  },
}
