# Audit log

## Chain

```mermaid
flowchart LR
    E1["entry 1<br/>hash_1 = sha256(fields)"] --> E2["entry 2<br/>stores hash_1<br/>hash_2"] --> E3["entry 3<br/>stores hash_2<br/>hash_3"]
```

Each entry is saved in the same transaction as the change it records.

## Routes (manager only)

| Route | Answer |
| --- | --- |
| `GET /audit?entity=&entity_id=&before=&limit=` | Newest first, with who and what by name |
| `GET /audit/verify` | `{valid, entries, last_hash}` or `{valid: false, broken_at}` |

There is no route that edits or deletes an entry.

## What verify can and cannot find

- Finds: an entry edited, or removed from the middle.
- Cannot find: entries cut from the end, or the whole chain rewritten by someone with database access.
- Production answer (design only): copy `last_hash` regularly to a place the database administrators cannot change, and give the app's database user no update or delete right on `audit_log`.

## Logged

Supplier status changes, every RFQ step, bid list changes, quote submissions, file uploads, closing by the system.
Comments and sign-ins are not logged.

Code: `audit.ts`, `audit_routes.ts`. Tests: `api/test/audit.test.ts`.
