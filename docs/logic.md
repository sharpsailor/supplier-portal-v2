# The logic in one page

Every rule in the system, where it lives and what proves it. Code is under `api/src`, tests under `api/test`.

## One request, start to end

```mermaid
flowchart TD
    R[Request] --> A{Valid token?}
    A -- no --> E401[401]
    A -- yes --> B{Role allowed on this route?}
    B -- no --> E403[403]
    B -- yes --> C{Input valid?}
    C -- no --> E400[400]
    C -- yes --> T[Start transaction]
    T --> D{Record exists and visible to this user?}
    D -- no --> E404[404]
    D -- yes --> F{Business rule allows it?}
    F -- no --> E409[409 or 403, nothing saved]
    F -- yes --> S[Save the change and its audit entry]
    S --> OK[Commit and answer]
```

Read-only requests skip the transaction.

## The whole journey

```mermaid
flowchart LR
    C[Supplier approved] --> L[Buyer builds bid list] --> M[Manager approves] --> S[Buyer sends] --> Q[Suppliers quote and revise] --> D[Deadline closes]
```

## Rules

| Rule | Where | Test |
| --- | --- | --- |
| The server decides the role from the user record | `auth.ts` | `auth.test.ts` |
| Each route lists which roles may call it | `app.ts` | `auth.test.ts`, `rfq.test.ts` |
| Supplier moves follow one table | `supplier_state.ts` | `supplier_state.test.ts` |
| Only the manager changes a supplier's state | `app.ts` | `supplier_state.test.ts` |
| Only approved or active suppliers on a bid list | `rfq_routes.ts` `require_eligible` | `rfq.test.ts` |
| RFQ steps happen in order | `rfq_routes.ts` `actions` | `rfq.test.ts` |
| A changed bid list must be approved again | `rfq_routes.ts` `set_bid_list` | `rfq.test.ts` |
| A supplier sees only sent RFQs they are invited to | `access.ts` `visible_to` | `rfq.test.ts` |
| A supplier sees only their company's quotes | `access.ts` `own_records` | `rfq.test.ts` |
| No quote after the deadline | `access.ts` `require_can_submit` | `rfq.test.ts` |
| A blocked supplier cannot quote or revise | `access.ts` `require_can_submit` | `rfq.test.ts` |
| A revision is a new version | `models.ts` unique index | `rfq.test.ts` |
| Change and audit entry are saved together | `audit.ts` in a transaction | `supplier_state.test.ts` |
| A supplier sees only their company's files and comments | `access.ts` `own_records` | `isolation.test.ts` |
| Uploads only while the RFQ is open and the company not blocked | `access.ts` `require_can_submit` | `isolation.test.ts` |
| A saved upload is always queued | `upload_service.ts` | `isolation.test.ts` |
| Reminder 24 hours before, only to companies with no quote | `scheduler.ts` | `deadline.test.ts` |
| An RFQ closes at its deadline, with an audit entry | `scheduler.ts` | `deadline.test.ts` |
| A mail that cannot be sent is kept and retried | `mail_service.ts` | `deadline.test.ts` |
| Only the manager reads the audit log | `app.ts` | `audit.test.ts` |
| Workbook fields are checked and flagged | `docs-service/app/extract.py` | `test_samples.py` |
| 3 attempts, none used while the service is down | `worker.ts` | `extraction.test.ts` |
| A correction never replaces the value read | `extraction_routes.ts` | `extraction.test.ts` |
| An edited or removed audit entry is detected | `audit.ts` `verify_chain` | `audit.test.ts` |

## Not built yet

| Rule | Step |
| --- | --- |
| Buyer and supplier screens, 3D viewer | C3 |

## Assumptions to state in the design review

- A blocked supplier cannot be unblocked.
- The manager may set approved to active by hand until awards are built.
- A user of a blocked company can still sign in.
- A rejected bid list returns to draft.
- A blocked supplier can read but cannot quote, upload or comment.

## Comments on the 3D model

- Each supplier company has its own thread. The buyer and the supplier can write; the manager can only read.
- Only the writer can edit or delete a comment. Anyone else is told it does not exist. A blocked supplier can do neither.
- Editing changes the text, not the pin. The comment is marked as edited.
- Deleting hides the comment from everyone but keeps the record.
- Every edit and delete is written to the audit log in the same transaction. An edit keeps the old and new wording.
