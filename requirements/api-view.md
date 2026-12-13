# API view

```
 Spotlight  /  Library API                           OpenAPI 3    Operations ▾
 Find a book
 Check availability at a branch.

 GET   /books/42                                         Send request ↗
 ┌ Request ────────────────────┬ Response ────────────── 200 OK   8 ms ┐
 │  id      PATH      42       │  1  {                                 │
 │  branch  QUERY     West     │  2    "title": "The Tempest",          │
 │                             │  3    "available": 37                  │
 │                             │  4  }                                 │
 └─────────────────────────────┴────────────────────────────────────────┘
 Caption and input cue area
```

The camera stays on one operation at 1440 × 1080. The request remains visible when the result arrives. A single operation needs no picker. The response starts empty, shows progress during a send and renders returned data or an HTTP error. The bottom margin keeps captions away from the data.

Use `api.request("getBook")`, edit a named input with `page.getByLabel("id").fill("42")`, then `await api.send()`. Emphasize an exact row with `await api.focus("/available")`. Clear with `await api.focus()`. A field locator also works with the existing camera and screenshot controls. The older scalar callback property aliases the new controller.

HTTP and GraphQL use explicit operations so a presenter can demonstrate just the calls they need. OpenAPI 3 supplies the same operation structure. No server discovery or remote document loading is needed. Show only data suitable for recording.

## Recorded views

The [OpenAPI recording](../media/books.webm) shows the change from the ready state to the focused response. The two fixtures below show the same frame with a JSON request body and a GraphQL query.

| HTTP | GraphQL |
| --- | --- |
| ![HTTP reservation with a highlighted status](../media/reservation.png) | ![GraphQL variables and nested response](../media/editions.png) |
