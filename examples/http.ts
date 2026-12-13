// A plain HTTP request with a JSON body and no specification.
const service = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(request) {
    const { book, branch } = await request.json()
    return Response.json(
      { book, branch, reservation: { number: 128, state: "Ready for pickup" } },
      { status: 201 },
    )
  },
})

export default {
  api: {
    title: "Library API",
    baseUrl: service.url.origin,
    operations: [
      {
        id: "reserve",
        summary: "Reserve a copy",
        description: "Send a title and branch to create a reservation.",
        method: "POST",
        path: "/reservations",
        body: { book: "The Tempest", branch: "Riverside" },
      },
    ],
  },
  async run({ api, capture }) {
    await api.request("reserve")
    await capture.caption("Create a reservation at Riverside")
    await api.send()
    await api.focus("/reservation/state")
    await capture.screenshot("reservation.png")
    await capture.wait(1200)
  },
  dispose() {
    service.stop(true)
  },
}
