# Supplier states

## Allowed moves

```mermaid
stateDiagram-v2
    [*] --> candidate
    candidate --> approved
    approved --> active
    candidate --> blocked
    approved --> blocked
    active --> blocked
```

## Call

`PATCH /suppliers/:id/status` with `{ "status": "blocked" }`, manager only.

| Answer | Meaning |
| --- | --- |
| 200 | Changed |
| 400 | Not one of the four states |
| 403 | Not a manager |
| 404 | No such supplier |
| 409 | Illegal move, with the reason |

## One change, one transaction

```mermaid
sequenceDiagram
    participant M as Manager
    participant A as API
    participant DB as MongoDB
    M->>A: PATCH status
    A->>DB: start transaction, read company
    A->>A: is the move allowed?
    A->>DB: save new status
    A->>DB: add audit entry chained to the last one
    A->>DB: commit (both or neither)
    A-->>M: result
```

## Files

| File | Job |
| --- | --- |
| `api/src/supplier_state.ts` | The table of allowed moves |
| `api/src/supplier_routes.ts` | The only place a status changes |
| `api/src/audit.ts` | Writes a chained audit entry |
| `api/test/supplier_state.test.ts` | All 16 moves, roles, rollback, two requests at once |

## Assumptions

- A blocked supplier cannot be unblocked.
- The manager may set approved to active by hand until awards are built.

## Note

MongoDB needs a high open-file limit (`ulimits` in `docker-compose.yml`). With Docker's default of 1,024 it crashed during test runs.
