# Uploads, status stream and privacy

## Upload and status

```mermaid
sequenceDiagram
    actor S as Supplier
    participant A as API (upload service)
    participant V as Docker volume
    participant DB as MongoDB
    S->>A: GET /rfqs/:id/files/events (stays open)
    A-->>S: current uploads
    S->>A: POST /rfqs/:id/files?name=cost.xlsx
    A->>A: invited, open, not blocked, is an .xlsx
    A->>V: save as company_id/file_id.xlsx
    A->>DB: file, job (pending) and audit entry in one transaction
    A-->>S: 201, status received
    A-->>S: event: the list with the new file
    Note over A,DB: later (C2) a worker processes the job
    A-->>S: event: processing, then done or failed
```

## Routes

| Route | Who |
| --- | --- |
| `POST /rfqs/:id/files?name=x.xlsx` (body = the file, `application/octet-stream`, 30 MB) | Supplier |
| `GET /rfqs/:id/files` | All. A supplier sees only their company's |
| `GET /rfqs/:id/files/events` | Same, as Server-Sent Events |
| `GET /files/:id` | Same rule, otherwise 404 |
| `GET /rfqs/:id/comments?company_id=` | All. A supplier always gets their own thread |
| `POST /rfqs/:id/comments` | Buyer (names the thread), supplier (own thread) |

## Why Server-Sent Events

Only the server needs to push. It is plain HTTP and simpler than WebSocket.
The browser's `EventSource` cannot send the sign-in header, so the screen reads the stream with `fetch`.
The bytes-uploaded progress bar is separate: the browser measures that itself.
Each read reloads the user, the stream ends when the sign-in expires, and one user can hold 5 streams.

## Privacy

- The company always comes from the signed-in user. A company id in the URL or body is ignored.
- One function, `own_records` in `api/src/access.ts`, filters quotes, files and comments.
- Files have no public link, and the given file name never becomes part of the path.

## Not yet (C2)

The worker: reading the workbook, 3 attempts, admin retry, pausing while the document service is down.
Until then every upload stays `received`.

Code: `upload_service.ts`, `upload_routes.ts`, `comment_routes.ts`. Tests: `api/test/isolation.test.ts`.
